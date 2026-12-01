// 화면의 원본 교차 확인: TriggerV2List 의 끌기·놓기·키보드·스크롤.
//
// 원본 reference/src/lib/SideBars/Scripts/TriggerV2List.svelte 를 실제로 mount 해, 원본의 실제 핸들러에
// DragEvent/KeyboardEvent 를 보내고, 이쪽은 같은 입력으로 서버 동작을 부른 뒤 DB·화면 상태를 견준다.
// happy-dom 에 DataTransfer 가 없거나 setDragImage 가 미구현이라, 원본 이벤트에는 가짜 dataTransfer 만 붙인다
// (원본 HTML 을 꾸며 내지 않는다).
//
// 안내선(원본 2714-2744행)은 효과 요소마다 DOM 크기를 재야 하는데, 규약의 data-measure 는 self/#id/window 만
// 받고 원본 효과 요소에는 id 가 없다. 원본 HTML 에 id 를 더하지 않고는 잴 수 없어 it.todo 로 남긴다.
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { TRIGGER_V2_LIST_ACTION as A, registerTriggerV2ListActions } from '../src/app/actions/SideBars/Scripts/TriggerV2ListActions'
import { RISU_EFFECT_DRAG_TYPE, RISU_TRIGGER_DRAG_TYPE, triggerV2ListLocalState } from '../src/app/actions/SideBars/Scripts/TriggerV2List/state'
import { registerParentActions } from '../src/app/actions/core/parentActions.testkit'
import { registerAccordionActions } from '../src/app/actions/UI/AccordionActions'
import { registerUiGuiActions } from '../src/app/actions/UI/GUI'
import type { DownloadFile } from '../src/app/shared/fileTransfer'
import type { triggerscript } from '../src/domain/script'
import { languageFor } from '../src/shared/lang'
import { ACTION_ATTRS, ELEMENT_MEASURE_KEYS, NON_BUBBLING_EVENTS } from '../src/view/core/actionAttrs'
import { TriggerV2List } from '../src/view/SideBars/Scripts/TriggerV2List'
import { prepareOriginalDb } from './helpers/originalDb'
import { resetUi } from './helpers/ui'
import { canonicalize, canonicalizeElement, diffCanonical, formatDiffs } from './helpers/viewCompare'
import type { Canonical } from './helpers/viewCompare'
import { loadOriginalComponent, mountOriginal } from './helpers/viewOriginal'
import type { MountedOriginal } from './helpers/viewOriginal'
import { createProjectPress, pressProject } from './helpers/viewPress'
import type { PressTarget } from './helpers/viewPress'
import { createProjectView } from './helpers/viewProject'

const NOW = 1_700_000_000_000
const LOCATOR = { kind: 'character', charIndex: 0 } as const

// happy-dom 의 :checked 는 INPUT 만 맞히고 OPTION 은 맞히지 못한다. 원본 svelte 의 <select bind:value> 는 change 때
// select.querySelector(':checked') 로 고른 option 을 읽으므로, 그대로 두면 원본이 첫 option 을 고른 것으로 읽는다.
const selectProto = (window as unknown as { HTMLSelectElement: { prototype: { querySelector: (selector: string) => Element | null, options: ArrayLike<Element>, selectedIndex: number } } }).HTMLSelectElement.prototype
const realSelectQuerySelector = selectProto.querySelector
selectProto.querySelector = function (this: typeof selectProto, selector: string) {
    return selector === ':checked' ? (this.options[this.selectedIndex] ?? null) : realSelectQuerySelector.call(this, selector)
}

let mounted: MountedOriginal | null = null
let bodyBefore: Set<ChildNode> = new Set()
let Original: unknown
beforeAll(async () => {
    vi.doMock('sortablejs', () => ({ default: { create: () => ({ destroy: () => {} }) } }))
    Original = await loadOriginalComponent('lib/SideBars/Scripts/TriggerV2List.svelte')
}, 180_000)
afterEach(() => {
    mounted?.destroy()
    mounted = null
    resetUi()
    vi.useRealTimers()
    vi.restoreAllMocks()
    for (const child of Array.from(document.body.childNodes)) {
        if (!bodyBefore.has(child)) document.body.removeChild(child)
    }
    bodyBefore = new Set()
})

