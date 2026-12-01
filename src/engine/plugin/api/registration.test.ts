import { describe, expect, it } from 'vitest'
import { LLMFlags, LLMFormat, LLMTokenizer } from '../../../domain/llm'
import { createApiTestEnv, makePlugin } from './api.testkit'

const providerArg = () => ({ prompt_chat: [], temperature: 1, mode: 'model', max_tokens: 10 } as any)

describe('addProvider', () => {
    it('경고를 남기고 공급자, 옵션, 이름 목록, 모델 정보를 등록한다', () => {
        const env = createApiTestEnv()
        const fn = async () => ({ success: true, content: 'x' })
        env.api.addProvider('Prov', fn, { tokenizer: 'tk' })
        const reg = env.deps.registry
        expect(reg.pluginV2.providers.has('Prov')).toBe(true)
        expect(reg.pluginV2.providerOptions.get('Prov')).toEqual({ tokenizer: 'tk' })
        expect(reg.customProviderStore.get()).toEqual(['Prov'])
        expect(env.logs.some((l) => l.level === 'warn' && String(l.args[0]).startsWith('[WARN] addProvider is a powerful API'))).toBe(true)
        expect(reg.customV3ProviderMetaStore).toEqual([{
            id: 'pluginmodel:::Prov', name: 'Prov', shortName: 'Prov', fullName: 'Prov', internalID: 'pluginmodel:::Prov',
            provider: 4, format: LLMFormat.Plugin, flags: [LLMFlags.hasFullSystemPrompt],
            parameters: ['temperature', 'top_p', 'frequency_penalty', 'presence_penalty', 'repetition_penalty', 'min_p', 'top_a', 'top_k', 'thinking_tokens'],
            tokenizer: LLMTokenizer.Unknown,
        }])
    })
    it('옵션의 model 값이 있으면 그 값을 쓴다', () => {
        const env = createApiTestEnv()
        env.api.addProvider('P2', async () => ({ success: true, content: '' }), {
            model: { name: 'N', shortName: 'S', fullName: 'F', internalID: 'I', flags: [1], parameters: ['temperature'], tokenizer: 3 },
        })
        const m = env.deps.registry.customV3ProviderMetaStore[0]
        expect(m).toMatchObject({ id: 'pluginmodel:::P2', name: 'N', shortName: 'S', fullName: 'F', internalID: 'I', flags: [1], parameters: ['temperature'], tokenizer: 3 })
    })
    it('허락을 받으면 mode 를 v3 로 바꿔 플러그인 함수를 부른다', async () => {
        const env = createApiTestEnv()
        let seen: any
        env.api.addProvider('Prov', async (arg, signal) => { seen = { mode: arg.mode, signal }; return { success: true, content: 'ok' } })
        const ac = new AbortController()
        const res = await env.deps.registry.pluginV2.providers.get('Prov')!(providerArg(), ac.signal)
        expect(res).toEqual({ success: true, content: 'ok' })
        expect(seen).toEqual({ mode: 'v3', signal: ac.signal })
        expect(env.dialog.confirms).toHaveLength(1)
    })
    it('거절하면 플러그인 함수를 부르지 않고 거절 글을 돌려준다', async () => {
        const env = createApiTestEnv({ confirmAnswer: false })
        let called = false
        env.api.addProvider('Prov', async () => { called = true; return { success: true, content: '' } })
        const res = await env.deps.registry.pluginV2.providers.get('Prov')!(providerArg())
        expect(called).toBe(false)
        expect(res).toEqual({ success: false, content: 'Plugin provider permission denied by user.' })
    })
})

// 원본에는 없는 동작(AGENTS.md 플러그인 절): 플러그인 프로세스가 스스로 끝나면 exitCallbacks 로 등록을 걷는다.
const runExitCallbacks = async (env: ReturnType<typeof createApiTestEnv>) => {
    const callbacks = env.runtime.exitCallbacks.get(env.plugin.name) ?? []
    env.runtime.exitCallbacks.delete(env.plugin.name)
    for (const cb of callbacks) await cb()
}

