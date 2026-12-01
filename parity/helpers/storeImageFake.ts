// 인레이 비교용 그림 가짜. 원본 inlays.ts 가 브라우저 Image·canvas 로 하던 일(읽기, 크기 줄이기, PNG 로 내기)을 대신한다.
// 원본 근거: reference/src/ts/process/files/inlays.ts:83-125 (writeInlayImage), 264-281 (reencodeImage)
// 줄이기·PNG 변환은 이 프로젝트의 sharp 어댑터(src/adapters/image/sharpImageProcessor.ts toInlayImage)와 같은 sharp 호출을 쓴다.
// 크기를 정하는 계산은 가짜가 하지 않는다. 원본 코드가 drawImage 에 넘긴 크기를 그대로 따른다.
import { atob as nodeAtob } from 'node:buffer'
import { createHash } from 'node:crypto'
import { URL as NodeURL } from 'node:url'
import sharp from 'sharp'

// toDataURL 은 동기라 그 안에서 sharp 를 기다릴 수 없다. 원본 reencodeImage(inlays.ts:264-281)가 그릴 그림을 미리 PNG 로 만들어 둔다(그린 크기는 그림 크기 그대로).
const dataUrlTable = new Map<string, Uint8Array>()
const hashOf = (b: Uint8Array) => createHash('sha256').update(b).digest('hex')
export async function prepareDataUrl(bytes: Uint8Array): Promise<void> {
  const buf = await sharp(Buffer.from(bytes)).toColourspace('srgb').png().toBuffer()
  dataUrlTable.set(hashOf(bytes), new Uint8Array(buf))
}

const g = globalThis as any

// 브라우저가 <img src="data:..."> 를 읽을 때 data 주소를 푸는 순서(WHATWG fetch 의 data: URL processor, infra 의 forgiving-base64 decode).
// 원본: reference/src/ts/process/files/inlays.ts:148-159 (data 주소를 new Image().src 에 넣어 브라우저가 푼다)
// URL 해석(앞뒤 C0·공백 제거, 안의 탭·줄바꿈 제거)과 base64 해독은 happy-dom 것이 아닌 Node 의 표준 구현을 쓴다. 풀 수 없으면 null(브라우저의 onerror).
// Node 24 의 fetch('data:...') 결과와 같은지 확인했다(parity/inlay.test.ts 의 '그림을 담은 data 주소의 경계 사례' 머리말 참고).
export function browserDataUrlBytes(url: string): Uint8Array | null {
  let parsed: NodeURL
  try {
    parsed = new NodeURL(url)
  } catch {
    return null
  }
  if (parsed.protocol !== 'data:') return null
  // 조각('#' 뒤)은 버린다. 질의('?' 뒤)는 몸에 남는다.
  const rest = parsed.href.split('#')[0].slice('data:'.length)
  const comma = rest.indexOf(',')
  if (comma === -1) return null
  const head = rest.slice(0, comma).replace(/^[\t\n\f\r ]+|[\t\n\f\r ]+$/g, '')
  const isBase64 = /;\x20*base64$/i.test(head)
  const raw = new TextEncoder().encode(rest.slice(comma + 1))
  const isHex = (c: number) => (c >= 48 && c <= 57) || (c >= 65 && c <= 70) || (c >= 97 && c <= 102)
  const bytes: number[] = []
  for (let i = 0; i < raw.length; i++) {
    if (raw[i] === 0x25 && i + 2 < raw.length && isHex(raw[i + 1]) && isHex(raw[i + 2])) {
      bytes.push(parseInt(String.fromCharCode(raw[i + 1], raw[i + 2]), 16))
      i += 2
    } else {
      bytes.push(raw[i])
    }
  }
  if (!isBase64) return new Uint8Array(bytes)
  let bin: string
  try {
    bin = nodeAtob(String.fromCharCode(...bytes))
  } catch {
    return null
  }
  return Uint8Array.from(bin, (c) => c.charCodeAt(0))
}

export interface OriginalImageFake {
  restore(): void
  // 읽을 수 없는 그림이면 Image 가 onerror 를 부른다(원본 writeInlayImage 는 onload 만 기다린다)
  decodeFailures: number
}

