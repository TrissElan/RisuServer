import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import type { WebTokenizerName } from '../../ports/tokenizer'
import { createNodeTokenizerBackends, tokenizerFilesFromRoot } from './nodeTokenizerBackends'

const root = fileURLToPath(new URL('../../..', import.meta.url))
const backends = createNodeTokenizerBackends(tokenizerFilesFromRoot(root))
const T = 120000

// 기대값: 원본과 같은 라이브러리·같은 데이터로 명세 작성 때 직접 돌려 얻은 값. 원본 코드 경로와의 대조는 parity 가 한다.
describe('tiktoken (원본 tokenizer.ts:264-290)', () => {
    it('cl100k hello world', async () => {
        const t = await backends.loadTiktoken('cl100k_base')
        const r = t.encode('hello world')
        expect(r).toBeInstanceOf(Uint32Array)
        expect(Array.from(r)).toEqual([15339, 1917])
        expect(Array.from(t.encode(''))).toEqual([])
        t.free()
    }, T)

    it('cl100k 특수 토큰 모양의 글은 예외', async () => {
        const t = await backends.loadTiktoken('cl100k_base')
        expect(() => t.encode('<|endoftext|>')).toThrow('The text contains a special token that is not allowed: <|endoftext|>')
        expect(Array.from(t.encode('<|im_start|>'))).toEqual([27, 91, 318, 5011, 91, 29])
        t.free()
    }, T)

    it('o200k hello world 는 두 토큰', async () => {
        const t = await backends.loadTiktoken('o200k_base')
        expect(t.encode('hello world').length).toBe(2)
        t.free()
    }, T)
})

describe('웹 토크나이저 (원본 tokenizer.ts:317-387)', () => {
    const cases: [WebTokenizerName, string, number[]][] = [
        ['llama', 'hello world', [22172, 3186]],
        ['claude', 'hello world 안녕', [9381, 2253, 25949, 235, 172, 232, 248]],
        ['claude', '<EOT>', [0]],
        ['claude', '', []],
        ['llama3', 'hello world', [15339, 1917]],
        ['llama3', '<|begin_of_text|>x', [128000, 87]],
        ['gemma', 'hello world', [17534, 2134]],
        ['mistral', 'hello world', [6312, 28709, 1526]],
        ['novelai', 'hello world', [332, 20464, 1190]],
    ]
    for (const [name, text, expected] of cases) {
        it(`${name} ${JSON.stringify(text)}`, async () => {
            const t = await backends.loadWebTokenizer(name)
            const r = t.encode(text)
            expect(r).toBeInstanceOf(Int32Array)
            expect(Array.from(r)).toEqual(expected)
        }, T)
    }

    it('12개 이름 전부 불러와 a 를 encode', async () => {
        const names: WebTokenizerName[] = ['novellist', 'claude', 'novelai', 'llama', 'mistral', 'llama3', 'gemma', 'cohere', 'DeepSeek', 'DeepSeekV4', 'GLM4', 'GLM5']
        for (const n of names) {
            const t = await backends.loadWebTokenizer(n)
            expect(t.encode('a'), n).toBeInstanceOf(Int32Array)
        }
    }, T)
})

// 기대값: 원본이 쓰는 @huggingface/transformers 3.8.1 의 GemmaTokenizer(llama3.json)로 구한 값
describe('gemma (원본 tokenizer.ts:253-262)', () => {
    const cases: [string, number[]][] = [
        ['hello world', [15339, 1917]],
        ['hello world 안녕', [15339, 1917, 96270, 116024]],
        ['', []],
        ['<|begin_of_text|>x', [128000, 87]],
        ['<|eot_id|>', [128009]],
        [' \n\t', [720, 197]],
        // 짝 없는 서로게이트: 기대값은 원본 라이브러리로 구한 값
        ['\uD800', [5809]],
        ['a\uDC00b', [64, 5809, 65]],
        ['\u{10FFFF}', [176, 237, 123, 123]],
        ['\uDC00\uD800', [10178]],
        ['x\uD83D', [87, 5809]],
        ['\uD83D😀', [5809, 76460, 222]],
        [' \uD800 ', [30433, 220]],
        ['\uD800\uD800', [10178]],
        ['\uD800abc', [5809, 13997]],
        ['1\uD8002', [16, 5809, 17]],
        // 최신 유니코드 글자: 기대값은 원본 라이브러리로 구한 값
        ["\u{11F59}'s", [172, 239, 121, 247, 596]],
        [' \u{11F59}\u{11F59}', [220, 172, 239, 121, 247, 172, 239, 121, 247]],
        ["\u{1392B}'s", [172, 241, 97, 104, 596]],
        ['a\u{11F59} b', [64, 172, 239, 121, 247, 293]],
    ]
    for (const [text, expected] of cases) {
        it(`${JSON.stringify(text)}`, async () => {
            const t = await backends.loadGemmaTokenizer()
            expect(Array.from(t.encode(text))).toEqual(expected)
        }, T)
    }

    it('결과는 number[] (Array.isArray 참)', async () => {
        const t = await backends.loadGemmaTokenizer()
        expect(Array.isArray(t.encode('hello world'))).toBe(true)
    }, T)
})
