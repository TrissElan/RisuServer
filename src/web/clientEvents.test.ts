// client/actions.js 와 client/verbs.js 의 이벤트 쪽 수단을 jsdom 에서 확인한다: 조건(self, buttons, dragtype), 이벤트 필드, 크기 재기, 문서·창 이벤트,
// 합성 이벤트(길게 누르기, 보임, 크기 바뀜), 밀리는 이벤트, 브라우저가 직접 하는 일(verb).
// jsdom 에는 IntersectionObserver·ResizeObserver 와 실제 치수가 없어 가짜를 넣어 확인한다. 실제 브라우저에서는 확인하지 않았다.
// 요소 속성은 view/core 의 act() 가 만든 것을 그대로 쓴다.
import { afterEach, describe, expect, it } from 'vitest'
import { act } from '../view/core'
import type { Act } from '../view/core'
import { ELEMENT_MEASURE_KEYS, WINDOW_MEASURE_KEYS } from '../view/core/actionAttrs'
import { createTestBrowser, sleep } from './clientBrowser.testkit'
import type { FakeHandler, TestBrowser } from './clientBrowser.testkit'

const open: TestBrowser[] = []

afterEach(() => {
    for (const b of open.splice(0)) {
        b.close()
    }
})

const a = (spec: Act) => act(spec).html
const FILES = ['morph.js', 'elements.js', 'regions.js', 'commands.js', 'verbs.js', 'actions.js'] as const
const OK: FakeHandler = () => ({ json: { status: 'done', sync: null } })

// 손으로 만든 가짜 시계: jsdom 창의 setTimeout·clearTimeout 만 바꾼다.
function fakeClock() {
    let now = 0
    let n = 0
    const timers = new Map<number, { at: number, fn: () => void }>()
    return {
        install(win: any) {
            win.setTimeout = (fn: () => void, ms?: number) => {
                const id = ++n
                timers.set(id, { at: now + (ms ?? 0), fn })
                return id
            }
            win.clearTimeout = (id: number) => {
                timers.delete(id)
            }
        },
        advance(ms: number) {
            const target = now + ms
            for (;;) {
                let next: [number, { at: number, fn: () => void }] | null = null
                for (const entry of timers) {
                    if (entry[1].at <= target && (next === null || entry[1].at < next[1].at)) {
                        next = entry
                    }
                }
                if (next === null) {
                    break
                }
                timers.delete(next[0])
                now = Math.max(now, next[1].at)
                next[1].fn()
            }
            now = target
        },
    }
}

class FakeIntersectionObserver {
    static all: FakeIntersectionObserver[] = []
    disconnected = false
    observed: unknown[] = []
    constructor(readonly callback: (entries: unknown[]) => void, readonly init: Record<string, unknown>) {
        FakeIntersectionObserver.all.push(this)
    }
    observe(el: unknown) { this.observed.push(el) }
    disconnect() { this.disconnected = true }
    fire(entry: { intersectionRatio: number, isIntersecting: boolean }) { this.callback([entry]) }
}

class FakeResizeObserver {
    static all: FakeResizeObserver[] = []
    disconnected = false
    observed: unknown[] = []
    constructor(readonly callback: () => void) {
        FakeResizeObserver.all.push(this)
    }
    observe(el: unknown) { this.observed.push(el) }
    disconnect() { this.disconnected = true }
    fire() { this.callback() }
}

function makeBrowser(html: string, options: { handler?: FakeHandler, observers?: boolean, clock?: ReturnType<typeof fakeClock> } = {}): TestBrowser {
    FakeIntersectionObserver.all = []
    FakeResizeObserver.all = []
    const b = createTestBrowser({
        files: [...FILES],
        html: `<div id="app">${html}</div>`,
        handler: options.handler ?? OK,
        beforeLoad: (win) => {
            if (options.observers) {
                win.IntersectionObserver = FakeIntersectionObserver
                win.ResizeObserver = FakeResizeObserver
            }
            options.clock?.install(win)
        },
    })
    open.push(b)
    b.win.RisuClient.actions.install()
    return b
}

const el = (b: TestBrowser, id: string) => b.doc.getElementById(id)!
const body = (b: TestBrowser, index: number) => b.requests[index].body as { name: string, args: unknown, input: any }
const names = (b: TestBrowser) => b.requests.map((r) => (r.body as { name: string }).name)

// 값을 덧붙인 이벤트. jsdom 에 없는 이벤트 종류(PointerEvent, TouchEvent, WheelEvent)나 필드를 흉내 낸다.
function fire(b: TestBrowser, target: EventTarget, type: string, props: Record<string, unknown> = {}, init: EventInit = {}): Event {
    const event = new b.win.Event(type, { bubbles: true, cancelable: true, ...init })
    for (const [name, value] of Object.entries(props)) {
        Object.defineProperty(event, name, { value, configurable: true })
    }
    target.dispatchEvent(event)
    return event
}

const settle = () => sleep(25)

