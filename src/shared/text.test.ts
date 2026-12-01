import { describe, expect, it } from 'vitest'
import {
    appendLastPath, asBuffer, base64url, BufferToText, capitalize, checkNullish,
    isLastCharPunctuation, jsonOutputTrimmer, trimUntilPunctuation,
} from './text'

describe('checkNullish', () => {
    it('undefined 와 null 만 true', () => {
        expect(checkNullish(undefined)).toBe(true)
        expect(checkNullish(null)).toBe(true)
        expect(checkNullish(0)).toBe(false)
        expect(checkNullish('')).toBe(false)
        expect(checkNullish(false)).toBe(false)
        expect(checkNullish(NaN)).toBe(false)
    })
})

describe('BufferToText', () => {
    it('UTF-8 을 읽는다', () => {
        expect(BufferToText(new Uint8Array([0xed, 0x95, 0x9c]))).toBe('한')
    })
    it('빈 입력은 빈 문자열', () => {
        expect(BufferToText(new Uint8Array(0))).toBe('')
    })
    it('깨진 바이트는 U+FFFD', () => {
        expect(BufferToText(new Uint8Array([0xff]))).toBe('\uFFFD')
    })
    it('맨 앞 BOM 은 벗겨진다', () => {
        expect(BufferToText(new Uint8Array([0xef, 0xbb, 0xbf, 0x61]))).toBe('a')
    })
})

describe('capitalize', () => {
    it('첫 글자만 대문자', () => {
        expect(capitalize('abc')).toBe('Abc')
        expect(capitalize('aBC')).toBe('ABC')
    })
    it('빈 문자열', () => {
        expect(capitalize('')).toBe('')
    })
    it('ß 는 SS 로 늘어난다', () => {
        expect(capitalize('ßa')).toBe('SSa')
    })
    it('대리 쌍의 앞 절반만 떼므로 이모지는 그대로', () => {
        expect(capitalize('\u{1F600}a')).toBe('\u{1F600}a')
    })
})

describe('isLastCharPunctuation', () => {
    it('빈 문자열과 공백뿐인 문자열은 true', () => {
        expect(isLastCharPunctuation('')).toBe(true)
        expect(isLastCharPunctuation('   ')).toBe(true)
    })
    it('글자로 끝나면 false, 문장부호로 끝나면 true', () => {
        expect(isLastCharPunctuation('abc')).toBe(false)
        expect(isLastCharPunctuation('abc.')).toBe(true)
        expect(isLastCharPunctuation('abc。')).toBe(true)
        expect(isLastCharPunctuation('abc…')).toBe(true)
        expect(isLastCharPunctuation('abc¿')).toBe(true)
        expect(isLastCharPunctuation("abc'")).toBe(true)
    })
    it('끝 공백은 먼저 잘리므로 글자로 끝나면 false', () => {
        expect(isLastCharPunctuation('a ')).toBe(false)
    })
    it('범위 경계: 0x02B0, 0x02FF, 0x0300, 0x036F, 0x0590, 0x05CF, 0x3001, 0x303F 는 true', () => {
        for (const cp of [0x02B0, 0x02FF, 0x0300, 0x036F, 0x0590, 0x05CF, 0x3001, 0x303F]) {
            expect(isLastCharPunctuation('a' + String.fromCharCode(cp))).toBe(true)
        }
    })
    it('0x3000(전각 공백)은 범위 안이지만 trim 에 먼저 잘려 글자 a 로 판정되어 false', () => {
        expect(isLastCharPunctuation('a　')).toBe(false)
    })
    it('범위 바로 밖: 0x02AF, 0x0370, 0x058F, 0x05D0, 0x3040 은 false', () => {
        for (const cp of [0x02AF, 0x0370, 0x058F, 0x05D0, 0x3040]) {
            expect(isLastCharPunctuation('a' + String.fromCharCode(cp))).toBe(false)
        }
    })
    it('이모지는 마지막 코드 단위(낮은 대리)로 판정해 false', () => {
        expect(isLastCharPunctuation('ab\u{1F600}')).toBe(false)
    })
})

