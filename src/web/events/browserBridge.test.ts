// 서버가 브라우저에 보내는 명령의 서버 쪽 모양: 어떤 명령이 나가고, 답이 어떻게 처리되며, 연결이 없을 때 어떻게 끝나는지.
// 클라이언트 쪽 처리는 src/web/clientCommands.test.ts 가 본다.
import { describe, expect, it } from 'vitest'
import type { BrowserCommand } from '../protocol'
import type { EventHub } from './eventHub'
import { createCommandCenter } from './browserBridge'
import { createRootStore } from './rootState'

function setup(connected = 1) {
    const sent: Array<{ sessionId: string, event: string, data: BrowserCommand }> = []
    let count = connected
    const hub = {
        send: (sessionId: string, event: string, data: unknown) => { sent.push({ sessionId, event, data: data as BrowserCommand }); return count },
        sendTo: (stream: { sessionId: string }, event: string, data: unknown) => { sent.push({ sessionId: stream.sessionId, event, data: data as BrowserCommand }) },
        count: () => count,
    } as unknown as EventHub
    let n = 0
    const uploads = {
        take: (_session: string, ids: string[]) => ids.map((id) => ({ name: id, type: 't', size: 1, bytes: new Uint8Array([1]) })),
    }
    const center = createCommandCenter({
        hub,
        ids: { uuid: () => `id${++n}` },
        downloads: { create: () => '/_/dl/x' } as never,
        uploads: uploads as never,
        root: createRootStore(),
    })
    return { center, sent, bridge: center.bridgeFor('s'), setCount: (c: number) => { count = c } }
}

describe('클립보드 쓰기(copyText)', () => {
    it('글·html·옛 방식 허용을 명령에 싣고, 브라우저의 답이 오면 끝난다', async () => {
        const { center, sent, bridge } = setup()
        const done = bridge.copyText('a', { html: '<b>a</b>', legacyFallback: true })
        expect(sent).toEqual([{ sessionId: 's', event: 'command', data: { id: 'id1', type: 'copyText', text: 'a', html: '<b>a</b>', legacyFallback: true } }])
        expect(center.reply('s', { id: 'id1', ok: true, result: null })).toBe(true)
        await expect(done).resolves.toBeUndefined()
    })

    it('브라우저가 거절하면 오류로 끝난다. 연결이 없으면 바로 오류로 끝난다', async () => {
        const { center, bridge, setCount } = setup()
        const done = bridge.copyText('a')
        center.reply('s', { id: 'id1', ok: false, error: 'denied' })
        await expect(done).rejects.toThrow('denied')
        setCount(0)
        await expect(bridge.copyText('a')).rejects.toThrow('연결된 브라우저가 없다')
    })
})

describe('전체 화면', () => {
    it('toggle, enter, exit 명령을 보내고 답을 기다리지 않는다. 연결이 없으면 버린다', () => {
        const { sent, bridge, setCount } = setup()
        bridge.toggleFullscreen()
        bridge.setFullscreen(true)
        bridge.setFullscreen(false)
        expect(sent.map((s) => s.data)).toEqual([
            { type: 'fullscreen', mode: 'toggle' },
            { type: 'fullscreen', mode: 'enter' },
            { type: 'fullscreen', mode: 'exit' },
        ])
        setCount(0)
        expect(() => { bridge.toggleFullscreen(); bridge.setFullscreen(true) }).not.toThrow()
        expect(sent.length).toBe(3)
    })
})

describe('알림 권한', () => {
    it('읽기는 request 거짓, 묻기는 request 참으로 보내고 결과를 그대로 돌려준다. 이상한 값은 denied', async () => {
        const { center, sent, bridge } = setup()
        const query = bridge.getNotificationPermission()
        expect(sent[0].data).toEqual({ id: 'id1', type: 'notificationPermission', request: false })
        center.reply('s', { id: 'id1', ok: true, result: 'prompt' })
        await expect(query).resolves.toBe('prompt')

        const request = bridge.requestNotificationPermission()
        expect(sent[1].data).toEqual({ id: 'id2', type: 'notificationPermission', request: true })
        center.reply('s', { id: 'id2', ok: true, result: 'default' })
        await expect(request).resolves.toBe('default')

        const odd = bridge.requestNotificationPermission()
        center.reply('s', { id: 'id3', ok: true, result: 42 })
        await expect(odd).resolves.toBe('denied')
    })

    it('권한 묻기가 오류로 답해 오면 오류로 끝난다(원본: Notification.requestPermission 의 예외)', async () => {
        const { center, bridge } = setup()
        const request = bridge.requestNotificationPermission()
        center.reply('s', { id: 'id1', ok: false, error: 'Notification is not defined' })
        await expect(request).rejects.toThrow('Notification is not defined')
    })
})