describe('조건 속성: data-self, data-buttons, data-dragtype', () => {
    it('data-self: 대상이 요소 자신일 때만 보내고 prevent 도 그때만 한다', async () => {
        const b = makeBrowser(`<div id="p"${a({ name: 'c#self', event: 'pointerdown', self: true, prevent: true })}><span id="c">c</span></div>`)
        const inner = fire(b, el(b, 'c'), 'pointerdown')
        await settle()
        expect(b.requests.length).toBe(0)
        expect(inner.defaultPrevented).toBe(false)
        const own = fire(b, el(b, 'p'), 'pointerdown')
        await b.waitForRequests(1)
        expect(names(b)).toEqual(['c#self'])
        expect(own.defaultPrevented).toBe(true)
    })

    it('data-self 에서 data-stop 은 조건이 맞을 때만 위쪽을 막는다', async () => {
        const b = makeBrowser(`<div id="o"${a({ name: 'c#outer', event: 'pointerdown' })}><div id="p"${a({ name: '', event: 'pointerdown', self: true, stop: true })}><span id="c">c</span></div></div>`)
        fire(b, el(b, 'c'), 'pointerdown')
        await b.waitForRequests(1)
        expect(names(b)).toEqual(['c#outer'])
        fire(b, el(b, 'p'), 'pointerdown')
        await settle()
        expect(names(b)).toEqual(['c#outer'])
    })

    it('data-buttons: e.buttons 와 겹치는 비트가 있을 때만 보낸다. buttons 가 없는 이벤트는 맞지 않는다', async () => {
        const b = makeBrowser(`<div id="d"${a({ name: 'c#left', event: 'pointermove', buttons: 1, fields: ['buttons'] })}${a({ name: 'c#rightOrMiddle', event: 'mousedown', buttons: 6 })}${a({ name: 'c#key', event: 'keydown', buttons: 1 })}>d</div>`)
        const d = el(b, 'd')
        fire(b, d, 'pointermove', { buttons: 0 })
        fire(b, d, 'pointermove', { buttons: 2 })
        await settle()
        expect(b.requests.length).toBe(0)
        fire(b, d, 'pointermove', { buttons: 3 })
        await b.waitForRequests(1)
        expect(body(b, 0).input.fields.buttons).toBe(3)
        fire(b, d, 'mousedown', { buttons: 4 })
        await b.waitForRequests(2)
        expect(names(b)).toEqual(['c#left', 'c#rightOrMiddle'])
        d.dispatchEvent(new b.win.KeyboardEvent('keydown', { bubbles: true, key: 'a' }))
        await settle()
        expect(b.requests.length).toBe(2)
    })

    it('data-dragtype: dataTransfer.types 에 그 값이 있을 때만 보내고 verb·prevent 도 그때만 한다', async () => {
        const b = makeBrowser(`<div id="d"${a({ name: 'c#over', event: 'dragover', dragtype: 'application/x-a', prevent: true, client: 'drop-effect', clientArg: 'move' })}>d</div>`)
        const d = el(b, 'd')
        const without = { types: ['text/plain'], dropEffect: '' }
        const e1 = fire(b, d, 'dragover', { dataTransfer: without })
        const e2 = fire(b, d, 'dragover')
        await settle()
        expect(b.requests.length).toBe(0)
        expect(without.dropEffect).toBe('')
        expect(e1.defaultPrevented || e2.defaultPrevented).toBe(false)
        const withType = { types: ['text/plain', 'application/x-a'], dropEffect: '' }
        const e3 = fire(b, d, 'dragover', { dataTransfer: withType })
        await b.waitForRequests(1)
        expect(withType.dropEffect).toBe('move')
        expect(e3.defaultPrevented).toBe(true)
    })

    it('dragData 는 data-dragtype 의 종류 값을 읽고, data-dragtype 이 없으면 null 이다', async () => {
        const fields = ['dragData', 'dataTransferTypes'] as Act['fields']
        const b = makeBrowser(`<div id="a"${a({ name: 'c#a', event: 'drop', dragtype: 'application/x-a', fields })}>a</div><div id="n"${a({ name: 'c#n', event: 'drop', fields })}>n</div>`)
        const transfer = { types: ['application/x-a'], files: [], getData: (type: string) => `v:${type}` }
        fire(b, el(b, 'a'), 'drop', { dataTransfer: transfer })
        fire(b, el(b, 'n'), 'drop', { dataTransfer: transfer })
        await b.waitForRequests(2)
        const byName = Object.fromEntries(b.requests.map((r) => [(r.body as { name: string }).name, (r.body as { input: any }).input.fields]))
        expect(byName['c#a']).toEqual({ dragData: 'v:application/x-a', dataTransferTypes: ['application/x-a'] })
        expect(byName['c#n']).toEqual({ dragData: null, dataTransferTypes: ['application/x-a'] })
    })
})

