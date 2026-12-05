import { describe, expect, it } from 'vitest'
import { createActionRegistry } from '../../session/actions'
import { createTestSession } from '../../session/session.testkit'
import { attachSettingsEffects, registerSettingsActions, SETTINGS_ACTION, settingsLocalState } from './SettingsActions'

// 기대값은 원본 reference/src/lib/Setting/Settings.svelte 의 핸들러(28-30, 40-190, 199-253행)를 읽어 구했다. 원본과 같은지는 parity/viewSettingWrapSettings.test.ts 가 견준다.
function setup(client?: { screenWidth: number, screenHeight: number, language: string, timeZone: string }) {
    const t = createTestSession({ client })
    const registry = createActionRegistry({ logger: t.logger })
    registerSettingsActions(registry, { logger: t.logger, getDatabase: () => t.db })
    const run = async (name: string, args: unknown, input: unknown = null) => {
        const result = registry.start(t.session, name, args, input)
        if (result.status === 'started') {
            await result.done
        }
        return result
    }
    return { ...t, registry, run }
}

describe('Settings 동작', () => {
    it('selectMenu: 메뉴 단추의 번호만 받는다(77 은 후원자 메뉴가 없으므로 거절)', async () => {
        const t = setup()
        for (const index of [0, 1, 2, 3, 4, 6, 10, 11, 12, 13, 14, 15, 16, 18, 19]) {
            expect((await t.run(SETTINGS_ACTION.selectMenu, { index })).status, String(index)).toBe('started')
            expect(t.session.stores.SettingsMenuIndex.get()).toBe(index)
        }
        for (const index of [-1, 5, 7, 8, 9, 17, 77, 1.5, '1']) {
            expect((await t.run(SETTINGS_ACTION.selectMenu, { index })).status, String(index)).toBe('rejected')
        }
    })

    it('프롬프트 프리셋(13)의 goBack 은 숨김 경로(1)로 빠지지 않고 기본 메뉴(16) 또는 직전 메뉴로 돌아간다', async () => {
        const wide = setup({ screenWidth: 1280, screenHeight: 800, language: 'en', timeZone: 'UTC' })
        // 왼쪽 메뉴에서 13으로 들어온 뒤 뒤로가기 -> 16(모델 관리)
        await wide.run(SETTINGS_ACTION.selectMenu, { index: 13 })
        expect(wide.session.stores.SettingsMenuIndex.get()).toBe(13)
        await wide.run(SETTINGS_ACTION.goBack, null)
        expect(wide.session.stores.SettingsMenuIndex.get()).toBe(16)

        // showLegacyModelSettings 가 꺼져 있으면 goPromptTemplate 후에도 숨김 경로(1)가 아닌 16으로 돌아간다
        await wide.run(SETTINGS_ACTION.goPromptTemplate, null)
        expect(wide.session.stores.SettingsMenuIndex.get()).toBe(13)
        await wide.run(SETTINGS_ACTION.goBack, null)
        expect(wide.session.stores.SettingsMenuIndex.get()).toBe(16)

        // showLegacyModelSettings 가 켜져 있고 goPromptTemplate 으로 진입했으면 1로 돌아간다
        wide.db.showLegacyModelSettings = true
        await wide.run(SETTINGS_ACTION.goPromptTemplate, null)
        await wide.run(SETTINGS_ACTION.goBack, null)
        expect(wide.session.stores.SettingsMenuIndex.get()).toBe(1)

        // 모바일(< 700)에서는 메뉴 목록(-1)으로 돌아간다
        const narrow = setup({ screenWidth: 600, screenHeight: 800, language: 'en', timeZone: 'UTC' })
        await narrow.run(SETTINGS_ACTION.selectMenu, { index: 13 })
        await narrow.run(SETTINGS_ACTION.goBack, null)
        expect(narrow.session.stores.SettingsMenuIndex.get()).toBe(-1)
    })

    it('closeSettings 는 창을 닫는다', async () => {
        const t = setup()
        t.session.stores.settingsOpen.set(true)
        await t.run(SETTINGS_ACTION.closeSettings, null)
        expect(t.session.stores.settingsOpen.get()).toBe(false)
    })

    it('closePane: 누를 때의 너비가 700 이상이면 창을 닫고, 미만이면 메뉴 목록(-1)으로 돌아간다', async () => {
        const wide = setup({ screenWidth: 1280, screenHeight: 800, language: 'en', timeZone: 'UTC' })
        wide.session.stores.settingsOpen.set(true)
        wide.session.stores.SettingsMenuIndex.set(3)
        await wide.run(SETTINGS_ACTION.closePane, null)
        expect(wide.session.stores.settingsOpen.get()).toBe(false)
        const narrow = setup({ screenWidth: 600, screenHeight: 800, language: 'en', timeZone: 'UTC' })
        narrow.session.stores.settingsOpen.set(true)
        narrow.session.stores.SettingsMenuIndex.set(3)
        await narrow.run(SETTINGS_ACTION.closePane, null)
        expect(narrow.session.stores.SettingsMenuIndex.get()).toBe(-1)
        expect(narrow.session.stores.settingsOpen.get()).toBe(true)
    })

    it('openEasyPanel 은 easyPanelStore.open 을 참으로 한다', async () => {
        const t = setup()
        await t.run(SETTINGS_ACTION.openEasyPanel, null)
        expect(t.session.stores.easyPanelStore.open).toBe(true)
    })

    it('pluginMenu: 번호와 id 가 맞는 메뉴의 콜백만 부른다', async () => {
        const t = setup()
        const calls: string[] = []
        t.session.stores.additionalSettingsMenu.push({ name: 'A', id: 'a', icon: '', iconType: 'html', callback: () => { calls.push('a') } })
        await t.run(SETTINGS_ACTION.pluginMenu, { index: 0, id: 'b' })
        await t.run(SETTINGS_ACTION.pluginMenu, { index: 3, id: 'a' })
        expect(calls).toEqual([])
        await t.run(SETTINGS_ACTION.pluginMenu, { index: 0, id: 'a' })
        expect(calls).toEqual(['a'])
        expect((await t.run(SETTINGS_ACTION.pluginMenu, { index: -1, id: 'a' })).status).toBe('rejected')
    })

    it('openLoreList: 입력 불리언으로 정하고 closeLoreList 로 끈다', async () => {
        const t = setup()
        const open = settingsLocalState(t.session.local).openLoreList
        await t.run(SETTINGS_ACTION.setOpenLoreList, null, true)
        expect(open.get()).toBe(true)
        await t.run(SETTINGS_ACTION.closeLoreList, null)
        expect(open.get()).toBe(false)
        expect((await t.run(SETTINGS_ACTION.setOpenLoreList, null, 'x')).status).toBe('rejected')
    })
})

