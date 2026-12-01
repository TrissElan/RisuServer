// 화면의 원본 교차 확인: 트리거 V1 편집 줄(TriggerV1Data).
// 원본 .svelte 를 parity 의 DOM(happy-dom)에 mount 해 그린 HTML 과, src/view/SideBars/Scripts/TriggerV1Data 가 같은 상태로 만든 HTML 을 견준다.
// 원본의 value 는 부모가 bind:value 로 묶은 DB 의 트리거다. 이쪽은 같은 트리거를 DB 에 넣고 locator+idx 로 다시 읽는다.
// 단추·입력을 조작한 뒤의 모습은 양쪽에 같은 조작을 하고 다시 견준다(원본은 요소의 핸들러를 일으키고, 이쪽은 요소가 단 동작 표시를 서버에 보낸다).
import { afterEach, describe, expect, it } from 'vitest'
import { registerTriggerV1DataActions } from '../src/app/actions/SideBars/Scripts/TriggerV1DataActions'
import { registerParentActions } from '../src/app/actions/core/parentActions.testkit'
import { registerAccordionActions } from '../src/app/actions/UI/AccordionActions'
import { registerUiGuiActions } from '../src/app/actions/UI/GUI'
import { languageFor } from '../src/shared/lang'
import { TriggerV1Data } from '../src/view/SideBars/Scripts/TriggerV1Data'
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
afterEach(() => {
    mounted?.destroy()
    mounted = null
})

const plain = <T>(v: T): T => JSON.parse(JSON.stringify(v ?? null))

function trigger(over: Record<string, unknown> = {}): Record<string, unknown> {
    return { comment: 'My Trigger', type: 'start', conditions: [], effect: [], ...over }
}

interface SetupOptions {
    lowLevelAble?: boolean
}

