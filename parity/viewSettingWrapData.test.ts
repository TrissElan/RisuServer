// 설정 항목 데이터의 원본 교차 확인: reference/src/ts/setting 의 항목 데이터(파일마다)와 src/app/setting 의 항목 데이터를 견준다.
// 견주는 것
//  - 목록마다 항목 수와 순서(id), 항목마다 종류·글 경로·도움말·묶는 키·키워드·class·컴포넌트 이름·옵션(선택지, 범위, 단계 등)의 값 전부
//  - 함수는 있는지(조건, getValue, setValue, onChange, onClick, customText)와 같은 입력에 같은 결과를 내는지(조건·선택지 조건·customText·getValue·setValue)
//  - getFullSettingsData 의 검색 결과
// 원본의 함수는 원본 모듈 그대로 부른다. 조건이 읽는 값(DB 필드, 모델 정보, langState)은 정해진 조합 200개를 양쪽에 같게 준다.
// onChange·onClick 의 바깥 일(알림, 내려받기, 화면 테마 적용)은 원본이 모듈 전역을 불러 이쪽 단위 시험(src/app/setting/settingData.test.ts)에서 따로 본다.
// 제외하는 기능(AGENTS.md 제외하는 기능 > 브라우저 안에서 모델을 실행하는 기능): 번역기 선택지 Firefox(bergamot)와 그 체크 칸 항목(lang.bergamotHtml)은 이쪽에 없다.
//   자동 번역 두 항목(lang.autoTranslate, lang.autoTranslateCachedOnly)도 이쪽에 없다(AGENTS.md 제외하는 기능 > 자동 번역).
//   견주기 전에 원본 목록에서 그 항목과 선택지를 뺀 사본을 만든다(withoutBergamot). 이쪽의 excludedValues(원본에 없는 칸)는 견주지 않고 따로 확인한다. 원본 모듈은 그대로 불러 쓴다.
import { beforeAll, describe, expect, it } from 'vitest'
import { createSettingCatalog } from '../src/app/setting/catalog'
import type { SettingCatalog } from '../src/app/setting/catalog'
import type { SettingContext, SettingItem } from '../src/app/setting/types'
import { getLabel as myGetLabel, getSettingValue as myGetSettingValue, setSettingValue as mySetSettingValue } from '../src/app/setting/utils'
import { LLMFlags as myLLMFlags } from '../src/domain/llm'
import { languageFor } from '../src/shared/lang'

type Original = {
  lists: Record<string, any[]>
  seed: any
  separate: any
  langState: { changed: boolean }
  utils: any
  LLMFlags: Record<string, number>
}

let original: Original
let mine: SettingCatalog

beforeAll(async () => {
  const acc = await import('src/ts/setting/accessibilitySettingsData')
  const adv = await import('src/ts/setting/advancedSettingsData')
  const bot = await import('src/ts/setting/botSettingsParamsData')
  const chat = await import('src/ts/setting/chatFormatSettingsData')
  const display = await import('src/ts/setting/displaySettingsData.svelte')
  const lang = await import('src/ts/setting/languageSettingsData.svelte')
  const utils = await import('src/ts/setting/utils')
  const modelTypes = await import('src/ts/model/types')
  original = {
    lists: {
      accessibilitySettingsItems: acc.accessibilitySettingsItems,
      advancedSettingsItems: adv.advancedSettingsItems,
      basicParameterItems: bot.basicParameterItems,
      samplingParameterItems: bot.samplingParameterItems,
      penaltyParameterItems: bot.penaltyParameterItems,
      modelSpecificParameterItems: bot.modelSpecificParameterItems,
      allBasicParameterItems: bot.allBasicParameterItems,
      chatFormatSettingsItems: chat.chatFormatSettingsItems,
      displayThemeSettingsItems: display.displayThemeSettingsItems,
      displaySizeSettingsItems: display.displaySizeSettingsItems,
      displayOtherSettingsItems: display.displayOtherSettingsItems,
      displaySettingsItems: display.displaySettingsItems,
      languageSettingsItems: lang.languageSettingsItems,
    },
    seed: bot.seedSetting,
    separate: bot.separateParametersItem,
    langState: lang.langState,
    utils,
    LLMFlags: modelTypes.LLMFlags as unknown as Record<string, number>,
  }
  mine = createSettingCatalog(languageFor('en'))
})

