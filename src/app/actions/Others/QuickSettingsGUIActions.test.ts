import { describe, expect, it } from 'vitest'
import { createActionRegistry } from '../../session/actions'
import { createTestSession } from '../../session/session.testkit'
import { BOT_SETTINGS_ACTION } from '../Setting/Pages/Bot/botSettingsModel'
import { OTHER_BOT_SETTINGS_ACTION } from '../Setting/Pages/OtherBot/otherBotSettingsModel'
import {
    QUICK_SETTINGS_GUI_ACTION as A,
    openQuickSettingsPage,
    registerQuickSettingsGUIActions,
} from './QuickSettingsGUIActions'

// 기대값은 원본 reference/src/lib/Others/QuickSettingsGUI.svelte 의 단추 onclick(번호 0, 1, 2)과 $effect 가 도는 자리(봇·그 밖의 봇 쪽)에서 구했다.
// 원본과 같은 모양인지는 parity/viewOthersQuickSettingsGUI.test.ts 가 원본을 mount 해 견준다.

function setup() {
    const t = createTestSession()
    const registry = createActionRegistry({ logger: t.logger })
    const calls: string[] = []
    // 쪽이 열릴 때 부르는 동작의 대역. 이름은 설정 쪽의 실제 동작 이름이다.
    registry.register({ name: BOT_SETTINGS_ACTION.open, touchesDatabase: false, run() { calls.push('bot') } })
    registry.register({ name: OTHER_BOT_SETTINGS_ACTION.open, touchesDatabase: false, run() { calls.push('otherBot') } })
    registerQuickSettingsGUIActions(registry)
    const select = async (index: unknown) => {
        const result = registry.start(t.session, A.selectPage, { index }, null)
        if (result.status === 'started') {
            await result.done
        }
        return result.status
    }
    return { t, registry, calls, select }
}

describe('QuickSettingsGUI 동작: 번호를 받아들이고 거절한다', () => {
    it('0, 1, 2 는 받아들인다', async () => {
        for (const index of [0, 1, 2]) {
            const s = setup()
            expect(await s.select(index)).toBe('started')
        }
    })

    it('0, 1, 2 밖의 번호, 글, 빈 인자는 거절한다', async () => {
        for (const bad of [3, -1, 0.5, '1', null, undefined]) {
            const s = setup()
            expect(await s.select(bad)).toBe('rejected')
            expect(s.t.session.stores.QuickSettings.index).toBe(0)
        }
    })
})

describe('QuickSettingsGUI 동작: 번호를 바꾼다', () => {
    it('고른 번호가 QuickSettings.index 에 들어간다', async () => {
        const s = setup()
        await s.select(2)
        expect(s.t.session.stores.QuickSettings.index).toBe(2)
    })

    it('번호가 바뀌면 그 쪽의 열릴 때 동작을 부른다(봇 쪽은 0, 그 밖의 봇 쪽은 1)', async () => {
        const s = setup()
        await s.select(1)
        expect(s.calls).toEqual(['otherBot'])
        await s.select(0)
        expect(s.calls).toEqual(['otherBot', 'bot'])
    })

    it('모듈 쪽(2)은 열릴 때 부를 동작이 없다', async () => {
        const s = setup()
        await s.select(2)
        expect(s.calls).toEqual([])
    })

    it('같은 번호를 다시 고르면 열릴 때 동작을 다시 부르지 않는다(원본은 컴포넌트가 남는다)', async () => {
        const s = setup()
        await s.select(1)
        await s.select(1)
        expect(s.calls).toEqual(['otherBot'])
    })

    it('열릴 때 동작이 등록돼 있지 않으면 아무 일도 없이 번호만 바뀐다', async () => {
        const t = createTestSession()
        const registry = createActionRegistry({ logger: t.logger })
        registerQuickSettingsGUIActions(registry)
        const result = registry.start(t.session, A.selectPage, { index: 0 }, null)
        expect(result.status).toBe('started')
        if (result.status === 'started') {
            await result.done
        }
        expect(t.session.stores.QuickSettings.index).toBe(0)
    })
})

describe('openQuickSettingsPage', () => {
    it('지금 번호의 쪽 동작을 부른다', async () => {
        const s = setup()
        s.t.session.stores.QuickSettings.index = 1
        await openQuickSettingsPage(s.registry, s.t.session)
        expect(s.calls).toEqual(['otherBot'])
    })

    it('모듈 쪽(2)이면 아무것도 부르지 않는다', async () => {
        const s = setup()
        s.t.session.stores.QuickSettings.index = 2
        await openQuickSettingsPage(s.registry, s.t.session)
        expect(s.calls).toEqual([])
    })
})
