import { describe, expect, it } from 'vitest'
import { Buffer as NodeBuffer } from 'node:buffer'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { BrowserBuffer } from './browserBuffer'

// 원본: reference/src/ts/polyfill.ts:2,43 (브라우저에서 globalThis.Buffer 가 npm 'buffer' 6.0.3)
// 기대값은 npm 'buffer' 의 규칙(node_modules/buffer/index.js 의 utf8Slice, base64clean, utf8ToBytes)에서 손으로 구했다.

const fromBytes = (a: number[]) => BrowserBuffer.from(a)

describe('바이트 -> 문자열 (npm buffer 의 utf8Slice 규칙: 잘못된 묶음은 U+FFFD 하나와 1바이트 전진)', () => {
    const cases: [string, number[], string][] = [
        ['끊긴 3바이트 시작', [0xe0, 0xa0], '\uFFFD\uFFFD'],
        ['끊긴 4바이트 시작', [0xf0, 0x9f, 0x98], '\uFFFD\uFFFD\uFFFD'],
        ['앞에 정상 글자가 있는 끊긴 4바이트', [0x41, 0xf0, 0x9f, 0x98], 'A\uFFFD\uFFFD\uFFFD'],
        ['3바이트 시작 뒤 이어짐 하나와 ASCII', [0xe3, 0x81, 0x41], '\uFFFD\uFFFDA'],
        ['정상 글자 뒤에 끊긴 3바이트', [0xe3, 0x81, 0x82, 0xe3, 0x81], 'あ\uFFFD\uFFFD'],
        ['BOM 은 지우지 않는다', [0xef, 0xbb, 0xbf, 0x41], '﻿A'],
        ['대리 문자 영역 인코딩', [0xed, 0xa0, 0x80], '\uFFFD\uFFFD\uFFFD'],
    ]
    it.each(cases)('%s: toString("utf-8")', (_n, bytes, expected) => {
        expect(fromBytes(bytes).toString('utf-8')).toBe(expected)
    })
    it.each(cases)('%s: toString()', (_n, bytes, expected) => {
        expect(fromBytes(bytes).toString()).toBe(expected)
    })
})

describe('base64 -> 바이트 (npm buffer 의 base64clean 규칙)', () => {
    const cases: [string, string, number[]][] = [
        ['허용 밖 글자는 지우고 읽는다', 'QUJDŁREVG', [65, 66, 67, 68, 69, 70]],
        ['허용 밖 글자가 둘째 자리', 'QŁUJD', [65, 66, 67]],
        ['허용 밖 글자 둘', 'QUJDŁŁREVG', [65, 66, 67, 68, 69, 70]],
        ['허용 밖 글자와 = 가 섞임', 'l5qTk5AŁ=', [0x97, 0x9a, 0x93, 0x93, 0x90]],
        ['한 글자는 빈 값', 'A', []],
        ['= 앞까지만 쓴다', 'QQ==QQ==', [65]],
    ]
    it.each(cases)('%s', (_n, s, expected) => {
        expect(Array.from(BrowserBuffer.from(s, 'base64'))).toEqual(expected)
    })
})

describe('문자열 -> 바이트 (npm buffer 의 utf8ToBytes 규칙)', () => {
    it('앞 대리 문자 둘이면 앞의 것이 EF BF BD 가 되고 뒤의 것은 끝에서 버려진다', () => {
        expect(Array.from(BrowserBuffer.from('\ud800\ud800'))).toEqual([0xef, 0xbf, 0xbd])
    })
    it('앞 대리 문자 뒤에 짝이 맞는 쌍이 오면 쌍은 4바이트가 된다', () => {
        expect(Array.from(BrowserBuffer.from('\ud800𐀀'))).toEqual([0xef, 0xbf, 0xbd, 0xf0, 0x90, 0x80, 0x80])
    })
    it('뒤 대리 문자 뒤에 앞 대리 문자가 오면 둘 다 EF BF BD', () => {
        expect(Array.from(BrowserBuffer.from('\udc00\ud800'))).toEqual([0xef, 0xbf, 0xbd, 0xef, 0xbf, 0xbd])
    })
})

