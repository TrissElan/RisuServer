// client/ 의 브라우저 JS 를 jsdom 에 올려 확인한다. 요소 속성은 view/core 의 act() 가 만든 것을 그대로 쓴다.
import { readFile } from 'node:fs/promises'
import { afterEach, describe, expect, it } from 'vitest'
import { act, item, regionClose, regionOpen } from '../view/core'
import type { Act } from '../view/core'
import { createTestBrowser, sleep } from './clientBrowser.testkit'
import type { RecordedRequest, TestBrowser } from './clientBrowser.testkit'
import type { RegionMessage } from './protocol'

const open: TestBrowser[] = []

function browser(options: Parameters<typeof createTestBrowser>[0]): TestBrowser {
    const b = createTestBrowser(options)
    open.push(b)
    return b
}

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

afterEach(() => {
    for (const b of open.splice(0)) {
        b.close()
    }
})

function message(partial: Partial<RegionMessage> & { seq: number }): RegionMessage {
    return { full: false, regions: {}, ...partial }
}

// 영역 표시 주석으로 감싼 글
const region = (id: string, content: string) => `${regionOpen(id)}${content}${regionClose(id)}`
const a = (spec: Act) => act(spec).html

const FILES = ['morph.js', 'elements.js', 'regions.js', 'commands.js', 'verbs.js', 'actions.js'] as const

