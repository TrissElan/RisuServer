import { describe, expect, it } from 'vitest'
import { pickHashRand, sfc32, uuidtoNumber } from './random'

const TWO32 = 4294967296

describe('sfc32', () => {
    it('0,0,0,0 에서 나오는 앞 네 값 (손으로 계산)', () => {
        // 호출1: t=0.                              상태 d=1, a=0, b=0, c=0
        // 호출2: t=(0+0)+1=1.                      상태 d=2, c=0+1=1
        // 호출3: t=(0+0)+2=2.                      b=1+(1<<3)=9, c=(1<<21|0)+2=2097154, d=3
        // 호출4: t=(0+9)+3=12.
        const f = sfc32(0, 0, 0, 0)
        expect(f()).toBe(0 / TWO32)
        expect(f()).toBe(1 / TWO32)
        expect(f()).toBe(2 / TWO32)
        expect(f()).toBe(12 / TWO32)
    })

    it('음수 시드는 32비트 부호 없는 값으로 나온다', () => {
        // a=-1: t=-1, t>>>0 = 4294967295
        expect(sfc32(-1, 0, 0, 0)()).toBe(4294967295 / TWO32)
    })

    it('2^32 를 넘는 시드는 |0 으로 잘린다', () => {
        expect(sfc32(TWO32 + 5, 0, 0, 0)()).toBe(5 / TWO32)
    })

    it('NaN 과 소수 시드는 |0 으로 0 이 된다', () => {
        expect(sfc32(NaN, 0.9, 0, 0)()).toBe(0)
    })

    it('시드가 같으면 같은 열이 나오고 서로 독립이다', () => {
        const a = sfc32(1, 2, 3, 4)
        const b = sfc32(1, 2, 3, 4)
        a()
        expect(b()).toBe(sfc32(1, 2, 3, 4)())
    })

    it('결과는 [0, 1) 이다', () => {
        const f = sfc32(123456789, -987654321, 5, 77)
        for (let i = 0; i < 1000; i++) {
            const v = f()
            expect(v).toBeGreaterThanOrEqual(0)
            expect(v).toBeLessThan(1)
        }
    })
})

describe('uuidtoNumber', () => {
    it('빈 문자열은 0', () => {
        expect(uuidtoNumber('')).toBe(0)
    })

    it('글자 코드의 합', () => {
        expect(uuidtoNumber('ab')).toBe(97 + 98)
    })

    it('대리 쌍은 코드 단위 둘로 센다', () => {
        // U+1F600 = D83D DE00 = 55357 + 56832
        expect(uuidtoNumber('\u{1F600}')).toBe(112189)
    })
})

describe('pickHashRand', () => {
    it('빈 단어, cid 0: 시드 네 개가 모두 5515', () => {
        // t = (5515+5515)+5515 = 16545
        expect(pickHashRand(0, '')).toBe(16545 / TWO32)
    })

    it('빈 단어, cid 1: 두 번째 값', () => {
        // 1회 뒤 상태: a=5515^(5515>>>9)=5515^10=5505, b=5515*9=49635, d=5516
        // t = (5505+49635)+5516 = 60656
        expect(pickHashRand(1, '')).toBe(60656 / TWO32)
    })

    it('cid 는 1000 으로 나눈 나머지만 쓴다', () => {
        expect(pickHashRand(1000, '')).toBe(pickHashRand(0, ''))
        expect(pickHashRand(1001, '')).toBe(pickHashRand(1, ''))
    })

    it('음수 cid 는 나머지가 음수라 건너뛰기가 없다', () => {
        // -1 % 1000 = -1, 반복문이 돌지 않는다.
        expect(pickHashRand(-1, '')).toBe(pickHashRand(0, ''))
    })

    it("단어 'a', cid 0 (해시 누적과 32비트 넘침을 따라 계산)", () => {
        // hashAddress: 5515 → 5515*33+97=182092 → 6009133 → 198301486
        // 네 번째: (198301486<<5)는 int32 로 2050680256, +198301486+97 = 2248981839
        // sfc32(182092, 6009133, 198301486, 2248981839) 첫 호출:
        // d|0 = -2045985457, t = (182092+6009133) + d = -2039794232, t>>>0 = 2255173064
        expect(pickHashRand(0, 'a')).toBe(2255173064 / TWO32)
    })
})
