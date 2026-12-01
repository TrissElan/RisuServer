// 그림 처리 가짜. 원본이 canvas·Image 로 하던 것과 이 프로젝트의 CardImageProcessor 가 같은 변환 표를 쓰게 한다.
// 그림 인코딩 자체를 비교하려는 것이 아니라 형식 처리(청크·zip·JSON)를 비교하려는 것이다.
// 원본 근거: reencodeImage reference/src/ts/process/files/inlays.ts:264-281, doLossyCompression reference/src/ts/media/compressImage/lossyCompression.ts,
// CharXWriter.writeJpeg reference/src/ts/process/processzip.ts:68-87, compressImage reference/src/ts/media/compressImage/compressImage.ts:5-16
import { createHash } from 'node:crypto'
import sharp from 'sharp'
import { getImageType } from '../../src/shared/imageType'

export interface ImageVariants {
  png: Uint8Array
  jpeg: Uint8Array
  webp: Uint8Array
  width: number
  height: number
}

const table = new Map<string, ImageVariants>()

export function sha256Hex(data: Uint8Array): string {
  return createHash('sha256').update(data).digest('hex')
}

// toDataURL/toBlob 은 동기·콜백이라 그 안에서 sharp 를 기다릴 수 없으므로 미리 만들어 둔다.
export async function prepareImage(bytes: Uint8Array): Promise<ImageVariants> {
  const key = sha256Hex(bytes)
  const hit = table.get(key)
  if (hit) return hit
  const base = sharp(Buffer.from(bytes))
  const meta = await base.metadata()
  const png = new Uint8Array(await sharp(Buffer.from(bytes)).png().toBuffer())
  const jpeg = new Uint8Array(await sharp(Buffer.from(bytes)).jpeg().toBuffer())
  const webp = new Uint8Array(await sharp(Buffer.from(bytes)).webp().toBuffer())
  const v: ImageVariants = { png, jpeg, webp, width: meta.width ?? 0, height: meta.height ?? 0 }
  table.set(key, v)
  return v
}

function lookup(bytes: Uint8Array): ImageVariants {
  const v = table.get(sha256Hex(bytes))
  if (!v) throw new Error(`imageFake: 표에 없는 그림이다(sha256 ${sha256Hex(bytes)}, ${bytes.length}바이트). prepareImage 로 미리 넣어야 한다`)
  return v
}

// ---- 이 프로젝트 쪽 CardImageProcessor ----
export interface ProjectImageOptions {
  compression: boolean // 원본 DB 의 imageCompression 과 같은 값
  canvasInstalled: boolean // 원본 쪽에 canvas 가짜를 설치했는지(reencodeJpeg 결과를 정한다)
}

export function makeProjectImageProcessor(opt: ProjectImageOptions) {
  return {
    // 원본: inlays.ts:264-281 (PNG 면 그대로)
    async reencodeImage(img: Uint8Array): Promise<Uint8Array> {
      if (getImageType(img) === 'PNG') return img
      return lookup(img).png
    },
    // 원본: compressImage.ts:5-16 (설정이 꺼져 있으면 그대로, Unknown·WEBP·AVIF 이면 그대로, 아니면 표의 webp)
    async compressImage(data: Uint8Array): Promise<Uint8Array> {
      if (!opt.compression) return data
      const t = getImageType(data)
      if (t !== 'Unknown' && t !== 'WEBP' && t !== 'AVIF') return lookup(data).webp
      return data
    },
    // 원본: processzip.ts:68-87 (getContext 가 null 이면 아무것도 쓰지 않는다)
    async reencodeJpeg(img: Uint8Array): Promise<Uint8Array | null> {
      if (!opt.canvasInstalled) return null
      return lookup(img).jpeg
    },
  }
}

// ---- 원본 쪽 설치 ----
const g = globalThis as any

type Installed = { restore: () => void }

class FakeCanvas {
  width = 0
  height = 0
  _bytes: Uint8Array | null = null
  getContext(kind: string) {
    if (kind !== '2d') return null
    return {
      drawImage: (img: any) => {
        this._bytes = img._bytes ?? null
      },
    }
  }
  private variant(type: string): Uint8Array {
    if (!this._bytes) throw new Error('imageFake: drawImage 로 그린 그림이 없다')
    const v = lookup(this._bytes)
    if (type === 'image/webp') return v.webp
    if (type === 'image/jpeg') return v.jpeg
    return v.png
  }
  toDataURL(type = 'image/png', _quality?: number): string {
    const b = this.variant(type)
    return `data:${type};base64,${Buffer.from(b).toString('base64')}`
  }
  toBlob(cb: (b: Blob | null) => void, type = 'image/png', _quality?: number): void {
    const b = this.variant(type)
    cb(new Blob([b], { type }))
  }
}

export function installOriginalImageFake(): Installed {
  const blobs = new Map<string, Blob>()
  const prevCreate = (URL as any).createObjectURL
  ;(URL as any).createObjectURL = (blob: Blob) => {
    const u: string = prevCreate(blob)
    blobs.set(u, blob)
    return u
  }

  class FakeImage {
    width = 0
    height = 0
    onload: null | (() => void) = null
    onerror: null | ((e: unknown) => void) = null
    _bytes: Uint8Array | null = null
    private _src = ''
    private apply(bytes: Uint8Array) {
      this._bytes = bytes
      const v = lookup(bytes)
      this.width = v.width
      this.height = v.height
    }
    get src() {
      return this._src
    }
    set src(v: string) {
      this._src = v
      if (v.startsWith('data:')) {
        const bytes = new Uint8Array(Buffer.from(v.slice(v.indexOf(',') + 1), 'base64'))
        setTimeout(() => {
          try {
            this.apply(bytes)
            this.onload?.()
          } catch (e) {
            this.onerror?.(e)
          }
        }, 0)
      }
    }
    async decode(): Promise<void> {
      const blob = blobs.get(this._src)
      if (!blob) throw new Error(`imageFake: 알 수 없는 blob 주소 ${this._src}`)
      this.apply(new Uint8Array(await blob.arrayBuffer()))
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
  return {
    restore() {
      ;(URL as any).createObjectURL = prevCreate
      g.Image = prevImage
      ;(document as any).createElement = prevCreateElement
    },
  }
}

// 저장소 안의 그림(과 대체 그림)을 모두 표에 넣는다. 그림이 아닌 바이트는 건너뛴다.
export async function prepareStoreImages(store: { map: Map<string, Uint8Array> }, extra: Uint8Array[] = []): Promise<void> {
  for (const b of [...store.map.values(), ...extra]) {
    try {
      await prepareImage(b)
    } catch {
      // 그림이 아님
    }
  }
}