const plain = <T>(v: T): T => JSON.parse(JSON.stringify(v ?? null))

function trigger(over: Record<string, unknown> = {}): Record<string, unknown> {
    return { comment: 'My Trigger', type: 'start', conditions: [], effect: [], ...over }
}

const v2Header = () => trigger({ comment: '', type: 'manual', effect: [{ type: 'v2Header', code: '', indent: 0 }] })
const withEffects = () => trigger({ comment: 'With Effects', type: 'start', effect: [{ type: 'v2SetVar', operator: '=', var: 'v', value: 'x', valueType: 'value', indent: 0 }, { type: 'v2Comment', value: 'note', indent: 0 }] })
const withBlock = () => trigger({ comment: 'With Block', type: 'start', effect: [
    { type: 'v2If', condition: '=', targetType: 'value', target: '', source: '', indent: 0 },
    { type: 'v2Comment', value: 'inside', indent: 1 },
    { type: 'v2EndIndent', indent: 1 },
    { type: 'v2Comment', value: 'after', indent: 0 },
] })

async function setup(value: Record<string, unknown>[]) {
    const db = await prepareOriginalDb({
        language: 'en', zoomsize: 100, hotkeys: [],
        showDeprecatedTriggerV2: false,
        characters: [{ type: 'character', triggerscript: plain(value) }],
    })
    const originalProps = { value: db.characters[0].triggerscript, lowLevelAble: false }
    bodyBefore = new Set(Array.from(document.body.childNodes))
    mounted = await mountOriginal(Original, originalProps)
    const t = await createProjectView({ db: plain(db), now: NOW })
    const press = createProjectPress(t)
    registerUiGuiActions(press.registry, { logger: t.logger })
    registerAccordionActions(press.registry, { logger: t.logger })
    registerTriggerV2ListActions(press.registry, {
        logger: t.logger,
        getDatabase: () => t.db,
        getLanguage: () => languageFor('en'),
        getEnv: () => ({ pickFiles: async () => [], downloadFile: async (_file: DownloadFile) => {} }),
    })
    registerParentActions(press.registry, ['onOpen', 'onClose', 'onRemove'])
    const mineProps = { value: plain(value) as unknown as triggerscript[], lowLevelAble: false, locator: LOCATOR }
    const render = async () => (await TriggerV2List(mineProps, t.ctx)).html
    const original = mounted
    const dbList = () => (t.db.characters[0] as unknown as { triggerscript: Record<string, unknown>[] }).triggerscript
    const originalList = () => (db.characters[0] as unknown as { triggerscript: Record<string, unknown>[] }).triggerscript
    const state = () => triggerV2ListLocalState(t.session.local, LOCATOR)
    return {
        t, press, db, original, render, dbList, originalList, state,
        async checkOpen() {
            const options = { skip: (el: Element) => el.tagName === 'STYLE' }
            sortClasses(original.host)
            const hostCanon = canonicalizeElement(original.host, options)
            const bodyCanons = ownedBodyNodes(original.host).map((node) => {
                sortClasses(node)
                return canonicalizeElement(node, options)
            })
            const syntheticRoot: Canonical['root'] = {
                type: 'element', tag: 'div', attrs: new Map(), props: new Map(),
                children: [...hostCanon.root.children, ...bodyCanons.map((c) => c.root)],
            }
            const synthetic: Canonical = { root: syntheticRoot, ignored: mergeIgnored([hostCanon, ...bodyCanons]) }
            const host = document.createElement('div')
            host.innerHTML = await render()
            const portalEl = host.querySelector('[data-portal]')
            if (portalEl) {
                portalEl.outerHTML = portalEl.innerHTML
            }
            sortClasses(host)
            const mineCanon = canonicalize(host.innerHTML, options)
            expect(formatDiffs(diffCanonical(synthetic, mineCanon))).toBe('')
        },
        async pressBoth(target: PressTarget, o: { event?: string, nth?: number, value?: unknown, fields?: Record<string, unknown> } = {}) {
            pressOriginalIn([original.host, ...ownedBodyNodes(original.host)], target, { event: o.event, nth: o.nth, value: o.value, fields: o.fields })
            await original.settle()
            await pressProject(press, withoutForeignSelfActions(await render(), target, o), target, { event: o.event, nth: o.nth, value: o.value, fields: o.fields })
            for (let i = 0; i < 6; i++) {
                await new Promise<void>((resolve) => setTimeout(resolve, 5))
            }
        },
    }
}