describe('이벤트 필드', () => {
    it('포인터·휠·키 필드를 이벤트에서 읽는다. 이벤트에 없는 값은 null 이다', async () => {
        const all = ['buttons', 'pointerId', 'pointerType', 'deltaX', 'deltaY', 'deltaMode', 'detail', 'repeat', 'isComposing', 'code', 'offsetX', 'offsetY'] as Act['fields']
        const b = makeBrowser(`<div id="d"${a({ name: 'c#f', event: 'wheel', fields: all })}${a({ name: 'c#k', event: 'keydown', fields: ['repeat', 'isComposing', 'code', 'key', 'deltaX'] })}>d</div>`)
        fire(b, el(b, 'd'), 'wheel', { buttons: 1, pointerId: 5, pointerType: 'pen', deltaX: 1.5, deltaY: -3, deltaMode: 1, detail: 2, offsetX: 7, offsetY: 8 })
        await b.waitForRequests(1)
        expect(body(b, 0).input.fields).toEqual({ buttons: 1, pointerId: 5, pointerType: 'pen', deltaX: 1.5, deltaY: -3, deltaMode: 1, detail: 2, repeat: null, isComposing: null, code: null, offsetX: 7, offsetY: 8 })
        el(b, 'd').dispatchEvent(new b.win.KeyboardEvent('keydown', { bubbles: true, key: 'x', code: 'KeyX', repeat: true, isComposing: true }))
        await b.waitForRequests(2)
        expect(body(b, 1).input.fields).toEqual({ repeat: true, isComposing: true, code: 'KeyX', key: 'x', deltaX: null })
    })

    it('touchX·touchY 는 첫 changedTouches 의 clientX·clientY 이고 터치 이벤트가 아니면 null 이다', async () => {
        const b = makeBrowser(`<div id="d"${a({ name: 'c#t', event: 'touchend', fields: ['touchX', 'touchY'] })}${a({ name: 'c#m', event: 'click', fields: ['touchX', 'touchY'] })}>d</div>`)
        fire(b, el(b, 'd'), 'touchend', { changedTouches: [{ clientX: 11, clientY: 22 }, { clientX: 1, clientY: 2 }] })
        el(b, 'd').dispatchEvent(new b.win.MouseEvent('click', { bubbles: true }))
        await b.waitForRequests(2)
        const byName = Object.fromEntries(b.requests.map((r) => [(r.body as { name: string }).name, (r.body as { input: any }).input.fields]))
        expect(byName['c#t']).toEqual({ touchX: 11, touchY: 22 })
        expect(byName['c#m']).toEqual({ touchX: null, touchY: null })
    })

    it('selectionStart·selectionEnd 는 이벤트 대상 입력칸의 것이고 입력칸이 아니면 null, selectionText 는 창의 선택 글이다', async () => {
        const b = makeBrowser(`<div id="w"${a({ name: 'c#sel', event: 'keyup', fields: ['selectionStart', 'selectionEnd', 'selectionText'] })}><input id="i" value="hello"><span id="s">s</span></div>`)
        b.win.getSelection = () => ({ toString: () => '고른 글' })
        const input = el(b, 'i') as HTMLInputElement
        input.setSelectionRange(1, 3)
        fire(b, input, 'keyup')
        fire(b, el(b, 's'), 'keyup')
        await b.waitForRequests(2)
        expect(body(b, 0).input.fields).toEqual({ selectionStart: 1, selectionEnd: 3, selectionText: '고른 글' })
        expect(body(b, 1).input.fields).toEqual({ selectionStart: null, selectionEnd: null, selectionText: '고른 글' })
    })
})

describe('크기 재기(data-measure)', () => {
    it('self, #id, window 를 재서 measures 에 싣고, 없는 요소는 null 이다', async () => {
        const b = makeBrowser(`<div id="d"${a({ name: 'c#m', event: 'pointermove', measure: ['self', '#other', '#nope', 'window'], fields: ['clientX'] })}>d</div><div id="other">o</div>`)
        const d = el(b, 'd')
        d.getBoundingClientRect = () => ({ left: 1, top: 2, right: 11, bottom: 22, width: 10, height: 20 }) as DOMRect
        for (const [name, value] of Object.entries({ clientWidth: 3, clientHeight: 4, scrollWidth: 5, scrollHeight: 6, scrollTop: 7, scrollLeft: 8, offsetWidth: 9, offsetHeight: 10, offsetTop: 11, offsetLeft: 12 })) {
            Object.defineProperty(d, name, { value, configurable: true })
        }
        b.win.scrollY = 30
        fire(b, d, 'pointermove', { clientX: 4 })
        await b.waitForRequests(1)
        const input = body(b, 0).input
        expect(input.fields).toEqual({ clientX: 4 })
        expect(input.value).toBeNull()
        expect(input.measures.self).toEqual({ clientWidth: 3, clientHeight: 4, scrollWidth: 5, scrollHeight: 6, scrollTop: 7, scrollLeft: 8, offsetWidth: 9, offsetHeight: 10, offsetTop: 11, offsetLeft: 12, left: 1, top: 2, right: 11, bottom: 22, width: 10, height: 20 })
        expect(Object.keys(input.measures.self)).toEqual([...ELEMENT_MEASURE_KEYS])
        expect(Object.keys(input.measures['#other'])).toEqual([...ELEMENT_MEASURE_KEYS])
        expect(input.measures['#nope']).toBeNull()
        expect(Object.keys(input.measures.window)).toEqual([...WINDOW_MEASURE_KEYS])
        expect(input.measures.window).toEqual({ innerWidth: b.win.innerWidth, innerHeight: b.win.innerHeight, scrollX: 0, scrollY: 30 })
    })

    it('필드가 없어도 재면 { value, measures } 로 감싼다', async () => {
        const b = makeBrowser(`<input id="i" value="v"${a({ name: 'c#m', event: 'input', value: 'self', measure: ['self'], delay: 0 })}>`)
        fire(b, el(b, 'i'), 'input')
        await b.waitForRequests(1)
        const input = body(b, 0).input
        expect(input.value).toBe('v')
        expect(Object.keys(input)).toEqual(['value', 'measures'])
    })
})