describe('스스로 끝난 플러그인의 등록 걷기(exitCallbacks)', () => {
    it('addProvider: 공급자, 옵션, 이름 목록, 모델 정보에서 그 항목만 빠진다', async () => {
        const env = createApiTestEnv()
        const reg = env.deps.registry
        reg.customProviderStore.set(['Other'])
        reg.pluginV2.providers.set('Other', async () => ({ success: true, content: '' }))
        env.api.addProvider('Prov', async () => ({ success: true, content: 'x' }))
        env.api.addProvider('Prov2', async () => ({ success: true, content: 'y' }))
        expect(reg.customV3ProviderMetaStore).toHaveLength(2)
        // 평소 내릴 때의 목록에는 공급자 걷기가 들어 있지 않다(원본대로)
        await env.unloadAll()
        expect(reg.pluginV2.providers.has('Prov')).toBe(true)
        await runExitCallbacks(env)
        expect([...reg.pluginV2.providers.keys()]).toEqual(['Other'])
        expect(reg.pluginV2.providerOptions.has('Prov')).toBe(false)
        expect(reg.pluginV2.providerOptions.has('Prov2')).toBe(false)
        expect(reg.customProviderStore.get()).toEqual(['Other'])
        expect(reg.customV3ProviderMetaStore).toEqual([])
    })
    it('addProvider: 같은 이름을 다른 함수로 다시 등록해 둔 경우에는 공급자와 옵션을 지우지 않는다', async () => {
        const env = createApiTestEnv()
        const reg = env.deps.registry
        env.api.addProvider('Prov', async () => ({ success: true, content: 'mine' }), { tokenizer: 'a' })
        const other = async () => ({ success: true, content: 'other' })
        reg.pluginV2.providers.set('Prov', other)
        const otherOptions = { tokenizer: 'b' }
        reg.pluginV2.providerOptions.set('Prov', otherOptions as any)
        await runExitCallbacks(env)
        expect(reg.pluginV2.providers.get('Prov')).toBe(other)
        expect(reg.pluginV2.providerOptions.get('Prov')).toBe(otherOptions)
        // 내 것이 아니므로 이름 목록도 건드리지 않는다
        expect(reg.customProviderStore.get()).toEqual(['Prov'])
    })
    it('addProvider: 두 플러그인이 같은 이름을 등록하면, 먼저 끝나는 쪽은 이름 목록과 공급자를 건드리지 않는다', async () => {
        const a = createApiTestEnv({ plugin: makePlugin('A') })
        const b = createApiTestEnv({ plugin: makePlugin('B'), shareDepsOf: a })
        const reg = a.deps.registry
        a.api.addProvider('p', async () => ({ success: true, content: 'a' }))
        b.api.addProvider('p', async () => ({ success: true, content: 'b' }))
        const bFn = reg.pluginV2.providers.get('p')
        await runExitCallbacks(a)
        expect(reg.customProviderStore.get()).toContain('p')
        expect(reg.pluginV2.providers.get('p')).toBe(bFn)
        await runExitCallbacks(b)
        expect(reg.customProviderStore.get()).not.toContain('p')
        expect(reg.pluginV2.providers.has('p')).toBe(false)
    })
    it('addProvider: 하나만 등록하고 끝나면 모두 걷힌다', async () => {
        const env = createApiTestEnv()
        const reg = env.deps.registry
        env.api.addProvider('p', async () => ({ success: true, content: 'a' }))
        await runExitCallbacks(env)
        expect(reg.customProviderStore.get()).toEqual([])
        expect(reg.pluginV2.providers.has('p')).toBe(false)
        expect(reg.pluginV2.providerOptions.has('p')).toBe(false)
        expect(reg.customV3ProviderMetaStore).toEqual([])
    })
    it('addRisuScriptHandler: 평소 내릴 때는 걷지 않고, 스스로 끝났을 때만 걷는다', async () => {
        const env = createApiTestEnv()
        const f = () => 'x'
        env.api.addRisuScriptHandler('display', f)
        await env.unloadAll()
        expect(env.deps.registry.pluginV2.editdisplay.has(f)).toBe(true)
        await runExitCallbacks(env)
        expect(env.deps.registry.pluginV2.editdisplay.has(f)).toBe(false)
    })
})

