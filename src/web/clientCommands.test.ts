// 서버가 시키는 일(client/commands.js)의 처리: 클립보드, 전체 화면, 알림 권한, 뿌리 요소 쓰기, 요소 만지기. jsdom 에 올려 확인한다.
// 소리·내려받기·파일 고르기 명령은 client.test.ts 가 본다.
import { afterEach, describe, expect, it } from 'vitest'
import { createTestBrowser, sleep } from './clientBrowser.testkit'
import type { TestBrowser } from './clientBrowser.testkit'

const FILES = ['morph.js', 'elements.js', 'regions.js', 'commands.js', 'verbs.js', 'actions.js'] as const
const open: TestBrowser[] = []

afterEach(() => {
    for (const b of open.splice(0)) {
        b.close()
    }
})

function cmdBrowser(html?: string, beforeLoad?: (win: any) => void): TestBrowser {
    const b = createTestBrowser({ files: [...FILES], html, handler: () => ({ json: { ok: true } }), beforeLoad })
    open.push(b)
    return b
}

const run = (b: TestBrowser, cmd: unknown) => b.win.RisuClient.commands.run(cmd)
const replies = (b: TestBrowser) => b.requests.filter((r) => r.url === '/_/reply').map((r) => r.body as { id: string, ok: boolean, result?: unknown, error?: string })

describe('copyText', () => {
    it('글만 있으면 writeText, html 이 있으면 text/plain 과 text/html 을 함께 쓴다(원본 Chat.svelte:836-841)', async () => {
        const written: unknown[] = []
        const b = cmdBrowser(undefined, (win) => {
            Object.defineProperty(win.navigator, 'clipboard', {
                configurable: true,
                value: {
                    writeText: async (t: string) => { written.push(['text', t]) },
                    write: async (items: Array<{ types: string[], data: Record<string, Blob> }>) => { written.push(['items', items[0].types]) },
                },
            })
            win.ClipboardItem = class { types: string[]; data: Record<string, Blob>; constructor(data: Record<string, Blob>) { this.data = data; this.types = Object.keys(data) } }
        })
        await run(b, { id: 'c1', type: 'copyText', text: 'hello' })
        await run(b, { id: 'c2', type: 'copyText', text: 'hello', html: '<b>hello</b>' })
        expect(written).toEqual([['text', 'hello'], ['items', ['text/plain', 'text/html']]])
        expect(replies(b)).toEqual([{ id: 'c1', ok: true, result: null }, { id: 'c2', ok: true, result: null }])
    })

    it('거절당하면 오류로 답한다. legacyFallback 이면 숨은 textarea 를 골라 execCommand("copy") 로 다시 한다(원본 AlertComp.svelte:95-105)', async () => {
        const b = cmdBrowser(undefined, (win) => {
            Object.defineProperty(win.navigator, 'clipboard', { configurable: true, value: { writeText: async () => { throw new Error('NotAllowedError') } } })
        })
        await run(b, { id: 'c1', type: 'copyText', text: 'x' })
        expect(replies(b)[0]).toMatchObject({ id: 'c1', ok: false, error: 'NotAllowedError' })

        const commands: string[] = []
        ;(b.doc as any).execCommand = (name: string) => { commands.push(name); return true }
        await run(b, { id: 'c2', type: 'copyText', text: 'y', legacyFallback: true })
        expect(commands).toEqual(['copy'])
        expect(replies(b)[1]).toEqual({ id: 'c2', ok: true, result: null })
        expect(b.doc.querySelector('textarea')).toBeNull()
    })

    it('클립보드가 없는 브라우저는 오류로 답한다', async () => {
        const b = cmdBrowser(undefined, (win) => {
            Object.defineProperty(win.navigator, 'clipboard', { configurable: true, value: undefined })
        })
        await run(b, { id: 'c1', type: 'copyText', text: 'x' })
        expect(replies(b)[0]).toMatchObject({ ok: false })
    })
})