class FakeCanvas {
  width = 0
  height = 0
  private bytes: Uint8Array | null = null
  private drawW = 0
  private drawH = 0
  getContext(kind: string) {
    if (kind !== '2d') return null
    return {
      drawImage: (img: any, _x: number, _y: number, w?: number, h?: number) => {
        this.bytes = img._bytes ?? null
        this.drawW = w ?? img.width
        this.drawH = h ?? img.height
      },
    }
  }
  private async render(): Promise<Uint8Array | null> {
    if (!this.bytes) throw new Error('storeImageFake: drawImage 로 그린 그림이 없다')
    if (this.width === 0 || this.height === 0) return null // 브라우저 canvas.toBlob 은 0 크기이면 null
    const buf = await sharp(Buffer.from(this.bytes))
      .resize(this.drawW, this.drawH, { fit: 'fill' })
      .toColourspace('srgb')
      .png()
      .toBuffer()
    return new Uint8Array(buf)
  }
  toBlob(cb: (b: Blob | null) => void, type = 'image/png'): void {
    this.render().then(
      (b) => cb(b === null ? null : new Blob([b], { type })),
      () => cb(null),
    )
  }
  toDataURL(type = 'image/png'): string {
    if (type !== 'image/png') throw new Error(`storeImageFake: toDataURL(${type}) 는 지원하지 않는다`)
    const png = this.bytes ? dataUrlTable.get(hashOf(this.bytes)) : undefined
    if (!png) throw new Error('storeImageFake: prepareDataUrl 로 미리 만들지 않은 그림이다')
    return `data:image/png;base64,${Buffer.from(png).toString('base64')}`
  }
}

export function installOriginalInlayImageFake(): OriginalImageFake {
  const blobs = new Map<string, Blob>()
  const prevCreate = (URL as any).createObjectURL
  ;(URL as any).createObjectURL = (blob: Blob) => {
    const u: string = prevCreate(blob)
    blobs.set(u, blob)
    return u
  }
  const state: OriginalImageFake = { restore: () => {}, decodeFailures: 0 }

  class FakeImage {
    width = 0
    height = 0
    onload: null | (() => void) = null
    onerror: null | ((e: unknown) => void) = null
    _bytes: Uint8Array | null = null
    private _src = ''
    private async apply(bytes: Uint8Array) {
      this._bytes = bytes
      const meta = await sharp(Buffer.from(bytes)).metadata() // 그림이 아니면 던진다
      this.width = meta.width ?? 0
      this.height = meta.height ?? 0
    }
    private start(load: () => Promise<Uint8Array>) {
      setTimeout(() => {
        load()
          .then((b) => this.apply(b))
          .then(
            () => this.onload?.(),
            (e) => {
              state.decodeFailures += 1
              this.onerror?.(e)
            },
          )
      }, 0)
    }
    get src() {
      return this._src
    }
    set src(v: string) {
      this._src = v
      if (v.startsWith('data:')) {
        this.start(async () => {
          const bytes = browserDataUrlBytes(v)
          if (bytes === null) throw new Error('storeImageFake: data 주소를 풀 수 없다')
          return bytes
        })
      } else if (v.startsWith('blob:')) {
        const blob = blobs.get(v)
        this.start(async () => {
          if (!blob) throw new Error(`storeImageFake: 알 수 없는 blob 주소 ${v}`)
          return new Uint8Array(await blob.arrayBuffer())
        })
      }
    }
    async decode(): Promise<void> {
      const blob = blobs.get(this._src)
      if (!blob) throw new Error(`storeImageFake: 알 수 없는 blob 주소 ${this._src}`)
      await this.apply(new Uint8Array(await blob.arrayBuffer()))
    }
  }

  const prevImage = g.Image
  g.Image = FakeImage
  const prevCreateElement = document.createElement.bind(document)
  ;(document as any).createElement = (tag: string, opts?: any) => {
    const t = String(tag).toLowerCase()
    if (t === 'img') return new FakeImage()
    if (t === 'canvas') return new FakeCanvas()
    return prevCreateElement(tag, opts)
  }
  state.restore = () => {
    ;(URL as any).createObjectURL = prevCreate
    g.Image = prevImage
    ;(document as any).createElement = prevCreateElement
  }
  return state
}
