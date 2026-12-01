import { describe, expect, it } from 'vitest'
import { createApiTestEnv, makePlugin } from './api.testkit'

describe('TTS 훅', () => {
    it('addTTSPreprocessor / addTTSPostprocessor: 등록하고 내릴 때 뺀다', async () => {
        const env = createApiTestEnv()
        const pre = () => ({})
        const post = () => ({})
        await env.api.addTTSPreprocessor(pre)
        await env.api.addTTSPostprocessor(post)
        expect(env.calls.map((c) => c.name)).toEqual(['registerTTSPreprocessor', 'registerTTSPostprocessor'])
        await env.unloadAll()
        expect(env.calls.slice(2)).toEqual([
            { name: 'unregisterTTSPreprocessor', args: [pre] },
            { name: 'unregisterTTSPostprocessor', args: [post] },
        ])
    })
})

describe('본문 가로채기', () => {
    it('registerBodyIntercepter: 허락을 받으면 id 로 등록한다', async () => {
        const env = createApiTestEnv()
        const cb = (b: any) => b
        const res = await env.api.registerBodyIntercepter(cb)
        expect(res).toEqual({ id: 'id-1' })
        expect(env.deps.stores.bodyIntercepterStore).toEqual([{ id: 'id-1', callback: cb }])
    })
    it('registerBodyIntercepter: 거절하면 null', async () => {
        const env = createApiTestEnv({ confirmAnswer: false })
        expect(await env.api.registerBodyIntercepter((b: any) => b)).toBeNull()
        expect(env.deps.stores.bodyIntercepterStore).toEqual([])
    })
    it('unregisterBodyIntercepter 와 내릴 때 정리', async () => {
        const env = createApiTestEnv()
        const a = await env.api.registerBodyIntercepter((b: any) => b)
        const b = await env.api.registerBodyIntercepter((b: any) => b)
        env.api.unregisterBodyIntercepter(a!.id)
        env.api.unregisterBodyIntercepter('missing')
        expect(env.deps.stores.bodyIntercepterStore.map((x) => x.id)).toEqual([b!.id])
        await env.unloadAll()
        expect(env.deps.stores.bodyIntercepterStore).toEqual([])
    })
})

describe('MCP', () => {
    it('registerMCP / unregisterMCP 는 등록기로 넘긴다', async () => {
        const env = createApiTestEnv()
        const identity = { identifier: 'plugin:x', name: 'n', version: '1', description: 'd' }
        const list = async () => []
        const call = async () => []
        await env.api.registerMCP(identity, list, call)
        await env.api.unregisterMCP('plugin:x')
        expect(env.calls).toEqual([
            { name: 'registerMCPModule', args: [identity, list, call] },
            { name: 'unregisterMCPModule', args: ['plugin:x'] },
        ])
    })
})

// 원본에는 없는 동작(AGENTS.md 플러그인 절): 플러그인 프로세스가 스스로 끝나면 exitCallbacks 로 등록을 걷는다.
const runExitCallbacks = async (env: ReturnType<typeof createApiTestEnv>) => {
    const callbacks = env.runtime.exitCallbacks.get(env.plugin.name) ?? []
    env.runtime.exitCallbacks.delete(env.plugin.name)
    for (const cb of callbacks) await cb()
}
const identity = { identifier: 'plugin:x', name: 'n', version: '1', description: 'd' }
const noTools = async () => []
const unregisters = (env: ReturnType<typeof createApiTestEnv>) => env.calls.filter((c) => c.name === 'unregisterMCPModule')

describe('MCP: 스스로 끝난 플러그인의 등록 걷기', () => {
    it('하나가 등록하고 스스로 끝나면 이름으로 한 번 지운다', async () => {
        const env = createApiTestEnv()
        await env.api.registerMCP(identity, noTools, noTools)
        await runExitCallbacks(env)
        expect(unregisters(env)).toEqual([{ name: 'unregisterMCPModule', args: ['plugin:x'] }])
    })
    it('같은 이름을 다른 플러그인이 다시 등록했으면 먼저 끝난 쪽은 지우지 않고, 나중 쪽이 끝나면 한 번 지운다', async () => {
        const a = createApiTestEnv({ plugin: makePlugin('A') })
        const b = createApiTestEnv({ plugin: makePlugin('B'), shareDepsOf: a })
        await a.api.registerMCP(identity, noTools, noTools)
        await b.api.registerMCP(identity, noTools, noTools)
        await runExitCallbacks(a)
        expect(unregisters(a)).toEqual([])
        await runExitCallbacks(b)
        expect(unregisters(a)).toEqual([{ name: 'unregisterMCPModule', args: ['plugin:x'] }])
    })
    it('get 이 없는 등록기면 가릴 수단이 없어 이름으로 지운다', async () => {
        const a = createApiTestEnv({ plugin: makePlugin('A') })
        delete (a.deps.mcp as any).get
        const b = createApiTestEnv({ plugin: makePlugin('B'), shareDepsOf: a })
        await a.api.registerMCP(identity, noTools, noTools)
        await b.api.registerMCP(identity, noTools, noTools)
        await runExitCallbacks(a)
        expect(unregisters(a)).toEqual([{ name: 'unregisterMCPModule', args: ['plugin:x'] }])
    })
})