describe('문서·창 이벤트', () => {
    it('docclick: 문서 어디를 눌러도 요소의 동작을 보낸다. 키 조건과 prevent 도 통한다', async () => {
        const b = makeBrowser(`<div id="d"${a({ name: 'c#doc', event: 'docclick', args: { x: 1 } })}>d</div><button id="o">o</button>`)
        el(b, 'o').dispatchEvent(new b.win.MouseEvent('click', { bubbles: true }))
        await b.waitForRequests(1)
        expect(body(b, 0)).toMatchObject({ name: 'c#doc', args: { x: 1 } })
        // 요소 자신을 눌러도 문서 이벤트로 온다
        el(b, 'd').dispatchEvent(new b.win.MouseEvent('click', { bubbles: true }))
        await b.waitForRequests(2)
    })

    it('dockeydown: data-key 조건이 맞을 때만 보내고 prevent 도 그때만 한다', async () => {
        const b = makeBrowser(`<div id="d"${a({ name: 'c#esc', event: 'dockeydown', keys: ['Escape'], prevent: true })}>d</div>`)
        const wrong = new b.win.KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: 'a' })
        b.doc.body.dispatchEvent(wrong)
        await settle()
        expect(b.requests.length).toBe(0)
        expect(wrong.defaultPrevented).toBe(false)
        const right = new b.win.KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: 'Escape' })
        b.doc.body.dispatchEvent(right)
        await b.waitForRequests(1)
        expect(right.defaultPrevented).toBe(true)
        b.doc.body.dispatchEvent(new b.win.KeyboardEvent('keyup', { bubbles: true, key: 'Escape' }))
        await settle()
        expect(b.requests.length).toBe(1)
    })

    it('올라가는 도중 data-stop 으로 멈춘 이벤트는 문서 이벤트로 오지 않는다. 멈추지 않은 것은 온다', async () => {
        const b = makeBrowser(`<div id="d"${a({ name: 'c#doc', event: 'docclick' })}>d</div><div${a({ name: '', stop: true })}><button id="stopped">s</button></div><button id="free">f</button>`)
        el(b, 'stopped').dispatchEvent(new b.win.MouseEvent('click', { bubbles: true }))
        await settle()
        expect(b.requests.length).toBe(0)
        el(b, 'free').dispatchEvent(new b.win.MouseEvent('click', { bubbles: true }))
        await b.waitForRequests(1)
    })

    it('요소가 화면에서 사라지면 더 하지 않고, 새로 들어온 요소는 한다', async () => {
        const b = makeBrowser(`<div id="d"${a({ name: 'c#doc', event: 'docclick' })}>d</div><button id="o">o</button>`)
        const d = el(b, 'd')
        d.remove()
        el(b, 'o').dispatchEvent(new b.win.MouseEvent('click', { bubbles: true }))
        await settle()
        expect(b.requests.length).toBe(0)
        b.doc.getElementById('app')!.appendChild(d)
        el(b, 'o').dispatchEvent(new b.win.MouseEvent('click', { bubbles: true }))
        await b.waitForRequests(1)
    })

    it('요소마다 문서 순서대로 처리한다', async () => {
        const b = makeBrowser(`<i${a({ name: 'c#one', event: 'docmousedown' })}></i><i${a({ name: 'c#two', event: 'docmousedown' })}></i><button id="o">o</button>`)
        el(b, 'o').dispatchEvent(new b.win.MouseEvent('mousedown', { bubbles: true }))
        await b.waitForRequests(2)
        expect(names(b)).toEqual(['c#one', 'c#two'])
    })

    it('winresize·winblur·winfocus 는 창 자신에게 온 것만 듣는다. docvisibilitychange 는 문서에서 듣는다', async () => {
        const b = makeBrowser(`<div id="d"${a({ name: 'c#resize', event: 'winresize', measure: ['window'] })}${a({ name: 'c#blur', event: 'winblur' })}${a({ name: 'c#focus', event: 'winfocus' })}${a({ name: 'c#vis', event: 'docvisibilitychange' })}><input id="i"></div>`)
        el(b, 'i').dispatchEvent(new b.win.FocusEvent('blur'))
        el(b, 'i').dispatchEvent(new b.win.FocusEvent('focus'))
        await settle()
        expect(b.requests.length).toBe(0)
        b.win.dispatchEvent(new b.win.Event('resize'))
        await b.waitForRequests(1)
        expect(Object.keys(body(b, 0).input.measures.window)).toEqual([...WINDOW_MEASURE_KEYS])
        b.win.dispatchEvent(new b.win.Event('blur'))
        b.win.dispatchEvent(new b.win.Event('focus'))
        b.doc.dispatchEvent(new b.win.Event('visibilitychange'))
        await b.waitForRequests(4)
        expect(names(b).sort()).toEqual(['c#blur', 'c#focus', 'c#resize', 'c#vis'])
    })

    it('doctouchend·docpointerup·docmouseup·dockeyup 이 모두 듣는 이벤트이다', async () => {
        const b = makeBrowser(`<div${a({ name: 'c#touchend', event: 'doctouchend' })}${a({ name: 'c#pointerup', event: 'docpointerup' })}${a({ name: 'c#mouseup', event: 'docmouseup' })}${a({ name: 'c#keyup', event: 'dockeyup' })}></div>`)
        fire(b, b.doc.body, 'touchend')
        fire(b, b.doc.body, 'pointerup')
        fire(b, b.doc.body, 'mouseup')
        fire(b, b.doc.body, 'keyup')
        await b.waitForRequests(4)
        expect(names(b).sort()).toEqual(['c#keyup', 'c#mouseup', 'c#pointerup', 'c#touchend'])
    })
})

