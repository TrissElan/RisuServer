import { describe, expect, it } from 'vitest'
import { languageFor } from './index'
import { languageChinese } from './cn'
import { languageEnglish } from './en'
import { languageKorean } from './ko'

describe('languageFor', () => {
    it('두 언어를 번갈아 불러도 서로 섞이지 않는다', () => {
        const ko1 = languageFor('ko')
        const cn1 = languageFor('cn')
        const ko2 = languageFor('ko')
        const en1 = languageFor('en')
        const cn2 = languageFor('cn')
        expect(ko2).toEqual(ko1)
        expect(cn2).toEqual(cn1)
        expect(ko1.formating.main).toBe(languageKorean.formating.main)
        expect(cn1.formating.main).toBe(languageChinese.formating.main)
        expect(en1.formating.main).toBe(languageEnglish.formating.main)
        expect(ko1.formating.main).not.toBe(cn1.formating.main)
    })

    it('돌려준 표를 고쳐도 다음 호출에 영향이 없다', () => {
        const a = languageFor('ko')
        const original = a.formating.main
        a.formating.main = '바뀜'
        expect(languageFor('ko').formating.main).toBe(original)
        const e = languageFor('zz')
        e.formating.main = 'changed'
        expect(languageFor('zz').formating.main).toBe(languageEnglish.formating.main)
        expect(languageEnglish.formating.main).not.toBe('changed')
    })

    it('모르는 언어 코드는 영어 표와 내용이 같다', () => {
        expect(languageFor('xx')).toEqual(languageEnglish)
        expect(languageFor('en')).toEqual(languageEnglish)
        expect(languageFor('')).toEqual(languageEnglish)
    })

    it('호출이 원본 언어 표 객체를 바꾸지 않는다', () => {
        const before = JSON.stringify(languageEnglish) + JSON.stringify(languageKorean)
        languageFor('ko')
        languageFor('cn')
        expect(JSON.stringify(languageEnglish) + JSON.stringify(languageKorean)).toBe(before)
    })
})