describe('정규식 처리기·교체기·채팅 리스너', () => {
    it('addRisuScriptHandler / removeRisuScriptHandler', () => {
        const env = createApiTestEnv()
        const f = () => 'x'
        env.api.addRisuScriptHandler('display', f)
        expect(env.deps.registry.pluginV2.editdisplay.has(f)).toBe(true)
        env.api.removeRisuScriptHandler('display', f)
        expect(env.deps.registry.pluginV2.editdisplay.has(f)).toBe(false)
    })
    it('없는 처리기 이름은 원본처럼 문자열을 던진다', () => {
        const env = createApiTestEnv()
        expect(() => env.api.addRisuScriptHandler('bogus', () => 'x')).toThrow('script handler named bogus not found')
        try { env.api.removeRisuScriptHandler('bogus', () => 'x') } catch (e) { expect(e).toBe('script handler named bogus not found') }
    })
    it('addRisuReplacer: 허락을 받으면 등록하고 내릴 때 뺀다', async () => {
        const env = createApiTestEnv()
        const f = (c: any) => c
        await env.api.addRisuReplacer('beforeRequest', f)
        expect(env.deps.registry.pluginV2.replacerbeforeRequest.has(f)).toBe(true)
        await env.unloadAll()
        expect(env.deps.registry.pluginV2.replacerbeforeRequest.has(f)).toBe(false)
    })
    it('addRisuReplacer: 거절하면 등록하지 않는다. 없는 이름은 던진다', async () => {
        const denied = createApiTestEnv({ confirmAnswer: false })
        await denied.api.addRisuReplacer('afterRequest', () => 'x')
        expect(denied.deps.registry.pluginV2.replacerafterRequest.size).toBe(0)
        const env = createApiTestEnv()
        await expect(env.api.addRisuReplacer('nope', () => 'x')).rejects.toBe('replacer handler named nope not found')
        expect(() => env.api.removeRisuReplacer('nope', () => 'x')).toThrow('replacer handler named nope not found')
    })
    it('addRisuChatListener: output 만 허용하고 내릴 때 뺀다', async () => {
        const env = createApiTestEnv()
        const f = () => {}
        await env.api.addRisuChatListener('output', f)
        expect(env.deps.registry.pluginV2.chatOutput.has(f)).toBe(true)
        await expect(env.api.addRisuChatListener('input' as any, f)).rejects.toBe('chat listener mode input not found')
        env.api.removeRisuChatListener('output', f)
        expect(env.deps.registry.pluginV2.chatOutput.has(f)).toBe(false)
        expect(() => env.api.removeRisuChatListener('x', f)).toThrow('chat listener mode x not found')
    })
    it('addRisuChatListener: 거절하면 등록하지 않는다', async () => {
        const env = createApiTestEnv({ confirmAnswer: false })
        await env.api.addRisuChatListener('output', () => {})
        expect(env.deps.registry.pluginV2.chatOutput.size).toBe(0)
    })
    it('교체기와 채팅 리스너는 같은 replacer 권한을 쓴다(한 번만 묻는다)', async () => {
        const env = createApiTestEnv()
        await env.api.addRisuReplacer('beforeRequest', (c: any) => c)
        await env.api.addRisuChatListener('output', () => {})
        expect(env.dialog.confirms).toHaveLength(1)
    })
})