describe('오류 문구', () => {
    it('끝을 넘는 읽기', () => {
        expect(() => BrowserBuffer.from([1, 2]).readUInt32LE(0)).toThrow(RangeError)
        expect(() => BrowserBuffer.from([1, 2]).readUInt32LE(0)).toThrow('Trying to access beyond buffer length')
        expect(() => BrowserBuffer.from([1]).readUInt8(1)).toThrow(RangeError)
        expect(() => BrowserBuffer.from([1]).readUInt8(1)).toThrow('Trying to access beyond buffer length')
    })
    it('범위 밖 쓰기', () => {
        expect(() => BrowserBuffer.alloc(1).writeUInt8(256, 0)).toThrow(RangeError)
        expect(() => BrowserBuffer.alloc(1).writeUInt8(256, 0)).toThrow('"value" argument is out of bounds')
        expect(() => BrowserBuffer.alloc(4).writeUInt32LE(2 ** 32, 0)).toThrow(RangeError)
        expect(() => BrowserBuffer.alloc(4).writeUInt32LE(2 ** 32, 0)).toThrow('"value" argument is out of bounds')
    })
})

describe('Node Buffer 와 구별된다', () => {
    it('Node 전용 메서드가 없다', () => {
        expect('utf8Write' in BrowserBuffer.prototype).toBe(false)
        expect('utf8Write' in NodeBuffer.prototype).toBe(true)
    })
    it('isBuffer 는 서로의 것을 알아보지 못한다', () => {
        expect(BrowserBuffer.isBuffer(NodeBuffer.from([1]))).toBe(false)
        expect(BrowserBuffer.isBuffer(BrowserBuffer.from([1]))).toBe(true)
    })
    it('풀을 쓰지 않아 byteOffset 이 0', () => {
        expect(BrowserBuffer.from('abc').byteOffset).toBe(0)
    })
})

// ---- 한 곳에서만 가져오는지 ----
function listTs(dir: string): string[] {
    const out: string[] = []
    for (const name of readdirSync(dir)) {
        const p = join(dir, name)
        if (statSync(p).isDirectory()) out.push(...listTs(p))
        else if (p.endsWith('.ts')) out.push(p)
    }
    return out
}
const SRC = join(__dirname, '..')
const rel = (p: string) => relative(SRC, p).split(sep).join('/')

describe('npm buffer 는 src/shared/browserBuffer.ts 한 곳에서만 가져온다', () => {
    it('buffer 를 가져오는 파일은 하나뿐', () => {
        const re = /from\s+['"]buffer(\/|\/index\.js)?['"]|require\(\s*['"]buffer[^'"]*['"]\s*\)/
        const hits = listTs(SRC).filter((p) => re.test(readFileSync(p, 'utf8'))).map(rel)
        expect(hits).toEqual(['shared/browserBuffer.ts'])
    })

    it('전역 Buffer 를 값으로 쓰는 자리는 허용 목록 안에만 있다', () => {
        // 허용: adapters(Node 구현), formats/save(이 프로젝트의 저장 형식, msgpackr 가 Node Buffer 를 받음), shared/rpack.ts(원본이 Buffer 를 쓰지 않는 자리).
        // shared/image/** 는 다른 작업자의 파일이라 검사하지 않는다.
        const re = /(?<![\w.])Buffer\s*\.(from|alloc|concat|isBuffer)\b/
        const allowed = (r: string) => r.startsWith('adapters/') || r.startsWith('formats/save/') || r === 'shared/rpack.ts' || r.startsWith('shared/image/')
        const hits = listTs(SRC)
            .filter((p) => !p.endsWith('.test.ts'))
            .map(rel)
            .filter((r) => !allowed(r))
            .filter((r) => {
                const code = readFileSync(join(SRC, r), 'utf8').split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n')
                return re.test(code)
            })
        expect(hits).toEqual([])
    })
})