function mergeIgnored(canons: Canonical[]): Record<string, number> {
    const out: Record<string, number> = {}
    for (const c of canons) {
        for (const [key, value] of Object.entries(c.ignored)) {
            out[key] = (out[key] ?? 0) + value
        }
    }
    return out
}

function sortClasses(root: Element): void {
    for (const el of [root, ...Array.from(root.querySelectorAll('[class]'))]) {
        const cls = el.getAttribute('class')
        if (cls === null) continue
        el.setAttribute('class', cls.split(/\s+/).filter((c) => c !== '').sort().join(' '))
    }
}

const EVENT_ATTRS = [
    ACTION_ATTRS.act, ACTION_ATTRS.args, ACTION_ATTRS.val, ACTION_ATTRS.key, ACTION_ATTRS.self, ACTION_ATTRS.buttons,
    ACTION_ATTRS.dragtype, ACTION_ATTRS.prevent, ACTION_ATTRS.stop, ACTION_ATTRS.fields, ACTION_ATTRS.measure,
    ACTION_ATTRS.observe, ACTION_ATTRS.client, ACTION_ATTRS.clientArg, ACTION_ATTRS.delay, ACTION_ATTRS.detach, ACTION_ATTRS.files,
]

function withoutForeignSelfActions(html: string, target: PressTarget, opts: { event?: string, nth?: number }): string {
    const event = opts.event ?? 'click'
    const s = event === 'click' ? '' : '-' + event
    const host = document.createElement('div')
    host.innerHTML = html
    const all = Array.from(host.querySelectorAll(typeof target === 'string' ? 'button' : '*'))
    const el = pick(all.filter((e) => matchTarget(e, target)), opts, '이쪽', all)
    for (const cur of Array.from(host.querySelectorAll('*'))) {
        if (cur === el || !cur.hasAttribute(ACTION_ATTRS.self + s)) continue
        for (const name of EVENT_ATTRS) {
            cur.removeAttribute(name + s)
        }
    }
    return host.innerHTML
}

function ownedBodyNodes(host: HTMLElement): Element[] {
    const out: Element[] = []
    for (const child of Array.from(document.body.childNodes)) {
        if (child === host) continue
        if (bodyBefore.has(child)) continue
        if (child.nodeType !== 1) continue
        const el = child as Element
        if (el.tagName === 'STYLE') continue
        out.push(el)
    }
    return out
}

function matchTarget(el: Element, target: PressTarget): boolean {
    return typeof target === 'string' ? (el.textContent ?? '').trim() === target : target(el)
}

function describeText(el: Element): string {
    return JSON.stringify((el.textContent ?? '').trim().slice(0, 40))
}

function pick(found: Element[], opts: { nth?: number }, who: string, candidates: Element[]): Element {
    if (found.length === 0) {
        throw new Error(`${who}에서 누를 요소를 찾지 못했다. 후보 ${candidates.length}개의 글(앞 30개): ${candidates.slice(0, 30).map(describeText).join(', ')}`)
    }
    if (opts.nth !== undefined) {
        const el = found[opts.nth]
        if (!el) {
            throw new Error(`${who}에서 ${opts.nth}번째 요소가 없다(찾은 것 ${found.length}개)`)
        }
        return el
    }
    if (found.length > 1) {
        throw new Error(`${who}에서 누를 요소가 ${found.length}개라 하나로 정할 수 없다(nth 로 고른다). 글: ${found.map(describeText).join(', ')}`)
    }
    return found[0]
}