describe('attachSettingsEffects (원본 28-30행)', () => {
    it('창이 열릴 때 너비 900 이상, 번호 -1, 모바일 GUI 아님이면 기본 메뉴(16: 모델 관리)로 한다', () => {
        const t = setup({ screenWidth: 1280, screenHeight: 800, language: 'en', timeZone: 'UTC' })
        attachSettingsEffects(t.session)
        t.session.stores.settingsOpen.set(true)
        expect(t.session.stores.SettingsMenuIndex.get()).toBe(16)
    })

    it('너비가 900 미만이거나 모바일 GUI 이거나 번호가 -1 이 아니면 바꾸지 않는다', () => {
        const narrow = setup({ screenWidth: 899, screenHeight: 800, language: 'en', timeZone: 'UTC' })
        attachSettingsEffects(narrow.session)
        narrow.session.stores.settingsOpen.set(true)
        expect(narrow.session.stores.SettingsMenuIndex.get()).toBe(-1)
        const mobile = setup({ screenWidth: 1280, screenHeight: 800, language: 'en', timeZone: 'UTC' })
        mobile.session.stores.MobileGUI.set(true)
        attachSettingsEffects(mobile.session)
        mobile.session.stores.settingsOpen.set(true)
        expect(mobile.session.stores.SettingsMenuIndex.get()).toBe(-1)
        const chosen = setup({ screenWidth: 1280, screenHeight: 800, language: 'en', timeZone: 'UTC' })
        chosen.session.stores.SettingsMenuIndex.set(6)
        attachSettingsEffects(chosen.session)
        chosen.session.stores.settingsOpen.set(true)
        expect(chosen.session.stores.SettingsMenuIndex.get()).toBe(6)
    })

    it('돌려받은 함수를 부르면 뗀다', () => {
        const t = setup({ screenWidth: 1280, screenHeight: 800, language: 'en', timeZone: 'UTC' })
        const detach = attachSettingsEffects(t.session)
        detach()
        t.session.stores.settingsOpen.set(true)
        expect(t.session.stores.SettingsMenuIndex.get()).toBe(-1)
    })
})
