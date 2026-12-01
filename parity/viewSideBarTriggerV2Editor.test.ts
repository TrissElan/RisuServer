// 화면의 원본 교차 확인: TriggerV2List 의 편집 칸(menuMode 2/3).
//
// 원본 reference/src/lib/SideBars/Scripts/TriggerV2List.svelte 2979-4154행을 실제로 mount 해,
// noConfig 효과(v2Loop)의 편집 틀(뒤로·제목·No Config·Save)과 기존 효과 편집(menuMode 3)의 Delete 를 견준다.
// Save/Delete 뒤의 DB 도 견준다. 편집 동작은 Worker A 가 TriggerV2ListActions 에 등록한 것을 그대로 쓴다.
//
// V2View 와 같은 live multi-root 비교(host + Portal)와 Portal-aware press 를 쓴다.
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { TRIGGER_V2_LIST_ACTION as A, registerTriggerV2ListActions } from '../src/app/actions/SideBars/Scripts/TriggerV2ListActions'
import { triggerV2ListLocalState } from '../src/app/actions/SideBars/Scripts/TriggerV2List/state'
import { registerParentActions } from '../src/app/actions/core/parentActions.testkit'
import { registerAccordionActions } from '../src/app/actions/UI/AccordionActions'
import { registerUiGuiActions } from '../src/app/actions/UI/GUI'
import type { SettingEnv } from '../src/app/setting/env'
import type { DownloadFile } from '../src/app/shared/fileTransfer'
import type { triggerscript } from '../src/domain/script'
import { languageFor } from '../src/shared/lang'
import { ACTION_ATTRS, NON_BUBBLING_EVENTS } from '../src/view/core/actionAttrs'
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
import { EFFECT_MATRIX } from './viewSideBarTriggerV2Matrix.test'
import type { EffectEntry } from './viewSideBarTriggerV2Matrix.test'

const NOW = 1_700_000_000_000
const LOCATOR = { kind: 'character', charIndex: 0 } as const
const WINDOW_MEASURE = { window: { innerWidth: 1280, innerHeight: 800, scrollX: 0, scrollY: 0 } }