describe('영역 적용(regions.js)과 DOM 비교(morph.js)', () => {
    function regionBrowser(content: string, rootId = 'R'): TestBrowser {
        const b = browser({ files: [...FILES], html: `<div id="app">${region(rootId, content)}</div><div id="preloading"></div>` })
        return b
    }
    const apply = (b: TestBrowser, msg: RegionMessage) => b.win.RisuClient.regions.apply(msg)

    it('같은 자리의 같은 태그는 요소를 유지하고 속성과 글만 고친다', () => {
        const b = regionBrowser('<div class="x" title="t"><p id="p">one</p><span>s</span></div>')
        const root = b.doc.querySelector('div.x')!
        const p = b.doc.getElementById('p')!
        expect(apply(b, message({ seq: 1, full: true, regions: { R: '<div class="y"><p id="p">two</p><span>s</span></div>' } }))).toBe(true)
        expect(b.doc.querySelector('div.y')).toBe(root)
        expect(b.doc.getElementById('p')).toBe(p)
        expect(root.hasAttribute('title')).toBe(false)
        expect(p.textContent).toBe('two')
        // 영역 표시 주석은 그대로이다
        expect(b.doc.getElementById('app')!.firstChild!.nodeValue).toBe('r:R')
        expect(b.doc.getElementById('app')!.lastChild!.nodeValue).toBe('/r:R')
    })

    it('첫 적용에서 로딩 화면을 지운다', () => {
        const b = regionBrowser('<p>x</p>')
        expect(b.doc.getElementById('preloading')).not.toBeNull()
        apply(b, message({ seq: 1, full: true, regions: { R: '<p>y</p>' } }))
        expect(b.doc.getElementById('preloading')).toBeNull()
    })

    it('data-item 목록은 짝지어 옮기고(같은 요소 객체), 끼워 넣고, 지운다', () => {
        const b = regionBrowser('')
        const list = (keys: string[]) => `<ul>${keys.map((k) => `<li${item(k).html}>${k}</li>`).join('')}</ul>`
        apply(b, message({ seq: 1, full: true, regions: { R: list(['a', 'b', 'c']) } }))
        const [la, lb, lc] = Array.from(b.doc.querySelectorAll('li'))
        apply(b, message({ seq: 2, regions: { R: list(['c', 'a', 'x', 'b']) } }))
        const now = Array.from(b.doc.querySelectorAll('li'))
        expect(now.map((e) => e.textContent)).toEqual(['c', 'a', 'x', 'b'])
        expect(now[0]).toBe(lc)
        expect(now[1]).toBe(la)
        expect(now[3]).toBe(lb)
        apply(b, message({ seq: 3, regions: { R: list(['a']) } }))
        expect(Array.from(b.doc.querySelectorAll('li'))).toEqual([la])
        expect(lc.isConnected).toBe(false)
    })

    it('id 속성도 목록의 식별자로 쓴다', () => {
        const b = regionBrowser('')
        const html = (ids: string[]) => ids.map((i) => `<p id="${i}">${i}</p>`).join('')
        apply(b, message({ seq: 1, full: true, regions: { R: html(['p1', 'p2']) } }))
        const p2 = b.doc.getElementById('p2')!
        apply(b, message({ seq: 2, regions: { R: html(['p2', 'p1']) } }))
        expect(b.doc.getElementById('p2')).toBe(p2)
        expect(Array.from(b.doc.querySelectorAll('p')).map((e) => e.id)).toEqual(['p2', 'p1'])
    })

    it('data-key 는 식별자로 쓰지 않는다(키 조건 속성이다)', () => {
        const b = regionBrowser('')
        const html = (keys: string[]) => keys.map((k) => `<p data-key="${k}">${k}</p>`).join('')
        apply(b, message({ seq: 1, full: true, regions: { R: html(['a', 'b']) } }))
        const [pa] = Array.from(b.doc.querySelectorAll('p'))
        apply(b, message({ seq: 2, regions: { R: html(['b', 'a']) } }))
        // 위치로 짝지으므로 첫 요소 객체가 그대로 첫 자리에 있다
        expect(b.doc.querySelectorAll('p')[0]).toBe(pa)
        expect(pa.textContent).toBe('b')
    })

    it('식별자가 없는 자식은 위치 순서로 짝짓고 태그가 다르면 바꾼다', () => {
        const b = regionBrowser('')
        apply(b, message({ seq: 1, full: true, regions: { R: '<p>a</p><p>b</p>text' } }))
        const [p1, p2] = Array.from(b.doc.querySelectorAll('p'))
        apply(b, message({ seq: 2, regions: { R: '<p>a2</p><b>b</b>text2' } }))
        expect(b.doc.querySelectorAll('p')[0]).toBe(p1)
        expect(p1.textContent).toBe('a2')
        expect(p2.isConnected).toBe(false)
        expect(b.doc.getElementById('app')!.innerHTML).toBe(region('R', '<p>a2</p><b>b</b>text2'))
    })

    it('글자를 치고 있는 칸(초점)의 값·커서는 지키고, 초점이 없는 칸은 서버 값을 따른다', () => {
        const b = regionBrowser('')
        const html = (value: string, area: string) => `<form><input id="i" type="text" value="${value}"><input id="j" type="text" value="${value}"><textarea id="t">${area}</textarea></form>`
        apply(b, message({ seq: 1, full: true, regions: { R: html('hel', 'a') } }))
        const i = b.doc.getElementById('i') as HTMLInputElement
        const j = b.doc.getElementById('j') as HTMLInputElement
        const t = b.doc.getElementById('t') as HTMLTextAreaElement
        i.focus()
        i.value = 'hello world'
        i.setSelectionRange(2, 5)
        j.value = 'user typed'
        t.value = 'typed area'
        apply(b, message({ seq: 2, regions: { R: html('server', 'area2') } }))
        expect(b.doc.activeElement).toBe(i)
        expect(i.value).toBe('hello world')
        expect([i.selectionStart, i.selectionEnd]).toEqual([2, 5])
        expect(j.value).toBe('server')
        expect(t.value).toBe('area2')
        i.blur()
        apply(b, message({ seq: 3, regions: { R: html('after', 'area2') } }))
        expect(i.value).toBe('after')
    })

    it('체크 상자, 선택 상자는 서버 값을 따른다', () => {
        const b = regionBrowser('')
        const html = (checked: boolean, sel: number) => `<div><input id="c" type="checkbox"${checked ? ' checked' : ''}><select id="s"><option value="1"${sel === 1 ? ' selected' : ''}>1</option><option value="2"${sel === 2 ? ' selected' : ''}>2</option></select></div>`
        apply(b, message({ seq: 1, full: true, regions: { R: html(false, 1) } }))
        const c = b.doc.getElementById('c') as HTMLInputElement
        const s = b.doc.getElementById('s') as HTMLSelectElement
        c.checked = true
        s.value = '1'
        apply(b, message({ seq: 2, regions: { R: html(false, 2) } }))
        expect(c.checked).toBe(false)
        expect(s.value).toBe('2')
        apply(b, message({ seq: 3, regions: { R: html(true, 2) } }))
        expect(c.checked).toBe(true)
    })

    it('열려 있는 details 는 서버가 닫힌 채로 보내도 열려 있고, 새로 만들어질 때만 서버 값을 따른다', () => {
        const b = regionBrowser('')
        const html = (extra: string) => `<div><details id="d1"><summary>s</summary>x${extra}</details></div>`
        apply(b, message({ seq: 1, full: true, regions: { R: html('') } }))
        const d1 = b.doc.getElementById('d1') as HTMLDetailsElement
        d1.open = true
        apply(b, message({ seq: 2, regions: { R: html('y') } }))
        expect(b.doc.getElementById('d1')).toBe(d1)
        expect(d1.open).toBe(true)
        apply(b, message({ seq: 3, regions: { R: '<div><details id="d2" open><summary>s</summary>x</details></div>' } }))
        expect((b.doc.getElementById('d2') as HTMLDetailsElement).open).toBe(true)
    })

    it('재생 중인 소리·영상 요소는 같은 속성이면 그대로 둔다', () => {
        const b = regionBrowser('')
        const html = (label: string) => `<div><audio id="a" src="/x.mp3" controls></audio><p>${label}</p></div>`
        apply(b, message({ seq: 1, full: true, regions: { R: html('1') } }))
        const audio = b.doc.getElementById('a')!
        let mutated = 0
        const observer = new b.win.MutationObserver((records: unknown[]) => { mutated += records.length })
        observer.observe(audio, { attributes: true, childList: true, subtree: true })
        apply(b, message({ seq: 2, regions: { R: html('2') } }))
        observer.takeRecords()
        expect(b.doc.getElementById('a')).toBe(audio)
        expect(mutated).toBe(0)
    })

    it('옛 요소에 data-morph-skip 이 없고 새 요소에 있으면 새 요소로 바꿔 끼운다', () => {
        const b = regionBrowser('')
        apply(b, message({ seq: 1, full: true, regions: { R: '<div id="w"><i>old</i></div>' } }))
        const oldW = b.doc.getElementById('w')!
        apply(b, message({ seq: 2, regions: { R: '<div id="w" data-morph-skip><i>new</i></div>' } }))
        const w = b.doc.getElementById('w')!
        expect(w).not.toBe(oldW)
        expect(oldW.isConnected).toBe(false)
        expect(w.hasAttribute('data-morph-skip')).toBe(true)
        expect(w.innerHTML).toBe('<i>new</i>')
    })

    it('옛 요소에만 data-morph-skip 이 있으면 서버 값을 따른다', () => {
        const b = regionBrowser('')
        apply(b, message({ seq: 1, full: true, regions: { R: '<div id="w" data-morph-skip><i>first</i></div>' } }))
        const w = b.doc.getElementById('w')!
        w.querySelector('i')!.textContent = 'client changed'
        apply(b, message({ seq: 2, regions: { R: '<div id="w"><i>server</i></div>' } }))
        expect(b.doc.getElementById('w')).toBe(w)
        expect(w.hasAttribute('data-morph-skip')).toBe(false)
        expect(w.innerHTML).toBe('<i>server</i>')
    })

    it('둘 다 data-morph-skip 이면 브라우저가 바꾼 자식과 속성이 그대로 남는다', () => {
        const b = regionBrowser('')
        apply(b, message({ seq: 1, full: true, regions: { R: '<div id="w" data-morph-skip class="a"><i>first</i></div>' } }))
        const w = b.doc.getElementById('w')!
        w.querySelector('i')!.textContent = 'client changed'
        w.className = 'client'
        apply(b, message({ seq: 2, regions: { R: '<div id="w" data-morph-skip class="b"><i>second</i></div>' } }))
        expect(b.doc.getElementById('w')).toBe(w)
        expect(w.className).toBe('client')
        expect(w.innerHTML).toBe('<i>client changed</i>')
    })

    it('data-morph-skip 요소의 안쪽은 처음 만든 뒤 고치지 않는다', () => {
        const b = regionBrowser('')
        const html = (inner: string) => `<div id="w" data-morph-skip>${inner}</div>`
        apply(b, message({ seq: 1, full: true, regions: { R: html('<i>first</i>') } }))
        const w = b.doc.getElementById('w')!
        const i = w.querySelector('i')!
        i.textContent = 'client changed'
        apply(b, message({ seq: 2, regions: { R: html('<i>second</i><b>more</b>') } }))
        expect(w.querySelector('i')).toBe(i)
        expect(w.innerHTML).toBe('<i>client changed</i>')
    })

    it('중첩 영역: 안쪽만 바뀌면 안쪽 사이만 고치고 바깥과 다른 안쪽은 건드리지 않는다', () => {
        const inner = (id: string, text: string) => region(id, `<p id="${id}-p">${text}</p>`)
        const b = regionBrowser(`<div id="outer">${inner('in1', 'a')}${inner('in2', 'b')}</div>`)
        const outer = b.doc.getElementById('outer')!
        const p1 = b.doc.getElementById('in1-p')!
        const p2 = b.doc.getElementById('in2-p')!
        let outerMutations = 0
        const observer = new b.win.MutationObserver((records: unknown[]) => { outerMutations += records.length })
        observer.observe(p2, { attributes: true, childList: true, subtree: true, characterData: true })
        expect(apply(b, message({ seq: 1, regions: { in1: '<p id="in1-p">A2</p>' } }))).toBe(true)
        observer.takeRecords()
        expect(b.doc.getElementById('outer')).toBe(outer)
        expect(b.doc.getElementById('in1-p')).toBe(p1)
        expect(p1.textContent).toBe('A2')
        expect(p2.textContent).toBe('b')
        expect(outerMutations).toBe(0)
    })

    it('중첩 영역: 바깥이 바뀌면 안쪽도 함께 바뀐다', () => {
        const inner = (id: string, text: string) => region(id, `<p id="${id}-p">${text}</p>`)
        const b = regionBrowser(`<div id="outer">${inner('in1', 'a')}${inner('in2', 'b')}</div>`)
        const outer = b.doc.getElementById('outer')!
        const p2 = b.doc.getElementById('in2-p')!
        apply(b, message({ seq: 1, regions: { R: `<div id="outer" class="c">${inner('in1', 'A3')}${inner('in2', 'B3')}</div>` } }))
        expect(b.doc.getElementById('outer')).toBe(outer)
        expect(outer.className).toBe('c')
        expect(b.doc.getElementById('in1-p')!.textContent).toBe('A3')
        expect(b.doc.getElementById('in2-p')).toBe(p2)
        expect(p2.textContent).toBe('B3')
        // 그 뒤에도 안쪽 표시를 찾을 수 있다
        apply(b, message({ seq: 2, regions: { in2: '<p id="in2-p">B4</p>' } }))
        expect(p2.textContent).toBe('B4')
    })

    it('같은 id 의 영역이 중첩되어도 열기·닫기 짝으로 찾는다', () => {
        const b = regionBrowser(`<p>before</p>${region('S', 'inner-s')}<p>after</p>`, 'S')
        apply(b, message({ seq: 1, regions: { S: 'new-s' } }))
        expect(b.doc.getElementById('app')!.innerHTML).toBe(region('S', 'new-s'))
    })

    it('영역 목록의 항목 영역이 재배열되면 요소가 옮겨진다(같은 객체)', () => {
        const itemRegion = (id: string) => region(`L/${id}`, `<li${item(id).html}>${id}</li>`)
        const html = (ids: string[]) => `<ul>${ids.map(itemRegion).join('')}</ul>`
        const b = regionBrowser(html(['a', 'b', 'c']))
        const [la, lb, lc] = Array.from(b.doc.querySelectorAll('li'))
        apply(b, message({ seq: 1, regions: { R: html(['c', 'a', 'b']) } }))
        const now = Array.from(b.doc.querySelectorAll('li'))
        expect(now).toEqual([lc, la, lb])
        // 옮긴 뒤에도 항목 영역을 따로 고칠 수 있다
        apply(b, message({ seq: 2, regions: { 'L/a': '<li data-item="a">A</li>' } }))
        expect(la.textContent).toBe('A')
    })

    it('전체인데 뿌리 영역 표시가 문서에 없으면 #app 안을 표시와 내용으로 채운다', () => {
        const b = browser({ files: [...FILES], html: '<div id="app"><p>old</p></div><div id="preloading"></div>' })
        apply(b, message({ seq: 1, full: true, regions: { R: '<p>new</p>' } }))
        expect(b.doc.getElementById('app')!.innerHTML).toBe(region('R', '<p>new</p>'))
        expect(b.doc.getElementById('preloading')).toBeNull()
        apply(b, message({ seq: 2, regions: { R: '<p>newer</p>' } }))
        expect(b.doc.getElementById('app')!.innerHTML).toBe(region('R', '<p>newer</p>'))
    })

    it('전체가 아닌데 영역 표시를 찾지 못하면 이벤트 줄을 다시 연다(reconnect)', () => {
        const b = regionBrowser('<p>x</p>')
        let reconnects = 0
        b.win.RisuClient.main = { reconnect: () => { reconnects++ } }
        apply(b, message({ seq: 1, regions: { unknown: '<p>y</p>' } }))
        expect(reconnects).toBe(1)
        expect(b.doc.getElementById('app')!.innerHTML).toBe(region('R', '<p>x</p>'))
    })

    it('이미 적용한 번호 이하의 메시지는 버린다', () => {
        const b = regionBrowser('<p>x</p>')
        expect(apply(b, message({ seq: 5, full: true, regions: { R: 'new' } }))).toBe(true)
        expect(apply(b, message({ seq: 4, regions: { R: 'old' } }))).toBe(false)
        expect(apply(b, message({ seq: 5, regions: { R: 'same' } }))).toBe(false)
        expect(b.doc.getElementById('app')!.textContent).toBe('new')
        expect(b.win.RisuClient.regions.lastSeq()).toBe(5)
    })

    it('영역 안의 포커스는 영역을 고쳐도 유지된다', () => {
        const b = regionBrowser('<button id="btn">one</button>')
        const btn = b.doc.getElementById('btn')!
        btn.focus()
        apply(b, message({ seq: 1, regions: { R: '<button id="btn">two</button>' } }))
        expect(b.doc.activeElement).toBe(btn)
        expect(btn.textContent).toBe('two')
    })

    it('render 이벤트: 바뀐 범위 안의 data-client-render 요소마다 verb 를 실행한다(요소가 처음 나타났는지 함께 알린다)', () => {
        const b = regionBrowser('<div id="keep" data-client-render="probe" data-client-arg-render="k">k</div>')
        const calls: Array<{ id: string, type: string, created: boolean, arg: string | null }> = []
        b.win.RisuClient.verbs.probe = (el: HTMLElement, event: { type: string, created: boolean }, arg: string | null) => { calls.push({ id: el.id, type: event.type, created: event.created, arg }) }
        apply(b, message({ seq: 1, regions: { R: '<div id="keep" data-client-render="probe" data-client-arg-render="k">k</div><div id="new" data-client-render="probe">n</div>' } }))
        expect(calls).toEqual([
            { id: 'keep', type: 'render', created: true, arg: 'k' },
            { id: 'new', type: 'render', created: true, arg: null },
        ])
        calls.length = 0
        apply(b, message({ seq: 2, regions: { R: '<div id="keep" data-client-render="probe" data-client-arg-render="k">k2</div><div id="new" data-client-render="probe">n</div>' } }))
        expect(calls.map((c) => [c.id, c.created])).toEqual([['keep', false], ['new', false]])
    })

    it('render 의 focus verb 는 요소가 처음 나타났을 때만 초점을 준다', () => {
        const b = regionBrowser('<input id="f" data-client-render="focus"><input id="o">')
        b.win.RisuClient.actions.runRender(b.doc.querySelectorAll('[data-client-render]'))
        expect(b.doc.activeElement).toBe(b.doc.getElementById('f'))
        b.doc.getElementById('o')!.focus()
        apply(b, message({ seq: 1, regions: { R: '<input id="f" data-client-render="focus"><input id="o">' } }))
        expect(b.doc.activeElement).toBe(b.doc.getElementById('o'))
    })
})

