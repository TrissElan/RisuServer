import { describe, expect, it, vi } from 'vitest'
import { createApiTestEnv } from '../api.testkit'
import { SafeClassArray } from './safeClassArray'
import { tagWhitelist } from './tagWhitelist'

async function rootDoc(env = createApiTestEnv()) {
    const doc = await env.api.getRootDocument() as any
    return { env, doc }
}

describe('tagWhitelist (원본 pluginSafeClass.ts:103-270)', () => {
    it('원본과 같은 항목 수와 중복을 가진다', () => {
        expect(tagWhitelist).toHaveLength(166)
        expect(tagWhitelist.filter((t) => t === 'a')).toHaveLength(2)
        expect(tagWhitelist).toContain('svg')
        expect(tagWhitelist).not.toContain('script')
        expect(tagWhitelist).not.toContain('iframe')
    })
})

describe('SafeClassArray', () => {
    it('at, length, push', () => {
        const a = new SafeClassArray<number>([1, 2])
        a.push(3)
        expect(a.length()).toBe(3)
        expect(a.at(-1)).toBe(3)
        expect(a.at(0)).toBe(1)
        expect(a.__classType).toBe('REMOTE_REQUIRED')
    })
})

describe('SafeDocument', () => {
    it('createElement: 허용 목록의 태그만 만들고 그 밖은 div 로 바꾼다', async () => {
        const { env, doc } = await rootDoc()
        await doc.createElement('SPAN')
        await doc.createElement('script')
        await doc.createElement('iframe')
        expect(env.ui.callsOf('createElement').map((c) => c.args[0])).toEqual(['SPAN', 'div', 'div'])
        expect(env.logs.filter((l) => l.level === 'warn' && String(l.args[0]).startsWith('Creation of <script> elements is restricted.'))).toHaveLength(1)
    })
    it('createElement: a 는 만들되 경고한다', async () => {
        const { env, doc } = await rootDoc()
        await doc.createElement('a')
        expect(env.ui.callsOf('createElement').map((c) => c.args[0])).toEqual(['a'])
        expect(env.logs.some((l) => l.level === 'warn' && String(l.args[0]).startsWith('<a> can be created but href attribute cannot be set directly'))).toBe(true)
    })
    it('createAnchorElement: http, https 만 href 가 되고 나머지는 #', async () => {
        const { env, doc } = await rootDoc()
        const hrefs: (string | null)[] = []
        for (const href of ['https://ok.test/a b', 'http://ok.test', 'javascript:alert(1)', 'not a url', 'ftp://x.test']) {
            await doc.createAnchorElement(href)
            const ref = env.ui.callsOf('createElement').at(-1)
            void ref
        }
        for (const n of env.ui.nodes.values()) {
            if (n.tag === 'a') hrefs.push(n.attrs.get('href') ?? null)
        }
        expect(hrefs).toEqual(['https://ok.test/a%20b', 'http://ok.test/', '#', '#', '#'])
    })
    it('문서에 붙인 이벤트는 document 에 붙는다', async () => {
        const { env, doc } = await rootDoc()
        await doc.addEventListener('click', () => {})
        expect(env.ui.listeners[0].target).toEqual({ kind: 'document' })
    })
    it('freezed 속성이 있는 문서 요소는 열 수 없다', async () => {
        const env = createApiTestEnv()
        env.ui.root.attrs.set('freezed', '1')
        await expect(env.api.getRootDocument()).rejects.toThrow('This element cannot be accessed by SafeELement')
    })
})

