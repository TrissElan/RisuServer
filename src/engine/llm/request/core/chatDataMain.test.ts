import { describe, expect, it } from 'vitest'
import { LLMFormat } from '../../../../domain/llm'
import { UnsupportedFeatureError } from '../../../../shared/unsupportedFeature'
import { baseArg, makeKit, makeModel } from '../requestDeps.testkit'
import { createRequestChatDataMain } from './chatDataMain'

// 원본: reference/src/ts/process/request/request.ts:435-534 의 switch 와 같은 대응
const providerByFormat: [string, number, string][] = [
    ['OpenAICompatible', LLMFormat.OpenAICompatible, 'requestOpenAI'],
    ['Mistral', LLMFormat.Mistral, 'requestOpenAI'],
    ['NanoGPT', LLMFormat.NanoGPT, 'requestOpenAI'],
    ['NanoGPTResponses', LLMFormat.NanoGPTResponses, 'requestOpenAIResponseAPI'],
    ['NanoGPTMessages', LLMFormat.NanoGPTMessages, 'requestClaude'],
    ['NanoGPTLegacy', LLMFormat.NanoGPTLegacy, 'requestOpenAILegacyInstruct'],
    ['OpenAILegacyInstruct', LLMFormat.OpenAILegacyInstruct, 'requestOpenAILegacyInstruct'],
    ['VertexAIGemini', LLMFormat.VertexAIGemini, 'requestGoogleCloudVertex'],
    ['GoogleCloud', LLMFormat.GoogleCloud, 'requestGoogleCloudVertex'],
    ['Anthropic', LLMFormat.Anthropic, 'requestClaude'],
    ['AnthropicLegacy', LLMFormat.AnthropicLegacy, 'requestClaude'],
    ['AWSBedrockClaude', LLMFormat.AWSBedrockClaude, 'requestClaude'],
    ['OpenAIResponseAPI', LLMFormat.OpenAIResponseAPI, 'requestOpenAIResponseAPI'],
]

describe('requestChatDataMain 의 공급자 고르기', () => {
    for (const [name, format, provider] of providerByFormat) {
        it(`${name} -> ${provider}`, async () => {
            const kit = makeKit()
            kit.models.gpt4o = makeModel({ id: 'gpt4o', format: format as any })
            const r = await createRequestChatDataMain(kit.deps)(baseArg(), 'model')
            expect(r).toEqual({ type: 'success', result: provider })
            expect(kit.providerCalls.map(c => c.name)).toEqual([provider])
        })
    }

    it('Echo 는 설정한 메시지를 돌려주고 echoDelay 초만큼 기다린다', async () => {
        const kit = makeKit({ settings: { echoDelay: 2, echoMessage: 'hey' } })
        kit.models.gpt4o = makeModel({ id: 'gpt4o', format: LLMFormat.Echo })
        const r = await createRequestChatDataMain(kit.deps)(baseArg(), 'model')
        expect(r).toEqual({ type: 'success', result: 'hey' })
        expect(kit.sleeps).toEqual([2000])
    })

    it('알 수 없는 형식은 unknownModel 오류', async () => {
        const kit = makeKit()
        kit.models.gpt4o = makeModel({ id: 'gpt4o', format: 999 as any })
        const r = await createRequestChatDataMain(kit.deps)(baseArg(), 'model')
        expect(r).toEqual({ type: 'fail', result: 'Error: Unknown model selected' })
    })

    it('WebLLM(hf:::) 모델은 지원하지 않는 기능 오류, 미리보기는 원본 안내', async () => {
        const kit = makeKit()
        kit.models.gpt4o = makeModel({ id: 'hf:::x', format: LLMFormat.WebLLM })
        const err = await createRequestChatDataMain(kit.deps)(baseArg(), 'model').then(() => null, (e) => e)
        expect(err).toBeInstanceOf(UnsupportedFeatureError)
        expect(err.feature).toBe('webLLM')
        const p = await createRequestChatDataMain(kit.deps)(baseArg({ previewBody: true }), 'model')
        expect(p).toEqual({ type: 'success', result: JSON.stringify({ error: 'Preview body is not supported for WebLLM' }) })
    })
})

