// 화면의 원본 교차 확인: TriggerV2List 편집 칸의 나머지 44종류(Data·Array·Dictionary·Others·Deprecated)와 v2Else.
//
// 원본 reference/src/lib/SideBars/Scripts/TriggerV2List.svelte 2979-4154행을 실제로 mount 해,
// 종류마다 기본 편집 칸 HTML 을 견주고, 실제 필드 종류(text·textarea·select·check)를 대표값으로 바꿔 다시 견주고,
// Save 뒤 원본/프로젝트 효과 배열을 견준다. v2Else 는 기존 효과로 열어 noConfig 와 Delete 를 견준다.
//
// V2View·Editor 와 같은 live multi-root 비교(host + Portal)와 Portal-aware press 를 쓴다.
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { TRIGGER_V2_LIST_ACTION as A, registerTriggerV2ListActions } from '../src/app/actions/SideBars/Scripts/TriggerV2ListActions'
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

const NOW = 1_700_000_000_000
const LOCATOR = { kind: 'character', charIndex: 0 } as const
const WINDOW_MEASURE = { window: { innerWidth: 1280, innerHeight: 800, scrollX: 0, scrollY: 0 } }

// happy-dom 의 :checked 는 INPUT 만 맞히고 OPTION 은 맞히지 못한다. 원본 svelte 의 <select bind:value> 는 change 때
// select.querySelector(':checked') 로 고른 option 을 읽으므로, 그대로 두면 원본이 첫 option 을 고른 것으로 읽는다.
// 실제 브라우저처럼 selectedIndex 의 option 을 돌려주도록 바꾼다(V2View 교차 확인과 같은 처리).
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

type FieldKind = 'text' | 'textarea' | 'select' | 'check'

interface RestEntry {
    type: string
    category: string
    triggerType: 'start' | 'output' | 'input' | 'manual' | 'display' | 'request'
    lowLevelAble: boolean
    showDeprecated: boolean
    kinds: readonly FieldKind[]
}