describe('이벤트 -> 서버 동작(actions.js)', () => {
    function actBrowser(html: string, handler?: Parameters<typeof createTestBrowser>[0]['handler']): TestBrowser {
        const b = browser({ files: [...FILES], html: `<div id="app">${region('R', html)}</div>`, handler: handler ?? (() => ({ json: { status: 'done', sync: null } })) })
        b.win.RisuClient.actions.install()
        return b
    }
    const body = (b: TestBrowser, index: number) => b.requests[index].body as { name: string, args: unknown, input: unknown, detach?: boolean }
    const names = (b: TestBrowser) => b.requests.map((r) => (r.body as { name: string }).name)
    const click = (b: TestBrowser, el: Element, init: MouseEventInit = {}) => el.dispatchEvent(new b.win.MouseEvent('click', { bubbles: true, cancelable: true, ...init }))
    const key = (b: TestBrowser, el: Element, init: KeyboardEventInit, type = 'keydown') => {
        const e = new b.win.KeyboardEvent(type, { bubbles: true, cancelable: true, ...init })
        el.dispatchEvent(e)
        return e
    }

    it('click: { name, args, input } 를 JSON 으로 보내고 응답의 바뀐 영역을 적용한다', async () => {
        const b = actBrowser(`<button id="b"${a({ name: 'lib/x.svelte#go', args: { i: 2 } })}>go</button><p id="t">old</p>`, () => ({
            json: { status: 'done', sync: { seq: 1, full: false, regions: { R: '<button id="b">go</button><p id="t">changed</p>' } } },
        }))
        click(b, b.doc.getElementById('b')!)
        await b.waitForRequests(1)
        expect(b.requests[0].url).toBe('/_/act')
        expect(b.requests[0].method).toBe('POST')
        expect(b.requests[0].headers['content-type']).toBe('application/json')
        expect(body(b, 0)).toEqual({ name: 'lib/x.svelte#go', args: { i: 2 }, input: null })
        await sleep(20)
        expect(b.doc.getElementById('t')!.textContent).toBe('changed')
    })

    it('요소에 data-act 가 없으면 보내지 않는다. 이벤트 이름이 다르면 그 이벤트의 속성만 본다', async () => {
        const b = actBrowser(`<button id="b">plain</button><button id="c"${a({ name: 'o#hover', event: 'mouseenter' })}>c</button>`)
        click(b, b.doc.getElementById('b')!)
        click(b, b.doc.getElementById('c')!)
        await sleep(30)
        expect(b.requests.length).toBe(0)
    })

    it('click 외 이벤트는 -<이벤트> 속성을 보고, 한 요소에 이벤트별로 다른 동작을 단다', async () => {
        const b = actBrowser(`<textarea id="t"${a({ name: 's#text', event: 'input', value: 'self', delay: 0 })}${a({ name: 's#key', event: 'keydown', args: 'esc', keys: ['Escape'] })}></textarea>`)
        const t = b.doc.getElementById('t') as HTMLTextAreaElement
        t.value = 'v'
        t.dispatchEvent(new b.win.Event('input', { bubbles: true }))
        key(b, t, { key: 'Escape' })
        key(b, t, { key: 'a' })
        await b.waitForRequests(2)
        await sleep(30)
        expect(names(b).sort()).toEqual(['s#key', 's#text'])
        expect(body(b, names(b).indexOf('s#text')).input).toBe('v')
        expect(body(b, names(b).indexOf('s#key')).args).toBe('esc')
    })

    it('입력값: self, text, checked, #id', async () => {
        const b = actBrowser(`<input id="s" value="x"${a({ name: 'v#self', value: 'self' })}>
            <div id="t" contenteditable="true"${a({ name: 'v#text', value: 'text' })}>hello</div>
            <input id="c" type="checkbox"${a({ name: 'v#checked', event: 'change', value: 'checked' })}>
            <input id="other" value="from-other">
            <button id="r"${a({ name: 'v#ref', value: '#other' })}>r</button>
            <button id="missing"${a({ name: 'v#missing', value: '#nothing' })}>m</button>
            <button id="none"${a({ name: 'v#none' })}>n</button>`)
        click(b, b.doc.getElementById('s')!)
        click(b, b.doc.getElementById('t')!)
        const c = b.doc.getElementById('c') as HTMLInputElement
        c.checked = true
        c.dispatchEvent(new b.win.Event('change', { bubbles: true }))
        click(b, b.doc.getElementById('r')!)
        click(b, b.doc.getElementById('missing')!)
        click(b, b.doc.getElementById('none')!)
        await b.waitForRequests(6)
        await sleep(20)
        const input = (name: string) => body(b, names(b).indexOf(name)).input
        expect(input('v#self')).toBe('x')
        expect(input('v#text')).toBe('hello')
        expect(input('v#checked')).toBe(true)
        expect(input('v#ref')).toBe('from-other')
        expect(input('v#missing')).toBeNull()
        expect(input('v#none')).toBeNull()
    })

    it('data-fields: { value, fields } 로 감싸 보낸다', async () => {
        const b = actBrowser(`<input id="i" value="val"${a({ name: 'f#key', event: 'keydown', value: 'self', fields: ['key', 'ctrlKey', 'shiftKey', 'clientX', 'button'] })}>
            <div id="d"${a({ name: 'f#drag', event: 'dragover', fields: ['dataTransferTypes'] })}>d</div>
            <div id="e"${a({ name: 'f#drag2', event: 'dragover', fields: ['dataTransferTypes'] })}>e</div>`)
        key(b, b.doc.getElementById('i')!, { key: 'k', ctrlKey: true })
        const over = new b.win.Event('dragover', { bubbles: true, cancelable: true })
        Object.defineProperty(over, 'dataTransfer', { value: { types: ['Files', 'text/plain'] } })
        b.doc.getElementById('d')!.dispatchEvent(over)
        b.doc.getElementById('e')!.dispatchEvent(new b.win.Event('dragover', { bubbles: true }))
        await b.waitForRequests(3)
        await sleep(20)
        const input = (name: string) => body(b, names(b).indexOf(name)).input
        expect(input('f#key')).toEqual({ value: 'val', fields: { key: 'k', ctrlKey: true, shiftKey: false, clientX: null, button: null } })
        expect(input('f#drag')).toEqual({ value: null, fields: { dataTransferTypes: ['Files', 'text/plain'] } })
        expect(input('f#drag2')).toEqual({ value: null, fields: { dataTransferTypes: [] } })
    })

    it('키 조건: Enter 는 modifier 를 따지지 않고, ctrl+Enter 는 눌려 있어야 하고, ^ 는 정확한 조합이다. prevent·stop 도 맞을 때만 한다', async () => {
        const b = actBrowser(`<textarea id="t"${a({ name: 's#any', event: 'keydown', keys: ['Enter'], prevent: true })}></textarea>
            <textarea id="u"${a({ name: 's#ctrl', event: 'keydown', keys: ['ctrl+Enter'] })}></textarea>
            <textarea id="v"${a({ name: 's#exact', event: 'keydown', keys: ['^ctrl+alt+x'] })}></textarea>
            <textarea id="w"${a({ name: 's#star', event: 'keydown', keys: ['shift+*', 'F1'] })}></textarea>
            <textarea id="x"${a({ name: 's#plus', event: 'keydown', keys: ['ctrl++'] })}></textarea>
            <textarea id="y"${a({ name: 's#empty', event: 'keydown', keys: [], prevent: true })}></textarea>`)
        const el = (id: string) => b.doc.getElementById(id)!
        expect(key(b, el('t'), { key: 'a' }).defaultPrevented).toBe(false)
        expect(key(b, el('t'), { key: 'Enter', shiftKey: true }).defaultPrevented).toBe(true)
        key(b, el('u'), { key: 'Enter' })
        key(b, el('u'), { key: 'enter', ctrlKey: true })
        key(b, el('v'), { key: 'x', ctrlKey: true })
        key(b, el('v'), { key: 'X', ctrlKey: true, altKey: true, shiftKey: true })
        key(b, el('v'), { key: 'X', ctrlKey: true, altKey: true })
        key(b, el('w'), { key: 'q' })
        key(b, el('w'), { key: 'q', shiftKey: true })
        key(b, el('w'), { key: 'F1' })
        key(b, el('x'), { key: '+' })
        key(b, el('x'), { key: '+', ctrlKey: true })
        expect(key(b, el('y'), { key: 'a' }).defaultPrevented).toBe(false)
        await sleep(60)
        expect(names(b).sort()).toEqual(['s#any', 's#ctrl', 's#exact', 's#plus', 's#star', 's#star'].sort())
        expect(b.win.RisuClient.actions.keyMatches('Enter, Escape', { key: 'Escape' })).toBe(true)
        expect(b.win.RisuClient.actions.keyMatches('Enter', {})).toBe(false)
        expect(b.win.RisuClient.actions.keyMatches('*', {})).toBe(true)
        expect(b.win.RisuClient.actions.keyMatches('', { key: 'a' })).toBe(false)
    })

    it('data-stop: 같은 이벤트의 위쪽 요소는 처리하지 않는다. 조건이 맞지 않으면 멈추지 않는다', async () => {
        const b = actBrowser(`<div${a({ name: 'o#outer' })}><div${a({ name: 'o#mid', stop: true })}><button id="b"${a({ name: 'o#inner' })}>b</button></div></div>
            <div${a({ name: 'k#outer', event: 'keydown' })}><div${a({ name: 'k#mid', event: 'keydown', stop: true, keys: ['Enter'] })}><input id="k"${a({ name: 'k#inner', event: 'keydown' })}></div></div>`)
        click(b, b.doc.getElementById('b')!)
        await b.waitForRequests(2)
        await sleep(30)
        expect(names(b).sort()).toEqual(['o#inner', 'o#mid'])
        b.requests.length = 0
        key(b, b.doc.getElementById('k')!, { key: 'a' })
        await b.waitForRequests(2)
        await sleep(30)
        expect(names(b).sort()).toEqual(['k#inner', 'k#outer'])
    })

    it('data-prevent: 보내지 않는 요소에서도 기본 동작을 막는다. submit 은 자동으로 막지 않는다', async () => {
        const b = actBrowser(`<a id="l" href="#x"${a({ name: '', prevent: true })}>l</a><form id="f"${a({ name: 's#submit', event: 'submit' })}><input name="a"></form>`)
        const link = new b.win.MouseEvent('click', { bubbles: true, cancelable: true })
        b.doc.getElementById('l')!.dispatchEvent(link)
        expect(link.defaultPrevented).toBe(true)
        const submit = new b.win.Event('submit', { bubbles: true, cancelable: true })
        b.doc.getElementById('f')!.dispatchEvent(submit)
        expect(submit.defaultPrevented).toBe(false)
        await b.waitForRequests(1)
        expect(names(b)).toEqual(['s#submit'])
    })

    it('거품이 없는 이벤트(mouseenter)는 target 자신의 속성만 본다', async () => {
        const b = actBrowser(`<div${a({ name: 'h#parent', event: 'mouseenter' })}><span id="s"${a({ name: 'h#child', event: 'mouseenter' })}>s</span><i id="i">i</i></div>`)
        b.doc.getElementById('s')!.dispatchEvent(new b.win.MouseEvent('mouseenter', { bubbles: false }))
        b.doc.getElementById('i')!.dispatchEvent(new b.win.MouseEvent('mouseenter', { bubbles: false }))
        await b.waitForRequests(1)
        await sleep(30)
        expect(names(b)).toEqual(['h#child'])
    })

    it('입력 중인 글은 모아서 마지막 것만 보내고(기본 150ms), 다른 동작은 모아 둔 입력을 먼저 보낸 뒤에 보낸다', async () => {
        const b = actBrowser(`<input id="t"${a({ name: 's#text', event: 'input', value: 'self', delay: 400 })}><input id="d"${a({ name: 's#default', event: 'input', value: 'self' })}><button id="b"${a({ name: 's#click' })}>b</button>`)
        const t = b.doc.getElementById('t') as HTMLInputElement
        for (const text of ['a', 'ab', 'abc']) {
            t.value = text
            t.dispatchEvent(new b.win.Event('input', { bubbles: true }))
            await sleep(5)
        }
        expect(b.requests.length).toBe(0)
        click(b, b.doc.getElementById('b')!)
        await b.waitForRequests(2)
        expect(names(b)).toEqual(['s#text', 's#click'])
        expect(body(b, 0).input).toBe('abc')
        await sleep(450)
        expect(b.requests.length).toBe(2)
    })

    it('data-act-input 의 기본 지연은 150ms 이다(가짜 시계)', async () => {
        const clock = fakeClock()
        const b = browser({
            files: [...FILES],
            html: `<div id="app">${region('R', `<input id="d"${a({ name: 's#default', event: 'input', value: 'self' })}>`)}</div>`,
            handler: () => ({ json: { status: 'done', sync: null } }),
            beforeLoad: clock.install,
        })
        b.win.RisuClient.actions.install()
        const d = b.doc.getElementById('d') as HTMLInputElement
        d.value = 'q'
        d.dispatchEvent(new b.win.Event('input', { bubbles: true }))
        clock.advance(149)
        for (let i = 0; i < 5; i++) {
            await Promise.resolve()
        }
        expect(b.requests.length).toBe(0)
        clock.advance(1)
        await b.waitForRequests(1)
        expect(b.requests.length).toBe(1)
        expect(body(b, 0)).toMatchObject({ name: 's#default', input: 'q' })
    })

    it('data-delay 는 다른 이벤트에도 적용되어 마지막 것만 보낸다. 지연 중인 것은 다른 동작을 보내기 전에 먼저 나간다', async () => {
        const b = actBrowser(`<button id="b"${a({ name: 'd#slow', delay: 60 })}>b</button><button id="c"${a({ name: 'd#now', delay: 0 })}>c</button>`)
        for (let i = 0; i < 3; i++) {
            click(b, b.doc.getElementById('b')!)
        }
        await Promise.resolve()
        expect(b.requests.length).toBe(0)
        // 지연이 끝나기 전에 다른 동작이 오면 지연 중인 것을 먼저 보낸다(한 번만)
        click(b, b.doc.getElementById('c')!)
        await b.waitForRequests(2)
        expect(names(b)).toEqual(['d#slow', 'd#now'])
        await sleep(200)
        expect(names(b)).toEqual(['d#slow', 'd#now'])
        // 지연이 끝나면 혼자서도 나간다
        click(b, b.doc.getElementById('b')!)
        await b.waitForRequests(3, 500)
        expect(names(b)).toEqual(['d#slow', 'd#now', 'd#slow'])
    })

    it('조합 중(IME)에는 보내지 않다가 조합이 끝나면 한 번 보낸다', async () => {
        const b = actBrowser(`<textarea id="t"${a({ name: 's#text', event: 'input', value: 'self' })}></textarea>`)
        const t = b.doc.getElementById('t') as HTMLTextAreaElement
        t.value = 'ㅎ'
        t.dispatchEvent(new b.win.InputEvent('input', { bubbles: true, isComposing: true }))
        await sleep(200)
        expect(b.requests.length).toBe(0)
        t.value = '한'
        t.dispatchEvent(new b.win.Event('compositionend', { bubbles: true }))
        await b.waitForRequests(1, 600)
        expect(body(b, 0).input).toBe('한')
    })

    it('data-detach 는 detach 로 보낸다', async () => {
        const b = actBrowser(`<button id="b"${a({ name: 'd#go', detach: true })}>b</button>`)
        click(b, b.doc.getElementById('b')!)
        await b.waitForRequests(1)
        expect(body(b, 0)).toEqual({ name: 'd#go', args: null, input: null, detach: true })
    })

    it('파일 칸의 change: 고른 파일을 하나씩 올린 뒤 input 을 { value, files } 로 보낸다', async () => {
        const b = actBrowser(`<input id="f" type="file"${a({ name: 'f#import', event: 'change', value: 'self' })}>`, (request: RecordedRequest) => {
            if (request.url === '/_/upload') {
                return { json: { uploadId: 'up-1', name: 'a.txt', type: 'text/plain', size: 3 } }
            }
            return { json: { status: 'done', sync: null } }
        })
        const input = b.doc.getElementById('f') as HTMLInputElement
        const file = new b.win.File(['abc'], '한글.txt', { type: 'text/plain' })
        Object.defineProperty(input, 'files', { value: [file], configurable: true })
        input.dispatchEvent(new b.win.Event('change', { bubbles: true }))
        await b.waitForRequests(2)
        expect(b.requests[0].url).toBe('/_/upload')
        expect(b.requests[0].headers['x-file-name']).toBe(encodeURIComponent('한글.txt'))
        expect(b.requests[0].headers['content-type']).toBe('text/plain')
        expect(b.requests[0].body).toBe(file)
        expect(body(b, 1)).toMatchObject({ name: 'f#import', input: { value: expect.anything(), files: [{ uploadId: 'up-1', name: 'a.txt', type: 'text/plain', size: 3 }] } })
        expect(Object.keys(body(b, 1))).not.toContain('uploads')
    })

    it('파일이 없는 change 는 파일 없이 보낸다', async () => {
        const b = actBrowser(`<input id="f" type="file"${a({ name: 'f#import', event: 'change' })}>`)
        b.doc.getElementById('f')!.dispatchEvent(new b.win.Event('change', { bubbles: true }))
        await b.waitForRequests(1)
        expect(body(b, 0).input).toBeNull()
    })

    it('drop 의 파일은 올린 뒤 { value, fields, files } 로 보낸다. 파일이 없는 drop 은 파일 없이 보낸다', async () => {
        const b = actBrowser(`<div id="z"${a({ name: 'f#drop', event: 'drop', prevent: true, fields: ['dataTransferTypes'] })}>drop</div>`, (request: RecordedRequest) => request.url === '/_/upload' ? { json: { uploadId: 'up-2', name: 'p.png', type: 'image/png', size: 1 } } : { json: { status: 'done', sync: null } })
        const z = b.doc.getElementById('z')!
        const drop = new b.win.Event('drop', { bubbles: true, cancelable: true })
        const file = new b.win.File(['x'], 'p.png', { type: 'image/png' })
        Object.defineProperty(drop, 'dataTransfer', { value: { files: [file], types: ['Files'] } })
        z.dispatchEvent(drop)
        expect(drop.defaultPrevented).toBe(true)
        await b.waitForRequests(2)
        expect(body(b, 1).input).toEqual({ value: null, fields: { dataTransferTypes: ['Files'] }, files: [{ uploadId: 'up-2', name: 'p.png', type: 'image/png', size: 1 }] })
        const plain = new b.win.Event('drop', { bubbles: true, cancelable: true })
        Object.defineProperty(plain, 'dataTransfer', { value: { files: [], types: ['text/plain'] } })
        z.dispatchEvent(plain)
        await b.waitForRequests(3)
        expect(body(b, 2).input).toEqual({ value: null, fields: { dataTransferTypes: ['text/plain'] } })
    })

    it('data-files 가 있으면 앞에서부터 그 수만큼만 올리고, 없거나 양의 정수가 아니면 전부 올린다', async () => {
        const upload = (request: RecordedRequest) => request.url === '/_/upload' ? { json: { uploadId: 'up', name: 'n', type: 'text/plain', size: 1 } } : { json: { status: 'done', sync: null } }
        const dropThree = (b: TestBrowser) => {
            const drop = new b.win.Event('drop', { bubbles: true, cancelable: true })
            const files = ['a.txt', 'b.txt', 'c.txt'].map((name) => new b.win.File(['x'], name, { type: 'text/plain' }))
            Object.defineProperty(drop, 'dataTransfer', { value: { files, types: ['Files'] } })
            b.doc.getElementById('z')!.dispatchEvent(drop)
        }
        const uploadedNames = (b: TestBrowser) => b.requests.filter((r) => r.url === '/_/upload').map((r) => decodeURIComponent(r.headers['x-file-name'] ?? ''))

        const one = actBrowser(`<div id="z"${a({ name: 'f#drop', event: 'drop', files: 1 })}>drop</div>`, upload)
        expect(one.doc.getElementById('z')!.getAttribute('data-files-drop')).toBe('1')
        dropThree(one)
        await one.waitForRequests(2)
        expect(uploadedNames(one)).toEqual(['a.txt'])
        expect((body(one, 1).input as { files: unknown[] }).files).toHaveLength(1)

        const all = actBrowser(`<div id="z"${a({ name: 'f#drop', event: 'drop' })}>drop</div>`, upload)
        expect(all.doc.getElementById('z')!.hasAttribute('data-files-drop')).toBe(false)
        dropThree(all)
        await all.waitForRequests(4)
        expect(uploadedNames(all)).toEqual(['a.txt', 'b.txt', 'c.txt'])
        expect((body(all, 3).input as { files: unknown[] }).files).toHaveLength(3)

        // 양의 정수가 아닌 값은 전부 올린다
        const bad = actBrowser('<div id="z" data-act-drop="f#drop" data-files-drop="0">drop</div>', upload)
        dropThree(bad)
        await bad.waitForRequests(4)
        expect(uploadedNames(bad)).toHaveLength(3)

        expect(() => a({ name: 'f#drop', event: 'drop', files: 0 })).toThrow()
        expect(() => a({ name: 'f#drop', event: 'drop', files: 1.5 })).toThrow()
    })

    it('paste 의 파일도 올린 뒤 보낸다', async () => {
        const b = actBrowser(`<textarea id="p"${a({ name: 'f#paste', event: 'paste', value: 'self' })}></textarea>`, (request: RecordedRequest) => request.url === '/_/upload' ? { json: { uploadId: 'up-3', name: 'c.png', type: 'image/png', size: 2 } } : { json: { status: 'done', sync: null } })
        const paste = new b.win.Event('paste', { bubbles: true, cancelable: true })
        Object.defineProperty(paste, 'clipboardData', { value: { files: [new b.win.File(['x'], 'c.png', { type: 'image/png' })] } })
        b.doc.getElementById('p')!.dispatchEvent(paste)
        await b.waitForRequests(2)
        expect(body(b, 1).input).toEqual({ value: '', files: [{ uploadId: 'up-3', name: 'c.png', type: 'image/png', size: 2 }] })
    })

    it('data-client: 동작을 보내기 전에 브라우저에서만 되는 일을 실행한다', async () => {
        const b = actBrowser(`<button id="o"${a({ name: 'c#open', client: 'open-url', clientArg: 'https://example.com/x' })}>o</button>
            <button id="cp"${a({ name: '', client: 'copy-text', clientArg: 'copied' })}>c</button>
            <input id="fo"${a({ name: '', client: 'focus' })}>
            <button id="w"${a({ name: '', client: 'window-close' })}>w</button>
            <button id="u"${a({ name: 'c#unknown' })} data-client="nope">u</button>`)
        const order: string[] = []
        const written: string[] = []
        Object.defineProperty(b.win.navigator, 'clipboard', { value: { writeText: async (text: string) => { written.push(text) } }, configurable: true })
        let closed = 0
        b.win.close = () => { closed++ }
        b.win.open = (url: string) => { order.push('open:' + url) }
        const warnings: string[] = []
        b.win.console.warn = (text: string) => { warnings.push(text) }
        b.setHandler((request) => { order.push('act:' + (request.body as { name: string }).name); return { json: { status: 'done', sync: null } } })
        click(b, b.doc.getElementById('o')!)
        click(b, b.doc.getElementById('cp')!)
        click(b, b.doc.getElementById('fo')!)
        click(b, b.doc.getElementById('w')!)
        click(b, b.doc.getElementById('u')!)
        await b.waitForRequests(2)
        expect(order).toEqual(['open:https://example.com/x', 'act:c#open', 'act:c#unknown'])
        expect(written).toEqual(['copied'])
        expect(b.doc.activeElement).toBe(b.doc.getElementById('fo'))
        expect(closed).toBe(1)
        expect(warnings.some((w) => w.includes('nope'))).toBe(true)
    })

    it('드래그 verb: drop-effect-files 는 dropEffect 를 정하고, drag-set-data 는 끌려 가는 데이터를 정한다', () => {
        const b = actBrowser(`<div id="z"${a({ name: '', event: 'dragover', client: 'drop-effect-files', prevent: true })}${a({ name: '', event: 'dragstart', client: 'drag-set-data', clientArg: JSON.stringify({ data: { 'application/x-risu-app-internal-drag': 'true' } }) })}>z</div>`)
        const z = b.doc.getElementById('z')!
        const over = (types: string[]) => {
            const e = new b.win.Event('dragover', { bubbles: true, cancelable: true })
            const dataTransfer = { types, dropEffect: '' }
            Object.defineProperty(e, 'dataTransfer', { value: dataTransfer })
            z.dispatchEvent(e)
            return { effect: dataTransfer.dropEffect, prevented: e.defaultPrevented }
        }
        expect(over(['Files'])).toEqual({ effect: 'copy', prevented: true })
        expect(over(['text/plain'])).toEqual({ effect: 'none', prevented: true })
        expect(over(['Files', 'application/x-risu-sidebar-drag'])).toEqual({ effect: 'none', prevented: true })
        expect(over(['Files', 'application/x-risu-app-internal-drag'])).toEqual({ effect: 'none', prevented: true })
        const start = new b.win.Event('dragstart', { bubbles: true })
        const set: Array<[string, string]> = []
        Object.defineProperty(start, 'dataTransfer', { value: { setData: (type: string, value: string) => set.push([type, value]) } })
        z.dispatchEvent(start)
        expect(set).toEqual([['application/x-risu-app-internal-drag', 'true']])
    })

    it('keep-alive-sound: 조용한 소리를 한 번만 만들어 반복 재생하고, 멈추면 다음 이벤트에서 다시 시작한다', () => {
        const plays: string[] = []
        const blobs: number[] = []
        const audios: Array<{ loop: boolean, listeners: Record<string, () => void> }> = []
        const b = browser({
            files: [...FILES],
            html: `<div id="app">${region('R', `<button id="k"${a({ name: '', client: 'keep-alive-sound' })}>k</button>`)}</div>`,
            beforeLoad: (win) => {
                win.URL.createObjectURL = (blob: { size: number }) => { blobs.push(blob.size); return 'blob:x' }
                win.Audio = class {
                    loop = false
                    listeners: Record<string, () => void> = {}
                    constructor() { audios.push(this) }
                    addEventListener(type: string, fn: () => void) { this.listeners[type] = fn }
                    play() { plays.push('play'); return Promise.resolve() }
                }
            },
        })
        b.win.RisuClient.actions.install()
        const k = b.doc.getElementById('k')!
        click(b, k)
        click(b, k)
        expect(plays).toEqual(['play'])
        expect(audios.length).toBe(1)
        expect(audios[0].loop).toBe(true)
        // 원본 keepAliveAudio.ts 의 8000Hz, 10초, 16비트 모노 WAV(머리 44바이트)
        expect(blobs).toEqual([44 + 8000 * 10 * 2])
        audios[0].listeners.pause()
        click(b, k)
        expect(plays).toEqual(['play', 'play'])
        expect(audios.length).toBe(1)
    })

    it('세션이 없다는 응답(410)이면 동작은 실패로 끝난다(다시 읽기는 브라우저가 한다)', async () => {
        const b = actBrowser(`<button id="b"${a({ name: 'd#go' })}>b</button>`, () => ({ status: 410, json: { error: 'session_gone' } }))
        let rejected: unknown = null
        try {
            await b.win.RisuClient.actions.sendAct('d#go', null, {})
        } catch (error) {
            rejected = error
        }
        expect(String(rejected)).toContain('세션이 없다')
    })
})

