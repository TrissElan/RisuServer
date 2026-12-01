import { describe, expect, it } from 'vitest'
import { createActionRegistry } from '../../../app/session/actions'
import type { ActionRegistry } from '../../../app/session/actions'
import { createRunner, registerParentActions } from '../../../app/actions/core/parentActions.testkit'
import { createTestSession } from '../../../app/session/session.testkit'
import { registerTriggerV1DataActions, TRIGGER_V1_DATA_ACTION as A } from '../../../app/actions/SideBars/Scripts/TriggerV1DataActions'
import type { TriggerV1DataLocator } from '../../../app/actions/SideBars/Scripts/TriggerV1DataActions'
import type { Database } from '../../../domain/database'
import type { triggerscript } from '../../../domain/script'
import { languageFor } from '../../../shared/lang'
import { createTestView } from '../../core/view.testkit'
import { TriggerV1Data } from './TriggerV1Data'

// 기대값은 원본 reference/src/lib/SideBars/Scripts/TriggerV1Data.svelte 를 읽어 구했다. 원본 mount 와의 견주기는 parity/viewSideBarTriggerV1Data.test.ts.
const body = (h: string) => h.replace(/<!--\/?r:[^>]*-->/g, '')

const LOCATOR: TriggerV1DataLocator = { kind: 'character', charIndex: 0 }

function trigger(over: Partial<triggerscript> = {}): triggerscript {
    return { comment: 'My Trigger', type: 'start', conditions: [], effect: [], ...over }
}

function dbWith(value: triggerscript): Database {
    return { language: 'en', hotkeys: [], characters: [{ type: 'character', triggerscript: [value] }], modules: [] } as unknown as Database
}

async function render(value: triggerscript, extra: { lowLevelAble?: boolean, open?: boolean } = {}) {
    const t = createTestView({ db: dbWith(value) as never })
    if (extra.open) {
        t.session.local.store('lib/SideBars/Scripts/TriggerV1Data.svelte', 'open', () => false, 'character:0:0').set(true)
    }
    const got = body((await TriggerV1Data({ value, idx: 0, locator: LOCATOR, lowLevelAble: extra.lowLevelAble }, t.ctx)).html)
    return { t, got }
}

function setup(value: triggerscript) {
    const t = createTestSession({ db: dbWith(value) })
    const registry: ActionRegistry = createActionRegistry({ logger: t.logger })
    registerTriggerV1DataActions(registry, { logger: t.logger, getDatabase: () => t.db, getLanguage: () => languageFor('en') })
    const parent = registerParentActions(registry, ['onOpen', 'onClose', 'onRemove'])
    const run = createRunner(registry, t.session)
    const changed: string[] = []
    t.session.subscribe((c) => changed.push(...c.names))
    const dbTrigger = () => (t.db.characters[0] as unknown as { triggerscript: triggerscript[] }).triggerscript[0]
    return { ...t, registry, parent, run, changed, dbTrigger }
}