function pressOriginalIn(roots: Element[], target: PressTarget, opts: { event?: string, nth?: number, value?: unknown, fields?: Record<string, unknown> } = {}): void {
    const all: Element[] = []
    for (const root of roots) {
        all.push(root)
        all.push(...Array.from(root.querySelectorAll('*')))
    }
    const el = pick(all.filter((e) => matchTarget(e, target)), opts, '원본', all)
    const event = opts.event ?? 'click'
    const bubbles = !(NON_BUBBLING_EVENTS as readonly string[]).includes(event)
    if (opts.value !== undefined) {
        const tag = el.tagName.toLowerCase()
        if (tag === 'select') {
            const option = Array.from(el.querySelectorAll('option')).find((o) => (o as HTMLOptionElement).value === String(opts.value))
            if (!option) {
                throw new Error(`원본 select 에 값 '${String(opts.value)}' 인 option 이 없다`)
            }
            ;(option as HTMLOptionElement).selected = true
        } else {
            ;(el as HTMLInputElement).value = String(opts.value)
        }
    }
    if (event === 'click') {
        ;(el as HTMLElement).click()
    } else if (event === 'change' || event === 'input') {
        el.dispatchEvent(new window.Event(event, { bubbles: true }))
    } else if (event === 'keydown' || event === 'keyup' || event === 'keypress') {
        const f = opts.fields ?? {}
        el.dispatchEvent(new window.KeyboardEvent(event, {
            bubbles: true, cancelable: true, key: String(f.key ?? ''),
            ctrlKey: !!f.ctrlKey, shiftKey: !!f.shiftKey, altKey: !!f.altKey, metaKey: !!f.metaKey,
        }))
    } else {
        el.dispatchEvent(new window.MouseEvent(event, { bubbles }))
    }
}

// 원본 host + Portal 에서 요소를 찾는다.
function findOriginal(p: { original: MountedOriginal }, target: PressTarget, nth?: number): Element {
    const all: Element[] = []
    for (const root of [p.original.host, ...ownedBodyNodes(p.original.host)]) {
        all.push(root)
        all.push(...Array.from(root.querySelectorAll('*')))
    }
    return pick(all.filter((e) => matchTarget(e, target)), { nth }, '원본', all)
}

// happy-dom 의 DataTransfer 는 setDragImage 가 미구현이고 DragEvent 생성자의 dataTransfer 가 무시된다.
// 원본 이벤트에는 이 가짜 dataTransfer 만 붙인다(원본 HTML 은 그대로).
function fakeDataTransfer(initial: Record<string, string> = {}): DataTransfer {
    const store = new Map(Object.entries(initial))
    return {
        get types() { return [...store.keys()] },
        setData(type: string, value: string) { store.set(type, value) },
        getData(type: string) { return store.get(type) ?? '' },
        setDragImage() {},
        effectAllowed: 'none',
        dropEffect: 'none',
        clearData() { store.clear() },
        items: [],
        files: [],
    } as unknown as DataTransfer
}

function dispatchDrag(el: Element, event: string, dataTransfer: DataTransfer, init: { clientX?: number, clientY?: number } = {}): void {
    const ev = new window.Event(event, { bubbles: true, cancelable: true })
    Object.defineProperty(ev, 'dataTransfer', { value: dataTransfer })
    Object.defineProperty(ev, 'clientX', { value: init.clientX ?? 0 })
    Object.defineProperty(ev, 'clientY', { value: init.clientY ?? 0 })
    el.dispatchEvent(ev)
}

// happy-dom 의 getBoundingClientRect 는 0 을 돌려준다. 원본과 같은 0 크기 측정값을 이쪽 동작에도 준다.
function zeroMeasure(): Record<string, number> {
    const out: Record<string, number> = {}
    for (const key of ELEMENT_MEASURE_KEYS) out[key] = 0
    return out
}

// 세로 위치 top, 높이 height 인 칸의 측정값(위·아래 절반을 가르는 시험용).
function measureOf(top: number, height: number): Record<string, number> {
    return { ...zeroMeasure(), top, bottom: top + height, height }
}

