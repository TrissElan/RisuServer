import { describe, expect, it } from 'vitest'
import { LLMFlags } from '../../domain/llm'
import { languageFor } from '../../shared/lang'
import { createSettingCatalog } from './catalog'
import type { SettingEnv } from './env'
import { processSegmentOptions, resolveSegmentedValue, resolveSelectValue, runSettingOptionEffects, visibleSelectOptions } from './optionReset'
import type { SettingContext, SettingItem } from './types'

// 기대값은 원본 reference/src/lib/Setting/Wrappers/SettingSelect.svelte:36-44, SettingSegmented.svelte:17-34 의 판정과
// reference/src/ts/setting/languageSettingsData.svelte.ts, botSettingsParamsData.ts 의 항목에서 구했다.
// 원본 컴포넌트를 mount 해 DB 를 견주는 것은 parity/viewSettingWrapBasic.test.ts, viewSettingBot.test.ts 가 한다.
const language = languageFor('en')
const catalog = createSettingCatalog(language)
const env = {} as SettingEnv

function model(parameters: string[], flags: number[] = []) {
    return { id: 'x', name: 'x', provider: 0, format: 0, tokenizer: 0, flags, parameters } as never
}

function ctxFor(db: Record<string, unknown>, parameters: string[] = []): SettingContext {
    const m = model(parameters)
    return { db: db as never, modelInfo: m, subModelInfo: m, langState: { changed: false } }
}

const item = (id: string): SettingItem => catalog.findItem(id)!

describe('resolveSelectValue (원본 SettingSelect.svelte:38-44)', () => {
    it('값이 보이는 선택지에 없으면 마지막 선택지의 값이다(translatorLang zh-TW 는 deepl 에서 보이지 않는다)', () => {
        const ctx = ctxFor({ translator: 'zh-TW', translatorType: 'deepl' })
        expect(visibleSelectOptions(item('lang.translatorLang'), ctx).some((o) => o.value === 'zh-TW')).toBe(false)
        expect(resolveSelectValue(item('lang.translatorLang'), ctx)).toBe('uk')
    })

    it('값이 보이는 선택지에 있으면 그대로이다(google 이면 zh-TW 가 보인다)', () => {
        expect(resolveSelectValue(item('lang.translatorLang'), ctxFor({ translator: 'zh-TW', translatorType: 'google' }))).toBe('zh-TW')
    })

    it('값이 undefined 이면 그대로이다', () => {
        expect(resolveSelectValue(item('lang.translatorLang'), ctxFor({ translatorType: 'deepl' }))).toBeUndefined()
    })

    it('선택지가 하나도 없으면 그대로이다', () => {
        const empty: SettingItem = { id: 'x', type: 'select', bindKey: 'translator', options: { selectOptions: [{ value: 'a', condition: () => false }] } }
        expect(resolveSelectValue(empty, ctxFor({ translator: 'b' }))).toBe('b')
    })

    it('제외 기능의 값(translatorType bergamot)은 선택지에 없어도 바꾸지 않는다', () => {
        const type = item('lang.translatorType')
        expect(type.options?.selectOptions?.some((o) => o.value === 'bergamot')).toBe(false)
        expect(resolveSelectValue(type, ctxFor({ translatorType: 'bergamot' }))).toBe('bergamot')
    })

    it('제외 기능이 아닌 모르는 값(translatorType nope)은 마지막 선택지로 바뀐다', () => {
        expect(resolveSelectValue(item('lang.translatorType'), ctxFor({ translatorType: 'nope' }))).toBe('deeplX')
    })
})

