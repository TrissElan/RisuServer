// browserPorts: 파일 고르기의 거르기·accept 계산(원본 selectFileByDom)과, 연결된 브라우저가 없을 때 일마다 정한 끝맺음.
import { describe, expect, it } from 'vitest'
import type { BrowserLink } from './types'
import { acceptOf, createBrowserPorts, filterPickedFiles } from './browserPorts'

const file = (name: string) => ({ name, type: 't', size: 1, bytes: new Uint8Array([1]) })

describe('acceptOf (원본 util.ts:171-179)', () => {
    it('acceptAll 이면 *, 확장자가 있으면 .a,.b, 없으면 정하지 않는다', () => {
        expect(acceptOf({ extensions: ['png'], multiple: false, acceptAll: true })).toBe('*')
        expect(acceptOf({ extensions: ['png', 'json'], multiple: true, acceptAll: false })).toBe('.png,.json')
        expect(acceptOf({ extensions: [], multiple: false, acceptAll: false })).toBeUndefined()
    })
})

describe('filterPickedFiles (원본 util.ts:187-196)', () => {
    it('acceptAll 이 아니면 확장자(소문자 비교)로 거르고, acceptAll 이면 거르지 않는다', () => {
        const files = [file('a.PNG'), file('b.txt'), file('c'), file('d.tar.json')]
        expect(filterPickedFiles(files, { extensions: ['png', 'json'], multiple: true, acceptAll: false }).map((f) => f.name)).toEqual(['a.PNG', 'd.tar.json'])
        expect(filterPickedFiles(files, { extensions: ['png'], multiple: true, acceptAll: true })).toBe(files)
    })

    it('확장자 목록이 비어 있으면 모두 걸러진다(includes 는 거짓)', () => {
        expect(filterPickedFiles([file('a.png')], { extensions: [], multiple: false, acceptAll: false })).toEqual([])
    })
})

function ports(link: Partial<BrowserLink>) {
    const warnings: unknown[][] = []
    const full = { isConnected: () => false, ...link } as BrowserLink
    const created = createBrowserPorts({ browserOf: () => full, deps: { logger: { warn: (...args: unknown[]) => warnings.push(args), debug: () => {} } } } as never, { id: 's' } as never)
    return { created, warnings }
}

describe('연결된 브라우저가 없을 때', () => {
    const notConnected = () => { throw new Error('연결된 브라우저가 없다') }

    it('클립보드·알림 권한 묻기·파일 고르기는 오류로 끝난다', async () => {
        const { created } = ports({
            copyText: () => Promise.reject(new Error('연결된 브라우저가 없다')),
            requestNotificationPermission: () => Promise.reject(new Error('연결된 브라우저가 없다')),
            pickFiles: () => Promise.reject(new Error('연결된 브라우저가 없다')),
        })
        await expect(created.actions.copyText('x')).rejects.toThrow('연결된 브라우저가 없다')
        await expect(created.actions.requestNotificationPermission()).rejects.toThrow('연결된 브라우저가 없다')
        await expect(created.actions.pickFiles({ extensions: ['png'], multiple: false, acceptAll: false })).rejects.toThrow('연결된 브라우저가 없다')
    })

    it('알림 권한을 읽으면 denied, 전체 화면은 버리고, 요소 만지기는 false 이다', async () => {
        const { created } = ports({ toggleFullscreen: notConnected, setFullscreen: notConnected, getNotificationPermission: notConnected as never, elementOps: notConnected as never })
        await expect(created.actions.getNotificationPermission()).resolves.toBe('denied')
        expect(() => { created.actions.toggleFullscreen(); created.actions.setFullscreen(true) }).not.toThrow()
        await expect(created.actions.elementOps([{ target: { id: 'a' }, op: 'focus' }])).resolves.toBe(false)
    })

    it('연결돼 있으면 알림 권한 읽기 실패는 denied 로 끝난다(원본 NotificationToggle.svelte:17-19)', async () => {
        const { created } = ports({ isConnected: () => true, getNotificationPermission: () => Promise.reject(new Error('x')) })
        await expect(created.actions.getNotificationPermission()).resolves.toBe('denied')
    })

    it('뿌리 요소 쓰기는 연결이 없어도 링크로 넘긴다(서버가 값을 들고 있는다)', () => {
        const seen: unknown[] = []
        const { created } = ports({ updateRootElement: (update) => { seen.push(update) } })
        created.actions.updateRootElement({ target: 'html', style: { '--a': '1' } })
        expect(seen).toEqual([{ target: 'html', style: { '--a': '1' } }])
    })

    it('주소 열기는 던지지 않고 기록에 남긴다', () => {
        const { created, warnings } = ports({ openUrl: notConnected })
        expect(() => created.urlOpener.openURL('https://example.com')).not.toThrow()
        expect(warnings.length).toBe(1)
    })
})

describe('파일 고르기 연결', () => {
    it('accept 와 multiple 을 링크에 넘기고, 고른 파일을 확장자로 거른다', async () => {
        const seen: unknown[] = []
        const { created } = ports({ isConnected: () => true, pickFiles: async (options) => { seen.push(options); return [file('a.png'), file('b.exe')] } })
        const picked = await created.actions.pickFiles({ extensions: ['png', 'jpg'], multiple: true, acceptAll: false })
        expect(seen).toEqual([{ accept: '.png,.jpg', multiple: true }])
        expect(picked.map((f) => f.name)).toEqual(['a.png'])
    })
})
