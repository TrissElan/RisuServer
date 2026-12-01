// 화면의 원본 교차 확인: 트리거 V1 목록(TriggerV1List).
// 원본 .svelte 를 parity 의 DOM(happy-dom)에 mount 해 그린 HTML 과, src/view/SideBars/Scripts/TriggerV1List 가 같은 상태로 만든 HTML 을 견준다.
// 원본의 value 는 부모(TriggerList)가 bind:value 로 묶은 DB 의 트리거 배열이다. 이쪽은 같은 배열을 DB 에 넣고 locator 로 다시 읽는다.
// 원본의 SortableJS(끌어서 순서 바꾸기)는 설치되어 있지 않다(바깥 세계). onMount 의 Sortable.create 가 돌도록 아무것도 하지 않는 대역으로 바꾼다.
// 단추를 조작한 뒤의 모습은 양쪽에 같은 조작을 하고 다시 견준다(원본은 요소의 핸들러를 일으키고, 이쪽은 요소가 단 동작 표시를 서버에 보낸다).
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { registerTriggerV1DataActions } from '../src/app/actions/SideBars/Scripts/TriggerV1DataActions'
import { registerTriggerV1ListActions } from '../src/app/actions/SideBars/Scripts/TriggerV1ListActions'
import { registerParentActions } from '../src/app/actions/core/parentActions.testkit'
import { registerAccordionActions } from '../src/app/actions/UI/AccordionActions'
import { registerUiGuiActions } from '../src/app/actions/UI/GUI'
import { languageFor } from '../src/shared/lang'
import { TriggerV1List } from '../src/view/SideBars/Scripts/TriggerV1List'
import { prepareOriginalDb } from './helpers/originalDb'
import { installAlertFake, queueAnswer } from './helpers/ui'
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
    await loadOriginalComponent('lib/SideBars/Scripts/TriggerV1List.svelte')
}, 180_000)
afterEach(() => {
    mounted?.destroy()
    mounted = null
})

const plain = <T>(v: T): T => JSON.parse(JSON.stringify(v ?? null))

function trigger(over: Record<string, unknown> = {}): Record<string, unknown> {
    return { comment: 'My Trigger', type: 'start', conditions: [], effect: [], ...over }
}

async function setup(list: Record<string, unknown>[], opts: { lowLevelAble?: boolean } = {}) {
    const Original = await loadOriginalComponent('lib/SideBars/Scripts/TriggerV1List.svelte')
    const db = await prepareOriginalDb({
        language: 'en', zoomsize: 100, hotkeys: [],
        characters: [{ type: 'character', triggerscript: plain(list) }],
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
    registerTriggerV1DataActions(press.registry, { logger: t.logger, getDatabase: () => t.db, getLanguage: () => languageFor('en') })
    registerTriggerV1ListActions(press.registry, { logger: t.logger, getDatabase: () => t.db })
    registerParentActions(press.registry, ['onOpen', 'onClose', 'onRemove'])
    const mineProps = {
        value: plain(list),
        locator: LOCATOR,
        lowLevelAble: opts.lowLevelAble ?? false,
    }
    const render = async () => (await TriggerV1List(mineProps, t.ctx)).html
    const original = mounted
    const dbList = () => (t.db.characters[0] as unknown as { triggerscript: Record<string, unknown>[] }).triggerscript
    return {
        t, press, db, original, render, dbList,
        async check() {
            expect(formatDiffs(diffMounted(original.host, await render()))).toBe('')
        },
        async pressBoth(target: PressTarget, o: { event?: string, nth?: number, value?: unknown } = {}) {
            pressOriginal(original, target, { event: o.event, nth: o.nth, value: o.value })
            await original.settle()
            await pressProject(press, await render(), target, { event: o.event, nth: o.nth, value: o.value })
            for (let i = 0; i < 6; i++) {
                await new Promise<void>((resolve) => setTimeout(resolve, 5))
            }
        },
    }
}

const plusButton = (el: Element) => el.tagName === 'BUTTON' && el.querySelector('svg.lucide-plus') !== null
const headerButton = (text: string) => (el: Element) => el.tagName === 'BUTTON' && (el.textContent ?? '').trim() === text
const removeButton = (el: Element) => el.tagName === 'BUTTON' && el.querySelector('svg.lucide-x') !== null

describe('TriggerV1List: 원본과 같다', () => {
    it('빈 목록', async () => {
        const p = await setup([])
        await p.check()
        expect(p.original.host.textContent).toContain('No Scripts')
    })

    it('항목이 있으면 TriggerV1Data 를 순서대로 그린다', async () => {
        const p = await setup([trigger({ comment: 'A' }), trigger({ comment: 'B' })])
        await p.check()
    })

    it('항목을 열면 칸이 나온다', async () => {
        const p = await setup([trigger({ comment: 'A' })])
        await p.pressBoth(headerButton('A'))
        await p.check()
    })

    it('더하기 단추를 누르면 기본 트리거가 붙는다', async () => {
        const p = await setup([])
        await p.pressBoth(plusButton)
        await p.check()
        expect(p.dbList()).toEqual([{ comment: '', type: 'start', conditions: [], effect: [] }])
    })

    it('지우기 단추: 확인을 받으면 그 항목이 사라진다', async () => {
        await installAlertFake()
        const p = await setup([trigger({ comment: 'A' }), trigger({ comment: 'B' })])
        queueAnswer('yes')
        pressOriginal(p.original, removeButton, { event: 'click', nth: 0 })
        await p.original.settle()
        await pressProject(p.press, await p.render(), removeButton, { event: 'click', nth: 0 })
        // 이쪽 알림창은 이쪽 세션의 alertStore 로 답한다(원본 alertStore 와 별개다).
        p.t.session.stores.alertStore.set({ type: 'none', msg: 'yes' })
        for (let i = 0; i < 6; i++) {
            await new Promise<void>((resolve) => setTimeout(resolve, 5))
        }
        await p.check()
        expect(p.dbList().map((t) => t.comment)).toEqual(['B'])
    })
})
