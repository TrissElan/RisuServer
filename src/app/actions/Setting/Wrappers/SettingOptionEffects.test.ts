import { describe, expect, it } from 'vitest'
import { languageFor } from '../../../../shared/lang'
import { createFakeDb, createTestSession, flushMicrotasks } from '../../../session/session.testkit'
import { createSettingCatalogs } from '../../../setting/catalog'
import type { SettingEnv } from '../../../setting/env'
import { botSettingsLocalState } from '../Pages/Bot/botSettingsModel'
import { displaySettingsLocalState } from '../Pages/Display/DisplaySettingsActions'
import { attachSettingOptionEffects } from './SettingOptionEffects'

// 기대값은 원본 reference/src/lib/Setting/Wrappers/SettingSelect.svelte:25-44, SettingSegmented.svelte:24-34 의 $effect 와
// reference/src/lib/Setting/Settings.svelte:196-234(쪽 번호), Pages/BotSettings.svelte:494-496(submenu 1 에서 allBasicParameterItems 를 그린다)을 읽어 구했다.
// 원본 컴포넌트를 mount 해 DB 를 견주는 것은 parity/viewSettingWrapBasic.test.ts, viewSettingBot.test.ts 가 한다.
function setup(dbExtra: Record<string, unknown>, parameters: string[] = []) {
    const t = createTestSession({ db: createFakeDb({ aiModel: 'gpt4o', subModel: 'gpt4o', useLegacyGUI: false, ...dbExtra } as never) })
    const model = { id: 'x', name: 'x', provider: 0, format: 0, tokenizer: 0, flags: [], parameters } as never
    const names: string[][] = []
    t.session.subscribe((change) => { names.push(change.names) })
    const deps = {
        logger: t.logger,
        getDatabase: () => t.db,
        getLanguage: () => languageFor('en'),
        getModelInfo: () => model,
        getEnv: () => ({}) as SettingEnv,
        catalogs: createSettingCatalogs(),
    }
    const off = attachSettingOptionEffects(t.session, deps)
    const db = t.db as unknown as Record<string, any>
    // 쪽이 열린 상태를 만든다(설정 창 열림 + 메뉴 번호)
    const open = (index: number) => {
        t.session.stores.settingsOpen.set(true)
        t.session.stores.SettingsMenuIndex.set(index)
    }
    return { t, db, off, open, names, deps }
}

