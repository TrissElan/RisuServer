import { describe, expect, it } from 'vitest'
import { languageFor } from '../../../shared/lang'
import type { EditFunction, PluginHooks } from '../../contracts/plugin'
import { createPluginHooks } from './pluginHooks'
import { createPluginRegistry } from './pluginRegistry'

// 기대값은 원본 reference/src/ts/plugins/plugins.svelte.ts:15, 455-467, 946-962 와 v3.svelte.ts:62, 598 을 읽고 구했다.
describe('createPluginRegistry', () => {
    it('원본 pluginV2 의 필드를 전부 빈 채로 가진다', () => {
        const r = createPluginRegistry()
        expect(Object.keys(r.pluginV2).sort()).toEqual([
            'chatOutput', 'editdisplay', 'editinput', 'editoutput', 'editprocess', 'loaded',
            'providerOptions', 'providers', 'replacerafterRequest', 'replacerbeforeRequest', 'unload',
        ])
        expect(r.pluginV2.providers).toBeInstanceOf(Map)
        expect(r.pluginV2.providerOptions).toBeInstanceOf(Map)
        for (const key of ['editdisplay', 'editoutput', 'editprocess', 'editinput', 'replacerbeforeRequest', 'replacerafterRequest', 'chatOutput', 'unload'] as const) {
            expect(r.pluginV2[key]).toBeInstanceOf(Set)
            expect(r.pluginV2[key].size).toBe(0)
        }
        expect(r.pluginV2.providers.size).toBe(0)
        expect(r.pluginV2.loaded).toBe(false)
        expect(r.customProviderStore.get()).toEqual([])
        expect(r.customV3ProviderMetaStore).toEqual([])
        expect(r.pluginChannel.size).toBe(0)
    })

    it('만들 때마다 따로이다(모듈 전역이 아니다)', () => {
        const a = createPluginRegistry()
        const b = createPluginRegistry()
        a.pluginV2.providers.set('x', async () => undefined)
        a.customProviderStore.set(['x'])
        a.customV3ProviderMetaStore.push({ id: 'pluginmodel:::x' })
        a.pluginChannel.set('pc', () => 1)
        a.pluginV2.loaded = true
        expect(b.pluginV2.providers.size).toBe(0)
        expect(b.customProviderStore.get()).toEqual([])
        expect(b.customV3ProviderMetaStore).toEqual([])
        expect(b.pluginChannel.size).toBe(0)
        expect(b.pluginV2.loaded).toBe(false)
    })

    it('원본 addProvider 처럼 get 으로 읽어 push 하고 set 하는 쓰기가 동작한다', () => {
        const r = createPluginRegistry()
        const provs = r.customProviderStore.get()
        provs.push('first')
        r.customProviderStore.set(provs)
        expect(r.customProviderStore.get()).toEqual(['first'])
    })
})

describe('createPluginHooks', () => {
    function make() {
        const registry = createPluginRegistry<{ id: string, name: string }>()
        const hooks: PluginHooks<{ id: string, name: string }> = createPluginHooks(registry, { getLanguage: () => languageFor('en') })
        return { registry, hooks }
    }

    it('공급자와 공급자 옵션은 등록한 것을 이름으로 돌려준다', async () => {
        const { registry, hooks } = make()
        const provider = async () => ({ success: true, content: 'hi' })
        registry.pluginV2.providers.set('p', provider)
        registry.pluginV2.providerOptions.set('p', { tokenizer: 'llama' })
        expect(hooks.getProvider('p')).toBe(provider)
        expect(hooks.getProvider('none')).toBeUndefined()
        expect(hooks.getPluginProviderOptions('p')).toEqual({ tokenizer: 'llama' })
        expect(hooks.getPluginProviderOptions('none')).toBeUndefined()
    })

    it('교체기, 편집 훅, 채팅 출력 리스너는 등록 뒤에 읽어도 현재 모음을 돌려준다', () => {
        const { registry, hooks } = make()
        const before = async (c: any[]) => c
        const after = (c: string) => c
        const edit: EditFunction = (c) => c
        const listener = () => {}
        registry.pluginV2.replacerbeforeRequest.add(before)
        registry.pluginV2.replacerafterRequest.add(after)
        registry.pluginV2.editinput.add(edit)
        registry.pluginV2.editoutput.add(edit)
        registry.pluginV2.editprocess.add(edit)
        registry.pluginV2.editdisplay.add(edit)
        registry.pluginV2.chatOutput.add(listener)
        expect([...hooks.replacersBeforeRequest()]).toEqual([before])
        expect([...hooks.replacersAfterRequest()]).toEqual([after])
        for (const mode of ['editinput', 'editoutput', 'editprocess', 'editdisplay'] as const) {
            expect([...hooks.getScriptHandlers(mode)]).toEqual([edit])
        }
        expect([...hooks.chatOutputListeners()]).toEqual([listener])
        registry.pluginV2.editinput.delete(edit)
        expect([...hooks.getScriptHandlers('editinput')]).toEqual([])
    })

    it('모델 목록은 등록한 모델을 그대로 돌려준다', () => {
        const { registry, hooks } = make()
        expect(hooks.getPluginModels()).toEqual([])
        registry.customV3ProviderMetaStore.push({ id: 'pluginmodel:::a', name: 'A' })
        expect(hooks.getPluginModels()).toEqual([{ id: 'pluginmodel:::a', name: 'A' }])
    })

    it('pluginProcess 는 언제나 실패하고 그때 언어의 글을 돌려준다', async () => {
        let lang = 'en'
        const registry = createPluginRegistry()
        const hooks = createPluginHooks(registry, { getLanguage: () => languageFor(lang) })
        const arg = { prompt_chat: [], temperature: 0, max_tokens: 1, presence_penalty: 0, frequency_penalty: 0, bias: [] as [string, number][] }
        expect(await hooks.pluginProcess(arg)).toEqual({ success: false, content: languageFor('en').pluginProviderNotFound })
        lang = 'ko'
        expect(await hooks.pluginProcess(arg)).toEqual({ success: false, content: languageFor('ko').pluginProviderNotFound })
    })

    it('translatorPlugin 은 언제나 거짓', async () => {
        const { hooks } = make()
        expect(await hooks.translatorPlugin('a', 'en', 'ko')).toBe(false)
    })
})