// AGENTS.md 제외하는 기능 > 브라우저 안에서 모델을 실행하는 기능 (Bergamot 선택지)
// AGENTS.md 제외하는 기능 > 자동 번역 (자동 번역 두 항목 lang.autoTranslate, lang.autoTranslateCachedOnly 도 뺀다)
function withoutBergamot(list: any[]): any[] {
  return list
    .filter((i) => i.id !== 'lang.bergamotHtml' && i.id !== 'lang.autoTranslate' && i.id !== 'lang.autoTranslateCachedOnly')
    .map((i) => (i.id === 'lang.translatorType'
      ? { ...i, options: { ...i.options, selectOptions: i.options.selectOptions.filter((o: any) => o.value !== 'bergamot') } }
      : i))
}
// 이쪽의 excludedValues 는 원본에 없는 칸이라 견주기에서 뺀다
function withoutExcludedValues(list: SettingItem[]): SettingItem[] {
  return list.map((i) => {
    if (!i.options?.excludedValues) {
      return i
    }
    const { excludedValues: _excluded, ...options } = i.options
    return { ...i, options }
  })
}

const LISTS = [
  'accessibilitySettingsItems', 'advancedSettingsItems', 'basicParameterItems', 'samplingParameterItems', 'penaltyParameterItems', 'modelSpecificParameterItems',
  'allBasicParameterItems', 'chatFormatSettingsItems', 'displayThemeSettingsItems', 'displaySizeSettingsItems', 'displayOtherSettingsItems', 'displaySettingsItems', 'languageSettingsItems',
] as const

// 함수가 아닌 값만 남긴 모양(함수는 있는지만 적는다). 선택지·children 도 안쪽까지.
function shape(value: unknown): unknown {
  if (typeof value === 'function') {
    return '<function>'
  }
  if (Array.isArray(value)) {
    return value.map(shape)
  }
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined).map(([k, v]) => [k, shape(v)]))
  }
  return value
}