async function setup(value: Record<string, unknown>, opts: SetupOptions = {}) {
    const Original = await loadOriginalComponent('lib/SideBars/Scripts/TriggerV1Data.svelte')
    const db = await prepareOriginalDb({
        language: 'en', zoomsize: 100, hotkeys: [],
        characters: [{ type: 'character', triggerscript: [plain(value)] }],
    })
    const originalCalls: string[] = []
    // 원본의 value 는 부모가 bind:value 로 묶은 DB 의 트리거다. DB 의 반응형 객체를 그대로 넘겨야
    // 핸들러가 값을 바꿨을 때 원본이 다시 그린다(plain 복사본을 넘기면 반응하지 않아 화면이 그대로다).
    const originalProps = {
        value: db.characters[0].triggerscript[0],
        idx: 0,
        lowLevelAble: opts.lowLevelAble ?? false,
        onOpen: () => originalCalls.push('onOpen'),
        onClose: () => originalCalls.push('onClose'),
        onRemove: () => originalCalls.push('onRemove'),
    }
    mounted = await mountOriginal(Original, originalProps)
    const t = await createProjectView({ db: plain(db), now: NOW })
    const press = createProjectPress(t)
    registerUiGuiActions(press.registry, { logger: t.logger })
    registerAccordionActions(press.registry, { logger: t.logger })
    registerTriggerV1DataActions(press.registry, { logger: t.logger, getDatabase: () => t.db, getLanguage: () => languageFor('en') })
    const parent = registerParentActions(press.registry, ['onOpen', 'onClose', 'onRemove'])
    const mineProps = {
        value: plain(value),
        idx: 0,
        locator: LOCATOR,
        lowLevelAble: opts.lowLevelAble ?? false,
        onOpen: parent.ref('onOpen'),
        onClose: parent.ref('onClose'),
        onRemove: parent.ref('onRemove'),
    }
    const render = async () => (await TriggerV1Data(mineProps, t.ctx)).html
    const original = mounted
    const dbTrigger = () => (t.db.characters[0] as unknown as { triggerscript: Record<string, unknown>[] }).triggerscript[0]
    return {
        t, press, db, original, render, originalCalls, parent, dbTrigger,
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

const headerButton = (el: Element) => el.tagName === 'BUTTON' && (el.textContent ?? '').trim() === 'My Trigger'
const plusButtons = (el: Element) => el.tagName === 'BUTTON' && el.querySelector('svg.lucide-plus') !== null

// happy-dom 의 :checked 는 INPUT 만 맞추고 OPTION 은 맞추지 못한다. 원본 SelectInput 의 bind:value 는
// select.querySelector(':checked') 로 고른 option 을 읽으므로, 그대로 두면 종류를 바꿔도 첫 option 을 읽는다.
// 실제 브라우저처럼 고른 option 을 읽도록 그 select 에서만 :checked 를 바로잡는다(원본 코드는 건드리지 않는다).
function fixSelectChecked(host: Element, target: (el: Element) => boolean): void {
    const select = Array.from(host.querySelectorAll('select')).find(target)
    if (!select) {
        return
    }
    const original = select.querySelector.bind(select)
    ;(select as unknown as { querySelector: (s: string) => Element | null }).querySelector = (s: string) => {
        if (s === ':checked') {
            return Array.from(select.querySelectorAll('option')).find((o) => (o as HTMLOptionElement).selected) ?? null
        }
        return original(s)
    }
}

describe('TriggerV1Data: 원본과 같다', () => {
    it('닫힘(기본): 머리 줄만', async () => {
        const p = await setup(trigger())
        await p.check()
    })

    it('이름이 비면 Unnamed Trigger', async () => {
        const p = await setup(trigger({ comment: '' }))
        await p.check()
    })

    it('열림: 이름·종류·조건·효과 칸', async () => {
        const p = await setup(trigger())
        await p.pressBoth(headerButton)
        await p.check()
    })

    it('조건 exists·var·value·chatindex 의 칸', async () => {
        const p = await setup(trigger({
            conditions: [
                { type: 'exists', value: 'x', type2: 'strict', depth: 5 },
                { type: 'var', var: 'v', value: 'y', operator: '=' },
                { type: 'value', var: 'a', value: 'b', operator: '!=' },
                { type: 'chatindex', value: '2', operator: '>' },
            ],
        }))
        await p.pressBoth(headerButton)
        await p.check()
    })

    it('효과 종류마다의 칸', async () => {
        const p = await setup(trigger({
            effect: [
                { type: 'systemprompt', value: 'p', location: 'promptend' },
                { type: 'setvar', var: 'v', value: 'x', operator: '+=' },
                { type: 'runtrigger', value: 'r' },
                { type: 'command', value: 'c' },
                { type: 'runLLM', value: 'l', inputVar: 'iv' },
                { type: 'checkSimilarity', source: 's', value: 'v', inputVar: 'iv' },
                { type: 'showAlert', alertType: 'error', value: 'a', inputVar: 'iv' },
                { type: 'impersonate', role: 'user', value: 'i' },
                { type: 'extractRegex', value: 'e', regex: 'r', flags: 'g', result: '$1', inputVar: 'iv' },
                { type: 'runImgGen', value: 'p', negValue: 'n', inputVar: 'iv' },
                { type: 'cutchat', start: '1', end: '2' },
                { type: 'modifychat', index: '0', value: 'm' },
                { type: 'runAxLLM', value: 'x', inputVar: 'iv' },
            ],
        }), { lowLevelAble: true })
        await p.pressBoth(headerButton)
        await p.check()
    })

    it('맞지 않는 효과 경고와 낮은 수준 접근 경고', async () => {
        const p = await setup(trigger({ type: 'output', effect: [{ type: 'systemprompt', value: '', location: 'start' }, { type: 'runLLM', value: '', inputVar: '' }] }), { lowLevelAble: false })
        await p.pressBoth(headerButton)
        await p.check()
    })

    it('조건 더하기를 누르면 기본 조건이 붙는다', async () => {
        const p = await setup(trigger())
        await p.pressBoth(headerButton)
        await p.pressBoth(plusButtons, { nth: 0 })
        await p.check()
        expect(p.dbTrigger().conditions).toEqual([{ type: 'value', value: '', operator: 'true', var: '' }])
    })

    it('효과 더하기를 누르면 value.type 에 맞는 기본 효과가 붙는다', async () => {
        const p = await setup(trigger({ type: 'start' }))
        await p.pressBoth(headerButton)
        await p.pressBoth(plusButtons, { nth: 1 })
        await p.check()
        expect(p.dbTrigger().effect).toEqual([{ type: 'systemprompt', value: '', location: 'historyend' }])
    })

    it('조건 종류를 바꾸면 그 종류의 기본 조건으로 바뀐다', async () => {
        const p = await setup(trigger({ conditions: [{ type: 'value', var: 'a', value: 'b', operator: '=' }] }))
        await p.pressBoth(headerButton)
        const conditionTypeSelect = (el: Element) => el.tagName === 'SELECT' && Array.from(el.querySelectorAll('option')).some((o) => o.getAttribute('value') === 'exists')
        fixSelectChecked(p.original.host, conditionTypeSelect)
        await p.pressBoth(conditionTypeSelect, { event: 'change', value: 'exists' })
        await p.check()
        expect(p.dbTrigger().conditions).toEqual([{ type: 'exists', value: '', type2: 'loose', depth: 3 }])
    })

    it('효과 종류를 바꾸면 그 종류의 기본 효과로 바뀐다', async () => {
        const p = await setup(trigger({ effect: [{ type: 'stop' }] }))
        await p.pressBoth(headerButton)
        const effectTypeSelect = (el: Element) => el.tagName === 'SELECT' && Array.from(el.querySelectorAll('option')).some((o) => o.getAttribute('value') === 'extractRegex')
        fixSelectChecked(p.original.host, effectTypeSelect)
        await p.pressBoth(effectTypeSelect, { event: 'change', value: 'extractRegex' })
        await p.check()
        expect(p.dbTrigger().effect).toEqual([{ type: 'extractRegex', value: '', regex: '', flags: '', inputVar: '', result: '' }])
    })

    it('이름 칸에 입력하면 comment 가 바뀐다', async () => {
        const p = await setup(trigger())
        await p.pressBoth(headerButton)
        const nameInput = (el: Element) => el.tagName === 'INPUT' && (el as HTMLInputElement).type === 'text'
        await p.pressBoth(nameInput, { event: 'input', value: 'Renamed' })
        await p.check()
        expect(p.dbTrigger().comment).toBe('Renamed')
    })

    it('지우기 단추: 확인을 받으면 onRemove 를 부른다', async () => {
        await installAlertFake()
        const p = await setup(trigger({ comment: 'X' }))
        queueAnswer('yes')
        const removeButton = (el: Element) => el.tagName === 'BUTTON' && el.querySelector('svg.lucide-x') !== null
        pressOriginal(p.original, removeButton, { event: 'click' })
        await p.original.settle()
        await pressProject(p.press, await p.render(), removeButton, { event: 'click' })
        // 이쪽 알림창은 이쪽 세션의 alertStore 로 답한다(원본 alertStore 와 별개다).
        p.t.session.stores.alertStore.set({ type: 'none', msg: 'yes' })
        for (let i = 0; i < 6; i++) {
            await new Promise<void>((resolve) => setTimeout(resolve, 5))
        }
        expect(p.originalCalls).toContain('onRemove')
        expect(p.parent.events.map((e) => e.name)).toContain('onRemove')
    })
})
