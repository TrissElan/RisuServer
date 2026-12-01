// client/elements.js: 중첩 요소(risu-el)를 진짜 태그로 바꾸기, 옮겨 그리기(data-portal)를 body 끝으로 옮기기. jsdom 에 올려 확인한다.
import { readFile } from 'node:fs/promises'
import { afterEach, describe, expect, it } from 'vitest'
import { act, regionClose, regionOpen } from '../view/core'
import { html, attr, classAttr, raw } from '../view/core/html'
import { nested, portal, portalId } from '../view/core/clientElements'
import { createTestBrowser, sleep } from './clientBrowser.testkit'
import type { TestBrowser } from './clientBrowser.testkit'
import type { RegionMessage } from './protocol'

const FILES = ['morph.js', 'elements.js', 'regions.js', 'commands.js', 'verbs.js', 'actions.js'] as const
const open: TestBrowser[] = []

afterEach(() => {
    for (const b of open.splice(0)) {
        b.close()
    }
})

const region = (id: string, content: string) => `${regionOpen(id)}${content}${regionClose(id)}`
const message = (partial: Partial<RegionMessage> & { seq: number }): RegionMessage => ({ full: false, regions: {}, ...partial })

function make(content: string, handler?: Parameters<typeof createTestBrowser>[0]['handler']): TestBrowser {
    const b = createTestBrowser({ files: [...FILES], html: `<div id="app">${region('R', content)}</div>`, handler: handler ?? (() => ({ json: { status: 'done', sync: null } })) })
    open.push(b)
    return b
}
const apply = (b: TestBrowser, msg: RegionMessage) => b.win.RisuClient.regions.apply(msg)

describe('서버 쪽 도우미(nested, portal)', () => {
    it('nested 는 risu-el 에 data-tag 와 속성을 달고 안쪽은 그대로 둔다', () => {
        const out = nested('button', html`${classAttr('a b')}${attr('data-x', '1<2')}`, html`<i>t</i>`).html
        expect(out).toBe('<risu-el data-tag="button" class="a b" data-x="1&lt;2"><i>t</i></risu-el>')
    })

    it('nested 는 올바르지 않은 태그 이름을 던진다', () => {
        expect(() => nested('Button', null, '')).toThrow('태그')
        expect(() => nested('risu-el', null, '')).toThrow('태그')
        expect(() => nested('a b', null, '')).toThrow('태그')
    })

    it('portal 은 제자리에 data-portal 요소를 그리고, portalId 는 쓸 수 없는 글자를 바꾼다', () => {
        expect(portal('p1', html`<i>x</i>`).html).toBe('<div data-portal="p1" style="display: contents"><i>x</i></div>')
        expect(portalId('lib/A.svelte', 'a b', 3)).toBe('lib_A.svelte:a_b:3')
        expect(() => portalId()).toThrow()
    })
})