describe('fullscreen', () => {
    function fullscreenBrowser(initial: boolean) {
        const calls: string[] = []
        const b = cmdBrowser(undefined, (win) => {
            let element: unknown = initial ? win.document.documentElement : null
            Object.defineProperty(win.document, 'fullscreenElement', { configurable: true, get: () => element })
            win.document.exitFullscreen = async () => { calls.push('exit'); element = null }
            win.document.documentElement.requestFullscreen = async (options: unknown) => { calls.push('enter ' + JSON.stringify(options)); element = win.document.documentElement }
        })
        return { b, calls }
    }

    it('toggle 은 켜져 있으면 끄고 꺼져 있으면 navigationUI hide 로 켠다(원본 globalApi.svelte.ts:2190)', async () => {
        const off = fullscreenBrowser(false)
        await run(off.b, { type: 'fullscreen', mode: 'toggle' })
        expect(off.calls).toEqual(['enter {"navigationUI":"hide"}'])
        await run(off.b, { type: 'fullscreen', mode: 'toggle' })
        expect(off.calls[1]).toBe('exit')
    })

    it('enter 는 꺼져 있을 때만, exit 는 켜져 있을 때만 한다(원본 util.ts:221-230)', async () => {
        const on = fullscreenBrowser(true)
        await run(on.b, { type: 'fullscreen', mode: 'enter' })
        expect(on.calls).toEqual([])
        await run(on.b, { type: 'fullscreen', mode: 'exit' })
        expect(on.calls).toEqual(['exit'])
        await run(on.b, { type: 'fullscreen', mode: 'exit' })
        expect(on.calls).toEqual(['exit'])
    })

    it('거절당해도 오류를 올리지 않는다(답이 없는 명령)', async () => {
        const b = cmdBrowser(undefined, (win) => {
            Object.defineProperty(win.document, 'fullscreenElement', { configurable: true, get: () => null })
            win.document.documentElement.requestFullscreen = () => Promise.reject(new Error('blocked'))
            win.console.warn = () => { /* 조용히 */ }
        })
        await expect(run(b, { type: 'fullscreen', mode: 'enter' })).resolves.toBeUndefined()
        await sleep(5)
        expect(replies(b)).toEqual([])
    })
})

describe('notificationPermission', () => {
    it('request 거짓이면 permissions.query 의 state, 실패하면 denied(원본 NotificationToggle.svelte:15-20)', async () => {
        const b = cmdBrowser(undefined, (win) => {
            Object.defineProperty(win.navigator, 'permissions', { configurable: true, value: { query: async (d: { name: string }) => ({ state: d.name === 'notifications' ? 'prompt' : 'granted' }) } })
        })
        await run(b, { id: 'p1', type: 'notificationPermission', request: false })
        expect(replies(b)[0]).toEqual({ id: 'p1', ok: true, result: 'prompt' })

        const broken = cmdBrowser(undefined, (win) => {
            Object.defineProperty(win.navigator, 'permissions', { configurable: true, value: { query: async () => { throw new Error('x') } } })
        })
        await run(broken, { id: 'p2', type: 'notificationPermission', request: false })
        expect(replies(broken)[0]).toEqual({ id: 'p2', ok: true, result: 'denied' })

        const none = cmdBrowser(undefined, (win) => {
            Object.defineProperty(win.navigator, 'permissions', { configurable: true, value: undefined })
        })
        await run(none, { id: 'p3', type: 'notificationPermission', request: false })
        expect(replies(none)[0].result).toBe('denied')
    })

    it('request 참이면 Notification.requestPermission() 의 결과를 서버에 돌려준다. 없으면 오류로 답한다', async () => {
        const b = cmdBrowser(undefined, (win) => {
            win.Notification = { requestPermission: async () => 'granted' }
        })
        await run(b, { id: 'p1', type: 'notificationPermission', request: true })
        expect(replies(b)[0]).toEqual({ id: 'p1', ok: true, result: 'granted' })

        const none = cmdBrowser()
        await run(none, { id: 'p2', type: 'notificationPermission', request: true })
        expect(replies(none)[0]).toMatchObject({ id: 'p2', ok: false })
    })
})

describe('rootElement', () => {
    it('html 에 CSS 변수를 쓰고 null 은 지운다. class 와 속성도 고친다', async () => {
        const b = cmdBrowser()
        const root = b.doc.documentElement
        await run(b, { type: 'rootElement', update: { target: 'html', style: { '--risu-height-full': '100vh', 'font-size': '14px' }, addClasses: ['a', 'b'], attributes: { 'data-x': '1' } } })
        expect(root.style.getPropertyValue('--risu-height-full')).toBe('100vh')
        expect(root.style.getPropertyValue('font-size')).toBe('14px')
        expect(Array.from(root.classList)).toEqual(['a', 'b'])
        expect(root.getAttribute('data-x')).toBe('1')

        await run(b, { type: 'rootElement', update: { target: 'html', style: { '--risu-height-full': null }, removeClasses: ['a'], attributes: { 'data-x': null } } })
        expect(root.style.getPropertyValue('--risu-height-full')).toBe('')
        expect(Array.from(root.classList)).toEqual(['b'])
        expect(root.hasAttribute('data-x')).toBe(false)
        expect(replies(b)).toEqual([])
    })

    it('body 를 대상으로 하면 body 에 쓴다. 같은 변수를 두 번 쓰면 마지막 값이 남는다', async () => {
        const b = cmdBrowser()
        await run(b, { type: 'rootElement', update: { target: 'body', style: { '--x': '1' } } })
        await run(b, { type: 'rootElement', update: { target: 'body', style: { '--x': '2' } } })
        expect(b.doc.body.style.getPropertyValue('--x')).toBe('2')
        expect(b.doc.documentElement.style.getPropertyValue('--x')).toBe('')
    })

    it('서버가 문서에 담아 보낸 값이 있는 첫 문서에서 명령이 같은 값을 다시 써도 그대로이다', async () => {
        const b = cmdBrowser()
        b.doc.documentElement.setAttribute('style', '--x: 1')
        b.doc.documentElement.className = 'dark'
        await run(b, { type: 'rootElement', update: { target: 'html', style: { '--x': '1' }, addClasses: ['dark'] } })
        expect(b.doc.documentElement.style.getPropertyValue('--x')).toBe('1')
        expect(b.doc.documentElement.className).toBe('dark')
    })
})