describe('attachSettingOptionEffects', () => {
    it('쪽 10(언어)을 열면 사라진 선택지의 값을 DB 에 쓰고 알린다. 다시 알림이 와도 더 쓰지 않는다', async () => {
        const s = setup({ translator: 'zh-TW', translatorType: 'deepl' })
        await flushMicrotasks()
        expect(s.db.translator).toBe('zh-TW')
        s.names.length = 0
        s.open(10)
        expect(s.db.translator).toBe('uk')
        await flushMicrotasks()
        // 알림이 갔다(DBState)
        expect(s.names.flat()).toContain('DBState')
        // 알림에 효과가 다시 돌았지만 판정이 같아 멈췄다: 더 이상 알림이 오지 않을 때까지 기다려 DBState 알림이 한 번뿐임을 본다
        for (let i = 0; i < 5; i++) {
            await flushMicrotasks()
        }
        expect(s.names.flat().filter((n) => n === 'DBState')).toHaveLength(1)
        expect(s.db.translator).toBe('uk')
    })

    it('붙인 직후에도 한 번 돈다(설정 창이 이미 열려 있고 쪽이 정해져 있을 때)', () => {
        const t = createTestSession({ db: createFakeDb({ translator: 'zh-TW', translatorType: 'deepl' } as never) })
        t.session.stores.settingsOpen.set(true)
        t.session.stores.SettingsMenuIndex.set(10)
        attachSettingOptionEffects(t.session, {
            logger: t.logger, getDatabase: () => t.db, getLanguage: () => languageFor('en'), getModelInfo: () => ({ flags: [], parameters: [] }) as never, getEnv: () => ({}) as SettingEnv, catalogs: createSettingCatalogs(),
        })
        expect((t.db as unknown as Record<string, unknown>).translator).toBe('uk')
    })

    it('제외 기능의 값(translatorType bergamot)은 쪽을 열어도 바꾸지 않는다', async () => {
        const s = setup({ translator: 'ko', translatorType: 'bergamot' })
        s.open(10)
        await flushMicrotasks()
        expect(s.db.translatorType).toBe('bergamot')
    })

    it('설정 창이 닫혀 있으면 바뀌지 않는다. 열면 바뀐다', async () => {
        const s = setup({ translator: 'zh-TW', translatorType: 'deepl' })
        s.t.session.stores.SettingsMenuIndex.set(10)
        await flushMicrotasks()
        expect(s.db.translator).toBe('zh-TW')
        s.t.session.stores.settingsOpen.set(true)
        expect(s.db.translator).toBe('uk')
    })

    it('다른 쪽의 항목은 바뀌지 않는다(쪽 11 에서 언어 쪽 값은 그대로)', async () => {
        const s = setup({ translator: 'zh-TW', translatorType: 'deepl' })
        s.open(11)
        await flushMicrotasks()
        expect(s.db.translator).toBe('zh-TW')
        s.t.session.stores.SettingsMenuIndex.set(10)
        expect(s.db.translator).toBe('uk')
    })

    it('DB 가 바뀌면 열려 있는 쪽의 효과가 다시 돈다(번역기를 google 에서 deepl 로 바꾸면 zh-TW 가 사라진다)', async () => {
        const s = setup({ translator: 'zh-TW', translatorType: 'google' })
        s.open(10)
        await flushMicrotasks()
        expect(s.db.translator).toBe('zh-TW')
        s.db.translatorType = 'deepl'
        s.t.session.notifyDatabaseChanged('translatorType')
        await flushMicrotasks()
        expect(s.db.translator).toBe('uk')
    })

    it('쪽 1(봇 설정): 탭(submenu)이 0 이면 매개변수 항목은 바뀌지 않고, 1 이면 바뀐다', async () => {
        const s = setup({ reasoningEffort: -1 }, ['reasoning_effort_min_medium'])
        botSettingsLocalState(s.t.session.local, s.db as never).submenu.set(0)
        s.open(1)
        await flushMicrotasks()
        expect(s.db.reasoningEffort).toBe(-1)
        botSettingsLocalState(s.t.session.local, s.db as never).submenu.set(1)
        await flushMicrotasks()
        expect(s.db.reasoningEffort).toBe(1)
    })

    it('쪽 1(봇 설정): 옛 GUI(submenu -1)는 매개변수 항목을 한꺼번에 그리므로 바뀐다', async () => {
        const s = setup({ reasoningEffort: -1, useLegacyGUI: true }, ['reasoning_effort_min_medium'])
        s.open(1)
        await flushMicrotasks()
        expect(s.db.reasoningEffort).toBe(1)
    })

    it('쪽 3(화면): 탭에 맞는 목록만 다룬다', async () => {
        // display.theme(select, 쪽 3 의 테마 목록) 대신 크기 목록의 select 가 없어도 탭이 정한 목록만 쓴다는 것을 본다: 탭 1(크기와 속도)에서는 테마 목록의 값을 건드리지 않는다.
        const s = setup({ theme: 'nope' })
        displaySettingsLocalState(s.t.session.local, s.db as never).submenu.set(1)
        s.open(3)
        await flushMicrotasks()
        expect(s.db.theme).toBe('nope')
        displaySettingsLocalState(s.t.session.local, s.db as never).submenu.set(0)
        await flushMicrotasks()
        expect(s.db.theme).not.toBe('nope')
    })

    it('돌려받은 함수로 떼면 더는 돌지 않는다', async () => {
        const s = setup({ translator: 'zh-TW', translatorType: 'deepl' })
        s.off()
        s.open(10)
        await flushMicrotasks()
        expect(s.db.translator).toBe('zh-TW')
    })

    it('항목의 onChange 가 던져도 동작은 끊기지 않고 오류가 기록된다', async () => {
        const s = setup({ translator: 'zh-TW', translatorType: 'deepl' })
        const original = s.deps.catalogs.for(languageFor('en')).findItem('lang.translatorLang')!
        const keep = original.onChange
        original.onChange = () => { throw new Error('boom') }
        try {
            s.open(10)
            await flushMicrotasks()
        } finally {
            original.onChange = keep
        }
        expect(s.db.translator).toBe('uk')
        expect(s.t.logger.errors.length).toBeGreaterThan(0)
    })
})
