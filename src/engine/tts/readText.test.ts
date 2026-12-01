import { describe, expect, it } from 'vitest'
import { prepareReadText } from './readText'

// 기대값은 reference/src/ts/process/tts.ts:95-105 를 읽고 구한 것이다.
describe('prepareReadText', () => {
    it("'*' 를 모두 지운다", () => {
        expect(prepareReadText('*a**b***c', false)).toBe('abc')
    })

    it('따옴표 설정이 꺼져 있으면 따옴표를 그대로 둔다', () => {
        expect(prepareReadText('say "hi"', undefined)).toBe('say "hi"')
    })

    it('"..." 와 「...」 의 안쪽만 이어 붙인다(여는 따옴표와 닫는 따옴표는 서로 섞어도 된다)', () => {
        expect(prepareReadText('a "b" c 「d」 e "f」', true)).toBe('bdf')
    })

    it('빈 따옴표는 빈 글이 되고, 따옴표가 없으면 빈 글이다', () => {
        expect(prepareReadText('a "" b', true)).toBe('')
        expect(prepareReadText('nothing', true)).toBe('')
    })

    it('따옴표 사이에 줄바꿈이 있으면 그 쌍은 맞지 않고, 다음 따옴표부터 짝을 새로 찾는다', () => {
        expect(prepareReadText('"a\nb" "c"', true)).toBe(' ')
    })

    it("'*' 를 지운 뒤에 따옴표를 찾는다", () => {
        expect(prepareReadText('"*a*"', true)).toBe('a')
    })
})
