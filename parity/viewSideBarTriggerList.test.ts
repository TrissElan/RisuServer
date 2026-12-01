// 화면의 원본 교차 확인: 트리거 목록(TriggerList).
// 원본 .svelte 를 parity 의 DOM(happy-dom)에 mount 해 그린 HTML 과, src/view/SideBars/Scripts/TriggerList 가 같은 상태로 만든 HTML 을 견준다.
// 원본의 value 는 부모가 bind:value 로 묶은 DB 의 트리거 배열이다. 이쪽은 같은 배열을 DB 에 넣고 locator 로 다시 읽는다.
// 원본 TriggerV1List 는 sortablejs 를 쓴다. 설치되어 있지 않으므로(바깥 세계) onMount 의 Sortable.create 가 돌도록 아무것도 하지 않는 대역으로 바꾼다.
// TriggerV2List 는 실제 원본 svelte 와 이쪽 화면 함수를 그대로 쓴다(대역을 두지 않는다).
// 단추·입력을 조작한 뒤의 모습은 양쪽에 같은 조작을 하고 다시 견준다(원본은 요소의 핸들러를 일으키고, 이쪽은 요소가 단 동작 표시를 서버에 보낸다).
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { registerTriggerListActions } from '../src/app/actions/SideBars/Scripts/TriggerListActions'
import { registerTriggerV1DataActions } from '../src/app/actions/SideBars/Scripts/TriggerV1DataActions'
import { registerTriggerV1ListActions } from '../src/app/actions/SideBars/Scripts/TriggerV1ListActions'
import { registerParentActions } from '../src/app/actions/core/parentActions.testkit'
import { registerAccordionActions } from '../src/app/actions/UI/AccordionActions'
import { registerUiGuiActions } from '../src/app/actions/UI/GUI'
import { languageFor } from '../src/shared/lang'
import { TriggerList } from '../src/view/SideBars/Scripts/TriggerList'
import { prepareOriginalDb } from './helpers/originalDb'
import { installAlertFake, queueAnswer, resetUi } from './helpers/ui'
import { diffMounted, formatDiffs } from './helpers/viewCompare'
import { loadOriginalComponent, mountOriginal } from './helpers/viewOriginal'
import type { MountedOriginal } from './helpers/viewOriginal'
import { createProjectPress, pressOriginal, pressProject } from './helpers/viewPress'
import type { PressTarget } from './helpers/viewPress'
import { createProjectView } from './helpers/viewProject'

const NOW = 1_700_000_000_000
const LOCATOR = { kind: 'character', charIndex: 0 }

let mounted: MountedOriginal | null = null
beforeAll(async () => {
    // 원본 TriggerV1List 는 sortablejs 를 쓴다. 설치되어 있지 않으므로(바깥 세계) onMount 의 Sortable.create 가 돌도록 아무것도 하지 않는 대역으로 바꾼다.
    vi.doMock('sortablejs', () => ({ default: { create: () => ({ destroy: () => {} }) } }))
    await loadOriginalComponent('lib/SideBars/Scripts/TriggerList.svelte')
    // TriggerList 의 {#await loadTriggerV1List()} 가 처음 그릴 때 바로 풀리도록 미리 불러 둔다.
    await loadOriginalComponent('lib/SideBars/Scripts/TriggerV1List.svelte')
}, 180_000)
afterEach(() => {
    mounted?.destroy()
    mounted = null
    resetUi()
})

const plain = <T>(v: T): T => JSON.parse(JSON.stringify(v ?? null))

function trigger(over: Record<string, unknown> = {}): Record<string, unknown> {
    return { comment: 'My Trigger', type: 'start', conditions: [], effect: [], ...over }
}

const v2Header = () => trigger({ comment: '', type: 'manual', effect: [{ type: 'v2Header', code: '', indent: 0 }] })
const newEvent = () => trigger({ comment: 'New Event', type: 'manual', effect: [] })
const luaTrigger = (code = '') => trigger({ comment: '', type: 'start', effect: [{ type: 'triggerlua', code }] })

interface SetupOptions {
    lowLevelAble?: boolean
    showDeprecated?: boolean
}