let mounted: MountedOriginal | null = null
let bodyBefore: Set<ChildNode> = new Set()
let Original: unknown
// happy-dom 의 select.querySelector(':checked') 결함만 실제 브라우저처럼 보정한다(원본 컴포넌트와 바인딩 코드는 그대로다).
// 이 보정이 없으면 svelte 의 select 바인딩이 바뀐 값을 읽지 못해 편집 칸의 select 를 바꾸는 조작을 견줄 수 없다.
const selectProto = (window as unknown as { HTMLSelectElement: { prototype: { querySelector: (selector: string) => Element | null, options: ArrayLike<Element>, selectedIndex: number } } }).HTMLSelectElement.prototype
const realSelectQuerySelector = selectProto.querySelector
beforeAll(async () => {
    selectProto.querySelector = function (this: typeof selectProto, selector: string) {
        return selector === ':checked' ? (this.options[this.selectedIndex] ?? null) : realSelectQuerySelector.call(this, selector)
    }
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
const withLoop = () => trigger({ comment: 'With Loop', type: 'start', effect: [{ type: 'v2Loop', indent: 0 }, { type: 'v2EndIndent', indent: 1, endOfLoop: true }] })

interface SetupOptions {
    lowLevelAble?: boolean
    showDeprecated?: boolean
}

async function setup(value: Record<string, unknown>[], opts: SetupOptions = {}) {
    const db = await prepareOriginalDb({
        language: 'en', zoomsize: 100, hotkeys: [],
        showDeprecatedTriggerV2: opts.showDeprecated ?? false,
        characters: [{ type: 'character', triggerscript: plain(value) }],
    })
    const originalProps = {
        value: db.characters[0].triggerscript,
        lowLevelAble: opts.lowLevelAble ?? false,
    }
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
        getEnv: () => ({ pickFiles: async () => [], downloadFile: async (_file: DownloadFile) => {} } as Pick<SettingEnv, 'pickFiles'> & { downloadFile: SettingEnv['downloadFile'] }),
    })
    registerParentActions(press.registry, ['onOpen', 'onClose', 'onRemove'])
    const mineProps = {
        value: plain(value) as unknown as triggerscript[],
        lowLevelAble: opts.lowLevelAble ?? false,
        locator: LOCATOR,
    }
    const render = async () => (await TriggerV2List(mineProps, t.ctx)).html
    const original = mounted
    const dbList = () => (t.db.characters[0] as unknown as { triggerscript: Record<string, unknown>[] }).triggerscript
    return {
        t, press, db, original, render, dbList,
        async checkOpen() {
            const options = { skip: (el: Element) => el.tagName === 'STYLE' }
            sortClasses(original.host)
            const hostCanon = canonicalizeElement(original.host, options)
            const bodyCanons = ownedBodyNodes(original.host).map((node) => {
                sortClasses(node)
                return canonicalizeElement(node, options)
            })
            const syntheticRoot: Canonical['root'] = {
                type: 'element',
                tag: 'div',
                attrs: new Map(),
                props: new Map(),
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
        // 원본과 이쪽의 이벤트가 다른 조작(체크 칸: 원본은 click 으로 뒤집고, 이쪽은 change 로 새 값을 보낸다).
        async pressBothSeparate(target: PressTarget, originalOpts: { event?: string, nth?: number, value?: unknown }, projectOpts: { event?: string, nth?: number, value?: unknown }) {
            pressOriginalIn([original.host, ...ownedBodyNodes(original.host)], target, originalOpts)
            await original.settle()
            await pressProject(press, withoutForeignSelfActions(await render(), target, projectOpts), target, projectOpts)
            for (let i = 0; i < 6; i++) {
                await new Promise<void>((resolve) => setTimeout(resolve, 5))
            }
        },
        // 지금 편집 칸의 위젯 수(원본 쪽에서 센다).
        fieldCounts() {
            const all = allOriginalElements(original.host)
            return {
                text: all.filter((el) => el.tagName === 'INPUT' && (el.getAttribute('type') ?? 'text') === 'text').length,
                textarea: all.filter((el) => el.tagName === 'TEXTAREA').length,
                select: all.filter((el) => el.tagName === 'SELECT').length,
                checkbox: all.filter((el) => el.tagName === 'INPUT' && el.getAttribute('type') === 'checkbox').length,
            }
        },
        // nth 번째 select 의 option 값들(원본 쪽에서 읽는다).
        selectOptions(nth: number): string[] {
            const selects = allOriginalElements(original.host).filter((el) => el.tagName === 'SELECT')
            const el = selects[nth] as HTMLSelectElement | undefined
            return el ? Array.from(el.querySelectorAll('option')).map((o) => (o as HTMLOptionElement).value) : []
        },
        // nth 번째 체크 칸을 뒤집는다. 원본은 click(뒤집히며 change), 이쪽은 change(새 값).
        async toggleCheckbox(nth: number) {
            const boxes = allOriginalElements(original.host).filter((el) => el.tagName === 'INPUT' && el.getAttribute('type') === 'checkbox')
            const el = boxes[nth] as HTMLInputElement | undefined
            if (!el) {
                throw new Error(`체크 칸 ${nth} 을 찾지 못했다`)
            }
            const newValue = !el.checked
            await this.pressBothSeparate(checkBoxTarget, { event: 'click', nth }, { event: 'change', value: newValue, nth })
        },
        // 편집 칸의 글칸 수(highlight 면 contenteditable div, 아니면 textarea).
        textAreaCount(): number {
            return textAreaFields(original.host).length
        },
        // nth 번째 글칸을 바꾼다. highlight(contenteditable)는 input, 아니면 change(원본의 optimaizedInput 이 input 한 번으로는 값을 넘기지 않는다).
        async pressBothTextArea(nth: number, value: string) {
            const area = textAreaFields(original.host)[nth]
            if (!area) {
                throw new Error(`글칸 ${nth} 을 찾지 못했다`)
            }
            if (area.rich) {
                area.el.textContent = value
                area.el.dispatchEvent(new window.Event('input', { bubbles: true }))
                await original.settle()
                await pressProject(press, withoutForeignSelfActions(await render(), richTextTarget, { event: 'input', nth }), richTextTarget, { event: 'input', value, nth })
            } else {
                await this.pressBoth(textAreaTarget, { event: 'change', value, nth })
            }
            for (let i = 0; i < 6; i++) {
                await new Promise<void>((resolve) => setTimeout(resolve, 5))
            }
        },
    }
}

// 편집 칸의 글칸(원본 쪽). highlight 면 contenteditable div, 아니면 textarea.
function textAreaFields(host: HTMLElement): { el: Element, rich: boolean }[] {
    const out: { el: Element, rich: boolean }[] = []
    for (const el of allOriginalElements(host)) {
        if (el.tagName === 'TEXTAREA') {
            out.push({ el, rich: false })
        } else if (el.getAttribute('contenteditable') === 'true') {
            out.push({ el, rich: true })
        }
    }
    return out
}

// 원본 host 와 그 Portal(body) 안의 모든 요소.
function allOriginalElements(host: HTMLElement): Element[] {
    const out: Element[] = []
    for (const root of [host, ...ownedBodyNodes(host)]) {
        out.push(root)
        out.push(...Array.from(root.querySelectorAll('*')))
    }
    return out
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
            bubbles: true,
            cancelable: true,
            key: String(f.key ?? ''),
            ctrlKey: !!f.ctrlKey,
            shiftKey: !!f.shiftKey,
            altKey: !!f.altKey,
            metaKey: !!f.metaKey,
        }))
    } else {
        el.dispatchEvent(new window.MouseEvent(event, { bubbles }))
    }
}

