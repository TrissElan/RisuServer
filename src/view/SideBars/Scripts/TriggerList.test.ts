import { describe, expect, it } from 'vitest'
import { createActionRegistry } from '../../../app/session/actions'
import type { ActionRegistry } from '../../../app/session/actions'
import { createRunner } from '../../../app/actions/core/parentActions.testkit'
import { createTestSession } from '../../../app/session/session.testkit'
import { registerTriggerListActions, TRIGGER_LIST_ACTION as A } from '../../../app/actions/SideBars/Scripts/TriggerListActions'
import type { TriggerListLocator } from '../../../app/actions/SideBars/Scripts/TriggerListActions'
import type { Database } from '../../../domain/database'
import type { triggerscript } from '../../../domain/script'
import { languageFor } from '../../../shared/lang'
import { createTestView } from '../../core/view.testkit'
import { TriggerList } from './TriggerList'

// 기대값은 원본 reference/src/lib/SideBars/Scripts/TriggerList.svelte 를 읽어 구했다. 원본 mount 와의 견주기는 parity/viewSideBarTriggerList.test.ts.
const body = (h: string) => h.replace(/<!--\/?r:[^>]*-->/g, '')

const LOCATOR: TriggerListLocator = { kind: 'character', charIndex: 0 }

function trigger(over: Partial<triggerscript> = {}): triggerscript {
    return { comment: 'My Trigger', type: 'start', conditions: [], effect: [], ...over }
}

function dbWith(value: triggerscript[], extra: Partial<Database> = {}): Database {
    return { language: 'en', hotkeys: [], characters: [{ type: 'character', triggerscript: value }], modules: [], ...extra } as unknown as Database
}

async function render(value: triggerscript[], extra: { lowLevelAble?: boolean, showDeprecated?: boolean } = {}) {
    const db = dbWith(value, extra.showDeprecated ? { showDeprecatedTriggerV1: true } : {})
    const t = createTestView({ db: db as never })
    const got = body((await TriggerList({
        value,
        locator: LOCATOR,
        lowLevelAble: extra.lowLevelAble,
    }, t.ctx)).html)
    return { t, got }
}

function setup(value: triggerscript[]) {
    const t = createTestSession({ db: dbWith(value) })
    const registry: ActionRegistry = createActionRegistry({ logger: t.logger })
    registerTriggerListActions(registry, { logger: t.logger, getDatabase: () => t.db, getLanguage: () => languageFor('en') })
    const run = createRunner(registry, t.session)
    const changed: string[] = []
    t.session.subscribe((c) => changed.push(...c.names))
    const dbList = () => (t.db.characters[0] as unknown as { triggerscript: triggerscript[] }).triggerscript
    return { ...t, registry, run, changed, dbList }
}

describe('TriggerList 화면', () => {
    it('기본(V1): V1 단추에 ring, V2·Lua 단추, V1 경고, TriggerV1List', async () => {
        const { got } = await render([])
        expect(got).toContain('class="flex items-start mt-2 gap-2"')
        expect(got).toContain('class="bg-bgcolor py-1 rounded-md text-sm px-2 ring-1"')
        expect(got).toContain('data-act="lib/SideBars/Scripts/TriggerList.svelte#switchV1"')
        expect(got).toContain('data-act="lib/SideBars/Scripts/TriggerList.svelte#switchV2"')
        expect(got).toContain('data-act="lib/SideBars/Scripts/TriggerList.svelte#switchLua"')
        expect(got).toContain('<span class="text-draculared">Trigger V1 is deprecated. It might be removed in the future.</span>')
        // TriggerV1List(빈 목록)
        expect(got).toContain('No Scripts')
        expect(got).toContain('data-act="lib/SideBars/Scripts/TriggerV1List.svelte#add"')
    })

    it('V2: V1 단추가 없고 V2 단추에 ring, 경고 없음, TriggerV2List', async () => {
        const { got } = await render([
            trigger({ comment: '', type: 'manual', effect: [{ type: 'v2Header', code: '', indent: 0 }] }),
            trigger({ comment: 'New Event', type: 'manual', effect: [] }),
        ])
        expect(got).not.toContain('data-act="lib/SideBars/Scripts/TriggerList.svelte#switchV1"')
        expect(got).toContain('data-act="lib/SideBars/Scripts/TriggerList.svelte#switchV2"')
        expect(got).toContain('class="bg-bgcolor py-1 rounded-md text-sm px-2 ring-1"')
        expect(got).not.toContain('text-draculared')
        // 실제 TriggerV2List 의 닫힌 상태(원본 2307-2320행): Edit 단추 하나
        expect(got).toContain('class="contain w-full max-w-full mt-2 flex flex-col border-selected border-1 bg-darkbg rounded-md"')
        expect(got).toContain('data-act="lib/SideBars/Scripts/TriggerV2List.svelte#open"')
        expect(got).toContain('>Edit</button>')
    })

    it('Lua: Lua 단추에 ring, 경고 없음, 코드 칸과 도움말 단추', async () => {
        const { got } = await render([trigger({ comment: '', type: 'start', effect: [{ type: 'triggerlua', code: 'print(1)' }] })])
        expect(got).not.toContain('data-act="lib/SideBars/Scripts/TriggerList.svelte#switchV1"')
        expect(got).toContain('data-act="lib/SideBars/Scripts/TriggerList.svelte#switchLua"')
        expect(got).toContain('class="bg-bgcolor py-1 rounded-md text-sm px-2 ring-1"')
        expect(got).not.toContain('text-draculared')
        expect(got).toContain('print(1)')
        expect(got).toContain('data-act-change="lib/UI/GUI/TextAreaInput.svelte#change"')
        expect(got).toContain('data-client="open-url" data-client-arg="/hub-proxy/redirect/docs/lua"')
        expect(got).toContain('>Help</button>')
    })

    it('showDeprecatedTriggerV1 이 켜지면 V2 형식에서도 V1 단추가 ring 없이 나온다', async () => {
        const { got } = await render([
            trigger({ comment: '', type: 'manual', effect: [{ type: 'v2Header', code: '', indent: 0 }] }),
        ], { showDeprecated: true })
        expect(got).toContain('data-act="lib/SideBars/Scripts/TriggerList.svelte#switchV1"')
        // V1 단추는 ring 없이, V2 단추는 ring 으로
        expect(got).toContain('class="bg-bgcolor py-1 rounded-md text-sm px-2"')
        expect(got).toContain('class="bg-bgcolor py-1 rounded-md text-sm px-2 ring-1"')
    })
})