describe('SafeElement', () => {
    async function withChild() {
        const { env, doc } = await rootDoc()
        const el = await doc.createElement('div')
        await doc.appendChild(el)
        return { env, doc, el }
    }

    it('freezed 속성이 있는 요소를 돌려받으면 오류', async () => {
        const { env, doc } = await rootDoc()
        const child = env.ui.make('div', env.ui.root)
        child.attrs.set('freezed', 'yes')
        await expect(doc.querySelector('div')).rejects.toThrow('This element cannot be accessed by SafeELement')
        await expect(doc.getChildren()).rejects.toThrow('This element cannot be accessed by SafeELement')
    })

    it('setAttribute, getAttribute 는 x- 로 시작하는 이름만', async () => {
        const { env, el } = await withChild()
        await el.setAttribute('x-a', '1')
        expect(await el.getAttribute('x-a')).toBe('1')
        await expect(el.setAttribute('onclick', 'x')).rejects.toThrow("Can only set attributes starting with 'x-' for security reasons. for other attributes, use dedicated methods.")
        await expect(el.getAttribute('id')).rejects.toThrow("Can only get attributes starting with 'x-' for security reasons. for other attributes, use dedicated methods.")
        expect(env.ui.callsOf('setAttribute').filter((c) => c.args[1] === 'onclick')).toHaveLength(0)
    })

    it('setInnerHTML, setOuterHTML 는 걸러진 값만 화면으로 보낸다', async () => {
        const { env, el } = await withChild()
        await el.setInnerHTML('<i onclick="x()">a</i><script>alert(1)</script>')
        await el.setOuterHTML('<img src=x onerror=alert(1)>')
        expect(env.ui.callsOf('setInnerHTML')[0].args[1]).toBe('<i>a</i>')
        expect(env.ui.callsOf('setOuterHTML')[0].args[1]).toBe('<img src="x">')
    })

    it('style, class, 글, 크기, 이름 읽기와 쓰기는 포트로 간다', async () => {
        const { el } = await withChild()
        await el.setStyle('color', 'red')
        expect(await el.getStyle('color')).toBe('red')
        await el.setStyleAttribute('a:b')
        expect(await el.getStyleAttribute()).toBe('a:b')
        await el.addClass('x')
        await el.addClass('y')
        await el.removeClass('x')
        expect(await el.getClassName()).toBe('y')
        expect(await el.hasClass('y')).toBe(true)
        await el.setClassName('p q')
        expect(await el.hasClass('q')).toBe(true)
        await el.setTextContent('hello')
        expect(await el.textContent()).toBe('hello')
        await el.setInnerText('hey')
        expect(await el.innerText()).toBe('hey')
        expect(await el.clientHeight()).toBe(10)
        expect(await el.clientWidth()).toBe(20)
        expect(await el.clientTop()).toBe(1)
        expect(await el.clientLeft()).toBe(2)
        expect(await el.nodeName()).toBe('DIV')
        expect(await el.nodeType()).toBe(1)
        expect((await el.getBoundingClientRect()).width).toBe(1)
        expect(await el.getClientRects()).toHaveLength(1)
        await el.focus()
        await el.scrollIntoView(true)
    })

    it('getStyleAttribute: style 속성이 없으면 빈 글', async () => {
        const { el } = await withChild()
        expect(await el.getStyleAttribute()).toBe('')
    })

    it('자식 다루기: appendChild, prepend, removeChild, replaceChild, replaceWith, cloneNode, remove', async () => {
        const { env, doc, el } = await withChild()
        const a = await doc.createElement('span')
        const b = await doc.createElement('span')
        const c = await doc.createElement('p')
        await el.appendChild(a)
        await el.prepend(b)
        expect((await el.getChildren()).length()).toBe(2)
        await el.replaceChild(c, a)
        expect((await el.getChildren()).length()).toBe(2)
        await el.removeChild(b)
        expect((await el.getChildren()).length()).toBe(1)
        const copy = await c.cloneNode(true)
        expect(await copy.nodeName()).toBe('P')
        await c.replaceWith(copy)
        expect(env.ui.node(env.ui.callsOf('replaceWith')[0].args[1] as string).parent).not.toBeNull()
        await copy.remove()
        expect((await el.getChildren()).length()).toBe(0)
        expect(await (await doc.createElement('b')).getParent()).toBeNull()
        expect(await copy.getParent()).toBeNull()
    })

    it('getParent: 부모가 있으면 감싸개를 돌려준다', async () => {
        const { doc, el } = await withChild()
        expect(await (await el.getParent()).nodeName()).toBe('HTML')
        void doc
    })

    it('querySelector, querySelectorAll, getElementById, getElementsByClassName, matches', async () => {
        const { doc, el } = await withChild()
        await el.setClassName('k')
        await el.setAttribute('x-z', '1')
        const inner = await doc.createElement('b')
        await el.appendChild(inner)
        expect(await doc.querySelector('.k')).not.toBeNull()
        expect(await doc.querySelector('.none')).toBeNull()
        expect((await doc.querySelectorAll('b')).length()).toBe(1)
        expect((await doc.getElementsByClassName('k')).length()).toBe(1)
        expect(await doc.getElementById('nope')).toBeNull()
        expect(await el.matches('.k')).toBe(true)
        expect(await el.matches('.q')).toBe(false)
        expect(await doc.getInnerHTML()).toBe('')
        expect(await el.getOuterHTML()).toBe('<div></div>')
    })
})