// matrix(viewSideBarTriggerV2Matrix.test.ts)의 설정과 원본 편집 칸(2995-4025행)의 위젯 종류를 그대로 옮긴 표.
const REST_MATRIX: readonly RestEntry[] = [
    // Data (3404-3424, 3854-3873)
    { type: 'v2GetCharacterDesc', category: 'Data', triggerType: 'start', lowLevelAble: false, showDeprecated: false, kinds: ['text'] },
    { type: 'v2SetCharacterDesc', category: 'Data', triggerType: 'start', lowLevelAble: false, showDeprecated: false, kinds: ['select', 'textarea'] },
    { type: 'v2GetPersonaDesc', category: 'Data', triggerType: 'start', lowLevelAble: false, showDeprecated: false, kinds: ['text'] },
    { type: 'v2SetPersonaDesc', category: 'Data', triggerType: 'start', lowLevelAble: false, showDeprecated: false, kinds: ['select', 'textarea'] },
    { type: 'v2GetReplaceGlobalNote', category: 'Data', triggerType: 'start', lowLevelAble: false, showDeprecated: false, kinds: ['text'] },
    { type: 'v2SetReplaceGlobalNote', category: 'Data', triggerType: 'start', lowLevelAble: false, showDeprecated: false, kinds: ['select', 'textarea'] },
    { type: 'v2GetAuthorNote', category: 'Data', triggerType: 'start', lowLevelAble: false, showDeprecated: false, kinds: ['text'] },
    { type: 'v2SetAuthorNote', category: 'Data', triggerType: 'start', lowLevelAble: false, showDeprecated: false, kinds: ['select', 'textarea'] },
    // Array (3388-3580)
    { type: 'v2MakeArrayVar', category: 'Array', triggerType: 'start', lowLevelAble: false, showDeprecated: false, kinds: ['text'] },
    { type: 'v2GetArrayVarLength', category: 'Array', triggerType: 'start', lowLevelAble: false, showDeprecated: false, kinds: ['text'] },
    { type: 'v2GetArrayVar', category: 'Array', triggerType: 'start', lowLevelAble: false, showDeprecated: false, kinds: ['text', 'select'] },
    { type: 'v2SetArrayVar', category: 'Array', triggerType: 'start', lowLevelAble: false, showDeprecated: false, kinds: ['text', 'select'] },
    { type: 'v2PushArrayVar', category: 'Array', triggerType: 'start', lowLevelAble: false, showDeprecated: false, kinds: ['text', 'select'] },
    { type: 'v2PopArrayVar', category: 'Array', triggerType: 'start', lowLevelAble: false, showDeprecated: false, kinds: ['text'] },
    { type: 'v2ShiftArrayVar', category: 'Array', triggerType: 'start', lowLevelAble: false, showDeprecated: false, kinds: ['text'] },
    { type: 'v2UnshiftArrayVar', category: 'Array', triggerType: 'start', lowLevelAble: false, showDeprecated: false, kinds: ['text', 'select'] },
    { type: 'v2SpliceArrayVar', category: 'Array', triggerType: 'start', lowLevelAble: false, showDeprecated: false, kinds: ['text', 'select'] },
    { type: 'v2SliceArrayVar', category: 'Array', triggerType: 'start', lowLevelAble: false, showDeprecated: false, kinds: ['text', 'select'] },
    { type: 'v2GetIndexOfValueInArrayVar', category: 'Array', triggerType: 'start', lowLevelAble: false, showDeprecated: false, kinds: ['text', 'select'] },
    { type: 'v2RemoveIndexFromArrayVar', category: 'Array', triggerType: 'start', lowLevelAble: false, showDeprecated: false, kinds: ['text', 'select'] },
    { type: 'v2JoinArrayVar', category: 'Array', triggerType: 'start', lowLevelAble: false, showDeprecated: false, kinds: ['text', 'select'] },
    // Dictionary (3874-3968)
    { type: 'v2MakeDictVar', category: 'Dictionary', triggerType: 'start', lowLevelAble: false, showDeprecated: false, kinds: ['text'] },
    { type: 'v2GetDictVar', category: 'Dictionary', triggerType: 'start', lowLevelAble: false, showDeprecated: false, kinds: ['text', 'select'] },
    { type: 'v2SetDictVar', category: 'Dictionary', triggerType: 'start', lowLevelAble: false, showDeprecated: false, kinds: ['text', 'select'] },
    { type: 'v2DeleteDictKey', category: 'Dictionary', triggerType: 'start', lowLevelAble: false, showDeprecated: false, kinds: ['text', 'select'] },
    { type: 'v2HasDictKey', category: 'Dictionary', triggerType: 'start', lowLevelAble: false, showDeprecated: false, kinds: ['text', 'select'] },
    { type: 'v2ClearDict', category: 'Dictionary', triggerType: 'start', lowLevelAble: false, showDeprecated: false, kinds: ['text'] },
    { type: 'v2GetDictSize', category: 'Dictionary', triggerType: 'start', lowLevelAble: false, showDeprecated: false, kinds: ['text', 'select'] },
    { type: 'v2GetDictKeys', category: 'Dictionary', triggerType: 'start', lowLevelAble: false, showDeprecated: false, kinds: ['text', 'select'] },
    { type: 'v2GetDictValues', category: 'Dictionary', triggerType: 'start', lowLevelAble: false, showDeprecated: false, kinds: ['text', 'select'] },
    // Others (3148-3160, 3268-3283, 3644-3650, 3726-3735, 3828-3830)
    { type: 'v2Random', category: 'Others', triggerType: 'start', lowLevelAble: false, showDeprecated: false, kinds: ['text', 'select'] },
    { type: 'v2UpdateGUI', category: 'Others', triggerType: 'start', lowLevelAble: false, showDeprecated: false, kinds: [] },
    { type: 'v2SystemPrompt', category: 'Others', triggerType: 'start', lowLevelAble: false, showDeprecated: false, kinds: ['select', 'textarea'] },
    { type: 'v2UpdateChatAt', category: 'Others', triggerType: 'start', lowLevelAble: false, showDeprecated: false, kinds: ['text'] },
    { type: 'v2Wait', category: 'Others', triggerType: 'start', lowLevelAble: false, showDeprecated: false, kinds: ['text', 'select'] },
    { type: 'v2StopPromptSending', category: 'Others', triggerType: 'start', lowLevelAble: false, showDeprecated: false, kinds: [] },
    { type: 'v2Tokenize', category: 'Others', triggerType: 'start', lowLevelAble: false, showDeprecated: false, kinds: ['text', 'select'] },
    // Deprecated (3013-3064, 3213-3267)
    { type: 'v2If', category: 'Deprecated', triggerType: 'start', lowLevelAble: false, showDeprecated: true, kinds: ['text', 'select', 'check'] },
    { type: 'v2ModifyLorebook', category: 'Deprecated', triggerType: 'start', lowLevelAble: false, showDeprecated: true, kinds: ['text', 'select'] },
    { type: 'v2GetLorebook', category: 'Deprecated', triggerType: 'start', lowLevelAble: false, showDeprecated: true, kinds: ['text', 'select'] },
    { type: 'v2GetLorebookCount', category: 'Deprecated', triggerType: 'start', lowLevelAble: false, showDeprecated: true, kinds: [] },
    { type: 'v2GetLorebookEntry', category: 'Deprecated', triggerType: 'start', lowLevelAble: false, showDeprecated: true, kinds: ['text', 'select'] },
    { type: 'v2SetLorebookActivation', category: 'Deprecated', triggerType: 'start', lowLevelAble: false, showDeprecated: true, kinds: ['text', 'select', 'check'] },
    { type: 'v2GetLorebookIndexViaName', category: 'Deprecated', triggerType: 'start', lowLevelAble: false, showDeprecated: true, kinds: ['text', 'select'] },
]