describe('requestChatDataMain 의 인자 준비', () => {
    it("model 이면 aiModel, 그 밖의 모드이면 subModel 을 쓴다", async () => {
        const kit = makeKit()
        const run = createRequestChatDataMain(kit.deps)
        await run(baseArg(), 'model')
        await run(baseArg(), 'memory')
        expect(kit.providerCalls.map(c => c.arg.aiModel)).toEqual(['gpt4o', 'gpt35'])
    })

    it('seperateModelsForAxModels 이면 모드별 모델을 쓰되, 비어 있으면 기본을 쓴다. staticModel 이 있으면 그것이 우선', async () => {
        const kit = makeKit({ settings: { seperateModelsForAxModels: true, seperateModels: { memory: 'mem-model', emotion: '', translate: '', otherAx: '' } } })
        const run = createRequestChatDataMain(kit.deps)
        await run(baseArg(), 'memory')
        await run(baseArg(), 'emotion')
        await run(baseArg({ staticModel: 'forced' }), 'memory')
        expect(kit.providerCalls.map(c => c.arg.aiModel)).toEqual(['mem-model', 'gpt35', 'forced'])
    })

    it('blockPlugins 이면 pluginmodel::: 모델을 막는다', async () => {
        const kit = makeKit()
        kit.models.gpt4o = makeModel({ id: 'pluginmodel:::abc', format: LLMFormat.Plugin })
        const r = await createRequestChatDataMain(kit.deps)(baseArg({ blockPlugins: true }), 'model')
        expect(r).toEqual({ type: 'fail', result: 'Plugin calls are blocked by the caller.' })
    })

    it('기본값: maxTokens, temperature/100, continue=false, biasString=[], extractJson, multiGen', async () => {
        const kit = makeKit({ settings: { genTime: 2, extractJson: 'ej' } })
        await createRequestChatDataMain(kit.deps)(baseArg(), 'model')
        const a = kit.providerCalls[0].arg
        expect(a.maxTokens).toBe(300)
        expect(a.temperature).toBe(0.8)
        expect(a.continue).toBe(false)
        expect(a.biasString).toEqual([])
        expect(a.extractJson).toBe('ej')
        expect(a.multiGen).toBe(true)
        expect(a.mode).toBe('model')
    })

    it("multiGen 은 genTime>1, 모델 이름이 'gpt' 로 시작, continue 아님, noMultiGen 아님일 때만 참", async () => {
        const kit = makeKit({ settings: { genTime: 2 } })
        const run = createRequestChatDataMain(kit.deps)
        await run(baseArg(), 'model')
        await run(baseArg({ continue: true }), 'model')
        await run(baseArg({ noMultiGen: true }), 'model')
        await run(baseArg({ staticModel: 'claude-x' }), 'model')
        expect(kit.providerCalls.map(c => c.arg.multiGen)).toEqual([true, false, false, false])
    })

    it('스트리밍은 forceStreaming 이거나(설정 useStreaming && 요청 useStreaming)', async () => {
        const kit = makeKit({ settings: { useStreaming: false } })
        const run = createRequestChatDataMain(kit.deps)
        await run(baseArg({ useStreaming: true }), 'model')
        await run(baseArg({ useStreaming: true, forceStreaming: true }), 'model')
        kit.settings.useStreaming = true
        await run(baseArg({ useStreaming: true }), 'model')
        await run(baseArg(), 'model')
        expect(kit.providerCalls.map(c => c.arg.useStreaming)).toEqual([false, true, true, undefined])
    })

    it('reverse_proxy 는 사용자 지정 모델 ID·형식·주소·키를 넣는다', async () => {
        const kit = makeKit({ settings: { aiModel: 'reverse_proxy', customAPIFormat: LLMFormat.Anthropic } })
        kit.models.reverse_proxy = makeModel({ id: 'reverse_proxy', format: LLMFormat.OpenAICompatible })
        await createRequestChatDataMain(kit.deps)(baseArg(), 'model')
        expect(kit.providerCalls.map(c => c.name)).toEqual(['requestClaude'])
        const a = kit.providerCalls[0].arg
        expect(a.modelInfo.internalID).toBe('proxy-model')
        expect(a.customURL).toBe('https://proxy.example/v1')
        expect(a.key).toBe('proxy-key')
    })

    it('xcustom::: 모델은 목록에서 찾은 주소와 키를 넣는다', async () => {
        const kit = makeKit({ settings: { aiModel: 'xcustom:::1', customModels: [{ id: 'xcustom:::1', url: 'https://u', key: 'k' }] } })
        await createRequestChatDataMain(kit.deps)(baseArg(), 'model')
        const a = kit.providerCalls[0].arg
        expect(a.customURL).toBe('https://u')
        expect(a.key).toBe('k')
    })

    it('모델 플래그에 따라 메시지를 다시 짠다(reformater 를 거친다)', async () => {
        const kit = makeKit()
        kit.models.gpt4o = makeModel({ id: 'gpt4o', flags: [] })
        await createRequestChatDataMain(kit.deps)(baseArg(), 'model')
        expect(kit.providerCalls[0].arg.formated).toEqual([
            { role: 'user', content: 'system: sys' },
            { role: 'user', content: 'hello' },
        ])
    })
})
