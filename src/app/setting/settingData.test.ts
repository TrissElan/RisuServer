import { describe, expect, it } from 'vitest'
import { languageFor } from '../../shared/lang'
import { createSettingCatalog, createSettingCatalogs } from './catalog'
import type { SettingEnv } from './env'
import type { SettingContext, SettingItem } from './types'
import { checkCondition, getLabel, getSettingValue, setSettingValue } from './utils'

// 항목 수는 원본 reference/src/ts/setting/*Data 의 목록을 세어 구했다(parity/viewSettingWrapData.test.ts 가 원본 모듈을 불러 목록마다 수·순서·내용을 견준다).
const language = languageFor('en')
const catalog = createSettingCatalog(language)

function ctxFor(db: Record<string, unknown>): SettingContext {
    return { db: db as never, modelInfo: {} as never, subModelInfo: {} as never, langState: { changed: false } }
}

describe('설정 항목 데이터', () => {
    it('목록마다 항목 수가 원본과 같다(언어는 원본 21개에서 제외 기능의 항목 lang.bergamotHtml 과 자동 번역 두 항목을 뺀 18개)', () => {
        expect({
            accessibility: catalog.accessibilitySettingsItems.length,
            advanced: catalog.advancedSettingsItems.length,
            basic: catalog.basicParameterItems.length,
            sampling: catalog.samplingParameterItems.length,
            penalty: catalog.penaltyParameterItems.length,
            modelSpecific: catalog.modelSpecificParameterItems.length,
            allBasic: catalog.allBasicParameterItems.length,
            chatFormat: catalog.chatFormatSettingsItems.length,
            displayTheme: catalog.displayThemeSettingsItems.length,
            displaySize: catalog.displaySizeSettingsItems.length,
            displayOther: catalog.displayOtherSettingsItems.length,
            display: catalog.displaySettingsItems.length,
            language: catalog.languageSettingsItems.length,
            full: catalog.getFullSettingsData().length,
        }).toEqual({ accessibility: 29, advanced: 64, basic: 2, sampling: 1, penalty: 3, modelSpecific: 11, allBasic: 18, chatFormat: 2, displayTheme: 11, displaySize: 10, displayOther: 32, display: 53, language: 18, full: 166 })
    })

    it('고급 설정에서 불필요 6개 항목은 제거하고 에셋 최대 차이·Vision Quality 는 유지한다', () => {
        for (const id of ['adv.addPrompt', 'adv.descPrefix', 'adv.emoPrompt', 'adv.keiUrl', 'adv.presetChain', 'adv.keepSessionAlive']) {
            expect(catalog.findItem(id), id).toBeUndefined()
        }
        expect(catalog.findItem('adv.assetAlloc')?.bindKey).toBe('assetMaxDifference')
        expect(catalog.findItem('adv.visionQual')?.bindKey).toBe('gptVisionQuality')
    })

    it('항목 번호는 한 목록 안에서 겹치지 않는다', () => {
        for (const list of [catalog.accessibilitySettingsItems, catalog.advancedSettingsItems, catalog.displaySettingsItems, catalog.languageSettingsItems, catalog.allBasicParameterItems]) {
            const ids = list.map((i) => i.id)
            expect(new Set(ids).size).toBe(ids.length)
        }
    })

    it('findItem 은 데이터에 있는 번호만 찾는다(accordion 안쪽 항목 포함)', () => {
        expect(catalog.findItem('acc.swipe')?.bindKey).toBe('swipe')
        expect(catalog.findItem('lang.deeplKey')?.bindPath).toBe('deeplOptions.key')
        expect(catalog.findItem('swipe')).toBeUndefined()
        expect(catalog.findItem('__proto__')).toBeUndefined()
        const accordion = [...catalog.getFullSettingsData(), ...catalog.languageSettingsItems].find((i) => i.type === 'accordion')
        if (accordion?.options?.children) {
            for (const child of accordion.options.children) {
                expect(catalog.findItem(child.id)).toBeDefined()
            }
        }
    })

    it('createSettingCatalogs().for 는 같은 언어 표에 같은 목록을, 다른 언어 표에 다른 목록을 돌려준다', () => {
        const catalogs = createSettingCatalogs()
        expect(catalogs.for(language)).toBe(catalogs.for(language))
        expect(catalogs.for(languageFor('ko'))).not.toBe(catalogs.for(language))
        expect(catalogs.for(language).findItem('acc.swipe')?.bindKey).toBe('swipe')
    })

    it('새로 만든 createSettingCatalogs() 끼리는 서로 다른 캐시이다(모듈 전역 캐시가 없다)', () => {
        expect(createSettingCatalogs().for(language)).not.toBe(createSettingCatalogs().for(language))
    })

    it('번역기 선택지에서 제외 기능(bergamot)을 뺐고 값은 excludedValues 에 남겼다. 그 체크 칸 항목은 없다(AGENTS.md 제외하는 기능)', () => {
        const type = catalog.findItem('lang.translatorType')!
        expect(type.options?.selectOptions?.map((o) => o.value)).toEqual(['google', 'deepl', 'llm', 'deeplX'])
        expect(type.options?.excludedValues).toEqual(['bergamot'])
        expect(catalog.findItem('lang.bergamotHtml')).toBeUndefined()
    })

    it('자동 번역 두 항목(lang.autoTranslate, lang.autoTranslateCachedOnly)은 그리지 않는다(AGENTS.md 제외하는 기능 > 자동 번역)', () => {
        expect(catalog.findItem('lang.autoTranslate')).toBeUndefined()
        expect(catalog.findItem('lang.autoTranslateCachedOnly')).toBeUndefined()
        expect(catalog.findItem('lang.combineTranslation')).toBeDefined()
    })

    it('getFullSettingsData 의 검색은 글(label)과 keywords 로 거른다(원본 utils.ts:69-91)', () => {
        const hits = catalog.getFullSettingsData('theme')
        expect(hits.length).toBeGreaterThan(0)
        for (const item of hits) {
            const label = getLabel(item, language).toLowerCase()
            expect(label.includes('theme') || (item.keywords ?? []).some((k) => k.toLowerCase().includes('theme'))).toBe(true)
        }
        expect(catalog.getFullSettingsData('THEME').length).toBe(hits.length)
    })
})

