// 기대값은 원본 MultiLangDisplay.svelte:13-36, MultiLangInput.svelte:13-37 을 손으로 따라가 구했다.
import { describe, expect, it } from 'vitest'
import { currentMultiLangObject, defaultMultiLang, initialMultiLangValue, sortMultiLangs, updateMultiLangValue } from './multiLangModel'

describe('defaultMultiLang(원본 defaultLang)', () => {
    it('사용자 언어 > en > xx', () => {
        expect(defaultMultiLang({ ko: 'a', en: 'b', xx: '' }, 'ko')).toBe('ko')
        expect(defaultMultiLang({ ja: 'a', en: 'b', xx: '' }, 'ko')).toBe('en')
        expect(defaultMultiLang({ ja: 'a', xx: '' }, 'ko')).toBe('xx')
        expect(defaultMultiLang({ ja: 'a', xx: '' }, undefined)).toBe('xx')
    })
    it('값이 빈 글이어도 있는 것으로 센다(undefined 가 아니다)', () => {
        expect(defaultMultiLang({ ko: '', xx: '' }, 'ko')).toBe('ko')
    })
})

describe('sortMultiLangs(원본 sortedLangs)', () => {
    it('사용자 언어가 있으면 priority, 나머지는 원래 순서', () => {
        expect(sortMultiLangs({ en: '', ko: '', xx: '' }, 'ko')).toEqual({ priority: 'ko', rest: ['en', 'xx'] })
    })
    it('없으면 priority 가 null 이고 전부 rest', () => {
        expect(sortMultiLangs({ en: '', xx: '' }, 'ko')).toEqual({ priority: null, rest: ['en', 'xx'] })
        expect(sortMultiLangs({ en: '' }, undefined)).toEqual({ priority: null, rest: ['en'] })
    })
})

describe('updateMultiLangValue(원본 updateValue)', () => {
    it('고른 언어와 en 이 아닌 빈 언어를 지우고 xx 를 지운다', () => {
        const obj = { en: 'E', ko: '', ja: '', xx: 'tail' }
        const value = updateMultiLangValue(obj, 'ja')
        expect(obj).toEqual({ en: 'E', ja: '' })
        expect(value).toBe('\n# `en`\nE\n# `ja`\n')
    })
    it('en 이 비면 공백 하나', () => {
        const obj = { en: '' }
        expect(updateMultiLangValue(obj, 'en')).toBe('\n# `en`\n ')
        expect(obj.en).toBe(' ')
    })
    it('빈 xx 는 빈 언어로 지워진다', () => {
        const obj = { en: 'E', xx: '' }
        updateMultiLangValue(obj, 'en')
        expect(obj).toEqual({ en: 'E' })
    })
})

describe('initialMultiLangValue(원본 13-34행)', () => {
    it('언어 표시가 없는 글은 en 이 된다', () => {
        expect(initialMultiLangValue('hello')).toBe('\n# `en`\nhello')
    })
    it('빈 글은 en 이 공백 하나', () => {
        expect(initialMultiLangValue('')).toBe('\n# `en`\n ')
    })
    it('en 이 없고 언어가 있으면 xx 의 글이 en 으로 간다', () => {
        // parse('# `ko`\n안녕') = { ko: '안녕', xx: '' } → en = '' → 빈 en 은 ' ' 로
        expect(initialMultiLangValue('# `ko`\n안녕')).toBe('\n# `ko`\n안녕\n# `en`\n ')
    })
    it('en 이 있으면 xx 의 글(앞쪽 글)은 사라진다', () => {
        expect(initialMultiLangValue('front\n# `en`\nE')).toBe('\n# `en`\nE')
    })
})

describe('currentMultiLangObject', () => {
    it('고침이 없거나 base 가 다르면 value 를 푼 것', () => {
        // 맨 앞의 줄바꿈은 언어 블록 밖의 글(xx)로 남는다
        expect(currentMultiLangObject('\n# `en`\nE', null)).toEqual({ en: 'E', xx: '\n' })
        expect(currentMultiLangObject('\n# `en`\nE', { base: 'other', valueObject: { en: 'Z' } })).toEqual({ en: 'E', xx: '\n' })
    })
    it('base 가 같으면 고친 것(복사본)', () => {
        const edits = { base: 'v', valueObject: { en: 'Z', ko: '' } }
        const got = currentMultiLangObject('v', edits)
        expect(got).toEqual({ en: 'Z', ko: '' })
        got.en = 'changed'
        expect(edits.valueObject.en).toBe('Z')
    })
})