describe('이벤트', () => {
    async function withEl() {
        const { env, doc } = await rootDoc()
        const el = await doc.createElement('div')
        await doc.appendChild(el)
        return { env, doc, el }
    }

    it('허용하지 않은 종류는 던진다', async () => {
        const { el } = await withEl()
        await expect(el.addEventListener('submit', () => {})).rejects.toThrow("Event listener of type 'submit' is not allowed for security reasons.")
        await expect(el.addEventListener('input', () => {})).rejects.toThrow("Event listener of type 'input' is not allowed for security reasons.")
    })

    it('마우스 이벤트는 정해진 값만 걸러서 부른다', async () => {
        const { env, el } = await withEl()
        const got: any[] = []
        const id = await el.addEventListener('click', (e: any) => got.push(e), true)
        expect(id).toMatch(/^id-/)
        expect(env.ui.listeners[0].options).toEqual({ capture: true })
        env.ui.fire('click', { kind: 'mouse', type: 'click', clientX: 1, clientY: 2, button: 0, buttons: 1, altKey: false, ctrlKey: true, shiftKey: false, metaKey: false })
        await Promise.resolve()
        expect(got).toEqual([{ type: 'click', clientX: 1, clientY: 2, button: 0, buttons: 1, altKey: false, ctrlKey: true, shiftKey: false, metaKey: false }])
    })

    it('그 밖의 이벤트(스크롤)는 type 만 부른다', async () => {
        const { env, el } = await withEl()
        const got: any[] = []
        await el.addEventListener('scroll', (e: any) => got.push(e))
        env.ui.fire('scroll', { kind: 'other', type: 'scroll', clientX: 99 })
        expect(got).toEqual([{ type: 'scroll' }])
    })

    it('키보드 이벤트는 무작위로 0~99ms 늦춰 부른다', async () => {
        vi.useFakeTimers()
        try {
            const { env, el } = await withEl()
            env.state.random = 0.5
            const got: any[] = []
            await el.addEventListener('keydown', (e: any) => got.push(e))
            env.ui.fire('keydown', { kind: 'keyboard', type: 'keydown', key: 'a', code: 'KeyA', repeat: false, altKey: false, ctrlKey: false, shiftKey: true, metaKey: false })
            expect(got).toEqual([])
            // 원본: (getRandomValues[0] / 100) % 100 = (0.5 * 2^32 / 100) % 100
            const delay = (Math.floor(0.5 * 4294967296) / 100) % 100
            await vi.advanceTimersByTimeAsync(delay - 1)
            expect(got).toEqual([])
            await vi.advanceTimersByTimeAsync(2)
            expect(got).toEqual([{ type: 'keydown', key: 'a', code: 'KeyA', repeat: false, altKey: false, ctrlKey: false, shiftKey: true, metaKey: false }])
        } finally {
            vi.useRealTimers()
        }
    })

    it('removeEventListener: 받은 id 로 등록을 뺀다. 모르는 id 는 무시', async () => {
        const { env, el } = await withEl()
        const id = await el.addEventListener('mousedown', () => {})
        expect(env.runtime.eventListeners).toHaveLength(1)
        await el.removeEventListener('click', 'unknown')
        expect(env.ui.listeners).toHaveLength(1)
        await el.removeEventListener('mousedown', id)
        expect(env.ui.listeners).toHaveLength(0)
        expect(env.runtime.eventListeners).toHaveLength(0)
    })

    it('플러그인 콜백이 던진 오류는 기록하고 서버를 죽이지 않는다', async () => {
        const { env, el } = await withEl()
        await el.addEventListener('click', async () => { throw new Error('boom') })
        await el.addEventListener('click', () => { throw new Error('sync boom') })
        env.ui.fire('click', { kind: 'mouse', type: 'click' })
        await new Promise((r) => setTimeout(r, 0))
        expect(env.logs.filter((l) => l.level === 'error')).toHaveLength(2)
    })

    it('브라우저가 없으면 오류를 그대로 전달한다', async () => {
        const { env, el } = await withEl()
        env.ui.offline = true
        await expect(el.addEventListener('click', () => {})).rejects.toThrow('No browser connected')
        expect(env.runtime.eventListeners).toHaveLength(0)
    })
})