describe('밀리는 이벤트', () => {
    it('앞 요청이 응답을 기다리는 동안 새로 온 이벤트는 마지막 하나만 응답 뒤에 보낸다', async () => {
        const releases: Array<() => void> = []
        const b = makeBrowser(`<div id="d"${a({ name: 'c#move', event: 'pointermove', fields: ['clientX'] })}>d</div>`, {
            handler: () => new Promise((resolve) => { releases.push(() => resolve({ json: { status: 'done', sync: null } })) }),
        })
        const move = (x: number) => fire(b, el(b, 'd'), 'pointermove', { clientX: x })
        move(1)
        await b.waitForRequests(1)
        move(2)
        move(3)
        move(4)
        await settle()
        expect(b.requests.length).toBe(1)
        releases[0]()
        await b.waitForRequests(2)
        await settle()
        expect(b.requests.length).toBe(2)
        expect(body(b, 0).input.fields.clientX).toBe(1)
        expect(body(b, 1).input.fields.clientX).toBe(4)
        releases[1]()
        await settle()
        move(5)
        await b.waitForRequests(3)
        expect(body(b, 2).input.fields.clientX).toBe(5)
        releases[2]()
    })

    it('다른 요소와 다른 이벤트는 서로 기다리지 않는다', async () => {
        const releases: Array<() => void> = []
        const b = makeBrowser(`<div id="x"${a({ name: 'c#x', event: 'pointermove' })}${a({ name: 'c#xs', event: 'scroll' })}>x</div><div id="y"${a({ name: 'c#y', event: 'pointermove' })}>y</div>`, {
            handler: () => new Promise((resolve) => { releases.push(() => resolve({ json: { status: 'done', sync: null } })) }),
        })
        fire(b, el(b, 'x'), 'pointermove')
        await b.waitForRequests(1)
        fire(b, el(b, 'y'), 'pointermove')
        await b.waitForRequests(2)
        fire(b, el(b, 'x'), 'scroll', {}, { bubbles: false })
        await b.waitForRequests(3)
        expect(names(b)).toEqual(['c#x', 'c#y', 'c#xs'])
        releases.forEach((release) => release())
    })

    it('밀리지 않는 이벤트(click)는 모두 보낸다', async () => {
        const releases: Array<() => void> = []
        const b = makeBrowser(`<button id="d"${a({ name: 'c#click' })}>d</button>`, {
            handler: () => new Promise((resolve) => { releases.push(() => resolve({ json: { status: 'done', sync: null } })) }),
        })
        el(b, 'd').click()
        el(b, 'd').click()
        await b.waitForRequests(2)
        releases.forEach((release) => release())
    })
})

describe('길게 누르기(longpress)', () => {
    const press = (b: TestBrowser, target: Element, type: string, init: MouseEventInit = {}) => target.dispatchEvent(new b.win.MouseEvent(type, { bubbles: true, cancelable: true, ...init }))

    it('요소 안에서 mousedown 뒤 500ms 가 지나면 한 번 보내고, 필드는 mousedown 에서 읽는다', async () => {
        const clock = fakeClock()
        const b = makeBrowser(`<div id="d"${a({ name: 'c#long', event: 'longpress', fields: ['clientX', 'button'] })}><span id="c">c</span></div>`, { clock })
        press(b, el(b, 'c'), 'mousedown', { clientX: 9 })
        clock.advance(499)
        await settle()
        expect(b.requests.length).toBe(0)
        clock.advance(1)
        await b.waitForRequests(1)
        expect(body(b, 0)).toMatchObject({ name: 'c#long', input: { fields: { clientX: 9, button: 0 } } })
        clock.advance(2000)
        await settle()
        expect(b.requests.length).toBe(1)
    })

    it('500ms 안에 창의 mousemove 가 오면 그만둔다', async () => {
        const clock = fakeClock()
        const b = makeBrowser(`<div id="d"${a({ name: 'c#long', event: 'longpress' })}>d</div><p id="o">o</p>`, { clock })
        press(b, el(b, 'd'), 'mousedown')
        clock.advance(200)
        press(b, el(b, 'o'), 'mousemove')
        clock.advance(1000)
        await settle()
        expect(b.requests.length).toBe(0)
    })

    it('500ms 안에 요소 안의 mouseup 이 오면 그만두고, 요소 밖의 mouseup 은 그만두게 하지 않는다', async () => {
        const clock = fakeClock()
        const b = makeBrowser(`<div id="d"${a({ name: 'c#long', event: 'longpress' })}><span id="c">c</span></div><p id="o">o</p>`, { clock })
        press(b, el(b, 'd'), 'mousedown')
        clock.advance(100)
        press(b, el(b, 'c'), 'mouseup')
        clock.advance(1000)
        await settle()
        expect(b.requests.length).toBe(0)
        press(b, el(b, 'd'), 'mousedown')
        clock.advance(100)
        press(b, el(b, 'o'), 'mouseup')
        clock.advance(1000)
        await b.waitForRequests(1)
    })

    it('data-buttons 조건은 mousedown 에 걸린다', async () => {
        const clock = fakeClock()
        const b = makeBrowser(`<div id="d"${a({ name: 'c#long', event: 'longpress', buttons: 1 })}>d</div>`, { clock })
        press(b, el(b, 'd'), 'mousedown', { buttons: 2 })
        clock.advance(600)
        await settle()
        expect(b.requests.length).toBe(0)
        press(b, el(b, 'd'), 'mousedown', { buttons: 1 })
        clock.advance(600)
        await b.waitForRequests(1)
    })

    it('시간이 지났을 때 요소가 화면에 없으면 하지 않는다', async () => {
        const clock = fakeClock()
        const b = makeBrowser(`<div id="d"${a({ name: 'c#long', event: 'longpress' })}>d</div>`, { clock })
        press(b, el(b, 'd'), 'mousedown')
        el(b, 'd').remove()
        clock.advance(600)
        await settle()
        expect(b.requests.length).toBe(0)
    })
})

