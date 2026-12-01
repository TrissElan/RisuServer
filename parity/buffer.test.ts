// 이 프로젝트가 쓰는 BrowserBuffer(src/shared/browserBuffer.ts)와 원본이 브라우저에서 쓰는 Buffer 가 같은 결과를 내는지 확인한다.
// 원본: reference/src/ts/polyfill.ts:2,43 (globalThis.Buffer 를 npm 'buffer' 로 바꿈). parity/setup.ts 가 그 대입을 가로채 globalThis.__parityBrowserBuffer 에 보관한다.
// A = 이 프로젝트의 BrowserBuffer, O = 원본 polyfill 이 넣으려던 Buffer. 'Node Buffer 와 다르다' 묶음은 누가 BrowserBuffer 를 Node Buffer 로 되돌리면 실패한다.
import { describe, expect, it } from 'vitest'
import fc from 'fast-check'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { Buffer as NodeBuffer } from 'node:buffer'
import { ops, type BufImpl } from './helpers/bufferOps'
import { BrowserBuffer } from '../src/shared/browserBuffer'

const A: BufImpl = BrowserBuffer
const O: BufImpl = (globalThis as any).__parityBrowserBuffer
const NB: BufImpl = NodeBuffer

const RUNS = 500

// 두 구현에 같은 연산을 해 같은지 본다. 다르면 fast-check 가 가장 작은 반례를 보여 준다.
function cmp<A extends unknown[]>(
  op: (B: BufImpl, ...a: A) => unknown,
  arbs: { [K in keyof A]: fc.Arbitrary<A[K]> },
  numRuns = RUNS,
) {
  fc.assert(
    fc.property(...(arbs as [fc.Arbitrary<unknown>]), (...args: unknown[]) => {
      const a = (op as any)(A, ...args)
      const o = (op as any)(O, ...args)
      expect(a).toEqual(o)
    }),
    { numRuns },
  )
}

// ---- 생성기 ----
const bytes = fc.uint8Array({ maxLength: 3000 })
const anyString = fc.oneof(fc.string({ unit: 'binary', maxLength: 300 }), fc.string({ unit: 'grapheme', maxLength: 100 }))
// 짝이 맞지 않는 대리 문자를 일부러 만든다.
const hi = fc.integer({ min: 0xd800, max: 0xdbff }).map((c) => String.fromCharCode(c))
const lo = fc.integer({ min: 0xdc00, max: 0xdfff }).map((c) => String.fromCharCode(c))
const normal = fc.string({ unit: 'binary', maxLength: 20 })
const surrogateString = fc
  .array(
    fc.oneof(
      hi,
      lo,
      fc.tuple(lo, hi).map(([l, h]) => l + h),
      fc.tuple(hi, normal).map(([h, n]) => h + n),
      fc.tuple(normal, hi).map(([n, h]) => n + h),
      fc.tuple(hi, lo).map(([h, l]) => h + l),
      normal,
    ),
    { maxLength: 20 },
  )
  .map((a) => a.join(''))

const badUtf8Fixed: number[][] = [
  [0x80], [0xbf], [0x41, 0x80, 0x42], [0xc0, 0x80], [0xc1, 0xbf], [0xe0, 0x80, 0x80], [0xe0, 0x9f, 0xbf],
  [0xf0, 0x80, 0x80, 0x80], [0xf0, 0x8f, 0xbf, 0xbf], [0xed, 0xa0, 0x80], [0xed, 0xbf, 0xbf],
  [0xed, 0xa0, 0x80, 0xed, 0xb0, 0x80], [0xf4, 0x90, 0x80, 0x80], [0xf5, 0x80, 0x80, 0x80],
  [0xf8], [0xfb], [0xfc], [0xfd], [0xfe], [0xff], [0xe3, 0x81], [0xf0, 0x9f, 0x98], [0xf0, 0x9f], [0xf0],
  [0xef, 0xbb, 0xbf], [0xef, 0xbb, 0xbf, 0x41], [0x41, 0xef, 0xbb, 0xbf, 0x42],
  [0xe3, 0x81, 0x82, 0xe3, 0x81], [0xf0, 0x9f, 0x98, 0x80, 0xf0, 0x9f, 0x98], [0xe3, 0x41, 0x42],
  [0xf0, 0x9f, 0x41], [0xc2], [0xc2, 0x41], [0xe2, 0x82], [0xe2, 0x82, 0x41], [0xef, 0xbf, 0xbd],
]
const badUtf8Gen = fc
  .array(
    fc.oneof(
      fc.constantFrom(...badUtf8Fixed),
      fc.uint8Array({ maxLength: 6 }).map((u) => Array.from(u)),
      fc.string({ unit: 'binary', maxLength: 8 }).map((s) => Array.from(NodeBuffer.from(s))),
    ),
    { maxLength: 12 },
  )
  .map((a) => new Uint8Array(a.flat()))