const editButton = (el: Element) => el.tagName === 'BUTTON' && (el.textContent ?? '').trim() === 'Edit'
const triggerButton = (text: string) => (el: Element) => el.tagName === 'BUTTON' && (el.textContent ?? '').trim() === text
const addEffectButton = (el: Element) => el.tagName === 'BUTTON' && (el.textContent ?? '').trim() === '...'
const effectButton = (el: Element) => el.tagName === 'BUTTON' && el.classList.contains('text-purple-500')
// 원본의 이펙트 끌기는 표시 단추가 아니라 옆의 손잡이(⋮⋮, cursor-move)에서 시작한다(원본 2822-2856행).
const effectHandle = (el: Element) => el.tagName === 'DIV' && el.classList.contains('cursor-move')
const backButton = (el: Element) => el.tagName === 'BUTTON' && el.querySelector('svg.lucide-arrow-left') !== null
const triggerScrollBox = (el: Element) => el.classList.contains('flex-1') && el.classList.contains('flex-col') && el.classList.contains('overflow-y-auto') && el.tagName === 'DIV'

async function openList(p: Awaited<ReturnType<typeof setup>>, triggerText: string): Promise<void> {
    await p.pressBoth(editButton)
    await p.pressBoth(triggerButton(triggerText), { fields: { shiftKey: false } })
}

