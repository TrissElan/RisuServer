import { describe, expect, it } from 'vitest'
import { createModelCatalog } from '../../../../engine/llm/catalog/modelCatalog'
import { languageFor } from '../../../../shared/lang'
import { createActionRegistry } from '../../../session/actions'
import { createFakeDb, createTestSession } from '../../../session/session.testkit'
import { createSettingCatalogs } from '../../../setting/catalog'
import type { SettingEnv } from '../../../setting/env'
import { registerSettingWrapperActions } from './index'
import { SETTING_BUTTON_ACTION } from './SettingButtonActions'
import { SETTING_CHECK_ACTION } from './SettingCheckActions'
import { SETTING_NUMBER_ACTION } from './SettingNumberActions'
import { SETTING_SEGMENTED_ACTION } from './SettingSegmentedActions'
import { SETTING_SELECT_ACTION } from './SettingSelectActions'
import { SETTING_SLIDER_ACTION } from './SettingSliderActions'
import { SETTING_TEXT_ACTION } from './SettingTextActions'

// 기대값은 원본 reference/src/lib/Setting/Wrappers/*.svelte 의 쓰기 길(bind → setSettingValue)과 reference/src/ts/setting/*Data 의 항목을 읽어 구했다.
// 원본과 같은 모양인지는 parity/viewSettingWrapBasic.test.ts 가 원본을 mount 해 견준다.
function setup(dbExtra: Record<string, unknown> = {}) {
    const t = createTestSession({ db: createFakeDb(dbExtra as never) })
    const registry = createActionRegistry({ logger: t.logger })
    const catalog = createModelCatalog({ getSettings: () => t.db, getPluginModels: () => [], fetchModelList: async () => ({ json: async () => ({}) }) })
    const calls: string[] = []
    let customGui = false
    const env = {
        theme: { updateTextThemeAndCSS: () => { calls.push('updateTextThemeAndCSS') } },
        downloadFile: async () => { calls.push('downloadFile') },
        stores: { CustomGUISettingMenuStore: { get: () => customGui, set: (v: boolean) => { customGui = v } } },
    } as unknown as SettingEnv
    registerSettingWrapperActions(registry, { logger: t.logger, getDatabase: () => t.db, getLanguage: () => languageFor('en'), getModelInfo: catalog.getModelInfo, getEnv: () => env, catalogs: createSettingCatalogs() })
    const run = async (name: string, args: unknown, input: unknown = null) => {
        const result = registry.start(t.session, name, args, input)
        if (result.status === 'started') {
            await result.done
        }
        return result
    }
    return { ...t, registry, run, calls, customGui: () => customGui, db: t.db as unknown as Record<string, any> }
}

describe('Setting Wrapper 동작: 값 쓰기', () => {
    it('check: bindKey 칸에 쓴다', async () => {
        const t = setup({ swipe: false })
        expect((await t.run(SETTING_CHECK_ACTION.set, { id: 'acc.swipe' }, true)).status).toBe('started')
        expect(t.db.swipe).toBe(true)
    })

    it('text: 글을 쓴다. 중첩 키(bindPath)는 없는 중간 객체를 만든다', async () => {
        const t = setup({ additionalPrompt: '' })
        await t.run(SETTING_TEXT_ACTION.set, { id: 'adv.addPrompt' }, 'abc')
        expect(t.db.additionalPrompt).toBe('abc')
        await t.run(SETTING_TEXT_ACTION.set, { id: 'lang.deeplKey' }, 'k1')
        expect(t.db.deeplOptions).toEqual({ key: 'k1' })
    })

    it('number: 숫자를 쓴다. 숫자가 아니면 거절한다', async () => {
        const t = setup({ loreBookDepth: 3 })
        await t.run(SETTING_NUMBER_ACTION.set, { id: 'adv.lbDepth' }, 7)
        expect(t.db.loreBookDepth).toBe(7)
        expect((await t.run(SETTING_NUMBER_ACTION.set, { id: 'adv.lbDepth' }, 'x')).status).toBe('rejected')
        expect(t.db.loreBookDepth).toBe(7)
    })

    it('slider: 숫자를 쓰고 onChange 가 있으면 부른다(display.textAreaSize 는 DB 만 고친다)', async () => {
        const t = setup({ zoomsize: 100 })
        await t.run(SETTING_SLIDER_ACTION.set, { id: 'display.zoomsize' }, 120)
        expect(t.db.zoomsize).toBe(120)
    })

    it('select: 선택지에 있는 값만 받는다. onChange 는 값을 쓴 뒤 불린다', async () => {
        const t = setup({ gptVisionQuality: 'low', textTheme: 'standard' })
        await t.run(SETTING_SELECT_ACTION.set, { id: 'adv.visionQual' }, 'high')
        expect(t.db.gptVisionQuality).toBe('high')
        expect((await t.run(SETTING_SELECT_ACTION.set, { id: 'adv.visionQual' }, 'medium')).status).toBe('started')
        expect(t.db.gptVisionQuality).toBe('high')
        await t.run(SETTING_SELECT_ACTION.set, { id: 'display.textTheme' }, 'highcontrast')
        expect(t.db.textTheme).toBe('highcontrast')
        expect(t.calls).toEqual(['updateTextThemeAndCSS'])
    })

    it('같은 값이면 쓰지 않고 onChange 도 부르지 않는다(원본 write-back effect: val !== getSettingValue)', async () => {
        const t = setup({ textTheme: 'standard' })
        await t.run(SETTING_SELECT_ACTION.set, { id: 'display.textTheme' }, 'standard')
        expect(t.calls).toEqual([])
    })

    it('segmented: 선택지에 있는 값만 DB 의 bindKey 칸에 쓴다', async () => {
        const t = setup({ streamingDisplayOptimizationMode: 'off' })
        await t.run(SETTING_SEGMENTED_ACTION.set, { id: 'adv.streamingDisplayOpt' }, 'strong')
        expect(t.db.streamingDisplayOptimizationMode).toBe('strong')
        expect((await t.run(SETTING_SEGMENTED_ACTION.set, { id: 'adv.streamingDisplayOpt' }, 'weird')).status).toBe('started')
        expect(t.db.streamingDisplayOptimizationMode).toBe('strong')
        expect((await t.run(SETTING_SEGMENTED_ACTION.set, { id: 'adv.streamingDisplayOpt' }, true)).status).toBe('rejected')
    })
})

