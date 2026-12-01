// 화면의 원본 교차 확인: 트리거 V2 목록(TriggerV2List)의 닫힌 상태·열린 상태·목록·분류·문맥 메뉴.
//
// 원본 .svelte 를 parity 의 DOM(happy-dom)에 mount 해 그린 HTML 과, src/view/SideBars/Scripts/TriggerV2List 가 같은 상태로 만든 HTML 을 견준다.
// 원본의 value 는 부모(TriggerList)가 bind:value 로 묶은 DB 의 트리거 배열이다. 이쪽은 같은 배열을 DB 에 넣고 locator 로 다시 읽는다.
//
// 닫힌 상태(원본 2307-2320행): Edit 단추 하나.
// 열린 상태(원본 2325-2978행): Portal(겹침·문맥 메뉴·목록·분류). 편집 칸(2979-4154)은 Wave 3-4 가 옮긴다.
//
// 원본의 Portal 은 document.body 에 mount 된다(Portal.svelte:10,17). 그래서 열린 상태의 원본 HTML 은 host(닫힌 div)와
// document.body 의 Portal 내용을 합친 것이다. 이쪽은 Portal 없이 한 영역 안에 그리므로 그 둘을 합친 글과 견준다.
//
// afterEach 가 mount 한 원본·UI 대역·타이머·영역을 모두 정리한다(기준선 parity 가 28개 통과 뒤 셸 제한에 걸린 것은 정리 부족 때문이다).
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { TRIGGER_V2_LIST_ACTION as A, registerTriggerV2ListActions } from '../src/app/actions/SideBars/Scripts/TriggerV2ListActions'
import { registerParentActions } from '../src/app/actions/core/parentActions.testkit'
import { registerAccordionActions } from '../src/app/actions/UI/AccordionActions'
import { registerUiGuiActions } from '../src/app/actions/UI/GUI'
import { languageFor } from '../src/shared/lang'
import type { DownloadFile } from '../src/app/shared/fileTransfer'
import type { triggerscript } from '../src/domain/script'
import { ACTION_ATTRS, NON_BUBBLING_EVENTS } from '../src/view/core/actionAttrs'
import { TriggerV2List } from '../src/view/SideBars/Scripts/TriggerV2List'
import { prepareOriginalDb } from './helpers/originalDb'
import { resetUi } from './helpers/ui'
import { canonicalize, canonicalizeElement, diffCanonical, diffMounted, formatDiffs } from './helpers/viewCompare'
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
// select.querySelector(':checked') 로 고른 option 을 읽으므로, 그대로 두면 원본이 첫 option 을 고른 것으로 읽어
// DB 와 화면이 어긋난다. 실제 브라우저처럼 selectedIndex 의 option 을 돌려주도록 바꾼다(PlaygroundImageTrans 교차 확인과 같은 처리).
const selectProto = (window as unknown as { HTMLSelectElement: { prototype: { querySelector: (selector: string) => Element | null, options: ArrayLike<Element>, selectedIndex: number } } }).HTMLSelectElement.prototype
const realSelectQuerySelector = selectProto.querySelector
selectProto.querySelector = function (this: typeof selectProto, selector: string) {
    return selector === ':checked' ? (this.options[this.selectedIndex] ?? null) : realSelectQuerySelector.call(this, selector)
}

let mounted: MountedOriginal | null = null
let bodyBefore: Set<ChildNode> = new Set()
let Original: unknown
beforeAll(async () => {
    // 원본 TriggerV2List 는 sortablejs 를 쓰지 않는다(끌기는 HTML5 drag). 그래도 다른 자식이 쓸 수 있으니 대역을 둔다.
    vi.doMock('sortablejs', () => ({ default: { create: () => ({ destroy: () => {} }) } }))
    Original = await loadOriginalComponent('lib/SideBars/Scripts/TriggerV2List.svelte')
}, 180_000)
afterEach(() => {
    mounted?.destroy()
    mounted = null
    resetUi()
    vi.useRealTimers()
    vi.restoreAllMocks()
    // 원본 Portal 이 document.body 에 남긴 것을 지운다(host 는 destroy 가 지운다).
    for (const child of Array.from(document.body.childNodes)) {
        if (!bodyBefore.has(child)) document.body.removeChild(child)
    }
    bodyBefore = new Set()
    // 모바일 시험이 바꾼 창 너비를 되돌린다.
    ;(window as unknown as { innerWidth: number }).innerWidth = 1024
})