describe('elementOps', () => {
    it('id 와 선택자로 찾아 초점, 스크롤, class 를 한다. 모두 했으면 true', async () => {
        const b = cmdBrowser('<div id="app"><input id="a"><div class="box" id="s"></div></div>')
        const scrolled: unknown[] = []
        const a = b.doc.getElementById('a') as HTMLInputElement
        const s = b.doc.getElementById('s') as HTMLElement
        s.scrollIntoView = ((options: unknown) => { scrolled.push(['into', options]) }) as never
        s.scrollTo = ((options: unknown) => { scrolled.push(['to', options]) }) as never
        await run(b, {
            id: 'e1',
            type: 'elementOps',
            ops: [
                { target: { id: 'a' }, op: 'focus' },
                { target: { selector: '.box' }, op: 'scrollIntoView', behavior: 'smooth', block: 'center' },
                { target: { id: 's' }, op: 'scrollTo', top: 10 },
                { target: { id: 's' }, op: 'addClass', classes: ['hl', 'x'] },
                { target: { id: 's' }, op: 'removeClass', classes: ['x'] },
                { target: { id: 'a' }, op: 'blur' },
            ],
        })
        expect(b.doc.activeElement).not.toBe(a)
        expect(scrolled).toEqual([['into', { behavior: 'smooth', block: 'center' }], ['to', { top: 10 }]])
        expect(s.className).toBe('box hl')
        expect(replies(b)).toEqual([{ id: 'e1', ok: true, result: true }])
    })

    it('초점이 가는 것을 확인한다', async () => {
        const b = cmdBrowser('<div id="app"><input id="a"></div>')
        await run(b, { id: 'e1', type: 'elementOps', ops: [{ target: { id: 'a' }, op: 'focus', preventScroll: true }] })
        expect(b.doc.activeElement).toBe(b.doc.getElementById('a'))
    })

    it('대상이 없으면 그 일만 건너뛰고 false 로 답한다', async () => {
        const b = cmdBrowser('<div id="app"><input id="a"></div>')
        await run(b, { id: 'e1', type: 'elementOps', ops: [{ target: { id: 'none' }, op: 'focus' }, { target: { id: 'a' }, op: 'focus' }] })
        expect(b.doc.activeElement).toBe(b.doc.getElementById('a'))
        expect(replies(b)).toEqual([{ id: 'e1', ok: true, result: false }])
    })

    it('waitMs 동안 100 밀리초마다 다시 찾아, 나중에 나타난 대상에도 한다(원본 DefaultChatScreen.svelte:86-91)', async () => {
        const b = cmdBrowser('<div id="app"></div>')
        const running = run(b, { id: 'e1', type: 'elementOps', ops: [{ target: { id: 'late' }, op: 'focus' }], waitMs: 1000 })
        await sleep(30)
        b.doc.getElementById('app')!.innerHTML = '<input id="late">'
        await running
        expect(b.doc.activeElement).toBe(b.doc.getElementById('late'))
        expect(replies(b)).toEqual([{ id: 'e1', ok: true, result: true }])
    })

    it('끝내 나타나지 않으면 waitMs 뒤에 false 로 답한다', async () => {
        const b = cmdBrowser('<div id="app"></div>')
        await run(b, { id: 'e1', type: 'elementOps', ops: [{ target: { id: 'never' }, op: 'focus' }], waitMs: 200 })
        expect(replies(b)).toEqual([{ id: 'e1', ok: true, result: false }])
    })

    it('모르는 일은 오류로 답한다', async () => {
        const b = cmdBrowser('<div id="app"><input id="a"></div>')
        await run(b, { id: 'e1', type: 'elementOps', ops: [{ target: { id: 'a' }, op: 'explode' }] })
        expect(replies(b)[0]).toMatchObject({ id: 'e1', ok: false })
    })
})