describe('TriggerV1Data 화면', () => {
    it('닫힘: 머리 줄만, 이름이 비면 Unnamed Trigger', async () => {
        const { got } = await render(trigger({ comment: '' }))
        expect(got).toContain('data-risu-idx2="0"')
        expect(got).toContain('<span>Unnamed Trigger</span>')
        expect(got).not.toContain('seperator')
    })

    it('머리 줄: 이름과 지우기 단추, 범위 class 는 원본이 단 요소에만', async () => {
        const { got } = await render(trigger())
        expect(got).toContain('<span>My Trigger</span>')
        expect(got).toContain('class="endflex valuer border-borderc svelte-mkzv15"')
        expect(got).toContain('class="valuer svelte-mkzv15"')
        expect(got).toContain('data-act="lib/SideBars/Scripts/TriggerV1Data.svelte#toggleOpen"')
        expect(got).toContain('data-act="lib/SideBars/Scripts/TriggerV1Data.svelte#remove"')
    })

    it('열림: 이름·종류·조건·효과 칸, 빈 목록 안내', async () => {
        const { got } = await render(trigger(), { open: true })
        expect(got).toContain('class="seperator p-2 svelte-mkzv15"')
        expect(got).toContain('>Name</span>')
        expect(got).toContain('>Type</span>')
        expect(got).toContain('Conditions')
        expect(got).toContain('Effects')
        expect(got).toContain('>Always</span>')
        expect(got).toContain('>No Effect</span>')
        expect(got).toContain('data-act="lib/SideBars/Scripts/TriggerV1Data.svelte#addCondition"')
        expect(got).toContain('data-act="lib/SideBars/Scripts/TriggerV1Data.svelte#addEffect"')
    })

    it('조건 exists: type2·value·depth 칸', async () => {
        const { got } = await render(trigger({ conditions: [{ type: 'exists', value: 'x', type2: 'strict', depth: 5 }] }), { open: true })
        expect(got).toContain('>Search Depth</span>')
        expect(got).toContain('data-act-change="lib/SideBars/Scripts/TriggerV1Data.svelte#setConditionType"')
        expect(got).toContain('data-args-change="{&quot;locator&quot;:{&quot;kind&quot;:&quot;character&quot;,&quot;charIndex&quot;:0},&quot;idx&quot;:0,&quot;conditionIndex&quot;:0}"')
        expect(got).toContain('type="number"')
    })

    it('조건 var: 이름 칸과 연산자, 연산자가 true 면 값 칸이 없다', async () => {
        const { got } = await render(trigger({ conditions: [{ type: 'var', var: 'v', value: '', operator: 'true' }] }), { open: true })
        expect(got).toContain('>Variable Name</span>')
        expect(got).toContain('>Truthy</option>')
        // 값 칸(TextAreaInput)은 연산자가 true 라 없다. 조건 종류 select 와 연산자 select 만.
        expect((got.match(/<textarea/g) ?? []).length).toBe(0)
    })

    it('조건 value: var 는 글칸, 연산자가 = 면 값 칸이 있다', async () => {
        const { got } = await render(trigger({ conditions: [{ type: 'value', var: 'a', value: 'b', operator: '=' }] }), { open: true })
        expect((got.match(/<textarea/g) ?? []).length).toBe(2)
    })

    it('효과 systemprompt: 위치·값 칸', async () => {
        const { got } = await render(trigger({ effect: [{ type: 'systemprompt', value: 'p', location: 'promptend' }] }), { open: true })
        expect(got).toContain('>Location</span>')
        expect(got).toContain('>End of Prompt</option>')
        expect(got).toContain('data-act-change="lib/SideBars/Scripts/TriggerV1Data.svelte#setEffectType"')
    })

    it('효과 setvar: 이름·연산자·값 칸', async () => {
        const { got } = await render(trigger({ effect: [{ type: 'setvar', var: 'v', value: 'x', operator: '+=' }] }), { open: true })
        expect(got).toContain('>Operator</span>')
        expect(got).toContain('>Add to Variable</option>')
    })

    it('효과 runLLM: 도움말과 결과 변수 칸', async () => {
        const { got } = await render(trigger({ effect: [{ type: 'runLLM', value: 'p', inputVar: 'r' }] }), { open: true })
        expect(got).toContain('data-act="lib/Others/Help.svelte#showHelp"')
        expect(got).toContain('>Variable to Store Result</span>')
    })

    it('맞지 않는 효과 경고: start 가 아닌데 systemprompt', async () => {
        const { got } = await render(trigger({ type: 'output', effect: [{ type: 'systemprompt', value: '', location: 'start' }] }), { open: true })
        expect(got).toContain('This effect doesn&#39;t works for this trigger type.')
    })

    it('낮은 수준 접근 경고: lowLevelAble 이 거짓이고 runLLM', async () => {
        const { got } = await render(trigger({ effect: [{ type: 'runLLM', value: '', inputVar: '' }] }), { open: true, lowLevelAble: false })
        expect(got).toContain('This trigger only works with Low Level Access.')
        const on = await render(trigger({ effect: [{ type: 'runLLM', value: '', inputVar: '' }] }), { open: true, lowLevelAble: true })
        expect(on.got).not.toContain('This trigger only works with Low Level Access.')
    })
})