const editButton = (el: Element) => el.tagName === 'BUTTON' && (el.textContent ?? '').trim() === 'Edit'
const triggerButton = (text: string) => (el: Element) => el.tagName === 'BUTTON' && (el.textContent ?? '').trim() === text
const addEffectButton = (el: Element) => el.tagName === 'BUTTON' && (el.textContent ?? '').trim() === '...'
const categoryButton = (text: string) => (el: Element) => el.tagName === 'BUTTON' && (el.textContent ?? '').trim().startsWith(text)
const effectTypeButton = (text: string) => (el: Element) => el.tagName === 'BUTTON' && (el.textContent ?? '').trim() === text
const effectButton = (el: Element) => el.tagName === 'BUTTON' && el.classList.contains('text-purple-500')
const contextEditButton = (el: Element) => el.tagName === 'BUTTON' && (el.textContent ?? '').trim() === 'Edit' && el.parentElement?.classList.contains('z-50') === true
const saveButton = (el: Element) => el.tagName === 'BUTTON' && (el.textContent ?? '').trim() === 'Save'
const deleteButton = (el: Element) => el.tagName === 'BUTTON' && (el.textContent ?? '').trim() === 'Delete'
// 편집 칸의 위젯(원본과 이쪽이 같은 HTML 이므로 같은 방식으로 찾는다).
const textInputTarget = (el: Element) => el.tagName === 'INPUT' && (el.getAttribute('type') ?? 'text') === 'text'
const textAreaTarget = (el: Element) => el.tagName === 'TEXTAREA'
const richTextTarget = (el: Element) => el.getAttribute('contenteditable') === 'true'
const selectTarget = (el: Element) => el.tagName === 'SELECT'
const checkBoxTarget = (el: Element) => el.tagName === 'INPUT' && el.getAttribute('type') === 'checkbox'

