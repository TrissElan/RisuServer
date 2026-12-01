import { describe, expect, it } from 'vitest'
import { createApiTestEnv } from './api.testkit'

const chars = () => [{ chaId: 'a', chatPage: 0, chats: [{ message: [] as any[] }] }]

describe('runLLMModel', () => {
    it('플러그인 공급자 모델은 기본으로 막는다(blockPlugins)', async () => {
        const env = createApiTestEnv()
        const msgs = [{ role: 'user', content: 'hi' }] as any
        expect(await env.api.runLLMModel({ mode: 'model', messages: msgs })).toEqual({ type: 'success', result: 'llm' })
        expect(env.calls).toEqual([{ name: 'requestChatDataMain', args: [{ formated: msgs, bias: {}, staticModel: undefined, blockPlugins: true }, 'model'] }])
    })
    it('allowPlugins 면 막지 않고 staticModel 을 넘긴다', async () => {
        const env = createApiTestEnv()
        await env.api.runLLMModel({ mode: 'otherAx', messages: [], staticModel: 'm', allowPlugins: true })
        expect(env.calls[0].args).toEqual([{ formated: [], bias: {}, staticModel: 'm', blockPlugins: false }, 'otherAx'])
    })
})

describe('sendChat', () => {
    it('권한이 없으면 false', async () => {
        const env = createApiTestEnv({ confirmAnswer: false, db: { characters: chars() } })
        expect(await env.api.sendChat('hi')).toBe(false)
        expect(env.calls).toEqual([])
    })
    it('글이 아니면 던진다', async () => {
        const env = createApiTestEnv({ db: { characters: chars() } })
        await expect(env.api.sendChat(5 as any)).rejects.toThrow('Message must be a string')
    })
    it('이미 채팅 중이면 던진다', async () => {
        const env = createApiTestEnv({ db: { characters: chars() } })
        env.state.doingChat = true
        await expect(env.api.sendChat('x')).rejects.toThrow('A chat is already in progress')
    })
    it('플러그인 모델이 선택돼 있으면 던진다', async () => {
        const env = createApiTestEnv({ db: { characters: chars() } })
        env.state.modelId = 'pluginmodel:::X'
        await expect(env.api.sendChat('x')).rejects.toThrow('Sending chat with plugin-based model is currently blocked')
    })
    it('캐릭터나 채팅이 없으면 던진다', async () => {
        const noChar = createApiTestEnv({ db: { characters: [] } })
        await expect(noChar.api.sendChat('x')).rejects.toThrow('No character selected')
        const noChat = createApiTestEnv({ db: { characters: [{ chaId: 'a', chatPage: 2, chats: [] }] } })
        await expect(noChat.api.sendChat('x')).rejects.toThrow('No active chat found')
    })
    it('사용자 메시지를 넣고 sendChat(-1, {}) 를 부른 뒤 doingChat 을 푼다', async () => {
        const env = createApiTestEnv({ db: { characters: chars() } })
        env.state.doingChat = false
        expect(await env.api.sendChat('hello')).toBe(true)
        expect((env.db as any).characters[0].chats[0].message).toEqual([{ role: 'user', data: 'hello', time: env.state.now }])
        expect(env.calls).toEqual([{ name: 'sendChat', args: [-1, {}] }])
        expect(env.state.doingChat).toBe(false)
    })
    it('빈 글이면 메시지를 넣지 않고 이어서 보낸다', async () => {
        const env = createApiTestEnv({ db: { characters: chars() } })
        await env.api.sendChat('')
        expect((env.db as any).characters[0].chats[0].message).toEqual([])
        expect(env.calls).toHaveLength(1)
    })
    it('채팅 처리가 실패해도 doingChat 을 풀고 오류를 전달한다', async () => {
        const env = createApiTestEnv({ db: { characters: chars() } })
        env.deps.sendChat = async () => { env.state.doingChat = true; throw new Error('fail') }
        const api = (await import('./index')).makeRisuaiAPIV3(env.plugin, env.deps, env.runtime)
        await expect(api.sendChat('x')).rejects.toThrow('fail')
        expect(env.state.doingChat).toBe(false)
    })
})