// 결정적 난수(mulberry32)
function rng(seed: number) {
  return () => {
    seed |= 0
    seed = (seed + 0x6D2B79F5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const PARAMS = ['temperature', 'top_p', 'frequency_penalty', 'presence_penalty', 'top_k', 'min_p', 'top_a', 'repetition_penalty', 'thinking_tokens', 'reasoning_effort',
  'reasoning_effort_min_medium', 'reasoning_effort_none', 'reasoning_effort_xhigh', 'verbosity']
const FLAG_NAMES = ['claudeThinking', 'claudeAdaptiveThinking', 'deepSeekThinkingToggle', 'claudeXHighEffort']

interface Sample {
  db: Record<string, unknown>
  params: string[]
  flagNames: string[]
  langChanged: boolean
}

function samples(count: number): Sample[] {
  const rand = rng(12345)
  const pick = <T,>(list: T[]): T => list[Math.floor(rand() * list.length)]
  const bool = () => pick([true, false, undefined])
  const subset = <T,>(list: T[]) => list.filter(() => rand() < 0.5)
  return Array.from({ length: count }, () => ({
    db: {
      autoScrollToNewMessage: bool(), alwaysScrollToNewMessage: bool(), localNetworkMode: bool(), useExperimental: bool(), promptInfoInsideChat: bool(),
      account: pick([undefined, { useSync: true }, { useSync: false }]), dynamicAssets: bool(), showUnrecommended: bool(),
      aiModel: pick(['gpt4', 'reverse_proxy', 'openrouter', 'claude', 'gptx']), thinkingType: pick(['off', 'budget', 'adaptive']),
      deepseekThinkingType: pick(['off', 'enabled']), instructChatTemplate: pick(['chatml', 'jinja']), theme: pick(['', 'waifu', 'custom', 'customHTML']),
      colorSchemeName: pick(['custom', 'x']), textTheme: pick(['custom', 'standard']), font: pick(['custom', 'default']), showMemoryLimit: bool(),
      customQuotes: bool(), translator: pick(['', 'ko']), translatorType: pick(['google', 'deepl', 'deeplX', 'llm', 'bergamot']),
    },
    params: subset(PARAMS),
    flagNames: subset(FLAG_NAMES),
    langChanged: rand() < 0.5,
  }))
}

function contexts(sample: Sample) {
  const model = (flagValues: Record<string, number>) => ({ flags: sample.flagNames.map((n) => flagValues[n]), parameters: sample.params })
  const base = { id: 'x', name: 'x', provider: 0, format: 0, tokenizer: 0 }
  original.langState.changed = sample.langChanged
  const db = JSON.parse(JSON.stringify(sample.db))
  const oursDb = JSON.parse(JSON.stringify(sample.db))
  const originalCtx = { db, modelInfo: { ...base, ...model(original.LLMFlags) }, subModelInfo: { ...base, ...model(original.LLMFlags) } }
  const mineCtx = { db: oursDb, modelInfo: { ...base, ...model(myLLMFlags as unknown as Record<string, number>) }, subModelInfo: { ...base, ...model(myLLMFlags as unknown as Record<string, number>) }, langState: { changed: sample.langChanged } }
  return { originalCtx, mineCtx: mineCtx as unknown as SettingContext }
}

function flatten(items: SettingItem[]): SettingItem[] {
  return items.flatMap((i) => [i, ...(i.options?.children ? flatten(i.options.children) : [])])
}

describe('설정 항목 데이터: 원본과 같다', () => {
  for (const name of LISTS) {
    it(`${name}: 항목 수, 순서, 값`, () => {
      const orig = withoutBergamot(original.lists[name])
      const mineList = withoutExcludedValues((mine as unknown as Record<string, SettingItem[]>)[name])
      expect(mineList.length).toBe(orig.length)
      expect(mineList.map((i) => i.id)).toEqual(orig.map((i) => i.id))
      expect(shape(mineList)).toEqual(shape(orig))
    })
  }

  it('제외하는 기능: 번역기 bergamot 는 선택지에서 빠지고 excludedValues 에 남는다. 그 체크 칸 항목은 없다', () => {
    const origItems: any[] = original.lists.languageSettingsItems
    expect(origItems.some((i) => i.id === 'lang.bergamotHtml')).toBe(true)
    expect(origItems.find((i) => i.id === 'lang.translatorType').options.selectOptions.map((o: any) => o.value)).toContain('bergamot')
    const type = mine.languageSettingsItems.find((i) => i.id === 'lang.translatorType')!
    expect(type.options!.selectOptions!.map((o) => o.value)).not.toContain('bergamot')
    expect(type.options!.excludedValues).toEqual(['bergamot'])
    expect(mine.languageSettingsItems.some((i) => i.id === 'lang.bergamotHtml')).toBe(false)
    // 자동 번역(AGENTS.md 제외하는 기능 > 자동 번역): 원본에는 있는 두 체크 항목을 이쪽은 그리지 않는다
    expect(origItems.some((i) => i.id === 'lang.autoTranslate')).toBe(true)
    expect(origItems.some((i) => i.id === 'lang.autoTranslateCachedOnly')).toBe(true)
    expect(mine.findItem('lang.autoTranslate')).toBeUndefined()
    expect(mine.findItem('lang.autoTranslateCachedOnly')).toBeUndefined()
    // 그 밖의 목록·항목에는 excludedValues 가 없다
    const withExcluded = LISTS.flatMap((n) => flatten((mine as unknown as Record<string, SettingItem[]>)[n])).filter((i) => i.options?.excludedValues)
    expect(withExcluded.map((i) => i.id)).toEqual(['lang.translatorType'])
  })

  it('seedSetting, separateParametersItem', () => {
    expect(shape(mine.seedSetting)).toEqual(shape(original.seed))
    expect(shape(mine.separateParametersItem)).toEqual(shape(original.separate))
  })

  it('항목 수 표(파일마다)', () => {
    const counts = Object.fromEntries(LISTS.map((n) => [n, original.lists[n].length]))
    expect(counts).toEqual({
      accessibilitySettingsItems: 29, advancedSettingsItems: 70, basicParameterItems: 2, samplingParameterItems: 1, penaltyParameterItems: 3, modelSpecificParameterItems: 11,
      allBasicParameterItems: 18, chatFormatSettingsItems: 2, displayThemeSettingsItems: 11, displaySizeSettingsItems: 10, displayOtherSettingsItems: 32, displaySettingsItems: 53, languageSettingsItems: 21,
    })
  })

  it('조건: 같은 입력에 같은 결과(항목, 선택지, 조합 200개)', () => {
    const items = LISTS.flatMap((n) => withoutBergamot(original.lists[n])).concat([original.seed, original.separate])
    const mineItems = LISTS.flatMap((n) => (mine as unknown as Record<string, SettingItem[]>)[n]).concat([mine.seedSetting, mine.separateParametersItem])
    expect(mineItems.length).toBe(items.length)
    let checked = 0
    for (const sample of samples(200)) {
      const { originalCtx, mineCtx } = contexts(sample)
      items.forEach((orig: any, i: number) => {
        const m = mineItems[i]
        expect(!!m.condition).toBe(!!orig.condition)
        if (orig.condition) {
          expect(!!m.condition!(mineCtx), `${orig.id} 의 조건`).toBe(!!orig.condition(originalCtx))
          checked++
        }
        const origOptions = [...(orig.options?.selectOptions ?? []), ...(orig.options?.segmentOptions ?? [])]
        const mineOptions = [...(m.options?.selectOptions ?? []), ...(m.options?.segmentOptions ?? [])]
        origOptions.forEach((o: any, j: number) => {
          if (o.condition) {
            expect(!!mineOptions[j].condition!(mineCtx), `${orig.id} 의 선택지 ${j}`).toBe(!!o.condition(originalCtx))
            checked++
          }
        })
      })
    }
    expect(checked).toBeGreaterThan(1000)
  })

  it('customText: 같은 값에 같은 글', () => {
    const items = original.lists.displaySettingsItems
    const mineItems = mine.displaySettingsItems
    let checked = 0
    items.forEach((orig: any, i: number) => {
      if (typeof orig.options?.customText === 'function') {
        for (const value of [-5, -3, -1, 0, 1, 2, 3, 4, 5, 12.34, 40, 100]) {
          expect((mineItems[i].options!.customText as (v: number) => string)(value)).toBe(orig.options.customText(value))
          checked++
        }
      }
    })
    expect(checked).toBeGreaterThan(30)
  })

  it('getValue, setValue: 같은 DB 에 같은 결과(따옴표 항목)', () => {
    const items = original.lists.displayOtherSettingsItems.filter((i: any) => i.getValue)
    const mineItems = mine.displayOtherSettingsItems.filter((i) => i.getValue)
    expect(mineItems.length).toBe(4)
    expect(items.length).toBe(4)
    items.forEach((orig: any, i: number) => {
      for (const start of [undefined, ['a', 'b', 'c', 'd'], ['"', '"']]) {
        const dbOrig: any = { customQuotesData: start ? [...start] : undefined }
        const dbMine: any = { customQuotesData: start ? [...start] : undefined }
        expect(mineItems[i].getValue!(dbMine)).toEqual(orig.getValue(dbOrig))
        orig.setValue(dbOrig, 'Z')
        mineItems[i].setValue!(dbMine, 'Z')
        expect(dbMine).toEqual(dbOrig)
        expect(mineItems[i].getValue!(dbMine)).toEqual(orig.getValue(dbOrig))
      }
    })
  })

  it('getLabel, getSettingValue, setSettingValue(중첩 키): 원본과 같다', () => {
    const language = languageFor('en')
    const all: any[] = [...original.utils.getFullSettingsData(), ...withoutBergamot(original.lists.languageSettingsItems)]
    const mineAll = [...mine.getFullSettingsData(), ...mine.languageSettingsItems]
    all.forEach((orig, i) => {
      // 원본 getLabel 은 원본 모듈의 language(영어)를 읽는다.
      expect(myGetLabel(mineAll[i], language), orig.id).toBe(original.utils.getLabel(orig))
    })
    const nested = mineAll.find((i) => i.bindPath === 'deeplOptions.key')!
    const dbMine: any = {}
    expect(myGetSettingValue(nested, { db: dbMine } as SettingContext)).toBeUndefined()
    // 원본 setSettingValue 는 모듈 전역 DB 에 쓴다(원본 DBState). 이쪽은 컨텍스트의 DB 에 쓴다. 쓰는 규칙(없는 중간 객체를 만든다)만 직접 확인한다.
    mySetSettingValue(nested, 'k', { db: dbMine } as SettingContext, {} as never)
    expect(dbMine).toEqual({ deeplOptions: { key: 'k' } })
  })

  it('getFullSettingsData: 검색 결과가 같다', () => {
    const originalIds = (term: string) => original.utils.getFullSettingsData(term).map((i: any) => i.id)
    const mineIds = (term: string) => mine.getFullSettingsData(term).map((i) => i.id)
    expect(mineIds('')).toEqual(originalIds(''))
    expect(mineIds('').length).toBe(172)
    for (const term of ['theme', 'font', 'THEME', 'zzzz', 'sampling', 'quote', 'Top', 'ask', 'sidebar', 'context']) {
      expect(mineIds(term), term).toEqual(originalIds(term))
    }
  })

  it('findItem: 데이터의 모든 항목을 번호로 찾고, 없는 번호는 못 찾는다', () => {
    for (const orig of [...original.utils.getFullSettingsData(), ...withoutBergamot(original.lists.languageSettingsItems)]) {
      expect(mine.findItem(orig.id)?.id).toBe(orig.id)
    }
    expect(mine.findItem('lang.bergamotHtml')).toBeUndefined()
    expect(mine.findItem('params.separateParameters')?.type).toBe('custom')
    expect(mine.findItem('nope')).toBeUndefined()
    expect(flatten(mine.getFullSettingsData()).length).toBe(172)
  })
})