describe('중첩 요소(risu-el)', () => {
    const inner = (label: string) => `<button class="outer" id="o"><risu-el data-tag="button" class="in" id="i" data-extra="e">${label}</risu-el></button>`

    it('HTML 파서는 button 안의 button 을 깨뜨리지만 risu-el 은 깨뜨리지 않는다', () => {
        const b = make('')
        const broken = b.doc.createElement('div')
        broken.innerHTML = '<button id="o"><button id="i">x</button></button>'
        expect(broken.querySelector('#o button')).toBeNull()
        const kept = b.doc.createElement('div')
        kept.innerHTML = inner('x')
        expect(kept.querySelector('#o risu-el')).not.toBeNull()
    })

    it('받은 영역은 비교하기 전에 진짜 태그로 바뀌어 button 안에 button 이 남는다. 속성과 자식이 그대로 간다', () => {
        const b = make('')
        apply(b, message({ seq: 1, full: true, regions: { R: inner('<i>t</i>') } }))
        const el = b.doc.getElementById('i')!
        expect(el.tagName).toBe('BUTTON')
        expect(el.parentElement!.id).toBe('o')
        expect(el.className).toBe('in')
        expect(el.getAttribute('data-extra')).toBe('e')
        expect(el.hasAttribute('data-tag')).toBe(false)
        expect(el.innerHTML).toBe('<i>t</i>')
        expect(b.doc.querySelector('risu-el')).toBeNull()
    })

    it('다시 교체해도 같은 요소가 남고 글·속성만 고쳐진다(초점·상태가 날아가지 않는다)', () => {
        const b = make('')
        apply(b, message({ seq: 1, full: true, regions: { R: inner('one') } }))
        const el = b.doc.getElementById('i')!
        const outer = b.doc.getElementById('o')!
        el.focus()
        apply(b, message({ seq: 2, regions: { R: inner('two').replace('class="in"', 'class="in on"') } }))
        expect(b.doc.getElementById('i')).toBe(el)
        expect(b.doc.getElementById('o')).toBe(outer)
        expect(el.textContent).toBe('two')
        expect(el.className).toBe('in on')
        expect(b.doc.activeElement).toBe(el)
        apply(b, message({ seq: 3, regions: { R: inner('three') } }))
        expect(b.doc.getElementById('i')).toBe(el)
        expect(el.className).toBe('in')
    })

    it('risu-el 안의 risu-el 도 모두 바뀐다(바깥 것부터 바꿔도 안쪽이 새 요소 안에서 이어진다)', () => {
        const b = make('')
        // 중첩 태그는 목록(NESTED_TAGS, 지금은 button)에 있는 것만 바뀌므로 세 단계 모두 button 으로 시험한다
        apply(b, message({ seq: 1, full: true, regions: { R: '<risu-el data-tag="button" id="p">a<risu-el data-tag="button" id="d">b<risu-el data-tag="button" id="q">c</risu-el></risu-el></risu-el>' } }))
        expect(b.doc.getElementById('p')!.tagName).toBe('BUTTON')
        expect(b.doc.getElementById('d')!.tagName).toBe('BUTTON')
        expect(b.doc.getElementById('q')!.tagName).toBe('BUTTON')
        expect(b.doc.getElementById('d')!.parentElement).toBe(b.doc.getElementById('p'))
        expect(b.doc.getElementById('q')!.parentElement).toBe(b.doc.getElementById('d'))
        expect(b.doc.querySelector('risu-el')).toBeNull()
    })

    it('올바르지 않은 data-tag 는 바꾸지 않는다', () => {
        const b = make('')
        apply(b, message({ seq: 1, full: true, regions: { R: '<risu-el data-tag="img src=x onerror=1" id="bad">x</risu-el><risu-el id="none">y</risu-el>' } }))
        expect(b.doc.getElementById('bad')!.tagName).toBe('RISU-EL')
        expect(b.doc.getElementById('none')!.tagName).toBe('RISU-EL')
    })

    it('처음 불러온 문서의 risu-el 은 main.js 가 바꾼다', async () => {
        const b = make(inner('x'))
        b.win.eval(await readFile('client/main.js', 'utf8'))
        expect(b.doc.getElementById('i')!.tagName).toBe('BUTTON')
        expect(b.doc.querySelector('risu-el')).toBeNull()
    })

    it('바뀐 요소에서도 동작 속성이 통한다', async () => {
        const marker = act({ name: 'lib/x.svelte#go', args: { i: 1 } }).html
        const b = make(`<button id="o"><risu-el data-tag="button" id="i"${marker}>go</risu-el></button>`)
        b.win.RisuClient.actions.install()
        b.win.RisuClient.elements.upgrade(b.doc.getElementById('app'))
        b.doc.getElementById('i')!.dispatchEvent(new b.win.MouseEvent('click', { bubbles: true, cancelable: true }))
        await b.waitForRequests(1)
        expect(b.requests[0].body).toEqual({ name: 'lib/x.svelte#go', args: { i: 1 }, input: null })
        // 바깥 button 의 동작은 없으므로 요청은 하나뿐이다
        await sleep(10)
        expect(b.requests.length).toBe(1)
    })
})