describe('TriggerList 동작', () => {
    it('switchV1: V1 이 아닌 형식이면 확인 뒤 빈 배열로 바꾼다(25-35행)', async () => {
        const s = setup([trigger({ effect: [{ type: 'triggerlua', code: '' }] })])
        const confirms: string[] = []
        s.session.dialog.alertConfirm = async (msg: string) => { confirms.push(msg); return true }
        await s.run(A.switchV1, { locator: LOCATOR })
        expect(confirms).toEqual(['If you change the trigger type, current triggers will be lost. Do you want to continue?'])
        expect(s.dbList()).toEqual([])
        expect(s.changed).toContain('DBState.characters')
    })

    it('switchV1: V1 형식이면 아무것도 하지 않는다', async () => {
        const s = setup([trigger()])
        let asked = false
        s.session.dialog.alertConfirm = async () => { asked = true; return true }
        await s.run(A.switchV1, { locator: LOCATOR })
        expect(asked).toBe(false)
        expect(s.dbList()).toHaveLength(1)
    })

    it('switchV2: 확인 뒤 v2Header 와 New Event 로 바꾼다(39-63행)', async () => {
        const s = setup([])
        s.session.dialog.alertConfirm = async () => true
        await s.run(A.switchV2, { locator: LOCATOR })
        expect(s.dbList()).toEqual([
            { comment: '', type: 'manual', conditions: [], effect: [{ type: 'v2Header', code: '', indent: 0 }] },
            { comment: 'New Event', type: 'manual', conditions: [], effect: [] },
        ])
        expect(s.changed).toContain('DBState.characters')
    })

    it('switchV2: 확인을 거절하면 그대로 둔다', async () => {
        const s = setup([])
        s.session.dialog.alertConfirm = async () => false
        await s.run(A.switchV2, { locator: LOCATOR })
        expect(s.dbList()).toEqual([])
    })

    it('switchLua: 빈 목록이면 확인 없이 lua 트리거 하나로 바꾼다(64-83행)', async () => {
        const s = setup([])
        let asked = false
        s.session.dialog.alertConfirm = async () => { asked = true; return true }
        await s.run(A.switchLua, { locator: LOCATOR })
        expect(asked).toBe(false)
        expect(s.dbList()).toEqual([{ comment: '', type: 'start', conditions: [], effect: [{ type: 'triggerlua', code: '' }] }])
        expect(s.changed).toContain('DBState.characters')
    })

    it('switchLua: 내용이 있으면 확인을 받는다', async () => {
        const s = setup([trigger()])
        s.session.dialog.alertConfirm = async () => false
        await s.run(A.switchLua, { locator: LOCATOR })
        expect(s.dbList()).toHaveLength(1)
        expect(s.dbList()[0].effect).toEqual([])
    })

    it('setLuaCode: lua 효과의 code 를 고친다(89행)', async () => {
        const s = setup([trigger({ effect: [{ type: 'triggerlua', code: '' }] })])
        await s.run(A.setLuaCode, { locator: LOCATOR }, 'print("hi")')
        expect((s.dbList()[0].effect[0] as { code: string }).code).toBe('print("hi")')
        expect(s.changed).toContain('DBState.characters')
    })

    it('setLuaCode: lua 효과가 아니면 아무것도 하지 않는다', async () => {
        const s = setup([trigger({ effect: [{ type: 'stop' }] })])
        await s.run(A.setLuaCode, { locator: LOCATOR }, 'x')
        expect(s.dbList()[0].effect).toEqual([{ type: 'stop' }])
    })

    it('모듈 locator: 모듈의 trigger 를 바꾼다', async () => {
        const t = createTestSession({ db: { language: 'en', hotkeys: [], characters: [], modules: [{ id: 'm1', trigger: [] }] } as unknown as Database })
        const registry = createActionRegistry({ logger: t.logger })
        registerTriggerListActions(registry, { logger: t.logger, getDatabase: () => t.db, getLanguage: () => languageFor('en') })
        const run = createRunner(registry, t.session)
        const changed: string[] = []
        t.session.subscribe((c) => changed.push(...c.names))
        t.session.dialog.alertConfirm = async () => true
        await run(A.switchV2, { locator: { kind: 'module', moduleId: 'm1' } })
        expect((t.db.modules[0].trigger as triggerscript[])[0].effect).toEqual([{ type: 'v2Header', code: '', indent: 0 }])
        expect(changed).toContain('DBState.modules')
    })
})
