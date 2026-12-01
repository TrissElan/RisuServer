import { describe, expect, it } from 'vitest'
import { createActionRegistry } from '../../session/actions'
import { createTestSession } from '../../session/session.testkit'
import type { Session } from '../../session/session'
import { MOBILE_BODY_ACTION } from './MobileBodyActions'
import { MOBILE_CHARACTERS_ACTION } from './MobileCharactersActions'
import { MOBILE_FOOTER_ACTION } from './MobileFooterActions'
import { MOBILE_HEADER_ACTION } from './MobileHeaderActions'
import { registerMobileActions } from './index'

// 기대값은 원본 reference/src/lib/Mobile 의 해당 컴포넌트 핸들러를 읽어 구했다(각 동작 파일 머리의 대응표).
function setup() {
    const t = createTestSession()
    const registry = createActionRegistry({ logger: t.logger })
    const calls: string[] = []
    const gate = { release: () => {}, wait: Promise.resolve() }
    registerMobileActions(registry, {
        logger: t.logger,
        changeChar: async (_s: Session, index: number) => {
            calls.push(`changeChar:${index}:start`)
            await gate.wait
            calls.push(`changeChar:${index}:end`)
        },
        addCharacter: async () => { calls.push('addCharacter') },
    })
    registry.register({ name: 'test/Parent.svelte#endGrid', run: () => { calls.push('endGrid') } })
    const run = async (name: string, args: unknown = null, input: unknown = null) => {
        const result = registry.start(t.session, name, args, input)
        if (result.status === 'started') {
            await result.done
        }
        return result
    }
    return { ...t, registry, calls, gate, run }
}

describe('MobileHeader 동작', () => {
    it('closeSideBar, openSideBar, closeChar, closeSettingsMenu 는 각각 스토어를 원본 값으로 맞춘다', async () => {
        const t = setup()
        const s = t.session.stores
        s.MobileSideBar.set(2)
        await t.run(MOBILE_HEADER_ACTION.closeSideBar)
        expect(s.MobileSideBar.get()).toBe(0)
        await t.run(MOBILE_HEADER_ACTION.openSideBar)
        expect(s.MobileSideBar.get()).toBe(1)
        s.selectedCharID.set(3)
        await t.run(MOBILE_HEADER_ACTION.closeChar)
        expect(s.selectedCharID.get()).toBe(-1)
        s.SettingsMenuIndex.set(4)
        await t.run(MOBILE_HEADER_ACTION.closeSettingsMenu)
        expect(s.SettingsMenuIndex.get()).toBe(-1)
    })

    it('setSearch: 입력 글을 MobileSearch 에 넣는다', async () => {
        const t = setup()
        await t.run(MOBILE_HEADER_ACTION.setSearch, null, 'ab c')
        expect(t.session.stores.MobileSearch.get()).toBe('ab c')
    })

    it('인자·입력이 틀리면 거절한다', async () => {
        const t = setup()
        expect((await t.run(MOBILE_HEADER_ACTION.setSearch, null, 3)).status).toBe('rejected')
        expect((await t.run(MOBILE_HEADER_ACTION.closeChar, { a: 1 })).status).toBe('rejected')
        expect((await t.run(MOBILE_HEADER_ACTION.openSideBar, null, 'x')).status).toBe('rejected')
    })
})

describe('MobileBody 동작', () => {
    it('setSideBar: 1, 2, 3 만 받는다', async () => {
        const t = setup()
        for (const value of [1, 2, 3]) {
            await t.run(MOBILE_BODY_ACTION.setSideBar, { value })
            expect(t.session.stores.MobileSideBar.get()).toBe(value)
        }
        expect((await t.run(MOBILE_BODY_ACTION.setSideBar, { value: 0 })).status).toBe('rejected')
        expect((await t.run(MOBILE_BODY_ACTION.setSideBar, { value: 4 })).status).toBe('rejected')
        expect((await t.run(MOBILE_BODY_ACTION.setSideBar, null)).status).toBe('rejected')
    })
})