async function setup(value: Record<string, unknown>[], opts: SetupOptions = {}) {
    const Original = await loadOriginalComponent('lib/SideBars/Scripts/TriggerList.svelte')
    const db = await prepareOriginalDb({
        language: 'en', zoomsize: 100, hotkeys: [],
        showDeprecatedTriggerV1: opts.showDeprecated ?? false,
        characters: [{ type: 'character', triggerscript: plain(value) }],
    })
    // 원본의 value 는 부모가 bind:value 로 묶은 DB 의 배열이다. DB 의 반응형 배열을 그대로 넘겨야 핸들러가 값을 바꿨을 때 원본이 다시 그린다.
    const originalProps = {
        value: db.characters[0].triggerscript,
        lowLevelAble: opts.lowLevelAble ?? false,
    }
    mounted = await mountOriginal(Original, originalProps)
    const t = await createProjectView({ db: plain(db), now: NOW })
    const press = createProjectPress(t)
    registerUiGuiActions(press.registry, { logger: t.logger })
    registerAccordionActions(press.registry, { logger: t.logger })
    registerTriggerListActions(press.registry, { logger: t.logger, getDatabase: () => t.db, getLanguage: () => languageFor('en') })
    registerTriggerV1ListActions(press.registry, { logger: t.logger, getDatabase: () => t.db })
    registerTriggerV1DataActions(press.registry, { logger: t.logger, getDatabase: () => t.db, getLanguage: () => languageFor('en') })
    registerParentActions(press.registry, ['onOpen', 'onClose', 'onRemove'])
    const mineProps = {
        value: plain(value),
        lowLevelAble: opts.lowLevelAble ?? false,
        locator: LOCATOR,
    }
    const render = async () => (await TriggerList(mineProps, t.ctx)).html
    const original = mounted
    const dbList = () => (t.db.characters[0] as unknown as { triggerscript: Record<string, unknown>[] }).triggerscript
    return {
        t, press, db, original, render, dbList,
        async check() {
            // {#await loadTriggerV1List()} 가 풀릴 때까지 몇 번 더 기다린다.
            await original.settle()
            await original.settle()
            expect(formatDiffs(diffMounted(original.host, await render()))).toBe('')
        },
        async pressBoth(target: PressTarget, o: { event?: string, nth?: number, value?: unknown, answer?: string } = {}) {
            if (o.answer !== undefined) {
                queueAnswer(o.answer)
            }
            pressOriginal(original, target, { event: o.event, nth: o.nth, value: o.value })
            await original.settle()
            await pressProject(press, await render(), target, { event: o.event, nth: o.nth, value: o.value })
            // 이쪽 알림창은 이쪽 세션의 alertStore 로 답한다(원본 alertStore 와 별개다).
            t.session.stores.alertStore.set({ type: 'none', msg: o.answer ?? 'yes' })
            for (let i = 0; i < 6; i++) {
                await new Promise<void>((resolve) => setTimeout(resolve, 5))
            }
        },
    }
}

const button = (text: string) => (el: Element) => el.tagName === 'BUTTON' && (el.textContent ?? '').trim() === text
const textarea = (el: Element) => el.tagName === 'TEXTAREA'

describe('TriggerList: 원본과 같다', () => {
    it('기본(V1): V1·V2·Lua 단추, V1 경고, TriggerV1List', async () => {
        const p = await setup([])
        await p.check()
        expect(p.original.host.textContent).toContain('Trigger V1 is deprecated')
        expect(p.original.host.textContent).toContain('No Scripts')
    })

    it('V1 목록에 항목이 있으면 TriggerV1Data 를 그린다', async () => {
        const p = await setup([trigger({ comment: 'A' }), trigger({ comment: 'B' })])
        await p.check()
    })

    it('V2: V1 단추가 없고 V2 단추에 ring, TriggerV2List', async () => {
        const p = await setup([v2Header(), newEvent()])
        await p.check()
        expect(p.original.host.textContent).not.toContain('Trigger V1 is deprecated')
    })

    it('Lua: Lua 단추에 ring, 코드 칸과 도움말 단추', async () => {
        const p = await setup([luaTrigger('print(1)')])
        await p.check()
        expect(p.original.host.textContent).toContain('Help')
    })

    it('showDeprecatedTriggerV1 이 켜지면 V2 형식에서도 V1 단추가 나온다', async () => {
        const p = await setup([v2Header()], { showDeprecated: true })
        await p.check()
    })

    it('V2 단추를 누르면 확인 뒤 v2Header 와 New Event 로 바뀐다', async () => {
        await installAlertFake()
        const p = await setup([])
        await p.pressBoth(button('V2'), { answer: 'yes' })
        await p.check()
        expect(p.dbList()).toEqual([
            { comment: '', type: 'manual', conditions: [], effect: [{ type: 'v2Header', code: '', indent: 0 }] },
            { comment: 'New Event', type: 'manual', conditions: [], effect: [] },
        ])
    })

    it('V2 단추: 확인을 거절하면 그대로 둔다', async () => {
        await installAlertFake()
        const p = await setup([])
        await p.pressBoth(button('V2'), { answer: 'no' })
        await p.check()
        expect(p.dbList()).toEqual([])
    })

    it('Lua 단추를 누르면 빈 목록이면 확인 없이 lua 트리거 하나로 바뀐다', async () => {
        await installAlertFake()
        const p = await setup([])
        await p.pressBoth(button('Lua'), { answer: 'yes' })
        await p.check()
        expect(p.dbList()).toEqual([{ comment: '', type: 'start', conditions: [], effect: [{ type: 'triggerlua', code: '' }] }])
    })

    it('Lua 형식에서 V1 단추를 누르면 확인 뒤 빈 배열이 된다', async () => {
        await installAlertFake()
        // V1 단추는 v1Enabled 이거나 showDeprecatedTriggerV1 일 때만 나온다. Lua 형식에서는 후자로 보이게 한다.
        const p = await setup([luaTrigger()], { showDeprecated: true })
        await p.pressBoth(button('V1'), { answer: 'yes' })
        await p.check()
        expect(p.dbList()).toEqual([])
    })

    it('V2 형식에서 Lua 단추를 누르면 확인 뒤 lua 트리거 하나로 바뀐다', async () => {
        await installAlertFake()
        const p = await setup([v2Header(), newEvent()])
        await p.pressBoth(button('Lua'), { answer: 'yes' })
        await p.check()
        expect(p.dbList()).toEqual([{ comment: '', type: 'start', conditions: [], effect: [{ type: 'triggerlua', code: '' }] }])
    })

    it('Lua 코드 칸을 바꾸면 code 가 바뀐다', async () => {
        const p = await setup([luaTrigger('')])
        await p.pressBoth(textarea, { event: 'change', value: 'print("hi")' })
        await p.check()
        expect((p.dbList()[0].effect as Record<string, unknown>[])[0].code).toBe('print("hi")')
    })
})
