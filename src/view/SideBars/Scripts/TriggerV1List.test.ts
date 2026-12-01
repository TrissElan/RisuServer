import { describe, expect, it } from 'vitest'
import { createActionRegistry } from '../../../app/session/actions'
import type { ActionRegistry } from '../../../app/session/actions'
import { createRunner } from '../../../app/actions/core/parentActions.testkit'
import { registerTriggerV1ListActions, TRIGGER_V1_LIST_ACTION as A } from '../../../app/actions/SideBars/Scripts/TriggerV1ListActions'
import type { TriggerV1ListLocator } from '../../../app/actions/SideBars/Scripts/TriggerV1ListActions'
import type { Database } from '../../../domain/database'
import type { triggerscript } from '../../../domain/script'
import { createTestView } from '../../core/view.testkit'
import { TriggerV1List } from './TriggerV1List'

// 기대값은 원본 reference/src/lib/SideBars/Scripts/TriggerV1List.svelte 를 읽어 구했다. 원본 mount 와의 견주기는 parity/viewSideBarTriggerV1List.test.ts.
const body = (h: string) => h.replace(/<!--\/?r:[^>]*-->/g, '')

const LOCATOR: TriggerV1ListLocator = { kind: 'character', charIndex: 0 }

function trigger(over: Partial<triggerscript> = {}): triggerscript {
    return { comment: 'My Trigger', type: 'start', conditions: [], effect: [], ...over }
}

function dbWith(list: triggerscript[]): Database {
    return { language: 'en', hotkeys: [], characters: [{ type: 'character', triggerscript: list }], modules: [] } as unknown as Database
}

function setup(list: triggerscript[]) {
    const t = createTestView({ db: dbWith(list) as never })
    const registry: ActionRegistry = createActionRegistry({ logger: t.logger })
    registerTriggerV1ListActions(registry, { logger: t.logger, getDatabase: () => t.db })
    const run = createRunner(registry, t.session)
    const changed: string[] = []
    t.session.subscribe((c) => changed.push(...c.names))
    const dbList = () => (t.db.characters[0] as unknown as { triggerscript: triggerscript[] }).triggerscript
    const render = async (props: { value?: triggerscript[], lowLevelAble?: boolean } = {}) =>
        body((await TriggerV1List({ value: props.value ?? dbList(), locator: LOCATOR, lowLevelAble: props.lowLevelAble }, t.ctx)).html)
    return { ...t, registry, run, changed, dbList, render }
}

describe('TriggerV1List 화면', () => {
    it('빈 목록: No Scripts 와 더하기 단추', async () => {
        const s = setup([])
        const got = await s.render()
        expect(got).toContain('No Scripts')
        expect(got).toContain('class="contain w-full max-w-full mt-2 flex flex-col border-selected border-1 bg-darkbg rounded-md p-3"')
        expect(got).toContain('data-act="lib/SideBars/Scripts/TriggerV1List.svelte#add"')
        expect(got).toContain('lucide-plus')
    })

    it('항목이 있으면 TriggerV1Data 를 순서대로 그린다', async () => {
        const s = setup([trigger({ comment: 'A' }), trigger({ comment: 'B' })])
        const got = await s.render()
        expect(got).not.toContain('No Scripts')
        expect(got).toContain('<span>A</span>')
        expect(got).toContain('<span>B</span>')
        expect(got).toContain('data-risu-idx2="0"')
        expect(got).toContain('data-risu-idx2="1"')
        // 지우기 단추의 동작 인자에 그 순번이 실린다
        expect(got).toContain('&quot;index&quot;:0')
        expect(got).toContain('&quot;index&quot;:1')
    })

    it('DB 의 배열을 다시 읽는다(받은 value 가 낡아도)', async () => {
        const s = setup([trigger({ comment: 'FromDb' })])
        const got = await s.render({ value: [trigger({ comment: 'FromProp' })] })
        expect(got).toContain('<span>FromDb</span>')
        expect(got).not.toContain('<span>FromProp</span>')
    })

    it('lowLevelAble 을 TriggerV1Data 에 넘긴다', async () => {
        const s = setup([trigger({ effect: [{ type: 'runLLM', value: '', inputVar: '' }] })])
        // 항목을 열어야 경고가 보인다. TriggerV1Data 의 지역 상태를 켠다.
        s.session.local.store('lib/SideBars/Scripts/TriggerV1Data.svelte', 'open', () => false, 'character:0:0').set(true)
        const got = await s.render({ lowLevelAble: false })
        expect(got).toContain('This trigger only works with Low Level Access.')
        const on = await s.render({ lowLevelAble: true })
        expect(on).not.toContain('This trigger only works with Low Level Access.')
    })
})

