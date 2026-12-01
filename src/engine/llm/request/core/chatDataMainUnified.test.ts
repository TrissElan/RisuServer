import { describe, expect, it, vi } from 'vitest'
import { LLMFlags, LLMFormat } from '../../../../domain/llm'
import type { UnifiedModel } from '../../../../domain/unifiedModel'
import { createRequestClaude } from '../anthropic/requestClaude'
import { makeDeps as makeAnthropicDeps } from '../anthropic/anthropic.testkit'
import { createRequestGoogleCloudVertex } from '../google/requestVertex'
import { makeDeps as makeGoogleDeps } from '../google/google.testkit'
import { createOpenAIRequests } from '../openai'
import { makeDeps as makeOpenAIDeps } from '../openai/openai.testkit'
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

    it('4개 포맷별 추론 강도와 OpenRouter fallback 고급 설정이 실제 요청 본문·헤더에 반영된다', async () => {
        const oaiKit = makeOpenAIDeps()
        const oaiReqs = createOpenAIRequests(oaiKit.deps)
        const antKit = makeAnthropicDeps()
        const gemKit = makeGoogleDeps()

        const runWithRealProviders = async (model: UnifiedModel) => {
            const deps = {
                getSettings: () => ({
                    ...oaiKit.db,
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
                    unifiedModels: [model],
                    unifiedModelSlots: { textMain: model.id },
                }),
                selection: {
                    getCurrentCharacter: () => ({ name: 'Alice' }),
                    getCurrentChat: () => ({ message: [], note: '', name: 'c1', localLore: [] }),
                },
                getModelInfo: () => ({ id: 'gpt4o', name: 'GPT-4o', internalID: 'gpt-4o', format: LLMFormat.OpenAICompatible, flags: [], parameters: [] }),
                providers: {
                    requestOpenAI: oaiReqs.requestOpenAI,
                    requestOpenAIResponseAPI: oaiReqs.requestOpenAIResponseAPI,
                    requestClaude: createRequestClaude(antKit.deps),
                    requestGoogleCloudVertex: createRequestGoogleCloudVertex(gemKit.deps),
                    requestOpenAILegacyInstruct: vi.fn(),
                },
                messages: { unknownModel: 'unknown' },
            } as unknown as RequestDeps

            const run = createRequestChatDataMain(deps)
            const res = await run({
                formated: [{ role: 'user', content: 'hello' }],
                bias: {},
                useStreaming: false,
                previewBody: true,
            }, 'model')
            expect(res.type).toBe('success')
            return JSON.parse(String(res.result)) as { url: string, body: any, headers: Record<string, string> }
        }

        // 1) OpenAI Chat + OpenRouter fallback 고급 설정 + Gemini OFF 필터
        const oaiRes = await runWithRealProviders({
            id: 'm-oai',
            name: 'OpenRouter',
            kind: 'text',
            format: 'openai-chat',
            baseUrl: 'https://openrouter.ai/api/v1',
            apiKey: 'sk-or-1',
            model: 'google/gemini-2.5-pro',
            reasoningEffort: 'high',
            flags: [LLMFlags.hasFullSystemPrompt, LLMFlags.hasStreaming, LLMFlags.geminiBlockOff],
            additionalParams: [
                'route=fallback',
                'models=json::["anthropic/claude-sonnet-4","openai/gpt-4o"]',
                'provider=json::{"order":["Anthropic","Google"],"allow_fallbacks":true}',
                'header::X-Title=RisuServer',
            ].join('\n'),
        })
        expect(oaiRes.body.reasoning_effort).toBe('high')
        expect(oaiRes.body.safety_settings).toHaveLength(5)
        expect(oaiRes.body.safety_settings.every((s: { threshold: string }) => s.threshold === 'OFF')).toBe(true)
        expect(oaiRes.body.route).toBe('fallback')
        expect(oaiRes.body.models).toEqual(['anthropic/claude-sonnet-4', 'openai/gpt-4o'])
        expect(oaiRes.body.provider).toEqual({ order: ['Anthropic', 'Google'], allow_fallbacks: true })
        expect(oaiRes.headers['X-Title']).toBe('RisuServer')

        // 2) OpenAI Responses API
        const respRes = await runWithRealProviders({
            id: 'm-resp',
            name: 'GPT-5',
            kind: 'text',
            format: 'openai-responses',
            baseUrl: 'https://api.openai.com/v1',
            apiKey: 'sk-1',
            model: 'gpt-5',
            reasoningEffort: 'medium',
            additionalParams: 'service_tier=flex',
        })
        expect(respRes.body.reasoning).toEqual({ effort: 'medium', summary: 'auto' })
        expect(respRes.body.service_tier).toBe('flex')

        // 3) Anthropic budget & adaptive
        const claudeBudget = await runWithRealProviders({
            id: 'm-ant-1',
            name: 'Claude Budget',
            kind: 'text',
            format: 'anthropic',
            baseUrl: 'https://api.anthropic.com/v1',
            apiKey: 'sk-ant',
            model: 'claude-sonnet-4-5',
            thinkingMode: 'budget',
            thinkingBudget: 4096,
            additionalParams: 'temperature=1',
        })
        expect(claudeBudget.body.thinking).toEqual({ type: 'enabled', budget_tokens: 4096, display: 'summarized' })
        expect(claudeBudget.body.temperature).toBe(1)

        const claudeAdaptive = await runWithRealProviders({
            id: 'm-ant-2',
            name: 'Claude Adaptive',
            kind: 'text',
            format: 'anthropic',
            baseUrl: 'https://api.anthropic.com/v1',
            apiKey: 'sk-ant',
            model: 'claude-opus-4-6',
            thinkingMode: 'adaptive',
            reasoningEffort: 'xhigh',
        })
        expect(claudeAdaptive.body.thinking).toEqual({ type: 'adaptive', display: 'summarized' })
        expect(claudeAdaptive.body.output_config).toEqual({ effort: 'xhigh' })

        // 4) Gemini budget & level
        const gemBudget = await runWithRealProviders({
            id: 'm-gem-1',
            name: 'Gemini 2.5',
            kind: 'text',
            format: 'gemini',
            baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
            apiKey: 'g-key',
            model: 'gemini-2.5-pro',
            thinkingMode: 'budget',
            thinkingBudget: 8192,
        })
        expect(gemBudget.body.generation_config.thinkingConfig).toEqual({ thinkingBudget: 8192, includeThoughts: true })

        const gemLevel = await runWithRealProviders({
            id: 'm-gem-2',
            name: 'Gemini 3',
            kind: 'text',
            format: 'gemini',
            baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
            apiKey: 'g-key',
            model: 'gemini-3-pro',
            thinkingMode: 'level',
            reasoningEffort: 'high',
            additionalParams: 'header::X-Custom=yes',
        })
        expect(gemLevel.body.generation_config.thinkingConfig).toEqual({ thinkingLevel: 'high', includeThoughts: true })
        expect(gemLevel.headers['X-Custom']).toBe('yes')
    })

    it('모델별 Flag(Gemma/Qwen용 mustStartWithUserInput·requiresAlternateRole 등)가 reformater 에 즉시 반영된다', async () => {
        const models: UnifiedModel[] = [
            {
                id: 'gemma-1',
                name: 'Gemma 3',
                kind: 'text',
                format: 'openai-chat',
                baseUrl: 'https://openrouter.ai/api/v1',
                apiKey: 'k1',
                model: 'google/gemma-3-27b-it',
                flags: [
                    LLMFlags.hasFirstSystemPrompt,
                    LLMFlags.requiresAlternateRole,
                    LLMFlags.mustStartWithUserInput,
                    LLMFlags.hasStreaming,
                ],
            },
        ]
        const { run, calls } = makeDeps(models, { textMain: 'gemma-1' })
        await run({
            formated: [
                { role: 'system', content: 'SYS-1' },
                { role: 'assistant', content: 'A1' },
                { role: 'assistant', content: 'A2' },
                { role: 'system', content: 'MID-SYS' },
            ],
            bias: {},
        }, 'model')

        // reformater 결과: 첫 system 유지 → assistant 시작 전에 빈 user 삽입 → 연속 assistant 병합 → 중간 system 은 user 로 치환
        expect(calls[0].arg.formated.map((m) => m.role)).toEqual(['system', 'user', 'assistant', 'user'])
        expect(calls[0].arg.formated[0].content).toBe('SYS-1')
        expect(calls[0].arg.formated[2].content).toBe('A1\nA2')
        expect(calls[0].arg.formated[3].content).toBe('system: MID-SYS')
        // 이미지·오디오·비디오 입력 플래그는 기본 꺼짐
        expect(calls[0].arg.modelInfo?.flags).not.toContain(LLMFlags.hasImageInput)
        expect(calls[0].arg.modelInfo?.flags).not.toContain(LLMFlags.hasAudioInput)
        expect(calls[0].arg.modelInfo?.flags).not.toContain(LLMFlags.hasVideoInput)
    })

    it('systemPromptMode=mergeTop 이면 대화 중간에 섞인 모든 system 을 맨 앞 system 하나로 합친다', async () => {
        const models: UnifiedModel[] = [
            {
                id: 'merge-1',
                name: 'MergeTop Model',
                kind: 'text',
                format: 'openai-chat',
                baseUrl: 'https://openrouter.ai/api/v1',
                apiKey: 'k1',
                model: 'qwen/qwen3-235b',
                systemPromptMode: 'mergeTop',
                flags: [LLMFlags.mustStartWithUserInput, LLMFlags.requiresAlternateRole],
            },
        ]
        const { run, calls } = makeDeps(models, { textMain: 'merge-1' })
        await run({
            formated: [
                { role: 'system', content: 'TOP-SYS' },
                { role: 'assistant', content: 'A1' },
                { role: 'system', content: 'MID-SYS-1' },
                { role: 'user', content: 'U1' },
                { role: 'system', content: 'END-SYS' },
            ],
            bias: {},
        }, 'model')

        expect(calls[0].arg.formated.map((m) => m.role)).toEqual(['system', 'user', 'assistant', 'user'])
        expect(calls[0].arg.formated[0].content).toBe('TOP-SYS\n\nMID-SYS-1\n\nEND-SYS')
        expect(calls[0].arg.formated[2].content).toBe('A1')
        expect(calls[0].arg.formated[3].content).toBe('U1')
    })

    it('decoupledStreaming 이 켜져 있으면 스트리밍으로 요청해 서버에서 끝까지 수집한 뒤 한 번에 success 로 돌려준다', async () => {
        const models: UnifiedModel[] = [
            {
                id: 'dec-1',
                name: 'Decoupled Claude',
                kind: 'text',
                format: 'anthropic',
                baseUrl: 'https://api.anthropic.com/v1',
                apiKey: 'k1',
                model: 'claude-sonnet-4-5',
                useStreaming: true,
                decoupledStreaming: true,
            },
        ]
        let sawStreaming = false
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
                unifiedModelSlots: { textMain: 'dec-1' },
            }),
            selection: {
                getCurrentCharacter: () => ({ name: 'Alice' }),
                getCurrentChat: () => ({ message: [], note: '', name: 'c1', localLore: [] }),
            },
            getModelInfo: () => ({ id: 'gpt4o', name: 'GPT-4o', internalID: 'gpt-4o', format: LLMFormat.OpenAICompatible, flags: [], parameters: [] }),
            providers: {
                requestOpenAI: vi.fn(),
                requestOpenAIResponseAPI: vi.fn(),
                requestClaude: vi.fn(async (arg: RequestDataArgumentExtended) => {
                    sawStreaming = arg.useStreaming === true
                    const stream = new ReadableStream({
                        start(controller) {
                            controller.enqueue({ '0': '안녕' })
                            controller.enqueue({ '0': '안녕하세요, 완성된 응답입니다.' })
                            controller.close()
                        },
                    })
                    return { type: 'streaming' as const, result: stream }
                }),
                requestGoogleCloudVertex: vi.fn(),
                requestOpenAILegacyInstruct: vi.fn(),
            },
            messages: { unknownModel: 'unknown' },
        } as unknown as RequestDeps

        const run = createRequestChatDataMain(deps)
        const res = await run({ formated: [{ role: 'user', content: 'hi' }], bias: {}, useStreaming: true }, 'model')
        expect(sawStreaming).toBe(true)
        expect(res).toEqual({
            type: 'success',
            result: '안녕하세요, 완성된 응답입니다.',
            model: 'unified:::dec-1',
        })
    })
})