describe('TriggerV2List 편집 칸: 원본과 같다', () => {
    it('새 noConfig 효과(v2Loop): 뒤로·제목·No Config·Save 틀이 원본과 같다', async () => {
        const p = await setup([v2Header(), withEffects()])
        await p.pressBoth(editButton)
        await p.pressBoth(triggerButton('With Effects'), { fields: { shiftKey: false } })
        // 원본 2881-2891행: "..." 는 500ms 안에 두 번 눌러야 분류 모드로 간다.
        await p.pressBoth(addEffectButton)
        await p.pressBoth(addEffectButton)
        await p.pressBoth(categoryButton('Control'))
        await p.pressBoth(effectTypeButton('Loop Forever'))
        await p.checkOpen()
        expect(p.original.host.textContent + document.body.textContent).toContain('No Config')
    })

    it('새 noConfig 효과(v2Loop): Save 를 누르면 원본과 같은 DB 가 된다', async () => {
        const p = await setup([v2Header(), withEffects()])
        await p.pressBoth(editButton)
        await p.pressBoth(triggerButton('With Effects'), { fields: { shiftKey: false } })
        await p.pressBoth(addEffectButton)
        await p.pressBoth(addEffectButton)
        await p.pressBoth(categoryButton('Control'))
        await p.pressBoth(effectTypeButton('Loop Forever'))
        await p.pressBoth(saveButton)
        await p.checkOpen()
        expect(p.dbList()[1].effect).toEqual([
            { type: 'v2SetVar', operator: '=', var: 'v', value: 'x', valueType: 'value', indent: 0 },
            { type: 'v2Comment', value: 'note', indent: 0 },
            { type: 'v2Loop', indent: 0 },
            { type: 'v2EndIndent', indent: 1, endOfLoop: true },
        ])
    })

    it('기존 noConfig 효과(v2Loop) 편집: 뒤로·제목·No Config·Save·Delete 틀이 원본과 같다', async () => {
        const p = await setup([v2Header(), withLoop()])
        await p.pressBoth(editButton)
        await p.pressBoth(triggerButton('With Loop'), { fields: { shiftKey: false } })
        pressOriginalIn([p.original.host, ...ownedBodyNodes(p.original.host)], effectButton, { event: 'contextmenu', nth: 0 })
        await p.original.settle()
        await p.press.run(A.handleContextMenu, { locator: LOCATOR, mode: 1, effectIndex: 0 }, { value: null, fields: { clientX: 0, clientY: 0 }, measures: WINDOW_MEASURE })
        await p.pressBoth(contextEditButton)
        await p.checkOpen()
        expect(p.original.host.textContent + document.body.textContent).toContain('Delete')
    })

    it('기존 noConfig 효과(v2Loop) Delete: 원본과 같은 DB 가 된다', async () => {
        const p = await setup([v2Header(), withLoop()])
        await p.pressBoth(editButton)
        await p.pressBoth(triggerButton('With Loop'), { fields: { shiftKey: false } })
        pressOriginalIn([p.original.host, ...ownedBodyNodes(p.original.host)], effectButton, { event: 'contextmenu', nth: 0 })
        await p.original.settle()
        await p.press.run(A.handleContextMenu, { locator: LOCATOR, mode: 1, effectIndex: 0 }, { value: null, fields: { clientX: 0, clientY: 0 }, measures: WINDOW_MEASURE })
        await p.pressBoth(contextEditButton)
        await p.pressBoth(deleteButton)
        // Delete 뒤 편집기가 닫히고(menuMode 0) DB 에서 v2Loop 블록이 사라진다.
        // 목록 모드의 트리거 선택 표시는 원본 $effect(365-420)의 clearTriggerSelection 자리라 여기서 견주지 않는다.
        expect(triggerV2ListLocalState(p.t.session.local, LOCATOR).menuMode).toBe(0)
        expect(p.dbList()[1].effect).toEqual([])
    })
})

// 이 작업자가 맡는 7개 분류(54종류). 나머지 44종류는 다른 작업자의 renderer 파일이 맡는다.
const MY_CATEGORIES: readonly string[] = ['Special', 'Control', 'Chat', 'Low Level', 'Alert', 'Lorebook V2', 'String']
const MY_ENTRIES: EffectEntry[] = EFFECT_MATRIX.filter((entry) => MY_CATEGORIES.includes(entry.category))

// 종류 하나의 트리거를 만든다. v2RunTrigger 는 선택지가 둘 이상 있어야 바꾸는 조작을 견줄 수 있다.
function triggerFor(entry: EffectEntry): Record<string, unknown> {
    return trigger({ comment: 'T', type: entry.triggerType, effect: [entry.default] })
}

async function setupForType(entry: EffectEntry) {
    const extra = entry.type === 'v2RunTrigger' ? [trigger({ comment: 'Other', type: 'start', effect: [] })] : []
    return setup([v2Header(), triggerFor(entry), ...extra], { lowLevelAble: entry.lowLevelAble, showDeprecated: entry.showDeprecated })
}

// 기존 효과를 문맥 메뉴의 Edit 으로 연다(menuMode 3). 원본과 이쪽을 같은 조작으로 연다.
async function openExistingEffect(p: Awaited<ReturnType<typeof setup>>, comment = 'T'): Promise<void> {
    await p.pressBoth(editButton)
    await p.pressBoth(triggerButton(comment), { fields: { shiftKey: false } })
    pressOriginalIn([p.original.host, ...ownedBodyNodes(p.original.host)], effectButton, { event: 'contextmenu', nth: 0 })
    await p.original.settle()
    await p.press.run(A.handleContextMenu, { locator: LOCATOR, mode: 1, effectIndex: 0 }, { value: null, fields: { clientX: 0, clientY: 0 }, measures: WINDOW_MEASURE })
    await p.pressBoth(contextEditButton)
}