describe('보임·숨음·크기 바뀜(visible, hidden, elresize)', () => {
    it('visible: 옵션이 없으면 원본 LazyPortal 처럼 threshold 0.5, 비율 0.5 를 넘을 때 한 번만 보낸다', async () => {
        const b = makeBrowser(`<div id="v"${a({ name: 'c#visible', event: 'visible' })}>v</div>`, { observers: true })
        expect(FakeIntersectionObserver.all.length).toBe(1)
        const io = FakeIntersectionObserver.all[0]
        expect(io.init).toEqual({ threshold: 0.5 })
        expect(io.observed).toEqual([el(b, 'v')])
        io.fire({ intersectionRatio: 0.5, isIntersecting: true })
        await settle()
        expect(b.requests.length).toBe(0)
        io.fire({ intersectionRatio: 0.6, isIntersecting: true })
        await b.waitForRequests(1)
        expect(io.disconnected).toBe(true)
        expect(names(b)).toEqual(['c#visible'])
    })

    it('observe 옵션: margin 은 rootMargin, ratio 가 없으면 isIntersecting 으로 가린다', async () => {
        const b = makeBrowser(`<div id="v"${a({ name: 'c#visible', event: 'visible', observe: { threshold: 0, margin: '200px 0px' } })}>v</div>`, { observers: true })
        const io = FakeIntersectionObserver.all[0]
        expect(io.init).toEqual({ threshold: 0, rootMargin: '200px 0px' })
        io.fire({ intersectionRatio: 0, isIntersecting: false })
        await settle()
        expect(b.requests.length).toBe(0)
        io.fire({ intersectionRatio: 0, isIntersecting: true })
        await b.waitForRequests(1)
    })

    it('repeat: 보이게 될 때마다 보낸다. hidden 이 같이 있으면 보이지 않게 될 때 hidden 을 보낸다', async () => {
        const b = makeBrowser(`<div id="v"${a({ name: 'c#visible', event: 'visible', observe: { threshold: [0, 1], repeat: true } })}${a({ name: 'c#hidden', event: 'hidden' })}>v</div>`, { observers: true })
        expect(FakeIntersectionObserver.all.length).toBe(1)
        const io = FakeIntersectionObserver.all[0]
        expect(io.init).toEqual({ threshold: [0, 1] })
        io.fire({ intersectionRatio: 1, isIntersecting: true })
        io.fire({ intersectionRatio: 1, isIntersecting: true })
        io.fire({ intersectionRatio: 0, isIntersecting: false })
        io.fire({ intersectionRatio: 1, isIntersecting: true })
        await b.waitForRequests(3)
        await settle()
        expect(names(b)).toEqual(['c#visible', 'c#hidden', 'c#visible'])
        expect(io.disconnected).toBe(false)
    })

    it('요소가 화면에서 사라진 뒤에는 보내지 않고 지켜보기를 그만둔다', async () => {
        const b = makeBrowser(`<div id="v"${a({ name: 'c#visible', event: 'visible' })}>v</div>`, { observers: true })
        const io = FakeIntersectionObserver.all[0]
        el(b, 'v').remove()
        io.fire({ intersectionRatio: 1, isIntersecting: true })
        await settle()
        expect(b.requests.length).toBe(0)
        expect(io.disconnected).toBe(true)
    })

    it('나중에 들어온 요소도 지켜본다', async () => {
        const b = makeBrowser('<p>p</p>', { observers: true })
        expect(FakeIntersectionObserver.all.length).toBe(0)
        b.doc.getElementById('app')!.insertAdjacentHTML('beforeend', `<div id="late"${a({ name: 'c#late', event: 'visible' })}>l</div>`)
        await settle()
        expect(FakeIntersectionObserver.all.length).toBe(1)
        FakeIntersectionObserver.all[0].fire({ intersectionRatio: 1, isIntersecting: true })
        await b.waitForRequests(1)
    })

    it('elresize: 요소와 자식을 지켜보다가 크기가 바뀌면 보낸다', async () => {
        const b = makeBrowser(`<div id="r"${a({ name: 'c#size', event: 'elresize', measure: ['self'] })}><p id="c1">1</p><p id="c2">2</p></div>`, { observers: true })
        const ro = FakeResizeObserver.all[0]
        expect(ro.observed).toEqual([el(b, 'r'), el(b, 'c1'), el(b, 'c2')])
        ro.fire()
        await b.waitForRequests(1)
        expect(Object.keys(body(b, 0).input.measures.self)).toEqual([...ELEMENT_MEASURE_KEYS])
        el(b, 'r').remove()
        ro.fire()
        await settle()
        expect(b.requests.length).toBe(1)
        expect(ro.disconnected).toBe(true)
    })
})