const plain = <T>(v: T): T => JSON.parse(JSON.stringify(v ?? null))

function trigger(over: Record<string, unknown> = {}): Record<string, unknown> {
    return { comment: 'My Trigger', type: 'start', conditions: [], effect: [], ...over }
}

const v2Header = () => trigger({ comment: '', type: 'manual', effect: [{ type: 'v2Header', code: '', indent: 0 }] })
const newEvent = () => trigger({ comment: 'New Event', type: 'manual', effect: [] })
const withEffects = () => trigger({ comment: 'With Effects', type: 'start', effect: [{ type: 'v2SetVar', operator: '=', var: 'v', value: 'x', valueType: 'value', indent: 0 }, { type: 'v2Comment', value: 'note', indent: 0 }] })

interface SetupOptions {
    lowLevelAble?: boolean
    showDeprecated?: boolean
    screenWidth?: number
}

async function setup(value: Record<string, unknown>[], opts: SetupOptions = {}) {
    const db = await prepareOriginalDb({
        language: 'en', zoomsize: 100, hotkeys: [],
        showDeprecatedTriggerV2: opts.showDeprecated ?? false,
        characters: [{ type: 'character', triggerscript: plain(value) }],
    })
    // 원본의 isMobileScreen 은 onMount 에서 window.innerWidth < 768 로 정해진다(원본 168, 2269행).
    // 이쪽 isMobile 은 clientInfo.screenWidth 로 정하므로, 둘을 같은 너비로 맞춘다.
    if (opts.screenWidth !== undefined) {
        ;(window as unknown as { innerWidth: number }).innerWidth = opts.screenWidth
    }
    // 원본의 value 는 부모가 bind:value 로 묶은 DB 의 배열이다. DB 의 반응형 배열을 그대로 넘겨야 핸들러가 값을 바꿨을 때 원본이 다시 그린다.
    const originalProps = {
        value: db.characters[0].triggerscript,
        lowLevelAble: opts.lowLevelAble ?? false,
    }
    bodyBefore = new Set(Array.from(document.body.childNodes))
    mounted = await mountOriginal(Original, originalProps)
    const t = await createProjectView({
        db: plain(db),
        now: NOW,
        client: opts.screenWidth === undefined ? undefined : { screenWidth: opts.screenWidth, screenHeight: 800, language: 'en-US', timeZone: 'UTC' },
    })
    const press = createProjectPress(t)
    registerUiGuiActions(press.registry, { logger: t.logger })
    registerAccordionActions(press.registry, { logger: t.logger })
    registerTriggerV2ListActions(press.registry, {
        logger: t.logger,
        getDatabase: () => t.db,
        getLanguage: () => languageFor('en'),
        // 내보내기(exportTriggers)가 쓰는 downloadFile 까지 실제 SettingEnv 서명으로 넣는다.
        getEnv: () => ({ pickFiles: async () => [], downloadFile: async (_file: DownloadFile) => {} }),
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
        // 닫힌 상태: 원본 host 와 이쪽 글을 견준다.
        async check() {
            expect(formatDiffs(diffMounted(original.host, await render()))).toBe('')
        },
        // 열린 상태: 원본 host(닫힌 div)와 이 mount 가 document.body 에 더한 노드(Portal 내용)를 각각 live 로 canonicalize 해
        // 하나의 가상 뿌리(div) 아래에 합친다. 문자열로 바꾸지 않으므로 input.value·select.selected 같은 DOM 프로퍼티가 살아 있다
        // (viewCompare 의 canonicalize 는 live:false 라 문자열에서 폼 값을 잃는다).
        // 원본 Portal 안의 TextInput 이 <style> 을 document 에 넣는다(TextInput.svelte:115). 이쪽은 client/components.css 를 쓰므로 <style> 은 견주지 않는다.
        // 이쪽 Portal 은 data-portal div 로 감싸므로 그 안쪽만 꺼내 견준다(브라우저 JS 가 body 끝으로 옮긴 뒤의 모습과 같다).
        async checkOpen() {
            const options = { skip: (el: Element) => el.tagName === 'STYLE' }
            // 원본 svelte 는 class:지시문 클래스를 토글한 순서대로 classList 에 남기고, 이쪽은 쓴 순서대로 붙인다.
            // class 낱말의 순서는 화면에 영향이 없으므로 양쪽 class 를 정렬해 견준다(다른 화면 교차 확인과 같은 처리).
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
            // 원본 Portal 은 MountedOriginal.host 밖(document.body)에 mount 되므로 host 와 이 mount 가 더한 노드를 함께 뒤진다.
            pressOriginalIn([original.host, ...ownedBodyNodes(original.host)], target, { event: o.event, nth: o.nth, value: o.value, fields: o.fields })
            await original.settle()
            // pressProject 는 data-self(원본의 e.target === e.currentTarget)를 거르지 못한다. 원본처럼 대상이 그 요소 자신일 때만
            // data-self 동작을 부르도록, 대상이 아닌 요소의 data-self 동작 표시를 뺀 HTML 로 누른다(비교에는 쓰지 않는다).
            await pressProject(press, withoutForeignSelfActions(await render(), target, o), target, { event: o.event, nth: o.nth, value: o.value, fields: o.fields })
            for (let i = 0; i < 6; i++) {
                await new Promise<void>((resolve) => setTimeout(resolve, 5))
            }
        },
    }
}

// class 낱말을 정렬한다. 원본 svelte 의 class:지시문은 토글한 순서대로 classList 에 남고 이쪽은 쓴 순서대로 붙어
// 순서가 다르다. class 낱말의 순서는 화면에 영향이 없으므로 양쪽을 정렬해 견준다.
function sortClasses(root: Element): void {
    for (const el of [root, ...Array.from(root.querySelectorAll('[class]'))]) {
        const cls = el.getAttribute('class')
        if (cls === null) continue
        el.setAttribute('class', cls.split(/\s+/).filter((c) => c !== '').sort().join(' '))
    }
}

// 이벤트별로 붙는 동작 표시(data-act, data-args ...). data-item·data-morph-skip 은 이벤트와 무관해 뺀다.
const EVENT_ATTRS = [
    ACTION_ATTRS.act, ACTION_ATTRS.args, ACTION_ATTRS.val, ACTION_ATTRS.key, ACTION_ATTRS.self, ACTION_ATTRS.buttons,
    ACTION_ATTRS.dragtype, ACTION_ATTRS.prevent, ACTION_ATTRS.stop, ACTION_ATTRS.fields, ACTION_ATTRS.measure,
    ACTION_ATTRS.observe, ACTION_ATTRS.client, ACTION_ATTRS.clientArg, ACTION_ATTRS.delay, ACTION_ATTRS.detach, ACTION_ATTRS.files,
]

// pressProject 는 data-self 를 거르지 못한다. 원본은 e.target === e.currentTarget 일 때만 그 핸들러를 부르므로,
// 대상이 아닌 요소에 붙은 data-self 동작 표시를 뺀 HTML 을 만든다(대상 자신의 data-self 는 남긴다).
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

// 이 mount 가 document.body 에 더한 요소(host 는 빼고, bodyBefore 에 있던 것도 뺀다). Portal 내용과 그 밖의 새 요소가 여기 든다.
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

// 원본 Portal 이 document.body 에 mount 한 내용(host div 와 bodyBefore 는 뺀다).
function portalHtml(host: HTMLElement): string {
    const parts: string[] = []
    for (const child of Array.from(document.body.childNodes)) {
        if (child === host) continue
        if (bodyBefore.has(child)) continue
        if (child.nodeType === 1) parts.push((child as Element).outerHTML)
        else if (child.nodeType === 3) parts.push(child.textContent ?? '')
    }
    return parts.join('')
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

// viewPress.pressOriginal 은 MountedOriginal.host 안만 뒤진다. 원본 Portal 은 document.body 에 mount 되므로
// host 와 이 mount 가 더한 요소 뿌리(자신 포함)를 문서 순서로 함께 뒤져 원본 이벤트를 일으킨다(같은 의미).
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
const plusButton = (el: Element) => el.tagName === 'BUTTON' && el.querySelector('svg.lucide-plus') !== null
const closeButton = (el: Element) => el.tagName === 'BUTTON' && (el.textContent ?? '').trim() === 'Close'
const triggerButton = (text: string) => (el: Element) => el.tagName === 'BUTTON' && (el.textContent ?? '').trim() === text
const nameInput = (el: Element) => el.tagName === 'INPUT' && (el as HTMLInputElement).type === 'text'
const typeSelect = (el: Element) => el.tagName === 'SELECT' && Array.from(el.querySelectorAll('option')).some((o) => o.getAttribute('value') === 'output')
const effectButton = (el: Element) => el.tagName === 'BUTTON' && el.classList.contains('text-purple-500')
const addEffectButton = (el: Element) => el.tagName === 'BUTTON' && (el.textContent ?? '').trim() === '...'
const backButton = (el: Element) => el.tagName === 'BUTTON' && el.querySelector('svg.lucide-arrow-left') !== null
const categoryButton = (text: string) => (el: Element) => el.tagName === 'BUTTON' && (el.textContent ?? '').trim().startsWith(text)
// 모바일 분류 select. 분류 모드에서는 이것 하나뿐이다(목록 모드의 시점 select 는 그려지지 않는다).
const categorySelect = (el: Element) => el.tagName === 'SELECT'
const effectTypeButton = (text: string) => (el: Element) => el.tagName === 'BUTTON' && (el.textContent ?? '').trim() === text

describe('TriggerV2List: 원본과 같다', () => {
    it('닫힘(기본): Edit 단추 하나', async () => {
        const p = await setup([v2Header(), newEvent()])
        await p.check()
        expect(p.original.host.textContent).toContain('Edit')
    })

    it('닫힘: 값이 비어 있어도 Edit 단추 하나', async () => {
        const p = await setup([])
        await p.check()
    })

    it('닫힘: lowLevelAble 이 켜져도 Edit 단추 하나', async () => {
        const p = await setup([v2Header(), newEvent()], { lowLevelAble: true })
        await p.check()
    })

    it('열림: Edit 을 누르면 Portal(목록·분류·편집)이 나온다', async () => {
        const p = await setup([v2Header(), newEvent()])
        await p.pressBoth(editButton)
        await p.checkOpen()
    })

    it('목록: 트리거를 고르면 그 항목이 선택된다', async () => {
        const p = await setup([v2Header(), newEvent(), trigger({ comment: 'Second' })])
        await p.pressBoth(editButton)
        await p.pressBoth(triggerButton('Second'), { fields: { shiftKey: false } })
        await p.checkOpen()
    })

    it('목록: 더하기 단추를 누르면 기본 트리거가 붙는다', async () => {
        const p = await setup([v2Header(), newEvent()])
        await p.pressBoth(editButton)
        await p.pressBoth(plusButton)
        await p.checkOpen()
        expect(p.dbList()).toEqual([
            { comment: '', type: 'manual', conditions: [], effect: [{ type: 'v2Header', code: '', indent: 0 }] },
            { comment: 'New Event', type: 'manual', conditions: [], effect: [] },
            { comment: '', type: 'manual', conditions: [], effect: [] },
        ])
    })

    it('목록: 이름 칸을 바꾸면 comment 가 바뀐다', async () => {
        const p = await setup([v2Header(), newEvent()])
        await p.pressBoth(editButton)
        await p.pressBoth(nameInput, { event: 'change', value: 'Renamed' })
        await p.checkOpen()
        expect(p.dbList()[1].comment).toBe('Renamed')
    })

    it('목록: 트리거 시점을 바꾸면 type 이 바뀐다', async () => {
        const p = await setup([v2Header(), newEvent()])
        await p.pressBoth(editButton)
        await p.pressBoth(typeSelect, { event: 'change', value: 'output' })
        await p.checkOpen()
        expect(p.dbList()[1].type).toBe('output')
    })

    it('목록: 효과를 고르면 그 효과가 선택된다', async () => {
        const p = await setup([v2Header(), withEffects()])
        await p.pressBoth(editButton)
        await p.pressBoth(triggerButton('With Effects'), { fields: { shiftKey: false } })
        await p.pressBoth(effectButton, { nth: 1 })
        await p.checkOpen()
    })

    it('목록: 효과 더하기(...)를 누르면 분류 모드가 나온다', async () => {
        const p = await setup([v2Header(), withEffects()])
        await p.pressBoth(editButton)
        await p.pressBoth(triggerButton('With Effects'), { fields: { shiftKey: false } })
        // 원본 2881-2891행: "..." 는 500ms 안에 두 번 눌러야 분류 모드로 간다(첫 누름은 lastClickTime 만 적는다).
        await p.pressBoth(addEffectButton)
        await p.pressBoth(addEffectButton)
        await p.checkOpen()
    })

    it('분류: 분류를 고르면 그 분류의 효과 종류가 나온다', async () => {
        const p = await setup([v2Header(), withEffects()])
        await p.pressBoth(editButton)
        await p.pressBoth(triggerButton('With Effects'), { fields: { shiftKey: false } })
        // 원본 2881-2891행: "..." 는 500ms 안에 두 번 눌러야 분류 모드로 간다(첫 누름은 lastClickTime 만 적는다).
        await p.pressBoth(addEffectButton)
        await p.pressBoth(addEffectButton)
        await p.pressBoth(categoryButton('Chat'))
        await p.checkOpen()
    })

    it('분류: 돌아가기를 누르면 목록 모드로 돌아간다', async () => {
        const p = await setup([v2Header(), withEffects()])
        await p.pressBoth(editButton)
        await p.pressBoth(triggerButton('With Effects'), { fields: { shiftKey: false } })
        // 원본 2881-2891행: "..." 는 500ms 안에 두 번 눌러야 분류 모드로 간다(첫 누름은 lastClickTime 만 적는다).
        await p.pressBoth(addEffectButton)
        await p.pressBoth(addEffectButton)
        await p.pressBoth(backButton)
        await p.checkOpen()
    })

    it('분류: Deprecated 를 보이면 Deprecated 분류가 나온다', async () => {
        const p = await setup([v2Header(), withEffects()], { showDeprecated: true })
        await p.pressBoth(editButton)
        await p.pressBoth(triggerButton('With Effects'), { fields: { shiftKey: false } })
        // 원본 2881-2891행: "..." 는 500ms 안에 두 번 눌러야 분류 모드로 간다(첫 누름은 lastClickTime 만 적는다).
        await p.pressBoth(addEffectButton)
        await p.pressBoth(addEffectButton)
        await p.checkOpen()
        expect(p.original.host.textContent + portalHtml(p.original.host)).toContain('Deprecated')
    })

    it('분류: lowLevelAble 이면 Low Level 분류가 나온다', async () => {
        const p = await setup([v2Header(), withEffects()], { lowLevelAble: true })
        await p.pressBoth(editButton)
        await p.pressBoth(triggerButton('With Effects'), { fields: { shiftKey: false } })
        // 원본 2881-2891행: "..." 는 500ms 안에 두 번 눌러야 분류 모드로 간다(첫 누름은 lastClickTime 만 적는다).
        await p.pressBoth(addEffectButton)
        await p.pressBoth(addEffectButton)
        await p.checkOpen()
    })

    it('분류(모바일): 분류 select 를 바꾸면 원본과 같다', async () => {
        // 원본 isMobileScreen 은 window.innerWidth < 768, 이쪽 isMobile 은 clientInfo.screenWidth < 768 이다.
        const p = await setup([v2Header(), withEffects()], { screenWidth: 400 })
        await p.pressBoth(editButton)
        await p.pressBoth(triggerButton('With Effects'), { fields: { shiftKey: false } })
        // 원본 2881-2891행: "..." 는 500ms 안에 두 번 눌러야 분류 모드로 간다(첫 누름은 lastClickTime 만 적는다).
        await p.pressBoth(addEffectButton)
        await p.pressBoth(addEffectButton)
        // 모바일 분류 select 를 다른 분류(Chat)로 바꾼다. 원본은 bind:value, 이쪽은 setSelectedCategory 가 입력값을 쓴다.
        await p.pressBoth(categorySelect, { event: 'change', value: 'Chat' })
        await p.checkOpen()
        expect(p.original.host.textContent + portalHtml(p.original.host)).toContain('Chat')
    })

    it('분류: lowLevelAble 이면 Low Level 효과를 골라 편집기까지 간다', async () => {
        const p = await setup([v2Header(), withEffects()], { lowLevelAble: true })
        await p.pressBoth(editButton)
        await p.pressBoth(triggerButton('With Effects'), { fields: { shiftKey: false } })
        // 원본 2881-2891행: "..." 는 500ms 안에 두 번 눌러야 분류 모드로 간다(첫 누름은 lastClickTime 만 적는다).
        await p.pressBoth(addEffectButton)
        await p.pressBoth(addEffectButton)
        // Low Level 분류를 고르고 그 안의 v2RunLLM('Run Model')을 골라 편집기(menuMode 2)까지 간다.
        await p.pressBoth(categoryButton('Low Level'))
        await p.pressBoth(effectTypeButton('Run Model'))
        await p.checkOpen()
        expect(p.original.host.textContent + portalHtml(p.original.host)).toContain('Run Model')
    })

    it('분류: display 트리거면 표시 허용 효과만 나온다', async () => {
        const p = await setup([v2Header(), trigger({ comment: 'Display', type: 'display', effect: [] })])
        await p.pressBoth(editButton)
        await p.pressBoth(triggerButton('Display'), { fields: { shiftKey: false } })
        // 원본 2881-2891행: "..." 는 500ms 안에 두 번 눌러야 분류 모드로 간다(첫 누름은 lastClickTime 만 적는다).
        await p.pressBoth(addEffectButton)
        await p.pressBoth(addEffectButton)
        await p.checkOpen()
    })

    it('문맥 메뉴: 트리거를 오른쪽 누르면 문맥 메뉴가 나온다', async () => {
        const p = await setup([v2Header(), newEvent()])
        await p.pressBoth(editButton)
        pressOriginalIn([p.original.host, ...ownedBodyNodes(p.original.host)], triggerButton('New Event'), { event: 'contextmenu' })
        await p.original.settle()
        await p.press.run(A.handleContextMenu, { locator: LOCATOR, mode: 0, effectIndex: 1 }, { value: null, fields: { clientX: 0, clientY: 0 }, measures: WINDOW_MEASURE })
        await p.checkOpen()
    })

    it('문맥 메뉴: 효과를 오른쪽 누르면 문맥 메뉴가 나온다', async () => {
        const p = await setup([v2Header(), withEffects()])
        await p.pressBoth(editButton)
        await p.pressBoth(triggerButton('With Effects'), { fields: { shiftKey: false } })
        pressOriginalIn([p.original.host, ...ownedBodyNodes(p.original.host)], effectButton, { event: 'contextmenu', nth: 0 })
        await p.original.settle()
        await p.press.run(A.handleContextMenu, { locator: LOCATOR, mode: 1, effectIndex: 0 }, { value: null, fields: { clientX: 0, clientY: 0 }, measures: WINDOW_MEASURE })
        await p.checkOpen()
    })

    it('겹침: 바깥을 누르면 문맥 메뉴가 닫힌다', async () => {
        const p = await setup([v2Header(), newEvent()])
        await p.pressBoth(editButton)
        pressOriginalIn([p.original.host, ...ownedBodyNodes(p.original.host)], triggerButton('New Event'), { event: 'contextmenu' })
        await p.original.settle()
        await p.press.run(A.handleContextMenu, { locator: LOCATOR, mode: 0, effectIndex: 1 }, { value: null, fields: { clientX: 0, clientY: 0 }, measures: WINDOW_MEASURE })
        // 겹침의 onclick 은 e.target === e.currentTarget 일 때만 동작한다(data-self). pressProject 는 data-self 를 옮기지 못하므로
        // 원본은 겹침 요소에 직접 click 을 보내고, 이쪽은 같은 입력(isSelf: true)으로 동작을 직접 부른다.
        pressOriginalIn([p.original.host, ...ownedBodyNodes(p.original.host)], (el) => el.classList.contains('z-40'), { event: 'click' })
        await p.original.settle()
        await p.press.run(A.handleOverlayClick, { locator: LOCATOR }, { value: null, fields: { isSelf: true } })
        await p.checkOpen()
    })

    it('Close: 닫으면 닫힌 상태로 돌아간다', async () => {
        const p = await setup([v2Header(), newEvent()])
        await p.pressBoth(editButton)
        await p.pressBoth(closeButton)
        await p.check()
    })
})