describe('TriggerV2List 편집 칸: 내 54종류가 원본과 같다', () => {
    for (const entry of MY_ENTRIES) {
        it(`${entry.category} / ${entry.type}: 기본 칸·필드 변경·Save 가 원본과 같다`, async () => {
            const p = await setupForType(entry)
            await openExistingEffect(p)
            // 기본 편집 칸이 원본과 같다.
            await p.checkOpen()
            // 위젯 종류마다 대표값으로 바꾼다(원본과 이쪽을 같은 조작으로). 종류마다 첫 칸 하나면 된다.
            const counts = p.fieldCounts()
            if (counts.text > 0) {
                await p.pressBoth(textInputTarget, { event: 'input', value: 'v0', nth: 0 })
            }
            if (p.textAreaCount() > 0) {
                await p.pressBothTextArea(0, 't0')
            }
            if (counts.checkbox > 0 && entry.type !== 'v2IfAdvanced') {
                await p.toggleCheckbox(0)
            }
            if (counts.select > 0) {
                const options = p.selectOptions(0)
                // 조건 select 는 '≡' 를 고르면 칸 구조가 바뀌므로 '!=' 로 바꾼다(구조가 그대로다).
                const value = options.includes('≡') ? '!=' : options[options.length - 1]
                await p.pressBoth(selectTarget, { event: 'change', value, nth: 0 })
            }
            // 바뀐 칸이 원본과 같다.
            await p.checkOpen()
            // Save 뒤의 목록과 DB 가 원본과 같다.
            await p.pressBoth(saveButton)
            await p.checkOpen()
            expect(p.dbList()[1].effect).toEqual(p.db.characters[0].triggerscript[1].effect)
            expect(triggerV2ListLocalState(p.t.session.local, LOCATOR).menuMode).toBe(0)
        }, 180_000)
    }
})

describe('TriggerV2List 편집 칸: v2If/v2IfAdvanced addElse 와 mode-3 참조', () => {
    for (const type of ['v2If', 'v2IfAdvanced']) {
        it(`${type}: 기존 효과를 열어 addElse 를 켜고 Save 하면 원본과 같은 else 블록이 생긴다`, async () => {
            const effect = type === 'v2If'
                ? { type: 'v2If', condition: '=', targetType: 'value', target: '', source: '', indent: 0 }
                : { type: 'v2IfAdvanced', condition: '=', targetType: 'value', target: '', sourceType: 'value', source: '', indent: 0 }
            const p = await setup([v2Header(), trigger({ comment: 'T', type: 'start', effect: [effect, { type: 'v2EndIndent', indent: 1 }] })])
            await openExistingEffect(p)
            await p.checkOpen()
            // addElse 체크 칸을 켠다(원본은 click, 이쪽은 change).
            await p.toggleCheckbox(0)
            await p.checkOpen()
            await p.pressBoth(saveButton)
            await p.checkOpen()
            expect(p.dbList()[1].effect).toEqual(p.db.characters[0].triggerscript[1].effect)
            expect(triggerV2ListLocalState(p.t.session.local, LOCATOR).menuMode).toBe(0)
        }, 180_000)
    }

    it('mode-3 기존 효과 참조: 기본값이 아닌 기존 효과를 열면 그 값이 칸에 나온다', async () => {
        const effect = { type: 'v2SetVar', operator: '+=', var: 'counter', value: '5', valueType: 'var', indent: 0 }
        const p = await setup([v2Header(), trigger({ comment: 'T', type: 'start', effect: [effect] })])
        await openExistingEffect(p)
        await p.checkOpen()
        // 원본과 이쪽 모두 기존 값이 칸에 나온다(HTML 비교가 입력값까지 본다). 첫 글칸이 var 다.
        const firstText = allOriginalElements(p.original.host).find((el) => el.tagName === 'INPUT' && (el.getAttribute('type') ?? 'text') === 'text') as HTMLInputElement | undefined
        expect(firstText?.value).toBe('counter')
    }, 180_000)
})
