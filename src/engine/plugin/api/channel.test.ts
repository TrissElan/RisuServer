import { describe, expect, it } from 'vitest'
import { createApiTestEnv, makePlugin } from './api.testkit'

function twoPlugins(senderAllows: string[] | undefined, receiverAllows: string[] | undefined) {
    const sender = makePlugin('S', { allowedIPC: senderAllows })
    const receiver = makePlugin('R', { allowedIPC: receiverAllows })
    const env = createApiTestEnv({ plugin: sender, db: { plugins: [sender, receiver] } })
    return env
}

describe('플러그인 채널', () => {
    it('받는 쪽이 등록한 채널로 보내면 보낸 이름과 채널이 함께 간다', () => {
        const env = twoPlugins(['R'], ['S'])
        const got: any[] = []
        // 받는 플러그인 R 이 같은 보관소에 등록한 것으로 본다(키: 플러그인 이름 + 채널 이름)
        env.deps.registry.pluginChannel.set('Rch', (...a: unknown[]) => { got.push(a) })
        env.api.postPluginChannelMessage('R', 'ch', { hello: 1 })
        expect(got).toEqual([[{ hello: 1 }, { sender: 'S', channel: 'ch' }]])
    })
    it('addPluginChannelListener: 자기 이름+채널로 등록하고 내릴 때 뺀다', async () => {
        const env = twoPlugins(['S'], ['S'])
        const cb = () => {}
        env.api.addPluginChannelListener('c1', cb)
        expect(env.deps.registry.pluginChannel.get('Sc1')).toBe(cb)
        await env.unloadAll()
        expect(env.deps.registry.pluginChannel.has('Sc1')).toBe(false)
    })
    it('받는 플러그인이 없으면 경고하고 보내지 않는다', () => {
        const env = twoPlugins(['R'], ['S'])
        env.api.postPluginChannelMessage('Nobody', 'ch', 1)
        expect(env.logs.map((l) => l.args[0])).toEqual([`[RisuAI Plugin: S] Attempted to send message to non-existent plugin 'Nobody' on channel 'ch'.`])
    })
    it('받는 쪽이 허용하지 않으면 경고한다', () => {
        const env = twoPlugins(['R'], undefined)
        let called = false
        env.deps.registry.pluginChannel.set('Rch', () => { called = true })
        env.api.postPluginChannelMessage('R', 'ch', 1)
        expect(called).toBe(false)
        expect(String(env.logs[0].args[0])).toBe(`[RisuAI Plugin: S] Attempted to send message to plugin 'R' but receiver plugin does not allow IPC communication from this plugin. declare //@allowed-ipc S in the reciver plugin script to allow IPC communication.`)
    })
    it('보내는 쪽이 허용하지 않으면 경고한다', () => {
        const env = twoPlugins([], ['S'])
        env.api.postPluginChannelMessage('R', 'ch', 1)
        expect(String(env.logs[0].args[0])).toBe(`[RisuAI Plugin: S] Attempted to send message to plugin 'R' but the sender plugin does not allow IPC communication to this plugin. declare //@allowed-ipc R in the sender plugin script to allow IPC communication.`)
    })
    it('받는 콜백이 없으면 조용히 끝난다', () => {
        const env = twoPlugins(['R'], ['S'])
        env.api.postPluginChannelMessage('R', 'none', 1)
        expect(env.logs).toEqual([])
    })
    it('받는 콜백이 거부해도 서버가 죽지 않게 기록한다', async () => {
        const env = twoPlugins(['R'], ['S'])
        env.deps.registry.pluginChannel.set('Rch', async () => { throw new Error('nope') })
        env.api.postPluginChannelMessage('R', 'ch', 1)
        await new Promise((r) => setTimeout(r, 0))
        expect(env.logs.some((l) => l.level === 'error')).toBe(true)
    })
})
