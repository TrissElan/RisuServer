import { describe, expect, it } from 'vitest'
import { addBlockedRealmCreator, filterBlockedRealmCards, isRealmCreatorBlocked, removeBlockedRealmCreator } from './realmBlocking'

// 기대값은 reference/src/ts/realmBlocking.ts:7-34 에서 읽었다.
const list = [{ id: 'u1', name: 'One' }, { id: 'u2', name: 'Two' }]

describe('isRealmCreatorBlocked', () => {
    it('제작자 id 가 목록에 있으면 참', () => {
        expect(isRealmCreatorBlocked(list, 'u2')).toBe(true)
        expect(isRealmCreatorBlocked(list, 'u3')).toBe(false)
    })
    it('제작자가 없거나 빈 글이면 거짓', () => {
        expect(isRealmCreatorBlocked(list, undefined)).toBe(false)
        expect(isRealmCreatorBlocked(list, '')).toBe(false)
    })
})

describe('addBlockedRealmCreator', () => {
    it('새 제작자는 끝에 더한 새 배열을 돌려주고 원래 배열은 그대로', () => {
        const next = addBlockedRealmCreator(list, { id: 'u3', name: 'Three' })
        expect(next).toEqual([...list, { id: 'u3', name: 'Three' }])
        expect(next).not.toBe(list)
        expect(list).toHaveLength(2)
    })
    it('id 가 비었거나 이미 있으면 받은 배열 그대로', () => {
        expect(addBlockedRealmCreator(list, { id: '', name: 'x' })).toBe(list)
        expect(addBlockedRealmCreator(list, { id: 'u1', name: 'renamed' })).toBe(list)
    })
})

describe('removeBlockedRealmCreator', () => {
    it('id 가 같은 항목을 뺀 새 배열', () => {
        expect(removeBlockedRealmCreator(list, 'u1')).toEqual([{ id: 'u2', name: 'Two' }])
        expect(removeBlockedRealmCreator(list, 'none')).toEqual(list)
    })
})

describe('filterBlockedRealmCards', () => {
    it('막은 제작자의 카드를 빼고 제작자 정보가 없는 카드는 남긴다', () => {
        const cards = [{ creator: 'u1', n: 1 }, { creator: 'u9', n: 2 }, { n: 3 }, { creator: '', n: 4 }]
        expect(filterBlockedRealmCards(cards, list)).toEqual([{ creator: 'u9', n: 2 }, { n: 3 }, { creator: '', n: 4 }])
    })
})