describe('TriggerV1List 동작', () => {
    it('add: 기본 트리거를 push 한다(97-105행)', async () => {
        const s = setup([])
        await s.run(A.add, { locator: LOCATOR })
        expect(s.dbList()).toEqual([{ comment: '', type: 'start', conditions: [], effect: [] }])
        expect(s.changed).toContain('DBState.characters')
        // 다시 그리면 새 항목이 나온다
        expect(await s.render()).toContain('Unnamed Trigger')
    })

    it('remove: 그 순번을 지운다(87-91행)', async () => {
        const s = setup([trigger({ comment: 'A' }), trigger({ comment: 'B' })])
        await s.run(A.remove, { locator: LOCATOR, index: 0 })
        expect(s.dbList().map((t) => t.comment)).toEqual(['B'])
        expect(s.changed).toContain('DBState.characters')
    })

    it('remove: 범위 밖 순번은 아무것도 지우지 않는다', async () => {
        const s = setup([trigger({ comment: 'A' })])
        await s.run(A.remove, { locator: LOCATOR, index: 5 })
        expect(s.dbList().map((t) => t.comment)).toEqual(['A'])
    })

    it('reorder: order 순서로 배열을 다시 만든다(25-41행)', async () => {
        const s = setup([trigger({ comment: 'A' }), trigger({ comment: 'B' }), trigger({ comment: 'C' })])
        await s.run(A.reorder, { locator: LOCATOR, order: [2, 0, 1] })
        expect(s.dbList().map((t) => t.comment)).toEqual(['C', 'A', 'B'])
        expect(s.changed).toContain('DBState.characters')
    })

    it('reorder: 순열이 아니면 거절하거나 아무것도 바꾸지 않는다', async () => {
        const s = setup([trigger({ comment: 'A' }), trigger({ comment: 'B' })])
        // 같은 번호가 두 번 → 인자 검사에서 거절
        expect((await s.run(A.reorder, { locator: LOCATOR, order: [0, 0] })).status).toBe('rejected')
        // 정수가 아님 → 인자 검사에서 거절
        expect((await s.run(A.reorder, { locator: LOCATOR, order: [0, 'x'] })).status).toBe('rejected')
        // 길이가 다름 → 동작은 시작되지만 DB 는 그대로
        await s.run(A.reorder, { locator: LOCATOR, order: [0] })
        expect(s.dbList().map((t) => t.comment)).toEqual(['A', 'B'])
        // 범위 밖 → 동작은 시작되지만 DB 는 그대로
        await s.run(A.reorder, { locator: LOCATOR, order: [0, 5] })
        expect(s.dbList().map((t) => t.comment)).toEqual(['A', 'B'])
    })

    it('모듈 locator: 모듈의 trigger 를 고친다', async () => {
        const t = createTestView({ db: { language: 'en', hotkeys: [], characters: [], modules: [{ id: 'm1', trigger: [trigger({ comment: 'M' })] }] } as never })
        const registry = createActionRegistry({ logger: t.logger })
        registerTriggerV1ListActions(registry, { logger: t.logger, getDatabase: () => t.db })
        const run = createRunner(registry, t.session)
        const changed: string[] = []
        t.session.subscribe((c) => changed.push(...c.names))
        await run(A.add, { locator: { kind: 'module', moduleId: 'm1' } })
        expect((t.db.modules[0].trigger as triggerscript[]).map((x) => x.comment)).toEqual(['M', ''])
        expect(changed).toContain('DBState.modules')
    })
})