describe('뿌리 요소(rootElement)', () => {
    it('검사를 통과한 값만 명령으로 보내고, 연결이 없어도 서버가 값을 들고 있다가 열릴 때 같은 내용을 보낸다', () => {
        const { center, sent, bridge, setCount } = setup()
        bridge.updateRootElement({ target: 'html', style: { '--risu-height-full': '100vh', 'bad name': 'x', color: 'red; x: y' }, addClasses: ['dark'] })
        expect(sent[0].data).toEqual({ type: 'rootElement', update: { target: 'html', style: { '--risu-height-full': '100vh' }, addClasses: ['dark'] } })

        setCount(0)
        bridge.updateRootElement({ target: 'body', style: { '--x': '1' } })
        expect(sent.length).toBe(1)

        center.replayRoot('s', { sessionId: 's', res: null as never })
        const replayed = sent.slice(1).map((s) => s.data)
        expect(replayed).toEqual([
            { type: 'rootElement', update: { target: 'html', style: { '--risu-height-full': '100vh' }, addClasses: ['dark'], attributes: {} } },
            { type: 'rootElement', update: { target: 'body', style: { '--x': '1' }, addClasses: [], attributes: {} } },
        ])
    })

    it('같은 변수를 여러 번 보내면 마지막 값이 남고, null 은 지운다', () => {
        const { center, sent, bridge } = setup()
        bridge.updateRootElement({ target: 'html', style: { '--a': '1' } })
        bridge.updateRootElement({ target: 'html', style: { '--a': '2', '--b': '3' } })
        bridge.updateRootElement({ target: 'html', style: { '--b': null } })
        sent.length = 0
        center.replayRoot('s', { sessionId: 's', res: null as never })
        expect(sent[0].data).toMatchObject({ update: { style: { '--a': '2' } } })
        expect((sent[0].data as { update: { style: Record<string, string> } }).update.style).not.toHaveProperty('--b')
    })
})

describe('요소 만지기(elementOps)', () => {
    it('연결이 없으면 보내지 않고 false 로 끝난다', async () => {
        const { sent, bridge } = setup(0)
        await expect(bridge.elementOps([{ target: { id: 'a' }, op: 'focus' }])).resolves.toBe(false)
        expect(sent).toEqual([])
    })

    it('waitMs 는 0~5000 으로 맞추고, 브라우저가 true 로 답한 때만 true 이다', async () => {
        const { center, sent, bridge } = setup()
        const ops = [{ target: { id: 'a' }, op: 'focus' as const }]
        const first = bridge.elementOps(ops, { waitMs: 99999 })
        expect(sent[0].data).toEqual({ id: 'id1', type: 'elementOps', ops, waitMs: 5000 })
        center.reply('s', { id: 'id1', ok: true, result: true })
        await expect(first).resolves.toBe(true)

        const second = bridge.elementOps(ops, { waitMs: -5 })
        expect((sent[1].data as { waitMs: number }).waitMs).toBe(0)
        center.reply('s', { id: 'id2', ok: true, result: false })
        await expect(second).resolves.toBe(false)
    })
})

describe('파일 고르기(pickFile)', () => {
    it('여러 개 고르기와 허용 확장자(accept)를 보내고, 올린 파일을 돌려준다. 취소하면 빈 배열', async () => {
        const { center, sent, bridge } = setup()
        const picked = bridge.pickFiles({ accept: '.png,.json', multiple: true })
        expect(sent[0].data).toEqual({ id: 'id1', type: 'pickFile', accept: '.png,.json', multiple: true })
        center.reply('s', { id: 'id1', ok: true, result: { uploads: [{ uploadId: 'u1', name: 'a', type: 't', size: 1 }, { uploadId: 'u2', name: 'b', type: 't', size: 1 }] } })
        expect((await picked).map((f) => f.name)).toEqual(['u1', 'u2'])

        const cancelled = bridge.pickFiles()
        center.reply('s', { id: 'id2', ok: true, result: { uploads: [] } })
        await expect(cancelled).resolves.toEqual([])
    })
})

describe('답을 기다리는 중 연결이 끊기면', () => {
    it('남은 연결이 없을 때만 오류로 끝난다', async () => {
        const { center, bridge } = setup()
        const pending = bridge.copyText('a')
        center.onDisconnect('s', 1)
        expect(center.reply('s', { id: 'id1', ok: true })).toBe(true)
        await pending

        const second = bridge.copyText('b')
        center.onDisconnect('s', 0)
        await expect(second).rejects.toThrow('브라우저 연결이 끊겼다')
    })
})