describe('trimUntilPunctuation', () => {
    it('문장부호가 나올 때까지 뒤를 깎는다', () => {
        expect(trimUntilPunctuation('What?!x')).toBe('What?!')
    })
    it('공백도 문장부호 목록에 있지만 끝 공백은 판정 전에 잘려서, 공백만 만나면 계속 깎인다', () => {
        // 'Hi. there' → ... 'Hi. ' 에서 trim 하면 'Hi.' 라 멈춘다. 결과는 공백이 붙은 'Hi. '
        expect(trimUntilPunctuation('Hi. there')).toBe('Hi. ')
        // 'Hello world' 는 공백 앞 'Hello' 가 글자로 끝나서 끝까지 깎인다.
        expect(trimUntilPunctuation('Hello world')).toBe('')
    })
    it('이미 문장부호로 끝나면 그대로', () => {
        expect(trimUntilPunctuation('end.')).toBe('end.')
    })
    it('빈 문자열', () => {
        expect(trimUntilPunctuation('')).toBe('')
    })
    it('문장부호가 하나도 없으면 빈 문자열', () => {
        expect(trimUntilPunctuation('abc')).toBe('')
    })
})

describe('appendLastPath', () => {
    it('슬래시를 하나로 맞춰 잇는다', () => {
        expect(appendLastPath('https://github.com/kwaroran/Risuai', '/commits/main'))
            .toBe('https://github.com/kwaroran/Risuai/commits/main')
        expect(appendLastPath('https://github.com/kwaroran/Risuai/', '/commits/main'))
            .toBe('https://github.com/kwaroran/Risuai/commits/main')
        expect(appendLastPath('http://127.0.0.1:7997', 'embeddings')).toBe('http://127.0.0.1:7997/embeddings')
    })
    it('슬래시는 한 개씩만 벗긴다', () => {
        expect(appendLastPath('http://a//', '//b')).toBe('http://a///b')
    })
    it('둘 다 비어 있으면 슬래시 하나', () => {
        expect(appendLastPath('', '')).toBe('/')
    })
})

describe('jsonOutputTrimmer', () => {
    it('```json 울타리를 벗긴다', () => {
        expect(jsonOutputTrimmer('```json\n{"a":1}\n```')).toBe('{"a":1}')
    })
    it('Thoughts 블록은 줄바꿈을 넘어서도 지운다', () => {
        expect(jsonOutputTrimmer('<Thoughts>x\ny</Thoughts>\n```json\n{}\n```')).toBe('{}')
    })
    it('Thoughts 는 최소 일치로 각각 지운다', () => {
        expect(jsonOutputTrimmer('<Thoughts>a</Thoughts>b<Thoughts>c</Thoughts>d')).toBe('bd')
    })
    it('울타리가 한쪽뿐이면 그대로(앞뒤 공백만 정리)', () => {
        expect(jsonOutputTrimmer('  ```json\n{}  ')).toBe('```json\n{}')
        expect(jsonOutputTrimmer('```\n{}\n```')).toBe('```\n{}\n```')
    })
    it('```json``` 는 빈 문자열', () => {
        expect(jsonOutputTrimmer('```json```')).toBe('')
    })
    it('빈 입력', () => {
        expect(jsonOutputTrimmer('')).toBe('')
    })
})

describe('asBuffer', () => {
    it('받은 것을 그대로 돌려준다', () => {
        const u = new Uint8Array([1, 2])
        expect(asBuffer(u)).toBe(u)
        const ab = new ArrayBuffer(4)
        expect(asBuffer(ab)).toBe(ab)
        const b = Buffer.from([1])
        expect(asBuffer(b)).toBe(b)
    })
})

describe('base64url', () => {
    it('+ / = 를 - _ 와 빈칸으로 바꾼다', () => {
        // fb ff → '+/8=' → '-_8'
        expect(base64url(new Uint8Array([0xfb, 0xff]))).toBe('-_8')
    })
    it('패딩을 모두 뗀다', () => {
        expect(base64url(new Uint8Array([0]))).toBe('AA')
        expect(base64url(new Uint8Array([104, 105]))).toBe('aGk')
        expect(base64url(new Uint8Array([104, 105, 106]))).toBe('aGlq')
    })
    it('ArrayBuffer 도 받는다', () => {
        expect(base64url(new Uint8Array([104, 105]).buffer)).toBe('aGk')
    })
    it('빈 입력', () => {
        expect(base64url(new Uint8Array(0))).toBe('')
    })
})
