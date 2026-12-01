import { describe, expect, it, vi } from 'vitest'
import { LLMFormat } from '../../../../domain/llm'
import type { UnifiedModel } from '../../../../domain/unifiedModel'
import type { RequestDeps } from '../deps'
import type { RequestDataArgumentExtended } from '../types'
import { createRequestChatDataMain } from './chatDataMain'

describe('createRequestChatDataMain — 통합 Text 모델 4종 및 useFullUrl', () => {
    function makeDeps(
        models: UnifiedModel[],
        slots: { textMain?: string, textSub?: string },
        chatBinding?: { main?: string, sub?: string },
        apiKeyPool?: Array<{ id: string, name: string, key: string }>,
    ) {
        const calls: Array<{ provider: string, arg: RequestDataArgumentExtended }> = []
        const makeProvider = (name: string) => vi.fn(async (arg: RequestDataArgumentExtended) => {
            calls.push({ provider: name, arg })
            return { type: 'success' as const, result: `${name}:ok` }
        })
        const deps = {
            getSettings: () => ({
                aiModel: 'gpt4o',
                subModel: 'gpt4o',
                seperateModelsForAxModels: false,
                seperateModels: { memory: '', emotion: '', translate: '', otherAx: '' },
                maxResponse: 500,
                temperature: 80,
                useStreaming: false,
                genTime: 1,
                extractJson: '',
                customProxyRequestModel: '',
                customAPIFormat: LLMFormat.OpenAICompatible,
                forceReplaceUrl: '',
                proxyKey: '',
                customModels: [],
                systemContentReplacement: '',
                systemRoleReplacement: 'user',
                unifiedModels: models,
                unifiedModelSlots: slots,
                apiKeyPool,
            }),
            selection: {
                getCurrentCharacter: () => ({ name: 'Alice' }),
                getCurrentChat: () => ({ message: [], note: '', name: 'c1', localLore: [], unifiedModelBinding: chatBinding }),
            },
            getModelInfo: () => ({ id: 'gpt4o', name: 'GPT-4o', internalID: 'gpt-4o', format: LLMFormat.OpenAICompatible, flags: [], parameters: [] }),
            providers: {
                requestOpenAI: makeProvider('openai-chat'),
                requestOpenAIResponseAPI: makeProvider('openai-responses'),
                requestClaude: makeProvider('anthropic'),
                requestGoogleCloudVertex: makeProvider('gemini'),
                requestOpenAILegacyInstruct: makeProvider('legacy'),
            },
            messages: { unknownModel: 'unknown' },
        } as unknown as RequestDeps
        return { run: createRequestChatDataMain(deps), calls }
    }

    it('openai-chat / openai-responses / anthropic / gemini 4종 포맷을 앞 주소만으로 자동 결합해 호출한다', async () => {
        const models: UnifiedModel[] = [
            { id: 't1', name: 'OAI', kind: 'text', format: 'openai-chat', baseUrl: 'https://gw.test/v1', apiKey: 'k1', model: 'gpt-4o', maxResponse: 1024, temperature: 0.7, useStreaming: true },
            { id: 't2', name: 'RESP', kind: 'text', format: 'openai-responses', baseUrl: 'https://gw.test/v1', apiKey: 'k2', model: 'gpt-5' },
            { id: 't3', name: 'CLAUDE', kind: 'text', format: 'anthropic', baseUrl: 'https://gw.test/v1', apiKey: 'k3', model: 'claude-sonnet-4-5' },
            { id: 't4', name: 'GEMINI', kind: 'text', format: 'gemini', baseUrl: 'https://gw.test/v1beta', apiKey: 'k4', model: 'gemini-2.5-pro' },
        ]
        const baseArg = { formated: [{ role: 'user' as const, content: 'hi' }], bias: {}, useStreaming: true }

        const r1 = makeDeps(models, { textMain: 't1' })
        await r1.run(baseArg, 'model')
        expect(r1.calls[0].provider).toBe('openai-chat')
        expect(r1.calls[0].arg.customURL).toBe('https://gw.test/v1/chat/completions')
        expect(r1.calls[0].arg.key).toBe('k1')
        expect(r1.calls[0].arg.modelInfo?.internalID).toBe('gpt-4o')
        expect(r1.calls[0].arg.maxTokens).toBe(1024)
        expect(r1.calls[0].arg.temperature).toBe(0.7)
        expect(r1.calls[0].arg.useStreaming).toBe(true)

        const r2 = makeDeps(models, { textMain: 't2' })
        await r2.run(baseArg, 'model')
        expect(r2.calls[0].provider).toBe('openai-responses')
        expect(r2.calls[0].arg.customURL).toBe('https://gw.test/v1/responses')

        const r3 = makeDeps(models, { textMain: 't3' })
        await r3.run(baseArg, 'model')
        expect(r3.calls[0].provider).toBe('anthropic')
        expect(r3.calls[0].arg.customURL).toBe('https://gw.test/v1/messages')

        const r4 = makeDeps(models, { textMain: 't4' })
        await r4.run(baseArg, 'model')
        expect(r4.calls[0].provider).toBe('gemini')
        expect(r4.calls[0].arg.customURL).toBe('https://gw.test/v1beta')
        expect(r4.calls[0].arg.useFullUrl).toBe(false)
    })

    it('useFullUrl 체크박스가 켜지면 전체 주소를 가공 없이 넘기고 채팅 바인딩이 전역 슬롯보다 우선한다', async () => {
        const models: UnifiedModel[] = [
            { id: 't1', name: 'Global', kind: 'text', format: 'openai-chat', baseUrl: 'https://global.test/v1', apiKey: 'k1', model: 'm1' },
            { id: 't2', name: 'DirectGemini', kind: 'text', format: 'gemini', baseUrl: 'https://edge.test/direct-gemini', useFullUrl: true, apiKey: 'k2', model: 'gemini-2.5-flash' },
        ]
        const { run, calls } = makeDeps(models, { textMain: 't1' }, { main: 't2' })
        await run({ formated: [{ role: 'user', content: 'hi' }], bias: {} }, 'model')
        expect(calls[0].provider).toBe('gemini')
        expect(calls[0].arg.customURL).toBe('https://edge.test/direct-gemini')
        expect(calls[0].arg.useFullUrl).toBe(true)
        expect(calls[0].arg.key).toBe('k2')
    })

    it('모델이 공용 API 키 풀(apiKeyRef)을 참조하면 풀의 키로 요청한다', async () => {
        const models: UnifiedModel[] = [
            { id: 't1', name: 'SharedClaude', kind: 'text', format: 'anthropic', baseUrl: 'https://gw.test/v1', apiKeyRef: 'pool-1', apiKey: '', model: 'claude-sonnet-4-5' },
        ]
        const { run, calls } = makeDeps(models, { textMain: 't1' }, undefined, [{ id: 'pool-1', name: '공용', key: 'sk-from-pool' }])
        await run({ formated: [{ role: 'user', content: 'hi' }], bias: {} }, 'model')
        expect(calls[0].provider).toBe('anthropic')
        expect(calls[0].arg.key).toBe('sk-from-pool')
    })
})
