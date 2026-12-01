import { describe, expect, it } from 'vitest'
import { searchTagList, TagList } from './tags'

describe('TagList', () => {
    it('54개이고 값이 겹치지 않는다', () => {
        expect(TagList).toHaveLength(54)
        expect(new Set(TagList.map(t => t.value)).size).toBe(54)
    })
})

describe('searchTagList', () => {
    it('값의 앞부분으로 찾는다', () => {
        expect(searchTagList('fem')).toEqual(['female'])
    })
    it('별칭의 앞부분으로 찾으면 원래 값을 돌려준다', () => {
        expect(searchTagList('girl')).toEqual(['female'])
        expect(searchTagList('sub')).toEqual(['dominance'])
    })
    it('값과 별칭이 함께 맞아도 한 번만 나온다', () => {
        // realistic: 값 'realistic' 과 별칭 'real', 'real-life' 모두 'real' 로 시작
        expect(searchTagList('real')).toEqual(['realistic'])
    })
    it('목록 순서대로 나온다', () => {
        expect(searchTagList('gi')).toEqual(['female', 'giant'])
        expect(searchTagList('non')).toEqual(['non-character', 'nonbinary', 'non-human'])
        expect(searchTagList('m')).toEqual([
            'male', 'fantasy', 'mystery', 'minor', 'mecha', 'monster', 'mermaid', 'soldier', 'mage', 'multiple-characters',
        ])
    })
    it('질의는 소문자로 바꿔 비교하므로 대문자 값(OC)은 찾지 못한다', () => {
        expect(searchTagList('OC')).toEqual([])
        expect(searchTagList('oc')).toEqual([])
    })
    it('앞뒤 공백을 자른다', () => {
        expect(searchTagList('  FEM ')).toEqual(['female'])
    })
    it('빈 질의는 전부 (이미 고른 것은 뺀다)', () => {
        expect(searchTagList('')).toEqual(TagList.map(t => t.value))
        expect(searchTagList('female, ')).toEqual(TagList.map(t => t.value).filter(v => v !== 'female'))
    })
    it('이미 고른 값은 결과에서 뺀다', () => {
        expect(searchTagList('female, fem')).toEqual([])
    })
    it('쉼표로 나눈 조각이 11개 이상이면 []', () => {
        expect(searchTagList('a,a,a,a,a,a,a,a,a,a,fem')).toEqual([])
        // 10개까지는 된다
        expect(searchTagList('a,a,a,a,a,a,a,a,a,fem')).toEqual(['female'])
    })
    it('맞는 것이 없으면 []', () => {
        expect(searchTagList('zzzz')).toEqual([])
    })
})