describe('createMutationObserver', () => {
    it('observe: 표시 속성을 달아 문서에서 찾고 관찰한 뒤 속성을 비운다', async () => {
        const { env, doc } = await rootDoc()
        const el = await doc.createElement('div')
        await doc.appendChild(el)
        const observer = env.api.createMutationObserver(() => {}) as any
        await observer.observe(el, { childList: true })
        expect(env.ui.observers.size).toBe(1)
        const [, watched] = [...env.ui.observers.entries()][0]
        expect(watched.options).toEqual({ childList: true })
        const attrs = env.ui.node(watched.ref).attrs
        expect(attrs.get('x-identifier')).toBe('')
    })
    it('observe: 요소가 문서에 없으면 관찰하지 않고 표시 속성이 남는다', async () => {
        const { env, doc } = await rootDoc()
        const el = await doc.createElement('div')
        const observer = env.api.createMutationObserver(() => {}) as any
        await observer.observe(el, { childList: true })
        expect(env.ui.observers.size).toBe(0)
        const ref = env.ui.callsOf('setAttribute').find((c) => c.args[1] === 'x-identifier')!.args[0] as string
        expect(env.ui.node(ref).attrs.get('x-identifier')).toMatch(/^id-/)
    })
    it('변화가 오면 감싸개 배열로 만들어 콜백을 부른다', async () => {
        const { env, doc } = await rootDoc()
        const el = await doc.createElement('div')
        await doc.appendChild(el)
        const child = env.ui.make('span')
        const got: any[] = []
        const observer = env.api.createMutationObserver((records: any) => got.push(records)) as any
        await observer.observe(el, { childList: true })
        const [, watched] = [...env.ui.observers.entries()][0]
        watched.onMutations([{ type: 'childList', target: watched.ref, addedNodes: [child.ref], removedNodes: [] }])
        await vi.waitFor(() => expect(got).toHaveLength(1))
        expect(got[0].length()).toBe(1)
        const record = got[0].at(0)
        expect(await record.getType()).toBe('childList')
        expect(record.getAddedNodes().length()).toBe(1)
        expect(record.getRemovedNodes().length()).toBe(0)
        expect(await record.getTarget().nodeName()).toBe('DIV')
        expect(record.__classType).toBe('REMOTE_REQUIRED')
    })
    it('disconnect 와 내릴 때의 정리', async () => {
        const { env, doc } = await rootDoc()
        const el = await doc.createElement('div')
        await doc.appendChild(el)
        const observer = env.api.createMutationObserver(() => {}) as any
        await observer.observe(el, { attributes: true })
        await observer.disconnect()
        expect(env.ui.observers.size).toBe(0)
        const second = env.api.createMutationObserver(() => {}) as any
        await second.observe(el, { attributes: true })
        await env.unloadAll()
        await vi.waitFor(() => expect(env.ui.observers.size).toBe(0))
    })
    it('내릴 때 브라우저가 없어도 내리는 흐름을 막지 않는다', async () => {
        const { env } = await rootDoc()
        env.api.createMutationObserver(() => {})
        env.ui.offline = true
        await env.unloadAll()
        await vi.waitFor(() => expect(env.logs.some((l) => l.level === 'warn' && String(l.args[0]).includes('failed to disconnect mutation observer'))).toBe(true))
    })
})
