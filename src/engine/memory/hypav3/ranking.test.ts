import { describe, expect, it } from 'vitest'
import { childToParentRRF, normalizeScores, simpleCC, simpleRRF } from './ranking'

// 기대값은 원본 reference/src/ts/process/memory/hypav3.ts:1836-1920 의 식을 손으로 계산해 구했다.
describe('simpleCC', () => {
    it('목록 수로 나눈 가중치로 점수를 더해 내림차순으로 돌려준다', () => {
        // a: 0.9*0.5=0.45, b: 0.5*0.5+0.9*0.5=0.7, c: 0.1*0.5=0.05
        const out = simpleCC<string>([[['a', 0.9], ['b', 0.5]], [['b', 0.9], ['c', 0.1]]])
        expect(out).toEqual(['b', 'a', 'c'])
    })
    it('가중치 함수가 있으면 목록 번호와 목록 수를 넘겨 그 값을 쓴다', () => {
        const seen: [number, number][] = []
        // 첫 목록 가중치 0.1, 둘째 0.9: a=0.1, b=0.9
        const out = simpleCC<string>(
            [[['a', 1]], [['b', 1]]],
            (i, n) => { seen.push([i, n]); return i === 0 ? 0.1 : 0.9 }
        )
        expect(seen).toEqual([[0, 2], [1, 2]])
        expect(out).toEqual(['b', 'a'])
    })
    it('빈 입력은 빈 배열', () => {
        expect(simpleCC<string>([])).toEqual([])
    })
})

describe('simpleRRF', () => {
    it('순위 역수(1/(60+순위))를 더해 정렬한다', () => {
        // x: 1/61, y: 1/62+1/61, z: 1/62
        expect(simpleRRF<string>([['x', 'y'], ['y', 'z']])).toEqual(['y', 'x', 'z'])
    })
    it('k 를 바꿀 수 있다', () => {
        // k=0: a = 1/1, b = 1/2 + 1/1 → b 가 앞
        expect(simpleRRF<string>([['a', 'b'], ['b']], 0)).toEqual(['b', 'a'])
    })
})

describe('childToParentRRF', () => {
    it('자식 순위의 역수를 부모에게 더한다', () => {
        // p1: 1/61, p2: 1/62+1/63
        const out = childToParentRRF<string, string>(['a', 'b', 'c'], (c) => (c === 'a' ? 'p1' : 'p2'))
        expect(out).toEqual(['p2', 'p1'])
    })
    it('앞선 자식이 하나뿐이면 그 부모가 앞선다', () => {
        // p1: 1/61+1/63, p2: 1/62
        const out = childToParentRRF<string, string>(['a', 'b', 'c'], (c) => (c === 'b' ? 'p2' : 'p1'))
        expect(out).toEqual(['p1', 'p2'])
    })
})

describe('normalizeScores', () => {
    it('빈 목록은 빈 목록', () => {
        expect(normalizeScores([])).toEqual([])
    })
    it('모두 같고 0 이면 0, 0 이 아니면 1', () => {
        expect(normalizeScores([['a', 0], ['b', 0]])).toEqual([['a', 0], ['b', 0]])
        expect(normalizeScores([['a', 2], ['b', 2]])).toEqual([['a', 1], ['b', 1]])
    })
    it('최소 0, 최대 1 로 늘린다', () => {
        expect(normalizeScores([['a', 1], ['b', 3], ['c', 2]])).toEqual([['a', 0], ['b', 1], ['c', 0.5]])
    })
})