describe('설정 항목 utils', () => {
    const plain = (extra: Record<string, any>): SettingItem => ({ id: 't', type: 'text', ...extra }) as SettingItem

    it('getLabel: 언어 표 경로가 있으면 그 글, 없으면 fallbackLabel, 둘 다 없으면 빈 글', () => {
        expect(getLabel(plain({ labelKey: 'chatBot' }), language)).toBe(language.chatBot)
        expect(getLabel(plain({ labelKey: 'noSuchKey', fallbackLabel: 'F' }), language)).toBe('F')
        expect(getLabel(plain({}), language)).toBe('')
    })

    it('getSettingValue: getValue > bindPath > bindKey 순', () => {
        const ctx = ctxFor({ a: 1, x: { y: { z: 5 } } })
        expect(getSettingValue(plain({ getValue: () => 9, bindKey: 'a' }), ctx)).toBe(9)
        expect(getSettingValue(plain({ bindPath: 'x.y.z', bindKey: 'a' }), ctx)).toBe(5)
        expect(getSettingValue(plain({ bindPath: 'x.q.z' }), ctx)).toBeUndefined()
        expect(getSettingValue(plain({ bindKey: 'a' }), ctx)).toBe(1)
        expect(getSettingValue(plain({}), ctx)).toBeUndefined()
    })

    it('setSettingValue: setValue > bindPath(없는 중간 객체를 만든다) > bindKey, 끝에 onChange', async () => {
        const env = {} as SettingEnv
        const db: Record<string, any> = {}
        const ctx = ctxFor(db)
        const seen: unknown[] = []
        setSettingValue(plain({ bindPath: 'x.y.z' }), 4, ctx, env)
        expect(db.x).toEqual({ y: { z: 4 } })
        setSettingValue(plain({ bindKey: 'a', onChange: (v: unknown) => { seen.push(v) } }), 2, ctx, env)
        expect(db.a).toBe(2)
        expect(seen).toEqual([2])
        setSettingValue(plain({ setValue: (d: any, v: number) => { d.s = v + 1 }, bindKey: 'a' }), 2, ctx, env)
        expect(db.s).toBe(3)
        expect(db.a).toBe(2)
        const done = setSettingValue(plain({ bindKey: 'a', onChange: async () => { seen.push('async') } }), 3, ctx, env)
        expect(done).toBeInstanceOf(Promise)
        await done
        expect(seen).toEqual([2, 'async'])
    })

    it('checkCondition: 조건이 없으면 참, 있으면 그 결과(참·거짓으로)', () => {
        const ctx = ctxFor({ on: true })
        expect(checkCondition(plain({}), ctx)).toBe(true)
        expect(checkCondition(plain({ condition: (c: any) => c.db.on }), ctx)).toBe(true)
        expect(checkCondition(plain({ condition: (c: any) => c.db.off }), ctx)).toBe(false)
    })
})
