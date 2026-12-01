// 'buffer' 패키지(브라우저용)와 Node Buffer 를 같은 입력으로 돌려 결과를 비교하기 위한 연산 모음.
// 원본 근거 위치는 각 연산 옆에 적었다. 구현(B)은 인자로 받는다.
/* eslint-disable @typescript-eslint/no-explicit-any */

export type BufImpl = any

export type Outcome =
  | { ok: true; value: unknown }
  | { ok: false; name: string; message: string }

/** 던짐 여부와 오류 name·message 까지 담아 돌려준다. 바이트 열은 Array.from 으로 바꾼다. */
export function run(fn: () => unknown): Outcome {
  try {
    const v = fn()
    if (v instanceof Uint8Array) return { ok: true, value: Array.from(v) }
    return { ok: true, value: v }
  } catch (e: any) {
    return { ok: false, name: String(e?.name), message: String(e?.message) }
  }
}

export const ops = {
  // 1. 문자열 -> 바이트. 원본: pngChunk.ts:54,278; characterCards.ts:1379,1390,1517-1535,1561,1564; modules.ts:87; database.svelte.ts:2349; globalApi.svelte.ts:71
  encodeDefault: (B: BufImpl, s: string) => run(() => B.from(s)),
  encodeUtf8: (B: BufImpl, s: string) => run(() => B.from(s, 'utf-8')),
  // 2. 바이트 -> 문자열. 원본: characterCards.ts:72,342,351,368,381,388; modules.ts:160,299; database.svelte.ts:2408; util.ts:434
  decodeUtf8: (B: BufImpl, bytes: Uint8Array) => run(() => B.from(bytes).toString('utf-8')),
  decodeDefault: (B: BufImpl, bytes: Uint8Array) => run(() => B.from(bytes).toString()),
  // 3. base64 -> 바이트. 원본: characterCards.ts:253,336,342,381,388,494,512,819,846,869,930
  b64decode: (B: BufImpl, s: string) => run(() => B.from(s, 'base64')),
  // 3-2. base64 -> 바이트 -> 문자열(원본 characterCards.ts:342,381,388 의 JSON 읽기 앞부분)
  b64decodeToUtf8: (B: BufImpl, s: string) => run(() => B.from(s, 'base64').toString('utf-8')),
  // 4. 바이트 -> base64. 원본: characterCards.ts:1338,1355,1372,1390,1416,1421,1564,1764
  b64encode: (B: BufImpl, bytes: Uint8Array) => run(() => B.from(bytes).toString('base64')),
  // 5. Uint8Array 보기 복사. 원본: characterCards.ts:72,159,351,368; modules.ts:108,268,289; database.svelte.ts:2404
  // 오프셋이 있는 보기에서 보기 범위만 복사하는지, 복사한 뒤 원본을 바꿔도 결과가 그대로인지 본다.
  copyView: (B: BufImpl, whole: Uint8Array, start: number, end: number) =>
    run(() => {
      // 입력을 복사해 두고 그 사본의 보기를 쓴다(두 구현이 같은 입력을 받도록, 아래에서 원본을 바꾸므로).
      const view = new Uint8Array(whole).subarray(start, end)
      const copied = B.from(view)
      const before = Array.from(copied)
      for (let i = 0; i < view.length; i++) view[i] = (view[i] + 1) & 0xff
      const after = Array.from(copied)
      return { before, after }
    }),
  // 5-2. ArrayBuffer 복사(원본 characterCards.ts:1764 의 writer.buf.buffer 등). 복사인지 공유인지는 B.from(ab) 후 원본을 바꿔 본다.
  copyArrayBuffer: (B: BufImpl, whole: Uint8Array) =>
    run(() => {
      const ab = whole.buffer.slice(whole.byteOffset, whole.byteOffset + whole.byteLength)
      const copied = B.from(ab)
      const before = Array.from(copied)
      new Uint8Array(ab).fill(7)
      return { before, after: Array.from(copied) }
    }),
  // 6. Buffer.concat 에 Uint8Array 와 Buffer 섞기. 원본: pngChunk.ts:69,242,293,320; globalApi.svelte.ts:2073
  concatMixed: (B: BufImpl, parts: Uint8Array[], asBuf: boolean[]) =>
    run(() => B.concat(parts.map((p, i) => (asBuf[i] ? B.from(p) : new Uint8Array(p))))),
  // 7. alloc + 쓰기. 원본: modules.ts:69-77
  writeU32: (B: BufImpl, v: number) =>
    run(() => {
      const b = B.alloc(4)
      b.writeUInt32LE(v, 0)
      return b
    }),
  writeU8: (B: BufImpl, v: number) =>
    run(() => {
      const b = B.alloc(1)
      b.writeUInt8(v, 0)
      return b
    }),
  // 8. 읽기와 subarray. 원본: modules.ts:128-142
  readU32: (B: BufImpl, bytes: Uint8Array, pos: number) => run(() => B.from(bytes).readUInt32LE(pos)),
  readU8: (B: BufImpl, bytes: Uint8Array, pos: number) => run(() => B.from(bytes).readUInt8(pos)),
  sub: (B: BufImpl, bytes: Uint8Array, a: number, b: number) => run(() => B.from(bytes).subarray(a, b)),
}