describe('브라우저가 직접 하는 일(verb)', () => {
    it('pointer-capture·pointer-release: 이벤트의 pointerId 로 붙들고 놓는다. pointerId 가 없으면 하지 않는다', () => {
        const b = makeBrowser(`<div id="d"${a({ name: '', event: 'pointerdown', client: 'pointer-capture' })}${a({ name: '', event: 'pointerup', client: 'pointer-release' })}>d</div>`)
        const calls: string[] = []
        const d = el(b, 'd') as any
        d.setPointerCapture = (id: number) => calls.push('capture:' + id)
        d.releasePointerCapture = (id: number) => calls.push('release:' + id)
        fire(b, d, 'pointerdown', { pointerId: 7 })
        fire(b, d, 'pointerup', { pointerId: 7 })
        fire(b, d, 'pointerdown')
        expect(calls).toEqual(['capture:7', 'release:7'])
    })

    it('drag-set-data: 종류마다 setData 를 하고 effectAllowed 와 끌기 그림을 정한다', () => {
        const arg = JSON.stringify({ data: { 'application/x-a': 'one', 'text/plain': 2 }, effectAllowed: 'move', image: 'self' })
        const b = makeBrowser(`<div id="d"${a({ name: '', event: 'dragstart', client: 'drag-set-data', clientArg: arg })}>d</div>`)
        const set: Array<[string, string]> = []
        const image: unknown[] = []
        const transfer = { effectAllowed: 'all', setData: (type: string, value: string) => set.push([type, value]), setDragImage: (...args: unknown[]) => image.push(args) }
        fire(b, el(b, 'd'), 'dragstart', { dataTransfer: transfer })
        expect(set).toEqual([['application/x-a', 'one'], ['text/plain', '2']])
        expect(transfer.effectAllowed).toBe('move')
        expect(image).toEqual([[el(b, 'd'), 10, 10]])
    })

    it('drag-set-data: 인자가 없거나 JSON 이 아니면 아무것도 하지 않는다', () => {
        const b = makeBrowser(`<div id="d"${a({ name: '', event: 'dragstart', client: 'drag-set-data' })}>d</div><div id="e"${a({ name: '', event: 'dragstart', client: 'drag-set-data', clientArg: 'nope' })}>e</div>`)
        b.win.console.warn = () => {}
        const set: unknown[] = []
        const transfer = { setData: (...args: unknown[]) => set.push(args) }
        fire(b, el(b, 'd'), 'dragstart', { dataTransfer: transfer })
        fire(b, el(b, 'e'), 'dragstart', { dataTransfer: transfer })
        expect(set).toEqual([])
    })

    it('drop-effect: 인자가 none·copy·move·link 일 때만 dropEffect 를 정한다', () => {
        const b = makeBrowser(`<div id="c"${a({ name: '', event: 'dragover', client: 'drop-effect', clientArg: 'copy' })}>c</div><div id="x"${a({ name: '', event: 'dragover', client: 'drop-effect', clientArg: 'bogus' })}>x</div>`)
        const copy = { dropEffect: 'none' }
        const bogus = { dropEffect: 'none' }
        fire(b, el(b, 'c'), 'dragover', { dataTransfer: copy })
        fire(b, el(b, 'x'), 'dragover', { dataTransfer: bogus })
        expect(copy.dropEffect).toBe('copy')
        expect(bogus.dropEffect).toBe('none')
    })

    it('autosize: render 에서는 높이를 0px 로 했다가 scrollHeight 로 맞추고, input 에서는 scrollHeight 가 바뀌었을 때만 한다', () => {
        const b = makeBrowser(`<textarea id="t"${a({ name: '', event: 'render', client: 'autosize' })}${a({ name: '', event: 'input', client: 'autosize' })}></textarea>`)
        const t = el(b, 't') as HTMLTextAreaElement
        const writes: string[] = []
        let height = 80
        Object.defineProperty(t, 'scrollHeight', { get: () => height, configurable: true })
        Object.defineProperty(t, 'style', {
            value: { set height(value: string) { writes.push(value) } },
            configurable: true,
        })
        b.win.RisuClient.actions.runRender(b.doc.querySelectorAll('[data-client-render]'))
        expect(writes).toEqual(['0px', 'calc(80px + 1rem)'])
        writes.length = 0
        fire(b, t, 'input')
        expect(writes).toEqual(['0px', 'calc(80px + 1rem)'])
        writes.length = 0
        fire(b, t, 'input')
        expect(writes).toEqual([])
        height = 120
        fire(b, t, 'input')
        expect(writes).toEqual(['0px', 'calc(120px + 1rem)'])
    })

    it('segmented-indicator: 활성 단추를 재서 표시의 style 을 정한다. 처음 한 번만 no-transition 을 붙였다가 뗀다', async () => {
        const b = makeBrowser(`<div id="s" class="segmented-control-container"${a({ name: '', event: 'render', client: 'segmented-indicator' })}${a({ name: '', event: 'winresize', client: 'segmented-indicator' })}>
            <div id="i" class="segmented-indicator"></div><button data-segment-btn class="segmented-btn">a</button><button id="act" data-segment-btn class="segmented-btn segmented-btn-active">b</button></div>`)
        const s = el(b, 's')
        s.getBoundingClientRect = () => ({ left: 100 }) as DOMRect
        el(b, 'act').getBoundingClientRect = () => ({ left: 130, width: 50 }) as DOMRect
        b.win.RisuClient.actions.runRender(b.doc.querySelectorAll('[data-client-render]'))
        expect(el(b, 'i').getAttribute('style')).toBe('transform: translateX(30px); width: 50px;')
        expect(el(b, 'i').classList.contains('no-transition')).toBe(true)
        await sleep(60)
        expect(el(b, 'i').classList.contains('no-transition')).toBe(false)
        el(b, 'act').getBoundingClientRect = () => ({ left: 160, width: 40 }) as DOMRect
        b.win.dispatchEvent(new b.win.Event('resize'))
        expect(el(b, 'i').getAttribute('style')).toBe('transform: translateX(60px); width: 40px;')
        expect(el(b, 'i').classList.contains('no-transition')).toBe(false)
        el(b, 'act').classList.remove('segmented-btn-active')
        b.win.dispatchEvent(new b.win.Event('resize'))
        expect(el(b, 'i').hasAttribute('style')).toBe(false)
    })

    it('scroll-into-view: 대상(기본은 자신, 선택자도 됨)에 DOM 옵션을 넘기고, 모르는 값은 버린다', () => {
        const arg = JSON.stringify({ behavior: 'smooth', block: 'center', inline: 'bogus' })
        const b = makeBrowser(`<button id="d"${a({ name: '', client: 'scroll-into-view', clientArg: arg })}>d</button><div id="far"></div><button id="e"${a({ name: '', client: 'scroll-into-view', clientArg: JSON.stringify({ target: '#far', block: 'end' }) })}>e</button>`)
        const calls: Array<[string, unknown]> = []
        for (const id of ['d', 'far']) {
            ;(el(b, id) as any).scrollIntoView = (init: unknown) => calls.push([id, init])
        }
        el(b, 'd').click()
        el(b, 'e').click()
        expect(calls).toEqual([['d', { behavior: 'smooth', block: 'center' }], ['far', { block: 'end' }]])
    })

    it('scroll-to: top·left 는 수, end, { client: 비율 } 이고 by 가 참이면 scrollBy 이다. 대상 window 도 된다', () => {
        const b = makeBrowser(`<button id="d"${a({ name: '', client: 'scroll-to', clientArg: JSON.stringify({ top: 'end', left: 5 }) })}>d</button><button id="r"${a({ name: '', client: 'scroll-to', clientArg: JSON.stringify({ top: { client: 0.7 }, by: true, behavior: 'smooth' }) })}>r</button><button id="w"${a({ name: '', client: 'scroll-to', clientArg: JSON.stringify({ target: 'window', top: 0 }) })}>w</button>`)
        const calls: unknown[] = []
        const d = el(b, 'd') as any
        Object.defineProperty(d, 'scrollHeight', { value: 500 })
        d.scrollTo = (init: unknown) => calls.push(['to', init])
        const r = el(b, 'r') as any
        Object.defineProperty(r, 'clientHeight', { value: 200 })
        r.scrollBy = (init: unknown) => calls.push(['by', init])
        r.scrollTo = () => calls.push(['wrong'])
        b.win.scrollTo = (init: unknown) => calls.push(['window', init])
        d.click()
        r.click()
        el(b, 'w').click()
        expect(calls).toEqual([['to', { top: 500, left: 5 }], ['by', { top: 140, behavior: 'smooth' }], ['window', { top: 0 }]])
    })

    it('render 에서 select-all 은 요소가 처음 나타났을 때만 한다', () => {
        const b = makeBrowser(`<input id="i" value="abc"${a({ name: '', event: 'render', client: 'select-all' })}>`)
        const calls: string[] = []
        ;(el(b, 'i') as any).select = () => calls.push('select')
        const nodes = b.doc.querySelectorAll('[data-client-render]')
        b.win.RisuClient.actions.runRender(nodes)
        b.win.RisuClient.actions.runRender(nodes)
        expect(calls).toEqual(['select'])
    })

    it('select-all·set-selection·blur', () => {
        const b = makeBrowser(`<input id="i" value="abcdef"${a({ name: '', event: 'focusin', client: 'select-all' })}${a({ name: '', event: 'keyup', client: 'set-selection', clientArg: '{"start":1,"end":4}' })}${a({ name: '', event: 'dblclick', client: 'blur' })}>`)
        const input = el(b, 'i') as HTMLInputElement
        input.focus()
        expect(input.selectionStart).toBe(0)
        expect(input.selectionEnd).toBe(6)
        fire(b, input, 'keyup')
        expect([input.selectionStart, input.selectionEnd]).toEqual([1, 4])
        expect(b.doc.activeElement).toBe(input)
        fire(b, input, 'dblclick')
        expect(b.doc.activeElement).not.toBe(input)
    })
})