describe('시작(main.js)', () => {
    it('브라우저 값(User-Agent 포함)을 알리고, 이벤트 줄에 연결해 영역과 명령을 받는다', async () => {
        const commands: unknown[] = []
        const b = browser({
            files: [...FILES],
            html: `<div id="app">${region('R', '<p id="t">x</p>')}</div><div id="preloading"></div>`,
            handler: () => ({ json: { ok: true } }),
        })
        const R = b.win.RisuClient
        R.commands.run = (cmd: unknown) => { commands.push(cmd) }
        b.win.eval(await readFile('client/main.js', 'utf8'))
        await b.waitForRequests(1)
        const info = b.requests[0]
        expect(info.url).toBe('/_/client-info')
        expect(info.body).toMatchObject({ language: b.win.navigator.language, screenWidth: b.win.innerWidth, screenHeight: b.win.innerHeight, userAgent: b.win.navigator.userAgent, languages: Array.from(b.win.navigator.languages) })
        expect(typeof (info.body as { timeZone: string }).timeZone).toBe('string')
        expect(b.doc.getElementById('preloading')).toBeNull()
        await sleep(20)
        expect(b.eventSources.length).toBe(1)
        expect(b.eventSources[0].url).toBe('/_/events')
        b.eventSources[0].emit('regions', message({ seq: 1, full: true, regions: { R: '<p id="t">server</p>' } }))
        expect(b.doc.getElementById('t')!.textContent).toBe('server')
        b.eventSources[0].emit('command', { type: 'openUrl', url: 'https://example.com' })
        expect(commands).toEqual([{ type: 'openUrl', url: 'https://example.com' }])
        // 같은 값은 다시 알리지 않는다
        await R.main.reportClientInfo()
        expect(b.requests.length).toBe(1)
        b.win.innerWidth = 500
        await R.main.reportClientInfo()
        expect(b.requests.length).toBe(2)
        expect((b.requests[1].body as { screenWidth: number }).screenWidth).toBe(500)
    })

    it('reconnect 는 이벤트 줄을 닫고 다시 연다. 영역을 적용하지 못하면 regions.js 가 부른다', async () => {
        const b = browser({
            files: [...FILES],
            html: `<div id="app">${region('R', '<p>x</p>')}</div>`,
            handler: () => ({ json: { ok: true } }),
        })
        b.win.eval(await readFile('client/main.js', 'utf8'))
        await b.waitForRequests(1)
        await sleep(20)
        expect(b.eventSources.length).toBe(1)
        b.eventSources[0].emit('regions', message({ seq: 1, regions: { missing: '<p>y</p>' } }))
        expect(b.eventSources[0].readyState).toBe(2)
        expect(b.eventSources.length).toBe(2)
        expect(b.eventSources[1].url).toBe('/_/events')
    })

    it('첫 화면에 이미 그려져 있는 data-client-render 요소의 verb 를 실행한다', async () => {
        const b = browser({
            files: [...FILES],
            html: `<div id="app">${region('R', '<input id="f" data-client-render="focus">')}</div>`,
            handler: () => ({ json: { ok: true } }),
        })
        b.win.eval(await readFile('client/main.js', 'utf8'))
        expect(b.doc.activeElement).toBe(b.doc.getElementById('f'))
    })
})