describe('MobileFooter 동작', () => {
    it('setGUIStack: 0~2, setCharConfigSubMenu: 0~5', async () => {
        const t = setup()
        await t.run(MOBILE_FOOTER_ACTION.setGUIStack, { value: 2 })
        expect(t.session.stores.MobileGUIStack.get()).toBe(2)
        await t.run(MOBILE_FOOTER_ACTION.setCharConfigSubMenu, { value: 5 })
        expect(t.session.stores.CharConfigSubMenu.get()).toBe(5)
        expect((await t.run(MOBILE_FOOTER_ACTION.setGUIStack, { value: 3 })).status).toBe('rejected')
        expect((await t.run(MOBILE_FOOTER_ACTION.setCharConfigSubMenu, { value: 6 })).status).toBe('rejected')
        expect((await t.run(MOBILE_FOOTER_ACTION.setCharConfigSubMenu, { value: 1.5 })).status).toBe('rejected')
    })
})

describe('MobileCharacters 동작', () => {
    it('changeChar: changeChar 를 기다리지 않고 endGrid 를 부르고, 끝날 때 changeChar 를 기다린다(원본 86-89행 순서)', async () => {
        const t = setup()
        let release!: () => void
        t.gate.wait = new Promise<void>((resolve) => { release = resolve })
        const started = t.registry.start(t.session, MOBILE_CHARACTERS_ACTION.changeChar, { index: 2, endGrid: { name: 'test/Parent.svelte#endGrid' } }, null)
        expect(started.status).toBe('started')
        const done = started.status === 'started' ? started.done : Promise.resolve()
        for (let i = 0; i < 5; i++) {
            await Promise.resolve()
        }
        expect(t.calls).toEqual(['changeChar:2:start', 'endGrid'])
        release()
        await done
        expect(t.calls).toEqual(['changeChar:2:start', 'endGrid', 'changeChar:2:end'])
    })

    it('changeChar: endGrid 가 없으면 changeChar 만 부른다', async () => {
        const t = setup()
        await t.run(MOBILE_CHARACTERS_ACTION.changeChar, { index: 0, endGrid: null })
        expect(t.calls).toEqual(['changeChar:0:start', 'changeChar:0:end'])
    })

    it('changeChar 가 던져도 endGrid 는 부른다', async () => {
        const t = setup()
        const registry = createActionRegistry({ logger: t.logger })
        const calls: string[] = []
        registerMobileActions(registry, { logger: t.logger, changeChar: async () => { throw new Error('boom') }, addCharacter: async () => {} })
        registry.register({ name: 'test/Parent.svelte#endGrid', run: () => { calls.push('endGrid') } })
        const result = registry.start(t.session, MOBILE_CHARACTERS_ACTION.changeChar, { index: 1, endGrid: { name: 'test/Parent.svelte#endGrid' } }, null)
        if (result.status === 'started') {
            await result.done
        }
        expect(calls).toEqual(['endGrid'])
    })

    it('addCharacter: 연결된 addCharacter 를 부른다', async () => {
        const t = setup()
        await t.run(MOBILE_CHARACTERS_ACTION.addCharacter)
        expect(t.calls).toEqual(['addCharacter'])
    })

    it('인자가 틀리면 거절한다', async () => {
        const t = setup()
        expect((await t.run(MOBILE_CHARACTERS_ACTION.changeChar, { index: -1 })).status).toBe('rejected')
        expect((await t.run(MOBILE_CHARACTERS_ACTION.changeChar, { index: 'a' })).status).toBe('rejected')
        expect((await t.run(MOBILE_CHARACTERS_ACTION.changeChar, { index: 0, endGrid: 3 })).status).toBe('rejected')
        expect((await t.run(MOBILE_CHARACTERS_ACTION.addCharacter, { a: 1 })).status).toBe('rejected')
        expect(t.calls).toEqual([])
    })
})

describe('registerMobileActions', () => {
    it('동작 10개를 한 번씩 등록한다', () => {
        const t = setup()
        const names = t.registry.names().filter((n) => n.startsWith('lib/Mobile/'))
        expect(names.sort()).toEqual([
            ...Object.values(MOBILE_BODY_ACTION), ...Object.values(MOBILE_CHARACTERS_ACTION), ...Object.values(MOBILE_FOOTER_ACTION), ...Object.values(MOBILE_HEADER_ACTION),
        ].sort())
        expect(names).toHaveLength(10)
    })
})