describe('옮겨 그리기(data-portal)', () => {
    const withPortal = (id: string, content: string) => `<p id="before">a</p>${portal(id, raw(content)).html}<p id="after">b</p>`

    it('내용을 body 끝으로 옮기고 제자리에는 표시(주석)만 남긴다', () => {
        const b = make('')
        apply(b, message({ seq: 1, full: true, regions: { R: withPortal('x', '<i id="in">내용</i>') } }))
        const moved = b.doc.querySelector('[data-portal="x"]')!
        expect(moved.parentElement).toBe(b.doc.body)
        expect(b.doc.body.lastElementChild).toBe(moved)
        expect(b.doc.getElementById('app')!.contains(moved)).toBe(false)
        const comments = Array.from(b.doc.getElementById('app')!.childNodes).filter((n) => n.nodeType === 8).map((n) => n.nodeValue)
        expect(comments).toContain('portal:x')
        // 제자리의 앞뒤 요소는 그대로이다
        expect(b.doc.getElementById('before')!.nextSibling!.nodeValue).toBe('portal:x')
        expect(b.win.RisuClient.elements.movedIds()).toEqual(['x'])
    })

    it('다시 그리면 옮겨 둔 요소를 새 내용으로 고친다(같은 요소가 남는다)', () => {
        const b = make('')
        apply(b, message({ seq: 1, full: true, regions: { R: withPortal('x', '<i id="in">one</i>') } }))
        const moved = b.doc.querySelector('[data-portal="x"]')!
        const inner = b.doc.getElementById('in')!
        apply(b, message({ seq: 2, regions: { R: withPortal('x', '<i id="in">two</i><b>더</b>') } }))
        expect(b.doc.querySelectorAll('[data-portal="x"]').length).toBe(1)
        expect(b.doc.querySelector('[data-portal="x"]')).toBe(moved)
        expect(b.doc.getElementById('in')).toBe(inner)
        expect(inner.textContent).toBe('two')
        expect(moved.querySelector('b')!.textContent).toBe('더')
        expect(moved.parentElement).toBe(b.doc.body)
        expect(b.doc.getElementById('app')!.querySelectorAll('[data-portal]').length).toBe(0)
    })

    it('서버가 더 이상 그리지 않으면 옮겨 둔 요소를 지운다', () => {
        const b = make('')
        apply(b, message({ seq: 1, full: true, regions: { R: withPortal('x', '<i>one</i>') } }))
        expect(b.doc.querySelector('[data-portal="x"]')).not.toBeNull()
        apply(b, message({ seq: 2, regions: { R: '<p id="before">a</p><p id="after">b</p>' } }))
        expect(b.doc.querySelector('[data-portal="x"]')).toBeNull()
        expect(b.win.RisuClient.elements.movedIds()).toEqual([])
        // 다시 그리면 새로 옮겨진다
        apply(b, message({ seq: 3, regions: { R: withPortal('x', '<i>back</i>') } }))
        expect(b.doc.querySelector('[data-portal="x"]')!.textContent).toBe('back')
        expect(b.win.RisuClient.elements.movedIds()).toEqual(['x'])
    })

    it('id 가 다른 옮겨 그리기 둘은 따로 옮겨지고 따로 지워진다', () => {
        const b = make('')
        apply(b, message({ seq: 1, full: true, regions: { R: withPortal('a', '<i>A</i>') + portal('b', raw('<i>B</i>')).html } }))
        expect(b.win.RisuClient.elements.movedIds().sort()).toEqual(['a', 'b'])
        apply(b, message({ seq: 2, regions: { R: portal('b', raw('<i>B2</i>')).html } }))
        expect(b.doc.querySelector('[data-portal="a"]')).toBeNull()
        expect(b.doc.querySelector('[data-portal="b"]')!.textContent).toBe('B2')
    })

    it('옮겨 둔 요소 안의 동작 속성이 통한다', async () => {
        const marker = act({ name: 'lib/x.svelte#close' }).html
        const b = make('')
        b.win.RisuClient.actions.install()
        apply(b, message({ seq: 1, full: true, regions: { R: portal('m', raw(`<button id="c"${marker}>x</button>`)).html } }))
        b.doc.getElementById('c')!.dispatchEvent(new b.win.MouseEvent('click', { bubbles: true, cancelable: true }))
        await b.waitForRequests(1)
        expect((b.requests[0].body as { name: string }).name).toBe('lib/x.svelte#close')
    })

    it('옮겨 그리기 안의 data-client-render 요소도 render 일을 한다(처음과 다시 그릴 때 새로 생긴 것)', () => {
        const b = make('')
        apply(b, message({ seq: 1, full: true, regions: { R: portal('x', raw('<input id="f" data-client-render="focus">')).html } }))
        expect(b.doc.activeElement).toBe(b.doc.getElementById('f'))
    })

    it('처음 불러온 문서의 옮겨 그리기도 main.js 가 옮긴다', async () => {
        const b = make(withPortal('x', '<i>내용</i>'))
        b.win.eval(await readFile('client/main.js', 'utf8'))
        expect(b.doc.querySelector('[data-portal="x"]')!.parentElement).toBe(b.doc.body)
        expect(b.doc.getElementById('app')!.querySelector('[data-portal]')).toBeNull()
    })
})