describe('TriggerV2List 상호작용: 원본과 같다', () => {
    it('트리거 끌기: A 를 B 아래로 옮기면 원본과 같은 순서가 된다', async () => {
        const p = await setup([v2Header(), trigger({ comment: 'A' }), trigger({ comment: 'B' })])
        await openList(p, 'A')
        const dt = fakeDataTransfer()
        dispatchDrag(findOriginal(p, triggerButton('A')), 'dragstart', dt)
        await p.original.settle()
        dispatchDrag(findOriginal(p, triggerButton('B')), 'dragover', dt, { clientY: 0 })
        await p.original.settle()
        dispatchDrag(findOriginal(p, triggerButton('B')), 'drop', dt, { clientY: 0 })
        await p.original.settle()
        await p.press.run(A.handleTriggerDragStart, { locator: LOCATOR }, null)
        await p.press.run(A.handleTriggerDragOver, { locator: LOCATOR, index: 2 }, { value: null, fields: { dataTransferTypes: [RISU_TRIGGER_DRAG_TYPE], clientY: 0 }, measures: { self: zeroMeasure() } })
        // 항목 위의 놓기는 화면이 준 번호(B 의 번호 2)가 아니라 dragover 가 정한 자리(3)를 쓴다. 화면 HTML 의 동작 인자로 누른다.
        await pressProject(p.press, await p.render(), triggerButton('B'), { event: 'drop', fields: { dataTransferTypes: [RISU_TRIGGER_DRAG_TYPE], dragData: '1' } })
        await p.checkOpen()
        expect(p.dbList().map((t) => t.comment)).toEqual(['', 'B', 'A'])
    })

    it('트리거 끌기: 항목의 아래쪽 절반에 놓으면 원본과 같다(dragover 가 정한 자리를 쓴다)', async () => {
        const p = await setup([v2Header(), trigger({ comment: 'A' }), trigger({ comment: 'B' })])
        await openList(p, 'A')
        const dt = fakeDataTransfer()
        dispatchDrag(findOriginal(p, triggerButton('A')), 'dragstart', dt)
        await p.original.settle()
        dispatchDrag(findOriginal(p, triggerButton('B')), 'dragover', dt, { clientY: 8 })
        await p.original.settle()
        dispatchDrag(findOriginal(p, triggerButton('B')), 'drop', dt, { clientY: 8 })
        await p.original.settle()
        // 이쪽 칸은 y 0, 높이 10(가운데 5)이다. 원본의 빈 rect(가운데 0)와 견주면 두 쪽 모두 clientY 8 은 아래쪽 절반이다.
        await p.press.run(A.handleTriggerDragStart, { locator: LOCATOR }, null)
        await p.press.run(A.handleTriggerDragOver, { locator: LOCATOR, index: 2 }, { value: null, fields: { dataTransferTypes: [RISU_TRIGGER_DRAG_TYPE], clientY: 8 }, measures: { self: measureOf(0, 10) } })
        await pressProject(p.press, await p.render(), triggerButton('B'), { event: 'drop', fields: { dataTransferTypes: [RISU_TRIGGER_DRAG_TYPE], dragData: '1' } })
        await p.checkOpen()
        // 원본과의 비교는 checkOpen 의 화면 비교가 맡는다. 원본 prop 배열은 트리거 옮기기에서 새 배열로 바뀌어 DB 비교에 쓰지 않는다.
        expect(p.dbList().map((t) => t.comment)).toEqual(['', 'B', 'A'])
    })

    it('트리거 끌기: 항목의 위쪽 절반에 놓으면 원본과 같다', async () => {
        const p = await setup([v2Header(), trigger({ comment: 'A' }), trigger({ comment: 'B' })])
        await openList(p, 'A')
        const dt = fakeDataTransfer()
        dispatchDrag(findOriginal(p, triggerButton('A')), 'dragstart', dt)
        await p.original.settle()
        dispatchDrag(findOriginal(p, triggerButton('B')), 'dragover', dt, { clientY: -2 })
        await p.original.settle()
        dispatchDrag(findOriginal(p, triggerButton('B')), 'drop', dt, { clientY: -2 })
        await p.original.settle()
        await p.press.run(A.handleTriggerDragStart, { locator: LOCATOR }, null)
        await p.press.run(A.handleTriggerDragOver, { locator: LOCATOR, index: 2 }, { value: null, fields: { dataTransferTypes: [RISU_TRIGGER_DRAG_TYPE], clientY: -2 }, measures: { self: measureOf(0, 10) } })
        await pressProject(p.press, await p.render(), triggerButton('B'), { event: 'drop', fields: { dataTransferTypes: [RISU_TRIGGER_DRAG_TYPE], dragData: '1' } })
        await p.checkOpen()
        expect(p.dbList().map((t) => t.comment)).toEqual(['', 'A', 'B'])
    })

    it('트리거 끌기: 다른 종류(이펙트)로 놓으면 아무것도 바뀌지 않는다', async () => {
        const p = await setup([v2Header(), trigger({ comment: 'A' }), trigger({ comment: 'B' })])
        await openList(p, 'A')
        const before = plain(p.dbList())
        // 원본의 트리거 놓기(handleTriggerDrop)는 dataTransfer 종류가 트리거가 아니면 아무것도 하지 않는다.
        // 실제 끌기에서 이펙트를 트리거 위에 놓으면 dataTransfer 에 이펙트 종류가 실리므로, 그 입력으로 놓기만 보낸다.
        const dt = fakeDataTransfer({ [RISU_EFFECT_DRAG_TYPE]: '1' })
        dispatchDrag(findOriginal(p, triggerButton('B')), 'drop', dt, { clientY: 0 })
        await p.original.settle()
        await pressProject(p.press, await p.render(), triggerButton('B'), { event: 'drop', fields: { dataTransferTypes: [RISU_EFFECT_DRAG_TYPE], dragData: '1' } })
        await p.checkOpen()
        expect(plain(p.dbList())).toEqual(before)
    })

    it('이펙트 끌기: 첫 효과를 둘째 아래로 옮기면 원본과 같은 순서가 된다', async () => {
        const p = await setup([v2Header(), withEffects()])
        await openList(p, 'With Effects')
        const dt = fakeDataTransfer()
        dispatchDrag(findOriginal(p, effectHandle, 0), 'dragstart', dt)
        await p.original.settle()
        dispatchDrag(findOriginal(p, effectButton, 1), 'dragover', dt, { clientY: 0 })
        await p.original.settle()
        dispatchDrag(findOriginal(p, effectButton, 1), 'drop', dt, { clientY: 0 })
        await p.original.settle()
        await p.press.run(A.handleEffectDragStart, { locator: LOCATOR }, null)
        await p.press.run(A.handleEffectDragOver, { locator: LOCATOR, index: 1 }, { value: null, fields: { dataTransferTypes: [RISU_EFFECT_DRAG_TYPE], clientY: 0 }, measures: { self: zeroMeasure() } })
        await pressProject(p.press, await p.render(), effectButton, { event: 'drop', nth: 1, fields: { dataTransferTypes: [RISU_EFFECT_DRAG_TYPE], dragData: '0' } })
        await p.checkOpen()
        expect(p.dbList()[1].effect).toEqual([
            { type: 'v2Comment', value: 'note', indent: 0 },
            { type: 'v2SetVar', operator: '=', var: 'v', value: 'x', valueType: 'value', indent: 0 },
        ])
    })

    it('이펙트 끌기: 블록을 옮겨도 들여쓰기가 원본과 같다', async () => {
        const p = await setup([v2Header(), withBlock()])
        await openList(p, 'With Block')
        const dt = fakeDataTransfer()
        dispatchDrag(findOriginal(p, effectHandle, 0), 'dragstart', dt)
        await p.original.settle()
        dispatchDrag(findOriginal(p, effectButton, 3), 'dragover', dt, { clientY: 0 })
        await p.original.settle()
        dispatchDrag(findOriginal(p, effectButton, 3), 'drop', dt, { clientY: 0 })
        await p.original.settle()
        await p.press.run(A.handleEffectDragStart, { locator: LOCATOR }, null)
        await p.press.run(A.handleEffectDragOver, { locator: LOCATOR, index: 3 }, { value: null, fields: { dataTransferTypes: [RISU_EFFECT_DRAG_TYPE], clientY: 0 }, measures: { self: zeroMeasure() } })
        await pressProject(p.press, await p.render(), effectButton, { event: 'drop', nth: 3, fields: { dataTransferTypes: [RISU_EFFECT_DRAG_TYPE], dragData: '0' } })
        await p.checkOpen()
        expect(plain(p.dbList()[1].effect)).toEqual(plain(p.originalList()[1].effect))
    })

    it('키보드: ArrowDown 으로 다음 효과를 고른다', async () => {
        const p = await setup([v2Header(), withEffects()])
        await openList(p, 'With Effects')
        await p.pressBoth(effectButton, { nth: 0 })
        window.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
        await p.original.settle()
        await p.press.run(A.handleKeydown, { locator: LOCATOR }, { value: null, fields: { key: 'ArrowDown', ctrlKey: false, shiftKey: false, altKey: false, metaKey: false } })
        await p.checkOpen()
        expect(p.state().selectedEffectIndex).toBe(1)
    })

    it('키보드: Alt+ArrowDown 으로 효과를 아래로 옮긴다', async () => {
        const p = await setup([v2Header(), withEffects()])
        await openList(p, 'With Effects')
        await p.pressBoth(effectButton, { nth: 0 })
        window.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowDown', altKey: true, bubbles: true }))
        await p.original.settle()
        await p.press.run(A.handleKeydown, { locator: LOCATOR }, { value: null, fields: { key: 'ArrowDown', ctrlKey: false, shiftKey: false, altKey: true, metaKey: false } })
        await p.checkOpen()
        expect(plain(p.dbList()[1].effect)).toEqual(plain(p.originalList()[1].effect))
    })

    it('키보드: Ctrl+C, Ctrl+V 로 효과를 복사해 붙여 넣는다', async () => {
        const p = await setup([v2Header(), withEffects()])
        await openList(p, 'With Effects')
        await p.pressBoth(effectButton, { nth: 0 })
        window.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'c', ctrlKey: true, bubbles: true }))
        await p.original.settle()
        await p.press.run(A.handleKeydown, { locator: LOCATOR }, { value: null, fields: { key: 'c', ctrlKey: true, shiftKey: false, altKey: false, metaKey: false } })
        window.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'v', ctrlKey: true, bubbles: true }))
        await p.original.settle()
        await p.press.run(A.handleKeydown, { locator: LOCATOR }, { value: null, fields: { key: 'v', ctrlKey: true, shiftKey: false, altKey: false, metaKey: false } })
        await p.checkOpen()
        expect(plain(p.dbList()[1].effect)).toEqual(plain(p.originalList()[1].effect))
    })

    it('키보드: Delete 로 효과를 지운다', async () => {
        const p = await setup([v2Header(), withEffects()])
        await openList(p, 'With Effects')
        await p.pressBoth(effectButton, { nth: 0 })
        window.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Delete', bubbles: true }))
        await p.original.settle()
        await p.press.run(A.handleKeydown, { locator: LOCATOR }, { value: null, fields: { key: 'Delete', ctrlKey: false, shiftKey: false, altKey: false, metaKey: false } })
        await p.checkOpen()
        expect(plain(p.dbList()[1].effect)).toEqual(plain(p.originalList()[1].effect))
    })

    it('키보드: Escape 로 목록을 닫는다', async () => {
        const p = await setup([v2Header(), withEffects()])
        await openList(p, 'With Effects')
        window.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
        await p.original.settle()
        await p.press.run(A.handleKeydown, { locator: LOCATOR }, { value: null, fields: { key: 'Escape', ctrlKey: false, shiftKey: false, altKey: false, metaKey: false } })
        await p.checkOpen()
        expect(p.state().selectedIndex).toBe(0)
    })

    it('키 표시: 방향키·Ctrl+C·Ctrl+V 는 목록이 열린 동안만 받고, 기본 동작은 원본이 막는 자리에서만 막는다', async () => {
        const p = await setup([v2Header(), withEffects()])
        await openList(p, 'With Effects')
        const countOf = (s: string, needle: string) => s.split(needle).length - 1
        const inTriggerMode = await p.render()
        // 닫힌 머리 줄은 Escape 만 받는다(원본 window keydown 의 Escape 자리).
        expect(inTriggerMode).toContain('data-key-dockeydown="Escape"')
        expect(inTriggerMode).toContain('data-key-dockeydown="ArrowUp,ArrowDown,ctrl+c,ctrl+v"')
        expect(inTriggerMode).toContain('data-key-dockeydown="Delete"')
        // 트리거를 고른 목록: 방향키·Ctrl 키의 기본 동작을 막는다. Delete 는 원본이 막지 않으므로 막지 않는다.
        expect(countOf(inTriggerMode, 'data-prevent-dockeydown')).toBe(1)
        // 이펙트를 고르면 Delete 도 기본 동작을 막는다.
        await p.pressBoth(effectButton, { nth: 0 })
        expect(countOf(await p.render(), 'data-prevent-dockeydown')).toBe(2)
    })

    it('스크롤: 트리거 목록 스크롤을 기억하고 분류를 다녀와도 원본과 같다', async () => {
        const p = await setup([v2Header(), withEffects()])
        await openList(p, 'With Effects')
        const box = findOriginal(p, triggerScrollBox)
        ;(box as HTMLElement).scrollTop = 100
        box.dispatchEvent(new window.Event('scroll', { bubbles: false }))
        await p.original.settle()
        await p.press.run(A.handleTriggerScroll, { locator: LOCATOR }, { value: null, measures: { self: { ...zeroMeasure(), scrollTop: 100 } } })
        expect(p.state().scrollManager.mode0ScrollPosition.trigger).toBe(100)
        // 분류로 갔다가 돌아온다.
        await p.pressBoth(addEffectButton)
        await p.pressBoth(addEffectButton)
        await p.pressBoth(backButton)
        await p.checkOpen()
        // 이쪽 화면은 저장한 위치로 되돌리는 scroll-to 표시를 단다.
        expect(await p.render()).toContain('data-client-render="scroll-to"')
        expect(await p.render()).toContain('&quot;top&quot;:100')
    })

    it.todo('안내선: 블록마다 세로·가로선을 원본과 같게 그린다 — 원본 2714-2744행은 효과 요소마다 getBoundingClientRect 로 크기를 재는데, 규약의 data-measure 는 self/#id/window 만 받고 원본 효과 요소에는 id 가 없다. 원본 HTML 에 id 를 더하지 않고는 잴 수 없어 브라우저 쪽 측정 수단(효과 요소를 가리키는 선택자)이 필요하다.')
})
