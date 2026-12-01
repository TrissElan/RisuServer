import lodash from 'lodash'
import { afterEach, describe, expect, test, vi } from 'vitest'
import type { character } from '../../domain/character'
import type { RandomSource } from '../../ports/random'
import { groupOrder, type GroupOrder, type GroupOrderContext } from './groupOrder'

function seq(values: number[]): RandomSource & { used: number } {
    let i = 0
    return {
        used: 0,
        random() {
            this.used++
            return values[i++ % values.length]
        },
    }
}

const names: Record<string, string> = { a: 'Alice Wonder', b: 'Bob', c: 'CAROL\nX' }
function makeCtx(random: RandomSource): GroupOrderContext {
    return {
        findCharacterbyId: (id) => ({ name: names[id] ?? 'Unknown Character' }) as character,
        random,
        client: { language: 'en-US' },
    }
}
const chars: GroupOrder[] = [
    { id: 'a', talkness: 0.5, index: 0 },
    { id: 'b', talkness: 0.5, index: 1 },
    { id: 'c', talkness: 0.5, index: 2 },
]

afterEach(() => vi.restoreAllMocks())

// 원본이 쓰는 lodash/shuffle. lodash 는 Math.random 을 불러올 때 붙잡으므로, 난수를 바꾼 뒤 runInContext 로 새로 만든다.
function originalShuffle<T>(vals: number[], source: T[]): { result: T[]; next: () => number } {
    let k = 0
    vi.spyOn(Math, 'random').mockImplementation(() => vals[k++])
    const result = lodash.runInContext().shuffle(source)
    return { result, next: () => vals[k++] }
}

describe('groupOrder', () => {
    test('이름이 입력에 나온 캐릭터가 입력 속 단어 순서대로 앞에 오고, 나머지는 섞은 뒤 확률로 뽑는다', () => {
        // 섞기: 난수 3개(0.9, 0.0, 0.5), 확률 판정: 이름으로 이미 뽑힌 b 를 뺀 나머지
        const r = seq([0.9, 0.0, 0.5, 0.4, 0.6])
        const result = groupOrder(makeCtx(r), chars, 'hello BOB wonder')
        // 단어 hello(없음), bob -> b, wonder -> a
        expect(result.slice(0, 2).map((c) => c.id)).toEqual(['b', 'a'])
        // 원본 lodash 로 같은 난수 열을 섞어 기대 순서를 구한다
        const { result: shuffled, next } = originalShuffle([0.9, 0.0, 0.5, 0.4, 0.6], chars)
        const expected: string[] = ['b', 'a']
        for (const c of shuffled) {
            if (expected.includes(c.id)) continue
            if (0.5 >= next()) expected.push(c.id)
        }
        expect(result.map((c) => c.id)).toEqual(expected)
    })

    test('섞는 순서가 lodash/shuffle 과 같다(여러 난수 열)', () => {
        const sets = [[0, 0, 0], [0.99, 0.99, 0.99], [0.1, 0.7, 0.3], [0.5, 0.2, 0.8], [0.34, 0.67, 0.01]]
        for (const vals of sets) {
            // talkness 1 이면 모두 뽑히므로 결과 순서가 섞은 순서다
            const all = chars.map((c) => ({ ...c, talkness: 1 }))
            // 확률 판정용 난수는 뒤에 이어 붙인다(1 이하이므로 항상 통과)
            const r = seq([...vals, 0.5, 0.5, 0.5])
            const got = groupOrder(makeCtx(r), all, '').map((c) => c.id)
            const expected = originalShuffle(vals, all).result.map((c) => c.id)
            vi.restoreAllMocks()
            expect(got).toEqual(expected)
        }
    })

    test('아무도 안 뽑히면 난수로 한 명을 고를 때까지 뽑는다', () => {
        // talkness 0 -> chance 0 >= random 은 random 이 0 일 때만 참. 섞기 3 + 판정 3 모두 0.9 이면 실패, 이어서 0.7 로 고른다 -> floor(0.7*3)=2
        const none = chars.map((c) => ({ ...c, talkness: 0 }))
        const r = seq([0.9, 0.9, 0.9, 0.9, 0.9, 0.9, 0.7])
        const result = groupOrder(makeCtx(r), none, '')
        expect(result.map((c) => c.id)).toEqual(['c'])
    })

    test('talkness 가 없으면 0.5 로 본다', () => {
        const one = [{ id: 'a', index: 0 } as unknown as GroupOrder]
        // 섞기 1번 + 판정 1번: 0.5 >= 0.5 -> 뽑힌다
        const r = seq([0.3, 0.5])
        expect(groupOrder(makeCtx(r), one, '').map((c) => c.id)).toEqual(['a'])
    })

    test('입력이 비면 이름 검사를 하지 않는다', () => {
        const ctx = makeCtx(seq([0.1]))
        const spy = vi.fn(ctx.findCharacterbyId)
        ctx.findCharacterbyId = spy
        groupOrder(ctx, [{ id: 'a', talkness: 1, index: 0 }], '')
        expect(spy).not.toHaveBeenCalled()
    })

    test('이름의 줄바꿈으로도 단어가 나뉘고 입력의 단어마다 한 번씩 들어간다', () => {
        const r = seq([0.99])
        const result = groupOrder(makeCtx(r), [{ id: 'c', talkness: 0, index: 2 }], 'x carol x')
        expect(result.map((c) => c.id)).toEqual(['c', 'c', 'c'])
    })
})