async function setup(entry: RestEntry, effect: Record<string, unknown>[] = []) {
    const value = [v2Header(), trigger({ comment: 'My Trigger', type: entry.triggerType, effect })]
    const db = await prepareOriginalDb({
        language: 'en', zoomsize: 100, hotkeys: [],
        showDeprecatedTriggerV2: entry.showDeprecated,
        characters: [{ type: 'character', triggerscript: plain(value) }],
    })
    const originalProps = {
        value: db.characters[0].triggerscript,
        lowLevelAble: entry.lowLevelAble,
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
        getEnv: () => ({ pickFiles: async () => [], downloadFile: async (_file: DownloadFile) => {} }),
    })
    registerParentActions(press.registry, ['onOpen', 'onClose', 'onRemove'])
    const mineProps = {
        value: plain(value) as unknown as triggerscript[],
        lowLevelAble: entry.lowLevelAble,
        locator: LOCATOR,
    }
    const render = async () => (await TriggerV2List(mineProps, t.ctx)).html
    const original = mounted
    const dbList = () => (t.db.characters[0] as unknown as { triggerscript: Record<string, unknown>[] }).triggerscript
    const originalList = () => (db.characters[0] as unknown as { triggerscript: Record<string, unknown>[] }).triggerscript
    return {
        t, press, db, original, render, dbList, originalList,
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
        async pressBoth(target: PressTarget, o: { event?: string, nth?: number, value?: unknown, fields?: Record<string, unknown> } = {}, projectO: { event?: string, nth?: number, value?: unknown, fields?: Record<string, unknown> } = o) {
            pressOriginalIn([original.host, ...ownedBodyNodes(original.host)], target, { event: o.event, nth: o.nth, value: o.value, fields: o.fields })
            await original.settle()
            await pressProject(press, withoutForeignSelfActions(await render(), target, projectO), target, { event: projectO.event, nth: projectO.nth, value: projectO.value, fields: projectO.fields })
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
// v2EndIndent 도 효과 단추(text-purple-500)로 그려지므로, 글자로 특정 효과를 고른다.
const effectButtonText = (text: string) => (el: Element) => el.tagName === 'BUTTON' && el.classList.contains('text-purple-500') && (el.textContent ?? '').trim() === text
const contextEditButton = (el: Element) => el.tagName === 'BUTTON' && (el.textContent ?? '').trim() === 'Edit' && el.parentElement?.classList.contains('z-50') === true
const saveButton = (el: Element) => el.tagName === 'BUTTON' && (el.textContent ?? '').trim() === 'Save'
const deleteButton = (el: Element) => el.tagName === 'BUTTON' && (el.textContent ?? '').trim() === 'Delete'
const textInput = (el: Element) => el.tagName === 'INPUT' && (el as HTMLInputElement).type === 'text'
const textarea = (el: Element) => el.tagName === 'TEXTAREA'
const select = (el: Element) => el.tagName === 'SELECT'
const checkbox = (el: Element) => el.tagName === 'INPUT' && (el as HTMLInputElement).type === 'checkbox'

function allInEditor(p: { original: MountedOriginal }): Element[] {
    const all: Element[] = []
    for (const root of [p.original.host, ...ownedBodyNodes(p.original.host)]) {
        all.push(root)
        all.push(...Array.from(root.querySelectorAll('*')))
    }
    return all
}

function lastOptionValue(p: { original: MountedOriginal }): string {
    const el = allInEditor(p).find((e) => matchTarget(e, select))
    if (!el) throw new Error('편집 칸에서 select 를 찾지 못했다')
    const options = Array.from(el.querySelectorAll('option'))
    return (options[options.length - 1] as HTMLOptionElement).value
}

function checkboxNextValue(p: { original: MountedOriginal }): boolean {
    const el = allInEditor(p).find((e) => matchTarget(e, checkbox)) as HTMLInputElement | undefined
    if (!el) throw new Error('편집 칸에서 checkbox 를 찾지 못했다')
    return !el.checked
}

async function openEditor(p: Awaited<ReturnType<typeof setup>>, entry: RestEntry): Promise<void> {
    const language = languageFor('en')
    await p.pressBoth(editButton)
    await p.pressBoth(triggerButton('My Trigger'), { fields: { shiftKey: false } })
    // 원본 2881-2891행: "..." 는 500ms 안에 두 번 눌러야 분류 모드로 간다.
    await p.pressBoth(addEffectButton)
    await p.pressBoth(addEffectButton)
    // triggerCategories 에 없는 분류(Dictionary)는 분류 이름 그대로가 단추 글이다(원본 categoryLabel 의 fallback).
    await p.pressBoth(categoryButton(language.triggerCategories[entry.category] ?? entry.category))
    // Deprecated 분류의 효과 종류 단추는 글 끝에 ' (Deprecated)' 가 붙는다(원본 2965-2967행).
    const typeText = entry.category === 'Deprecated' ? `${language.triggerDesc[entry.type]} (Deprecated)` : language.triggerDesc[entry.type]
    await p.pressBoth(effectTypeButton(typeText))
}

async function changeFields(p: Awaited<ReturnType<typeof setup>>, entry: RestEntry): Promise<void> {
    if (entry.kinds.includes('text')) {
        await p.pressBoth(textInput, { event: 'input', value: 'X', nth: 0 })
    }
    if (entry.kinds.includes('textarea')) {
        // 원본 TextAreaInput 은 optimaizedInput 이면 첫 input 에서 값을 넘기지 않고 change 에서 넘긴다.
        // 다른 shard 의 pressBothTextArea 와 같이 change 로 값을 보낸다.
        await p.pressBoth(textarea, { event: 'change', value: 'Y', nth: 0 })
    }
    if (entry.kinds.includes('select')) {
        await p.pressBoth(select, { event: 'change', value: lastOptionValue(p), nth: 0 })
    }
    if (entry.kinds.includes('check')) {
        await p.pressBoth(checkbox, { event: 'click', nth: 0 }, { event: 'change', value: checkboxNextValue(p), nth: 0 })
    }
}

describe('TriggerV2List 편집 칸 나머지 44종류: 원본과 같다', () => {
    for (const entry of REST_MATRIX) {
        it(`${entry.type}: 기본 편집 칸·필드 변경·Save 가 원본과 같다`, async () => {
            const p = await setup(entry)
            await openEditor(p, entry)
            await p.checkOpen()
            await changeFields(p, entry)
            await p.checkOpen()
            await p.pressBoth(saveButton)
            await p.checkOpen()
            expect(plain(p.dbList()[1].effect)).toEqual(plain(p.originalList()[1].effect))
        })
    }
})

describe('TriggerV2List 편집 칸: v2Else 와 기존 효과 편집', () => {
    it('v2Else 를 기존 효과로 열면 No Config 이고 Delete 뒤 원본과 같은 DB 가 된다', async () => {
        const entry: RestEntry = { type: 'v2Else', category: 'Deprecated', triggerType: 'start', lowLevelAble: false, showDeprecated: true, kinds: [] }
        // v2If + v2EndIndent + v2Else + v2EndIndent 를 가진 트리거로 시작한다.
        const p = await setup(entry, [
            { type: 'v2If', condition: '=', targetType: 'value', target: '', source: '', indent: 0 },
            { type: 'v2EndIndent', indent: 1 },
            { type: 'v2Else', indent: 0 },
            { type: 'v2EndIndent', indent: 1 },
        ])
        await p.pressBoth(editButton)
        await p.pressBoth(triggerButton('My Trigger'), { fields: { shiftKey: false } })
        // v2Else 효과 단추(글 'Else')를 오른쪽 누른다. v2EndIndent 도 효과 단추라 글자로 고른다.
        pressOriginalIn([p.original.host, ...ownedBodyNodes(p.original.host)], effectButtonText('Else'), { event: 'contextmenu' })
        await p.original.settle()
        await p.press.run(A.handleContextMenu, { locator: LOCATOR, mode: 1, effectIndex: 2 }, { value: null, fields: { clientX: 0, clientY: 0 }, measures: WINDOW_MEASURE })
        await p.pressBoth(contextEditButton)
        await p.checkOpen()
        expect(p.original.host.textContent + document.body.textContent).toContain('No Config')
        await p.pressBoth(deleteButton)
        expect(plain(p.dbList()[1].effect)).toEqual(plain(p.originalList()[1].effect))
    })

    it('기존 v2SetArrayVar 를 mode 3 으로 열어 필드를 바꾸면 원본과 같은 DB 가 된다', async () => {
        const entry: RestEntry = { type: 'v2SetArrayVar', category: 'Array', triggerType: 'start', lowLevelAble: false, showDeprecated: false, kinds: ['text', 'select'] }
        const p = await setup(entry, [{ type: 'v2SetArrayVar', var: 'arr', index: '0', indexType: 'value', value: 'v', valueType: 'value', indent: 0 }])
        await p.pressBoth(editButton)
        await p.pressBoth(triggerButton('My Trigger'), { fields: { shiftKey: false } })
        pressOriginalIn([p.original.host, ...ownedBodyNodes(p.original.host)], effectButton, { event: 'contextmenu', nth: 0 })
        await p.original.settle()
        await p.press.run(A.handleContextMenu, { locator: LOCATOR, mode: 1, effectIndex: 0 }, { value: null, fields: { clientX: 0, clientY: 0 }, measures: WINDOW_MEASURE })
        await p.pressBoth(contextEditButton)
        await p.checkOpen()
        await p.pressBoth(textInput, { event: 'input', value: 'X', nth: 0 })
        await p.checkOpen()
        await p.pressBoth(saveButton)
        expect(plain(p.dbList()[1].effect)).toEqual(plain(p.originalList()[1].effect))
    })
})