describe('resolveSegmentedValue (원본 SettingSegmented.svelte:25-34)', () => {
    const reasoning = item('params.reasoningEffort')

    it('숫자 값이 사라지면 가장 가까운 숫자이다(reasoning_effort_min_medium 모델에서 -1 은 1)', () => {
        const ctx = ctxFor({ reasoningEffort: -1 }, ['reasoning_effort_min_medium'])
        expect(processSegmentOptions(reasoning, ctx, language).map((o) => o.value)).toEqual([1, 2])
        expect(resolveSegmentedValue(reasoning, ctx, language)).toBe(1)
    })

    it('reasoning_effort 모델에서 5 는 가장 가까운 2 이다', () => {
        expect(resolveSegmentedValue(reasoning, ctxFor({ reasoningEffort: 5 }, ['reasoning_effort']), language)).toBe(2)
    })

    it('글 값이 사라지면 마지막 선택지이다(thinkingType adaptive, claudeThinking 만 있는 모델은 budget)', () => {
        const thinking = item('params.thinkingType')
        const ctx = ctxFor({ thinkingType: 'adaptive' })
        const withFlag: SettingContext = { ...ctx, modelInfo: model([], [LLMFlags.claudeThinking]) }
        expect(resolveSegmentedValue(thinking, withFlag, language)).toBe('budget')
    })

    it('값이 보이는 선택지에 있으면, 또는 undefined 이면 그대로이다', () => {
        expect(resolveSegmentedValue(reasoning, ctxFor({ reasoningEffort: 1 }, ['reasoning_effort']), language)).toBe(1)
        expect(resolveSegmentedValue(reasoning, ctxFor({}, ['reasoning_effort']), language)).toBeUndefined()
    })
})

describe('runSettingOptionEffects', () => {
    it('바뀔 값이 지금 값과 다르면 DB 에 쓰고 true 를 돌려준다', () => {
        const db: Record<string, unknown> = { translator: 'zh-TW', translatorType: 'deepl' }
        const ctx = ctxFor(db)
        expect(runSettingOptionEffects([item('lang.translatorLang')], ctx, env, language)).toBe(true)
        expect(db.translator).toBe('uk')
        // 다시 돌려도 판정이 같아 아무것도 쓰지 않는다
        expect(runSettingOptionEffects([item('lang.translatorLang')], ctx, env, language)).toBe(false)
    })

    it('조건이 거짓인 항목은 다루지 않는다(그려지지 않는 항목)', () => {
        const db: Record<string, unknown> = { translator: '', translatorType: 'bergamot' }
        // lang.googleSourceLang 은 translatorType 이 google 일 때만 그려진다. 값 'zz' 가 선택지에 없어도 건드리지 않는다.
        db.translatorInputLanguage = 'zz'
        expect(runSettingOptionEffects([item('lang.googleSourceLang')], ctxFor(db), env, language)).toBe(false)
        expect(db.translatorInputLanguage).toBe('zz')
    })

    it('제외 기능의 값(bergamot)과 undefined 인 값은 쓰지 않는다. 그 밖의 종류(check 등)도 다루지 않는다', () => {
        const db: Record<string, unknown> = { translator: 'ko', translatorType: 'bergamot' }
        expect(runSettingOptionEffects([item('lang.translatorType'), item('lang.combineTranslation')], ctxFor(db), env, language)).toBe(false)
        expect(db.translatorType).toBe('bergamot')
    })

    it('segmented 항목에 쓴다(reasoningEffort -1 → 1)', () => {
        const db: Record<string, unknown> = { reasoningEffort: -1 }
        expect(runSettingOptionEffects([item('params.reasoningEffort')], ctxFor(db, ['reasoning_effort_min_medium']), env, language)).toBe(true)
        expect(db.reasoningEffort).toBe(1)
    })

    it('onChange 를 부르고 Promise 는 pending 에 모으고 던진 오류도 pending 에 넘긴다', async () => {
        const calls: unknown[] = []
        const withOnChange: SettingItem = {
            id: 'x', type: 'select', bindKey: 'translatorType',
            options: { selectOptions: [{ value: 'a' }, { value: 'b' }] },
            onChange: async (val) => { calls.push(val) },
        }
        const db: Record<string, unknown> = { translatorType: 'zzz' }
        const pending: Promise<void>[] = []
        expect(runSettingOptionEffects([withOnChange], ctxFor(db), env, language, pending)).toBe(true)
        expect(db.translatorType).toBe('b')
        expect(calls).toEqual(['b'])
        expect(pending).toHaveLength(1)
        await pending[0]

        const throwing: SettingItem = { ...withOnChange, onChange: () => { throw new Error('boom') } }
        const db2: Record<string, unknown> = { translatorType: 'zzz' }
        const pending2: Promise<void>[] = []
        expect(runSettingOptionEffects([throwing, item('lang.translatorType')], ctxFor(db2), env, language, pending2)).toBe(true)
        expect(db2.translatorType).toBe('b')
        await expect(pending2[0]).rejects.toThrow('boom')
    })
})
