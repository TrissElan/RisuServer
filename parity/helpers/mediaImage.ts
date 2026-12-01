// NovelAI 캐릭터 참조 그림의 크기 맞추기 가짜. 원본이 브라우저 Image·canvas 로 하던 일을 대신한다.
// 원본 근거: reference/src/ts/process/stableDiff.ts:272-304 (1472x1472 검은 바탕에 비율을 지켜 가운데 그리고 PNG 로 낸다)
// 그리는 크기·자리는 가짜가 정하지 않는다. 원본 코드가 drawImage 에 넘긴 값을 그대로 따른다. 자리가 정수가 아니면 브라우저의 번짐을 흉내 낼 수 없어 던진다.
import sharp from 'sharp'

const g = globalThis as any

class FakeCanvas {
  width = 300
  height = 150
  private draws: { bytes: Uint8Array; x: number; y: number; w: number; h: number }[] = []
  getContext(kind: string) {
    if (kind !== '2d') return null
    return {
      fillStyle: '',
      fillRect: (_x: number, _y: number, _w: number, _h: number) => {
        // 원본은 검은색(fillStyle 'black')으로 전체를 채운다. 아래 render 가 검은 바탕을 만든다.
      },
      drawImage: (img: any, x: number, y: number, w?: number, h?: number) => {
        if (!img._bytes) throw new Error('mediaImage: 읽히지 않은 그림을 그렸다')
        this.draws.push({ bytes: img._bytes, x, y, w: w ?? img.width, h: h ?? img.height })
      },
    }
  }
  toBlob(cb: (b: Blob | null) => void, type = 'image/png'): void {
    ;(async () => {
      const base = sharp({ create: { width: this.width, height: this.height, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 1 } } })
      const layers: sharp.OverlayOptions[] = []
      for (const d of this.draws) {
        if (!Number.isInteger(d.x) || !Number.isInteger(d.y)) throw new Error(`mediaImage: 정수가 아닌 자리(${d.x}, ${d.y})는 흉내 낼 수 없다`)
        const input = await sharp(Buffer.from(d.bytes)).resize(d.w, d.h, { fit: 'fill' }).toColourspace('srgb').png().toBuffer()
        layers.push({ input, left: d.x, top: d.y })
      }
      const out = await base.composite(layers).png().toBuffer()
      return new Blob([new Uint8Array(out)], { type })
    })().then(
      (b) => cb(b),
      () => cb(null),
    )
  }
}

class FakeImage {
  width = 0
  height = 0
  onload: null | (() => void) = null
  onerror: null | ((e: unknown) => void) = null
  _bytes: Uint8Array | null = null
  private _src = ''
  get src() {
    return this._src
  }
  set src(v: string) {
    this._src = v
    const comma = v.indexOf(',')
    const bytes = new Uint8Array(Buffer.from(v.slice(comma + 1), 'base64'))
    // 브라우저의 Image 는 읽을 수 없는 그림이면 onerror 만 부르고 onload 는 부르지 않는다(원본은 onerror 를 달지 않아 끝나지 않는다).
    Promise.resolve()
      .then(() => sharp(Buffer.from(bytes)).metadata())
      .then(
        (m) => {
          this._bytes = bytes
          this.width = m.width ?? 0
          this.height = m.height ?? 0
          this.onload?.()
        },
        (e) => this.onerror?.(e),
      )
  }
}

export function installMediaImageFake(): () => void {
  const prevImage = g.Image
  g.Image = FakeImage
  const prevCreate = document.createElement.bind(document)
  ;(document as any).createElement = (tag: string, opts?: any) => {
    if (String(tag).toLowerCase() === 'canvas') return new FakeCanvas()
    return prevCreate(tag, opts)
  }
  return () => {
    g.Image = prevImage
    ;(document as any).createElement = prevCreate
  }
}
