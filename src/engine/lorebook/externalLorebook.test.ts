import { describe, expect, it } from 'vitest'
import { convertExternalLorebook } from './externalLorebook'
import type { CCLorebook } from './externalLorebook'

function entry(p: Record<string, unknown>): CCLorebook {
    return p as unknown as CCLorebook
}

describe('convertExternalLorebook', () => {
    it('빈 입력은 빈 목록이다', () => {
        expect(convertExternalLorebook({})).toEqual([])
    })

    it('기본 필드를 옮긴다', () => {
        const res = convertExternalLorebook({
            a: entry({ key: ['k1', 'k2'], order: 5, content: 'c', constant: true, comment: 'cm', secondary_keys: ['s1', 's2'], selective: true }),
        })
        expect(res).toEqual([{
            key: 'k1, k2',
            insertorder: 5,
            comment: 'cm',
            content: 'c',
            mode: 'normal',
            alwaysActive: true,
            secondkey: 's1, s2',
            selective: true,
        }])
    })

    it('아무 값도 없으면 기본값을 쓴다', () => {
        expect(convertExternalLorebook({ a: entry({}) })).toEqual([{
            key: '',
            insertorder: 0,
            comment: '',
            content: '',
            mode: 'normal',
            alwaysActive: false,
            secondkey: '',
            selective: false,
        }])
    })

    it('키는 key, keys, keywords 순서로 고른다', () => {
        const keyOf = (e: Record<string, unknown>) => convertExternalLorebook({ a: entry(e) })[0].key
        expect(keyOf({ key: ['a'], keys: ['b'], keywords: ['c'] })).toBe('a')
        expect(keyOf({ keys: ['b'], keywords: ['c'] })).toBe('b')
        expect(keyOf({ keywords: ['c', 'd'] })).toBe('c, d')
        // 빈 배열도 참이므로 다음 후보로 넘어가지 않는다
        expect(keyOf({ key: [], keys: ['b'] })).toBe('')
    })

    it('insertorder 는 order, priority, contextConfig.budgetPriority 순서로 고르고 0 도 값으로 본다', () => {
        const orderOf = (e: Record<string, unknown>) => convertExternalLorebook({ a: entry(e) })[0].insertorder
        expect(orderOf({ order: 3, priority: 4, contextConfig: { budgetPriority: 5 } })).toBe(3)
        expect(orderOf({ order: 0, priority: 4 })).toBe(0)
        expect(orderOf({ priority: 4, contextConfig: { budgetPriority: 5 } })).toBe(4)
        expect(orderOf({ contextConfig: { budgetPriority: 5 } })).toBe(5)
    })

    it('comment 와 content 는 빈 문자열이면 다음 후보로 넘어간다', () => {
        const res = convertExternalLorebook({
            a: entry({ comment: '', name: 'n', displayName: 'd', content: '', entry: 'e', text: 't' }),
            b: entry({ comment: '', name: '', displayName: 'd', content: '', entry: '', text: 't' }),
        })
        expect(res.map((r) => [r.comment, r.content])).toEqual([['n', 'e'], ['d', 't']])
    })

    it('alwaysActive 는 constant, forceActivation 순서이고 false 도 값으로 본다', () => {
        const aaOf = (e: Record<string, unknown>) => convertExternalLorebook({ a: entry(e) })[0].alwaysActive
        expect(aaOf({ constant: false, forceActivation: true })).toBe(false)
        expect(aaOf({ forceActivation: true })).toBe(true)
        expect(aaOf({ constant: true })).toBe(true)
    })

    it('항목 순서는 객체의 키 순서를 따른다', () => {
        const res = convertExternalLorebook({ b: entry({ content: '1' }), a: entry({ content: '2' }) })
        expect(res.map((r) => r.content)).toEqual(['1', '2'])
    })
})