const b64chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
const ws = fc.constantFrom(' ', '\t', '\n', '\r\n', '\r')
const junk = fc.constantFrom('!', '*', '@', '%', '.', 'é', '한', '\u0141', '\u0100', '\uffff', '\u{1F600}', '\u0000', '\u00ff', ',', '#')
// 정상 base64 에 변형을 가한다.
const b64Kinds = [
      'plain', 'nopad', 'trunc1', 'trunc2', 'trunc3', 'ws', 'wrap76', 'urlsafe', 'mixed', 'junk', 'midEq', 'afterEq', 'onlyEq', 'extraEq', 'wsEnd', 'wsBeforeEq',
]
const b64Of = (kindArb: fc.Arbitrary<string>): fc.Arbitrary<string> => fc
  .tuple(
    fc.uint8Array({ maxLength: 200 }),
    kindArb,
    fc.nat(400),
    ws,
    junk,
  )
  .map(([u, kind, at, w, j]) => {
    const s = NodeBuffer.from(u).toString('base64')
    const ins = (str: string, x: string) => str.slice(0, at % (str.length + 1)) + x + str.slice(at % (str.length + 1))
    switch (kind) {
      case 'nopad': return s.replace(/=+$/, '')
      case 'trunc1': return s.replace(/=+$/, '') + 'A'.repeat(1) // 길이 % 4 == 1 이 되도록 한 글자 덧붙임(경우에 따라 다름)
      case 'trunc2': return s.slice(0, Math.max(0, s.length - 2))
      case 'trunc3': return s.slice(0, Math.max(0, s.length - 3))
      case 'ws': return ins(s, w)
      case 'wrap76': return (s.match(/.{1,76}/g) ?? []).join(w === ' ' ? '\n' : w)
      case 'urlsafe': return s.replace(/\+/g, '-').replace(/\//g, '_')
      case 'mixed': return s.replace(/\+/g, (_m, off) => (off % 2 ? '-' : '+')).replace(/\//g, (_m, off) => (off % 2 ? '_' : '/'))
      case 'junk': return ins(s, j)
      case 'midEq': return ins(s, '=')
      case 'afterEq': return s.replace(/=*$/, '') + '=' + b64chars.slice(0, 1 + (at % 8))
      case 'onlyEq': return '===='.slice(0, 1 + (at % 4))
      case 'extraEq': return s + '='.repeat(1 + (at % 3))
      case 'wsEnd': return s + w
      case 'wsBeforeEq': return s.replace(/=/, w + '=')
      default: return s
    }
  })
const b64Variant = b64Of(fc.constantFrom(...b64Kinds))
const b64Fixed = ['', '=', '==', '===', '====', 'A', 'AA', 'AAA', 'AAAA', 'AAAAA', 'QQ', 'QQ=', 'QQ==', 'QQ==QQ==', 'Q Q = =', 'QUJD\nREVG', 'QUJD\r\nREVG\r\n', '-_-_', '+/+/', '+_-/', 'é', '한글', 'QUJD\u0141', 'QUJD!', 'QU.JD', 'Q=UJD', 'QUJD=', '  QUJD  ']
const b64Any = fc.oneof(b64Variant, fc.constantFrom(...b64Fixed), fc.string({ unit: 'binary', maxLength: 60 }), fc.string({ unit: fc.constantFrom(...b64chars.split(''), '-', '_', '=', ' ', '\n'), maxLength: 80 }))

describe('같은 구현인지', () => {
  it('BrowserBuffer 는 원본 polyfill 이 쓰는 Buffer 와 같은 객체이고 npm buffer 6.0.3 이다', () => {
    expect(O).toBeDefined()
    expect(BrowserBuffer).toBe(O)
    expect(String(A.from)).toBe(String(O.from))
    const pkg = JSON.parse(readFileSync(join(process.cwd(), 'node_modules', 'buffer', 'package.json'), 'utf8'))
    expect(pkg.version).toBe('6.0.3')
    expect(String(A.from).includes('[native code]')).toBe(false)
  })
})

describe('Node Buffer 와 다르다 (대표 입력)', () => {
  const diff = (name: string, f: (B: BufImpl) => unknown) => {
    it(name, () => {
      expect(f(A)).not.toEqual(f(NB))
      expect(f(A)).toEqual(f(O))
    })
  }
  diff('[E0 A0] 를 문자열로', (B) => ops.decodeUtf8(B, new Uint8Array([0xe0, 0xa0])))
  diff('[F0 9F 98] 를 문자열로', (B) => ops.decodeUtf8(B, new Uint8Array([0xf0, 0x9f, 0x98])))
  diff('[E3 81 41] 를 문자열로', (B) => ops.decodeUtf8(B, new Uint8Array([0xe3, 0x81, 0x41])))
  diff("base64 'QUJD\u0141REVG'", (B) => ops.b64decode(B, 'QUJD' + String.fromCharCode(0x141) + 'REVG'))
  diff("base64 'Q\u0141UJD'", (B) => ops.b64decode(B, 'Q' + String.fromCharCode(0x141) + 'UJD'))
  diff('짝 없는 앞 대리 문자 둘을 바이트로', (B) => ops.encodeDefault(B, '\ud800\ud800'))
  diff('끝을 넘는 readUInt32LE', (B) => ops.readU32(B, new Uint8Array([1, 2]), 0))
  diff('범위 밖 writeUInt8(256)', (B) => ops.writeU8(B, 256))
})

describe('1. 문자열 -> 바이트(utf-8)', () => {
  it('임의 문자열', () => { cmp(ops.encodeDefault, [anyString]); cmp(ops.encodeUtf8, [anyString]) })
  it('짝이 맞지 않는 대리 문자', () => { cmp(ops.encodeDefault, [surrogateString]); cmp(ops.encodeUtf8, [surrogateString]) })
  it('고정 목록(lone 대리 문자 등)', () => {
    for (const s of ['\ud800', '\udc00', 'a\ud800', '\ud800a', '\udc00\ud800', '\ud83d\ude00', '', '\u0000', '\ufeff']) {
      expect(ops.encodeDefault(A, s)).toEqual(ops.encodeDefault(O, s))
    }
  })
})

describe('2. 바이트 -> 문자열(utf-8)', () => {
  it('임의 바이트', () => { cmp(ops.decodeUtf8, [bytes]); cmp(ops.decodeDefault, [bytes]) })
  it('잘못된 UTF-8 생성기', () => { cmp(ops.decodeUtf8, [badUtf8Gen]); cmp(ops.decodeDefault, [badUtf8Gen]) })
  it.each(badUtf8Fixed.map((a, i) => [i, a] as const))('잘못된 UTF-8 고정 목록 %i', (_i, a) => {
    const u = new Uint8Array(a)
    expect(ops.decodeUtf8(A, u)).toEqual(ops.decodeUtf8(O, u))
  })
  it('정상 문자열의 왕복', () => {
    cmp((B: BufImpl, s: string) => ops.decodeUtf8(B, new Uint8Array(NodeBuffer.from(s))), [anyString])
  })
})

describe('3. base64 -> 바이트', () => {
  it('정상 base64', () => { cmp((B: BufImpl, u: Uint8Array) => ops.b64decode(B, NodeBuffer.from(u).toString('base64')), [bytes]) })
  it('변형된 base64(전체)', () => { cmp(ops.b64decode, [b64Any], 1500) })
  it.each(b64Kinds)('변형 종류 %s', (k) => { cmp(ops.b64decode, [b64Of(fc.constant(k))], 300) })
  it('변형된 base64 -> 문자열', () => { cmp(ops.b64decodeToUtf8, [b64Any], 1000) })
  // 허용되지 않는 글자를 정상 base64 사이에 끼운다(글자 하나씩).
  const junkChars = ['!', '*', '@', '%', '.', ',', '#', ' ', 'é', 'ÿ', 'Ā', 'Ł', '￿', '한', '😀']
  it.each(junkChars.map((c) => [JSON.stringify(c), c] as const))('글자 %s 끼움', (_n, c) => {
    cmp(
      (B: BufImpl, u: Uint8Array, at: number) => {
        const s = NodeBuffer.from(u).toString('base64')
        const k = at % (s.length + 1)
        return ops.b64decode(B, s.slice(0, k) + c + s.slice(k))
      },
      [fc.uint8Array({ maxLength: 60 }), fc.nat(100)],
      300,
    )
  })
  it.each(b64Fixed.map((s, i) => [i, s] as const))('고정 목록 %i', (_i, s) => {
    expect(ops.b64decode(A, s)).toEqual(ops.b64decode(O, s))
  })
})

describe('4. 바이트 -> base64', () => {
  it('임의 바이트', () => { cmp(ops.b64encode, [bytes]) })
})

describe('5. Uint8Array / ArrayBuffer 복사', () => {
  it('오프셋이 있는 보기', () => {
    cmp(ops.copyView, [fc.uint8Array({ minLength: 1, maxLength: 300 }), fc.nat(300), fc.nat(300)])
  })
  it('ArrayBuffer', () => { cmp(ops.copyArrayBuffer, [bytes]) })
  it('Node 의 풀(pool)에서 나온 작은 Buffer 를 다시 Buffer.from 에 넘김', () => {
    cmp((B: BufImpl, u: Uint8Array) => ops.copyView(B, NodeBuffer.from(u), 0, u.length), [fc.uint8Array({ maxLength: 50 })])
  })
})

describe('6. concat 섞기', () => {
  it('Uint8Array 와 Buffer 섞임', () => {
    cmp(ops.concatMixed, [fc.array(fc.uint8Array({ maxLength: 40 }), { maxLength: 6 }), fc.array(fc.boolean(), { minLength: 6, maxLength: 6 })])
  })
})

describe('7. alloc + 쓰기', () => {
  const nums = fc.oneof(fc.integer({ min: -300, max: 600 }), fc.constantFrom(-1, 0, 255, 256, 2 ** 32 - 1, 2 ** 32, 2 ** 32 + 1, -(2 ** 31), 2 ** 53, 1.5, NaN, Infinity, -Infinity), fc.integer({ min: -(2 ** 33), max: 2 ** 33 }))
  const inRange32 = fc.integer({ min: 0, max: 2 ** 32 - 1 })
  it('writeUInt32LE(범위 안)', () => { cmp(ops.writeU32, [inRange32], 1000) })
  it('writeUInt8(범위 안)', () => { cmp(ops.writeU8, [fc.integer({ min: 0, max: 255 })], 1000) })
  it('writeUInt32LE(범위 밖 포함)', () => { cmp(ops.writeU32, [nums], 1000) })
  it('writeUInt8(범위 밖 포함)', () => { cmp(ops.writeU8, [nums], 1000) })
})

describe('8. 읽기와 subarray(끝을 넘는 경우)', () => {
  const pos = fc.oneof(fc.integer({ min: -3, max: 40 }), fc.constantFrom(NaN, 1.5, 2 ** 32, Infinity))
  const small = fc.uint8Array({ maxLength: 12 })
  const ipos = fc.integer({ min: -3, max: 40 })
  it('readUInt32LE(정수 위치)', () => { cmp(ops.readU32, [small, ipos], 1000) })
  it('readUInt8(정수 위치)', () => { cmp(ops.readU8, [small, ipos], 1000) })
  it('subarray(정수 위치)', () => { cmp(ops.sub, [small, ipos, ipos], 1000) })
  it('readUInt32LE(NaN 등 이상한 위치 포함)', () => { cmp(ops.readU32, [small, pos], 1000) })
  it('readUInt8(NaN 등 이상한 위치 포함)', () => { cmp(ops.readU8, [small, pos], 1000) })
  it('subarray(NaN 등 이상한 위치 포함)', () => { cmp(ops.sub, [small, pos, pos], 1000) })
})

// 큰 입력은 fast-check 의 줄이기(shrink)가 호출 스택을 넘기므로 표본을 뽑아 직접 비교한다.
function big<T>(name: string, op: (B: BufImpl, a: T) => unknown, arb: fc.Arbitrary<T>, n: number) {
  it(name, () => {
    for (const a of fc.sample(arb, n)) {
      const x = op(A, a) as any
      const y = op(O, a) as any
      const xs = x.ok ? x.value : x
      const ys = y.ok ? y.value : y
      // 큰 값을 통째로 출력하지 않도록 첫 다른 위치만 알린다.
      const len = Math.max(xs.length ?? 0, ys.length ?? 0)
      let at = -1
      for (let i = 0; i < len; i++) if (xs[i] !== ys[i]) { at = i; break }
      expect({ same: at < 0, firstDiff: at, projectLength: xs.length, originalLength: ys.length }).toEqual({ same: true, firstDiff: -1, projectLength: ys.length, originalLength: ys.length })
    }
  })
}
describe('큰 입력', () => {
  const mb = fc.uint8Array({ minLength: 3_000_000, maxLength: 3_500_000 })
  big('수 MB base64 인코딩', ops.b64encode, mb, 1)
  big('수 MB base64 디코딩', (B: BufImpl, u: Uint8Array) => ops.b64decode(B, NodeBuffer.from(u).toString('base64')), mb, 1)
  big('수 MB 임의 바이트 utf-8 디코딩', ops.decodeUtf8, mb, 1)
  big('수 MB 정상 utf-8 디코딩', (B: BufImpl, s: string) => ops.decodeUtf8(B, new Uint8Array(NodeBuffer.from(s))), fc.string({ unit: 'binary', minLength: 1_000_000, maxLength: 1_200_000 }), 1)
  big('수 MB 문자열 utf-8 인코딩', ops.encodeUtf8, fc.string({ unit: 'binary', minLength: 1_000_000, maxLength: 1_200_000 }), 1)
})