describe('Setting Wrapper 동작: 서버가 거르는 입력', () => {
    it('데이터에 없는 항목 번호는 거절한다(아무 DB 필드나 고칠 수 없다)', async () => {
        const t = setup({ swipe: false })
        for (const id of ['swipe', 'db.swipe', '__proto__', 'constructor', '']) {
            expect((await t.run(SETTING_CHECK_ACTION.set, { id }, true)).status, id).toBe('rejected')
        }
        expect((await t.run(SETTING_CHECK_ACTION.set, { bindKey: 'swipe' }, true)).status).toBe('rejected')
        expect((await t.run(SETTING_CHECK_ACTION.set, null, true)).status).toBe('rejected')
        expect(t.db.swipe).toBe(false)
    })

    it('항목 종류와 다른 동작은 거절한다', async () => {
        const t = setup({ swipe: false })
        expect((await t.run(SETTING_TEXT_ACTION.set, { id: 'acc.swipe' }, 'x')).status).toBe('rejected')
        expect((await t.run(SETTING_NUMBER_ACTION.set, { id: 'acc.swipe' }, 3)).status).toBe('rejected')
        expect((await t.run(SETTING_CHECK_ACTION.set, { id: 'adv.addPrompt' }, true)).status).toBe('rejected')
        expect(t.db.swipe).toBe(false)
    })

    it('입력 모양이 틀리면 거절한다', async () => {
        const t = setup({ swipe: false })
        expect((await t.run(SETTING_CHECK_ACTION.set, { id: 'acc.swipe' }, 'true')).status).toBe('rejected')
        expect((await t.run(SETTING_CHECK_ACTION.set, { id: 'acc.swipe' }, null)).status).toBe('rejected')
        expect(t.db.swipe).toBe(false)
    })
})

describe('Setting Wrapper 동작: button', () => {
    it('onClick 이 있는 항목은 눌릴 때 SettingEnv 를 받아 부른다', async () => {
        const t = setup({})
        expect(t.customGui()).toBe(false)
        expect((await t.run(SETTING_BUTTON_ACTION.click, { id: 'display.customGui' })).status).toBe('started')
        expect(t.customGui()).toBe(true)
    })

    it('버튼이 아닌 항목이나 없는 번호는 거절한다', async () => {
        const t = setup({})
        expect((await t.run(SETTING_BUTTON_ACTION.click, { id: 'acc.swipe' })).status).toBe('rejected')
        expect((await t.run(SETTING_BUTTON_ACTION.click, { id: 'nope' })).status).toBe('rejected')
        expect((await t.run(SETTING_BUTTON_ACTION.click, { id: 'display.customGui' }, 1)).status).toBe('rejected')
    })
})
