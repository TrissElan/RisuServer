import merge from 'lodash/merge'
import { safeStructuredClone } from '../clone'
import { languageChinese } from './cn'
import { languageGerman } from './de'
import { languageEnglish } from './en'
import { languageSpanish } from './es'
import { languageKorean } from './ko'
import { languageVietnamese } from './vi'
import { languageChineseTraditional } from './zh-Hant'

// 원본: reference/src/lang/index.ts:10 (typeof languageEnglish)
export type LanguageTable = typeof languageEnglish

// 원본: reference/src/lang/index.ts:12-35
// 원본은 고른 언어의 표를 모듈 전역 `language` 에 넣어 둔다. 여기서는 전역을 두지 않고 그 언어의 표를 돌려준다.
// 영어 표의 복사본 위에 그 언어의 표를 덮어 쓴다(영어에 없는 글은 영어가 남는다). 모르는 언어 코드는 영어 표다.
// 원본은 모르는 언어 코드일 때 영어 표 객체 자체를 넣는다. 여기서는 복사본을 돌려줘 호출한 쪽이 고쳐도 다음 호출에 새지 않는다(내용은 같다).
export function languageFor(lang: string): LanguageTable {
    const base = safeStructuredClone(languageEnglish)
    if (lang === 'cn') {
        return merge(base, languageChinese)
    }
    else if (lang === 'de') {
        return merge(base, languageGerman)
    }
    else if (lang === 'ko') {
        return merge(base, languageKorean)
    }
    else if (lang === 'vi') {
        return merge(base, languageVietnamese)
    }
    else if (lang === 'zh-Hant') {
        return merge(base, languageChineseTraditional)
    }
    else if (lang === 'es') {
        return merge(base, languageSpanish)
    }
    return base
}
