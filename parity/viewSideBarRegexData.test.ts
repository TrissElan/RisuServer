// 화면의 원본 교차 확인: 정규식 스크립트 편집 줄(RegexData).
// 원본 .svelte 를 parity 의 DOM(happy-dom)에 mount 해 그린 HTML 과, src/view/SideBars/Scripts/RegexData 가 같은 상태로 만든 HTML 을 견준다.
// 원본의 value 는 부모가 bind:value 로 묶은 DB 의 스크립트다. 이쪽은 같은 스크립트를 DB 에 넣고 source+idx 로 다시 읽는다.
// 단추·입력을 조작한 뒤의 모습은 양쪽에 같은 조작을 하고 다시 견준다(원본은 요소의 핸들러를 일으키고, 이쪽은 요소가 단 동작 표시를 서버에 보낸다).
import { afterEach, describe, expect, it } from 'vitest'
import { registerRegexDataActions } from '../src/app/actions/SideBars/Scripts/RegexDataActions'
import { registerParentActions } from '../src/app/actions/core/parentActions.testkit'
import { registerAccordionActions } from '../src/app/actions/UI/AccordionActions'
import { registerUiGuiActions } from '../src/app/actions/UI/GUI'
import { languageFor } from '../src/shared/lang'
import { RegexData } from '../src/view/SideBars/Scripts/RegexData'
import { prepareOriginalDb } from './helpers/originalDb'
import { installAlertFake, queueAnswer } from './helpers/ui'
import { diffMounted, formatDiffs } from './helpers/viewCompare'
import { loadOriginalComponent, mountOriginal } from './helpers/viewOriginal'
import type { MountedOriginal } from './helpers/viewOriginal'
import { createProjectPress, pressOriginal, pressProject } from './helpers/viewPress'
import type { PressTarget } from './helpers/viewPress'
import { createProjectView } from './helpers/viewProject'

const NOW = 1_700_000_000_000
const SOURCE = { kind: 'global' } as const

let mounted: MountedOriginal | null = null
afterEach(() => {
    mounted?.destroy()
    mounted = null
})

const plain = <T>(v: T): T => JSON.parse(JSON.stringify(v ?? null))

function script(over: Record<string, unknown> = {}): Record<string, unknown> {
    return { comment: 'My Script', in: 'a', out: 'b', type: 'editinput', ...over }
}

async function setup(value: Record<string, unknown>) {
    const Original = await loadOriginalComponent('lib/SideBars/Scripts/RegexData.svelte')
    const db = await prepareOriginalDb({
        language: 'en', zoomsize: 100, hotkeys: [],
        globalscript: [plain(value)],
    })
    const originalCalls: string[] = []
    // 원본의 value 는 부모가 bind:value 로 묶은 DB 의 스크립트다. DB 의 반응형 객체를 그대로 넘겨야
    // 핸들러가 값을 바꿨을 때 원본이 다시 그린다(plain 복사본을 넘기면 반응하지 않아 화면이 그대로다).
    const originalProps = {
        value: db.globalscript[0],
        idx: 0,
        onOpen: () => originalCalls.push('onOpen'),
        onClose: () => originalCalls.push('onClose'),
        onRemove: () => originalCalls.push('onRemove'),
    }
    mounted = await mountOriginal(Original, originalProps)
    const t = await createProjectView({ db: plain(db), now: NOW })
    const press = createProjectPress(t)
    registerUiGuiActions(press.registry, { logger: t.logger })
    registerAccordionActions(press.registry, { logger: t.logger })
    registerRegexDataActions(press.registry, { logger: t.logger, getDatabase: () => t.db, getLanguage: () => languageFor('en') })
    const parent = registerParentActions(press.registry, ['onOpen', 'onClose', 'onRemove'])
    const mineProps = {
        value: plain(value),
        idx: 0,
        source: SOURCE,
        // 원본 RegexData 에는 끌기가 없다(끌기는 부모 RegexList 의 SortableJS 몫이다). 견주기 위해 끌기를 끈다.
        dragDisabled: true,
        onOpen: parent.ref('onOpen'),
        onClose: parent.ref('onClose'),
        onRemove: parent.ref('onRemove'),
    }
    const render = async () => (await RegexData(mineProps, t.ctx)).html
    const original = mounted
    const dbScript = () => (t.db.globalscript as Record<string, unknown>[])[0]
    return {
        t, press, db, original, render, originalCalls, parent, dbScript,
        async check() {
            expect(formatDiffs(diffMounted(original.host, await render()))).toBe('')
        },
        async pressBoth(target: PressTarget, o: { event?: string, nth?: number, value?: unknown, mineEvent?: string, mineValue?: unknown } = {}) {
            pressOriginal(original, target, { event: o.event, nth: o.nth, value: o.value })
            await original.settle()
            await pressProject(press, await render(), target, { event: o.mineEvent ?? o.event, nth: o.nth, value: o.mineValue ?? o.value })
            for (let i = 0; i < 6; i++) {
                await new Promise<void>((resolve) => setTimeout(resolve, 5))
            }
        },
    }
}