describe('브라우저에서만 되는 일의 명령', () => {
    function cmdBrowser(handler?: Parameters<typeof createTestBrowser>[0]['handler'], beforeLoad?: (win: any) => void): TestBrowser {
        return browser({ files: [...FILES], handler: handler ?? (() => ({ json: { ok: true } })), beforeLoad })
    }

    const replies = (b: TestBrowser) => b.requests.filter((r) => r.url === '/_/reply').map((r) => r.body as { id: string, ok: boolean, result?: unknown, error?: string })

    it('openUrl 은 새 창으로 연다. download 는 숨은 a 를 눌러 내려받기를 시작한다', async () => {
        const b = cmdBrowser()
        const clicked: Array<{ href: string, download: string }> = []
        b.doc.addEventListener('click', (e) => {
            const el = e.target as HTMLAnchorElement
            if (el.tagName === 'A') {
                clicked.push({ href: el.getAttribute('href')!, download: el.download })
                e.preventDefault()
            }
        })
        await b.win.RisuClient.commands.run({ type: 'openUrl', url: 'https://example.com/a' })
        expect(b.opened).toEqual(['https://example.com/a'])
        await b.win.RisuClient.commands.run({ type: 'download', url: '/_/dl/xyz', name: 'card.json' })
        expect(clicked).toEqual([{ href: '/_/dl/xyz', download: 'card.json' }])
        expect(b.doc.querySelector('a')).toBeNull()
        expect(replies(b)).toEqual([])
    })

    it('getVoices 와 speak 는 브라우저 음성 합성을 쓰고 답한다', async () => {
        const spoken: Array<{ text: string, voice: string }> = []
        let cancelled = 0
        const b = cmdBrowser(undefined, (win) => {
            win.SpeechSynthesisUtterance = class { text: string; voice: unknown; constructor(text: string) { this.text = text } }
            win.speechSynthesis = {
                getVoices: () => [{ name: 'A' }, { name: 'B' }, { name: 'B' }],
                speak: (u: { text: string, voice: { name: string } }) => { spoken.push({ text: u.text, voice: u.voice.name }) },
                cancel: () => { cancelled++ },
            }
        })
        await b.win.RisuClient.commands.run({ id: 'v1', type: 'getVoices' })
        await b.win.RisuClient.commands.run({ id: 's1', type: 'speak', text: 'hi', voiceName: 'B' })
        await b.win.RisuClient.commands.run({ id: 's2', type: 'speak', text: 'yo', voiceName: 'nobody' })
        await b.win.RisuClient.commands.run({ type: 'stopAudio' })
        expect(replies(b)).toEqual([{ id: 'v1', ok: true, result: ['A', 'B', 'B'] }, { id: 's1', ok: true, result: null }, { id: 's2', ok: true, result: null }])
        expect(spoken).toEqual([{ text: 'hi', voice: 'B' }, { text: 'yo', voice: 'A' }])
        expect(cancelled).toBe(1)
    })

    it('음성 합성이 없는 브라우저에서 speak 는 오류로 답한다', async () => {
        const b = cmdBrowser()
        await b.win.RisuClient.commands.run({ id: 's1', type: 'speak', text: 'hi' })
        expect(replies(b)[0]).toMatchObject({ id: 's1', ok: false })
        expect(replies(b)[0].error).toContain('음성 합성')
    })

    it('playAudio 는 받아서 해독해 재생을 시작하고 답한다. stopAudio 는 마지막 소리를 멈춘다', async () => {
        const events: string[] = []
        const b = cmdBrowser((request) => request.url === '/_/reply' ? { json: { ok: true } } : { bytes: new Uint8Array([1, 2, 3]) }, (win) => {
            win.AudioContext = class {
                destination = {}
                decodeAudioData = async (buffer: ArrayBuffer) => { events.push(`decode:${buffer.byteLength}`); return { decoded: true } }
                createBufferSource = () => ({
                    connect: () => events.push('source.connect'),
                    start: () => events.push('start'),
                    stop: () => events.push('stop'),
                })
                createGain = () => ({ gain: { value: 1 }, connect: () => events.push('gain.connect') })
            }
        })
        await b.win.RisuClient.commands.run({ id: 'p1', type: 'playAudio', url: '/_/dl/a', mimeType: 'audio/wav', volume: 0.5 })
        expect(events).toEqual(['decode:3', 'source.connect', 'gain.connect', 'start'])
        expect(b.requests[0].url).toBe('/_/dl/a')
        expect(replies(b)).toEqual([{ id: 'p1', ok: true, result: null }])
        await b.win.RisuClient.commands.run({ type: 'stopAudio' })
        expect(events.at(-1)).toBe('stop')
    })

    it('notify 는 권한을 묻고 허락되면 알림을 띄운다', async () => {
        const shown: Array<{ title: string, options: unknown }> = []
        const b = cmdBrowser(undefined, (win) => {
            win.Notification = class { static requestPermission = async () => 'granted'; constructor(title: string, options: unknown) { shown.push({ title, options }) } }
        })
        await b.win.RisuClient.commands.run({ id: 'n1', type: 'notify', title: 'Risuai', body: 'done' })
        expect(shown).toEqual([{ title: 'Risuai', options: { body: 'done' } }])
        expect(replies(b)).toEqual([{ id: 'n1', ok: true, result: true }])
        const denied = cmdBrowser(undefined, (win) => {
            win.Notification = class { static requestPermission = async () => 'denied' }
        })
        await denied.win.RisuClient.commands.run({ id: 'n2', type: 'notify', title: 'x' })
        expect(replies(denied)).toEqual([{ id: 'n2', ok: true, result: false }])
    })

    it('pickFile 은 파일 고르기를 열고, 고른 파일을 올린 뒤 올린 목록으로 답한다. 취소하면 빈 목록', async () => {
        const b = cmdBrowser((request) => request.url === '/_/upload' ? { json: { uploadId: 'u1', name: 'a.png', type: 'image/png', size: 1 } } : { json: { ok: true } })
        let picker: HTMLInputElement | null = null
        const originalCreate = b.doc.createElement.bind(b.doc)
        b.doc.createElement = ((tag: string) => {
            const el = originalCreate(tag)
            if (tag === 'input') {
                picker = el as HTMLInputElement
                ;(el as HTMLInputElement).click = () => { /* 고르기 창을 열었다 */ }
            }
            return el
        }) as typeof b.doc.createElement
        const running = b.win.RisuClient.commands.run({ id: 'f1', type: 'pickFile', accept: '.png', multiple: true })
        expect(picker!.type).toBe('file')
        expect(picker!.accept).toBe('.png')
        expect(picker!.multiple).toBe(true)
        const file = new b.win.File(['x'], 'a.png', { type: 'image/png' })
        Object.defineProperty(picker!, 'files', { value: [file], configurable: true })
        picker!.dispatchEvent(new b.win.Event('change'))
        await running
        expect(replies(b)).toEqual([{ id: 'f1', ok: true, result: { uploads: [{ uploadId: 'u1', name: 'a.png', type: 'image/png', size: 1 }] } }])
        expect(b.doc.querySelector('input[type=file]')).toBeNull()

        const second = b.win.RisuClient.commands.run({ id: 'f2', type: 'pickFile' })
        picker!.dispatchEvent(new b.win.Event('cancel'))
        await second
        expect(replies(b)[1]).toEqual({ id: 'f2', ok: true, result: { uploads: [] } })
    })

    it('사용자 동작이 없어 고르기 창이 막히면 누를 수 있는 단추를 띄운다', async () => {
        const b = cmdBrowser(undefined, (win) => {
            Object.defineProperty(win.navigator, 'userActivation', { value: { isActive: false }, configurable: true })
        })
        void b.win.RisuClient.commands.run({ id: 'f1', type: 'pickFile' })
        expect(b.doc.querySelector('[data-pick-file-button]')).not.toBeNull()
    })

    it('모르는 명령은 오류로 답한다', async () => {
        const b = cmdBrowser()
        await b.win.RisuClient.commands.run({ id: 'x', type: 'nope' })
        expect(replies(b)[0]).toMatchObject({ id: 'x', ok: false })
    })
})

describe('로그인 화면 JS(login.js)', () => {
    const page = '<div data-setup-required>need</div><div data-setup-form hidden><input type="hidden" data-setup-token value=""></div>'

    it('설정 주소의 #setup=토큰 을 폼에 넣고 폼을 연다', () => {
        const b = browser({ files: ['login.js'], html: page, url: 'http://localhost/#setup=abc123' })
        expect((b.doc.querySelector('[data-setup-token]') as HTMLInputElement).value).toBe('abc123')
        expect((b.doc.querySelector('[data-setup-form]') as HTMLElement).hidden).toBe(false)
        expect((b.doc.querySelector('[data-setup-required]') as HTMLElement).hidden).toBe(true)
    })

    it('토큰이 없으면 아무것도 하지 않는다', () => {
        const b = browser({ files: ['login.js'], html: page })
        expect((b.doc.querySelector('[data-setup-form]') as HTMLElement).hidden).toBe(true)
        expect((b.doc.querySelector('[data-setup-required]') as HTMLElement).hidden).toBe(false)
    })
})