describe('TriggerV1Data 동작', () => {
    it('addCondition: 기본 조건을 push 한다(72-81행)', async () => {
        const s = setup(trigger())
        await s.run(A.addCondition, { locator: LOCATOR, idx: 0 })
        expect(s.dbTrigger().conditions).toEqual([{ type: 'value', value: '', operator: 'true', var: '' }])
        expect(s.changed).toContain('DBState.characters')
    })

    it('removeCondition: 그 순번을 지운다(92-96행)', async () => {
        const s = setup(trigger({ conditions: [{ type: 'value', var: 'a', value: '', operator: '=' }, { type: 'value', var: 'b', value: '', operator: '=' }] }))
        await s.run(A.removeCondition, { locator: LOCATOR, idx: 0, conditionIndex: 0 })
        expect(s.dbTrigger().conditions).toEqual([{ type: 'value', var: 'b', value: '', operator: '=' }])
    })

    it('addEffect: start 면 systemprompt, 아니면 setvar(170-188행)', async () => {
        const start = setup(trigger({ type: 'start' }))
        await start.run(A.addEffect, { locator: LOCATOR, idx: 0 })
        expect(start.dbTrigger().effect).toEqual([{ type: 'systemprompt', value: '', location: 'historyend' }])
        const output = setup(trigger({ type: 'output' }))
        await output.run(A.addEffect, { locator: LOCATOR, idx: 0 })
        expect(output.dbTrigger().effect).toEqual([{ type: 'setvar', var: '', value: '', operator: '=' }])
    })

    it('removeEffect: 그 순번을 지운다(200-204행)', async () => {
        const s = setup(trigger({ effect: [{ type: 'stop' }, { type: 'command', value: '' }] }))
        await s.run(A.removeEffect, { locator: LOCATOR, idx: 0, effectIndex: 0 })
        expect(s.dbTrigger().effect).toEqual([{ type: 'command', value: '' }])
    })

    it('setConditionType: 종류에 맞는 기본 조건으로 바꾼다(99-123행)', async () => {
        const s = setup(trigger({ conditions: [{ type: 'value', var: 'a', value: 'b', operator: '=' }] }))
        await s.run(A.setConditionType, { locator: LOCATOR, idx: 0, conditionIndex: 0 }, 'exists')
        expect(s.dbTrigger().conditions[0]).toEqual({ type: 'exists', value: '', type2: 'loose', depth: 3 })
        await s.run(A.setConditionType, { locator: LOCATOR, idx: 0, conditionIndex: 0 }, 'chatindex')
        expect(s.dbTrigger().conditions[0]).toEqual({ type: 'chatindex', value: '', operator: '=' })
        await s.run(A.setConditionType, { locator: LOCATOR, idx: 0, conditionIndex: 0 }, 'var')
        expect(s.dbTrigger().conditions[0]).toEqual({ type: 'var', var: '', value: '', operator: '=' })
        expect((await s.run(A.setConditionType, { locator: LOCATOR, idx: 0, conditionIndex: 0 }, 'weird')).status).toBe('rejected')
    })

    it('setEffectType: 종류에 맞는 기본 효과로 바꾼다(207-314행)', async () => {
        const s = setup(trigger({ effect: [{ type: 'stop' }] }))
        await s.run(A.setEffectType, { locator: LOCATOR, idx: 0, effectIndex: 0 }, 'extractRegex')
        expect(s.dbTrigger().effect[0]).toEqual({ type: 'extractRegex', value: '', regex: '', flags: '', inputVar: '', result: '' })
        await s.run(A.setEffectType, { locator: LOCATOR, idx: 0, effectIndex: 0 }, 'showAlert')
        expect(s.dbTrigger().effect[0]).toEqual({ type: 'showAlert', alertType: 'normal', value: '', inputVar: '' })
        await s.run(A.setEffectType, { locator: LOCATOR, idx: 0, effectIndex: 0 }, 'cutchat')
        expect(s.dbTrigger().effect[0]).toEqual({ type: 'cutchat', start: '', end: '' })
        expect((await s.run(A.setEffectType, { locator: LOCATOR, idx: 0, effectIndex: 0 }, 'v2Header')).status).toBe('rejected')
    })

    it('setField: comment·type·조건·효과의 칸을 경로로 고친다', async () => {
        const s = setup(trigger({ conditions: [{ type: 'value', var: '', value: '', operator: '=' }], effect: [{ type: 'setvar', var: '', value: '', operator: '=' }] }))
        await s.run(A.setField, { locator: LOCATOR, idx: 0, path: ['comment'] }, 'New')
        expect(s.dbTrigger().comment).toBe('New')
        await s.run(A.setField, { locator: LOCATOR, idx: 0, path: ['type'] }, 'output')
        expect(s.dbTrigger().type).toBe('output')
        await s.run(A.setField, { locator: LOCATOR, idx: 0, path: ['conditions', 0, 'value'] }, 'cv')
        expect(s.dbTrigger().conditions[0]).toMatchObject({ value: 'cv' })
        await s.run(A.setField, { locator: LOCATOR, idx: 0, path: ['conditions', 0, 'depth'] }, 7)
        expect(s.dbTrigger().conditions[0]).toMatchObject({ depth: 7 })
        await s.run(A.setField, { locator: LOCATOR, idx: 0, path: ['effect', 0, 'inputVar'] }, 'iv')
        expect(s.dbTrigger().effect[0]).toMatchObject({ inputVar: 'iv' })
        expect(s.changed).toContain('DBState.characters')
    })

    it('setField: 목록에 없는 칸·맞지 않는 값은 거절한다', async () => {
        const s = setup(trigger())
        expect((await s.run(A.setField, { locator: LOCATOR, idx: 0, path: ['nope'] }, 'x')).status).toBe('rejected')
        // 값 검사는 run 안에서 한다(동작은 시작되지만 DB 는 바뀌지 않는다).
        await s.run(A.setField, { locator: LOCATOR, idx: 0, path: ['type'] }, 'weird')
        expect(s.dbTrigger().type).toBe('start')
        await s.run(A.setField, { locator: LOCATOR, idx: 0, path: ['comment'] }, 3)
        expect(s.dbTrigger().comment).toBe('My Trigger')
        await s.run(A.setField, { locator: LOCATOR, idx: 0, path: ['conditions', 0, 'value'] }, 'x')
        expect(s.dbTrigger().conditions).toEqual([])
    })

    it('toggleOpen: 열고 닫으며 onOpen·onClose 를 부른다(36-44행)', async () => {
        const s = setup(trigger())
        await s.run(A.toggleOpen, { locator: LOCATOR, idx: 0, onOpen: s.parent.ref('onOpen'), onClose: s.parent.ref('onClose') })
        expect(s.session.local.store('lib/SideBars/Scripts/TriggerV1Data.svelte', 'open', () => false, 'character:0:0').get()).toBe(true)
        expect(s.parent.events.map((e) => e.name)).toEqual(['onOpen'])
        await s.run(A.toggleOpen, { locator: LOCATOR, idx: 0, onOpen: s.parent.ref('onOpen'), onClose: s.parent.ref('onClose') })
        expect(s.session.local.store('lib/SideBars/Scripts/TriggerV1Data.svelte', 'open', () => false, 'character:0:0').get()).toBe(false)
        expect(s.parent.events.map((e) => e.name)).toEqual(['onOpen', 'onClose'])
    })

    it('remove: 확인을 받으면 닫혀 있을 때 onClose 뒤 onRemove 를 부른다(47-55행)', async () => {
        const s = setup(trigger({ comment: 'X' }))
        const confirms: string[] = []
        s.session.dialog.alertConfirm = async (msg: string) => { confirms.push(msg); return true }
        await s.run(A.remove, { locator: LOCATOR, idx: 0, onRemove: s.parent.ref('onRemove'), onClose: s.parent.ref('onClose') })
        expect(confirms).toEqual(['Do you really want to remove: X'])
        expect(s.parent.events.map((e) => e.name)).toEqual(['onClose', 'onRemove'])
    })

    it('remove: 확인을 거절하면 아무것도 부르지 않는다', async () => {
        const s = setup(trigger())
        s.session.dialog.alertConfirm = async () => false
        await s.run(A.remove, { locator: LOCATOR, idx: 0, onRemove: s.parent.ref('onRemove'), onClose: s.parent.ref('onClose') })
        expect(s.parent.events).toEqual([])
    })

    it('모듈 locator: 모듈의 trigger 를 고친다', async () => {
        const t = createTestSession({ db: { language: 'en', hotkeys: [], characters: [], modules: [{ id: 'm1', trigger: [trigger()] }] } as unknown as Database })
        const registry = createActionRegistry({ logger: t.logger })
        registerTriggerV1DataActions(registry, { logger: t.logger, getDatabase: () => t.db, getLanguage: () => languageFor('en') })
        const run = createRunner(registry, t.session)
        const changed: string[] = []
        t.session.subscribe((c) => changed.push(...c.names))
        await run(A.addCondition, { locator: { kind: 'module', moduleId: 'm1' }, idx: 0 })
        expect((t.db.modules[0].trigger as triggerscript[])[0].conditions).toHaveLength(1)
        expect(changed).toContain('DBState.modules')
    })
})