const headerButton = (el: Element) => el.tagName === 'BUTTON' && (el.textContent ?? '').trim() === 'My Script'
const flagsButton = (el: Element) => el.tagName === 'BUTTON' && (el.textContent ?? '').trim() === 'FLAGS'
const flagButton = (label: string) => (el: Element) => el.tagName === 'BUTTON' && (el.textContent ?? '').trim() === label
const nameInput = (el: Element) => el.tagName === 'INPUT' && (el as HTMLInputElement).type === 'text'
const orderInput = (el: Element) => el.tagName === 'INPUT' && (el as HTMLInputElement).type === 'number'
const checkbox = (el: Element) => el.tagName === 'INPUT' && (el as HTMLInputElement).type === 'checkbox'
const removeButton = (el: Element) => el.tagName === 'BUTTON' && el.querySelector('svg.lucide-x') !== null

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

describe('RegexData: 원본과 같다', () => {
    it('닫힘(기본): 머리 줄만', async () => {
        const p = await setup(script())
        await p.check()
    })

    it('이름이 비면 Unnamed Script', async () => {
        const p = await setup(script({ comment: '' }))
        await p.check()
    })

    it('열림: 이름·종류·IN·OUT·Custom Flag 칸', async () => {
        const p = await setup(script())
        await p.pressBoth(headerButton)
        await p.check()
    })

    it('ableFlag 가 참이면 FLAGS 접이식 칸(닫힘)', async () => {
        const p = await setup(script({ ableFlag: true, flag: 'g' }))
        await p.pressBoth(headerButton)
        await p.check()
    })

    it('FLAGS 를 펼치면 플래그 단추와 순서 칸', async () => {
        const p = await setup(script({ ableFlag: true, flag: 'g' }))
        await p.pressBoth(headerButton)
        await p.pressBoth(flagsButton)
        await p.check()
    })

    it('플래그 체크 표시: 켜진 플래그만 밝은 글', async () => {
        const p = await setup(script({ ableFlag: true, flag: 'g<move_top>' }))
        await p.pressBoth(headerButton)
        await p.pressBoth(flagsButton)
        await p.check()
    })

    it('순서 칸의 지금 값은 <order N> 의 N', async () => {
        const p = await setup(script({ ableFlag: true, flag: '<order 3>' }))
        await p.pressBoth(headerButton)
        await p.pressBoth(flagsButton)
        await p.check()
    })

    it('이름 칸에 입력하면 comment 가 바뀐다', async () => {
        const p = await setup(script())
        await p.pressBoth(headerButton)
        await p.pressBoth(nameInput, { event: 'input', nth: 0, value: 'Renamed' })
        await p.check()
        expect(p.dbScript().comment).toBe('Renamed')
    })

    it('종류를 바꾸면 type 이 바뀐다', async () => {
        const p = await setup(script())
        await p.pressBoth(headerButton)
        const typeSelect = (el: Element) => el.tagName === 'SELECT' && Array.from(el.querySelectorAll('option')).some((o) => o.getAttribute('value') === 'editoutput')
        fixSelectChecked(p.original.host, typeSelect)
        await p.pressBoth(typeSelect, { event: 'change', value: 'editoutput' })
        await p.check()
        expect(p.dbScript().type).toBe('editoutput')
    })

    it('플래그 단추를 누르면 flag 가 바뀐다', async () => {
        const p = await setup(script({ ableFlag: true, flag: 'g' }))
        await p.pressBoth(headerButton)
        await p.pressBoth(flagsButton)
        await p.pressBoth(flagButton('Case Insensitive (i)'))
        await p.check()
        expect(p.dbScript().flag).toBe('gi')
    })

    it('순서 칸을 바꾸면 <order N> 이 바뀐다', async () => {
        const p = await setup(script({ ableFlag: true, flag: 'g' }))
        await p.pressBoth(headerButton)
        await p.pressBoth(flagsButton)
        await p.pressBoth(orderInput, { event: 'change', value: '5' })
        await p.check()
        expect(p.dbScript().flag).toBe('g<order 5>')
    })

    it('Custom Flag 체크를 켜면 ableFlag 가 참이 되고 flag 가 비면 g', async () => {
        const p = await setup(script({ ableFlag: false, flag: '' }))
        await p.pressBoth(headerButton)
        await p.pressBoth(checkbox, { event: 'click', mineEvent: 'change', mineValue: true })
        await p.check()
        expect(p.dbScript().ableFlag).toBe(true)
        expect(p.dbScript().flag).toBe('g')
    })

    it('지우기 단추: 확인을 받으면 onRemove 를 부른다', async () => {
        await installAlertFake()
        const p = await setup(script({ comment: 'X' }))
        queueAnswer('yes')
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
