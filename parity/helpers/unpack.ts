// 내보낸 파일을 형식 그대로 풀어내는 도구(원본·이 프로젝트의 읽기 함수를 쓰지 않는다).
import * as fflate from 'fflate'

export interface PngChunkInfo {
  name: string
  length: number
  data: Uint8Array
}

// PNG 청크 목록(순서 그대로). 청크가 깨지면 깨진 곳까지의 목록과 broken 에 이유를 돌려준다.
export function listPngChunks(png: Uint8Array): { chunks: PngChunkInfo[]; broken?: string } {
  const chunks: PngChunkInfo[] = []
  let pos = 8
  while (pos < png.length) {
    if (pos + 12 > png.length) return { chunks, broken: `청크 머리가 잘림 (위치 ${pos})` }
    const len = png[pos] * 0x1000000 + png[pos + 1] * 0x10000 + png[pos + 2] * 0x100 + png[pos + 3]
    const name = String.fromCharCode(png[pos + 4], png[pos + 5], png[pos + 6], png[pos + 7])
    if (!/^[A-Za-z]{4}$/.test(name)) return { chunks, broken: `청크 이름이 이상함 (위치 ${pos}): ${JSON.stringify(name)}` }
    if (pos + 12 + len > png.length) return { chunks, broken: `청크 ${name} 이 파일 밖으로 나감 (위치 ${pos}, 길이 ${len})` }
    chunks.push({ name, length: len, data: png.slice(pos + 8, pos + 8 + len) })
    pos += 12 + len
    if (name === 'IEND') break
  }
  return { chunks }
}

// tEXt 청크의 키와 값(base64 를 풀지 않은 글자 그대로)
export function textChunks(png: Uint8Array): { key: string; value: string }[] {
  const out: { key: string; value: string }[] = []
  for (const c of listPngChunks(png).chunks) {
    if (c.name !== 'tEXt') continue
    const z = c.data.indexOf(0)
    out.push({ key: Buffer.from(c.data.slice(0, z)).toString('latin1'), value: Buffer.from(c.data.slice(z + 1)).toString('latin1') })
  }
  return out
}

// 글자 청크를 풀어낸 것: chara/ccv3 는 base64 → UTF-8 → JSON, chara-ext-asset_:N 은 base64 → 바이트
export function decodeTextChunks(png: Uint8Array): { key: string; json?: any; bytes?: Uint8Array; raw?: string }[] {
  return textChunks(png).map(({ key, value }) => {
    if (key === 'chara' || key === 'ccv3') {
      const text = Buffer.from(value, 'base64').toString('utf-8')
      try {
        return { key, json: JSON.parse(text) }
      } catch {
        return { key, raw: text }
      }
    }
    if (key.startsWith('chara-ext-asset_')) return { key, bytes: new Uint8Array(Buffer.from(value, 'base64')) }
    return { key, raw: value }
  })
}

// charx(zip) 풀기. charxJpeg 는 앞에 JPEG 가 붙어 있으므로 첫 'PK\3\4' 앞을 떼고 푼다.
export function unzipCharx(bytes: Uint8Array): { entries: Record<string, Uint8Array>; names: string[]; prefix: Uint8Array } {
  let start = 0
  if (!(bytes[0] === 0x50 && bytes[1] === 0x4b)) {
    for (let i = 0; i + 3 < bytes.length; i++) {
      if (bytes[i] === 0x50 && bytes[i + 1] === 0x4b && bytes[i + 2] === 3 && bytes[i + 3] === 4) {
        start = i
        break
      }
    }
  }
  // zip 은 fflate 가 zip 자기 시작을 기준으로 위치를 적으므로, JPEG 를 떼면 그대로 풀린다.
  const entries = fflate.unzipSync(bytes.slice(start))
  return { entries, names: Object.keys(entries), prefix: bytes.slice(0, start) }
}

// module.risum 를 형식 그대로 풀기: 머리 111,0 / 길이 / rpack 풀기 → JSON, 에셋 덩어리.
export async function unpackRisum(bytes: Uint8Array, decodeRPack: (b: Uint8Array) => Promise<Uint8Array>) {
  let pos = 0
  const b = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const magic = b.readUInt8(pos++)
  const version = b.readUInt8(pos++)
  const mainLen = b.readUInt32LE(pos)
  pos += 4
  const mainRaw = b.subarray(pos, pos + mainLen)
  pos += mainLen
  const main = JSON.parse(Buffer.from(await decodeRPack(new Uint8Array(mainRaw))).toString())
  const assets: { rawLength: number; data: Uint8Array }[] = []
  let end = -1
  while (pos < b.length) {
    const mark = b.readUInt8(pos++)
    if (mark === 0) {
      end = pos
      break
    }
    const len = b.readUInt32LE(pos)
    pos += 4
    const raw = b.subarray(pos, pos + len)
    pos += len
    assets.push({ rawLength: len, data: await decodeRPack(new Uint8Array(raw)) })
  }
  return { magic, version, mainLen, main, assets, trailingBytes: b.length - end }
}
