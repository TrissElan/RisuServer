import { createHash } from 'node:crypto'
import { describe, expect, it, vi } from 'vitest'
import { LLMFlags, LLMFormat, LLMTokenizer } from '../../../domain/llm'
import { buildOriginalModelList, createModelCatalog, LLMProvider, OpenAIParameters, ProviderNames } from './modelCatalog'
import type { LLMModel, ModelCatalogSettings } from './modelCatalog'
import { resolveClaudeThinkingType } from './types'
import { NANOGPT_CHAT_ENDPOINT, NANOGPT_SUBSCRIPTION_MODELS_ENDPOINT } from './providers/nanogpt'

// 고를 수 있는 목록의 길이: 원본 312 - hf::: 3
const LISTED = 309

function baseSettings():ModelCatalogSettings {
    return {
        dynamicModelRegistry: true,
        google: { accessToken: '', projectId: '' },
        claudeAPIKey: '',
        openAIKey: '',
        enableCustomFlags: false,
        customFlags: [],
        customModels: [],
    }
}

function makeCatalog(opts: {
    settings?: Partial<ModelCatalogSettings>
    plugins?: LLMModel[]
    fetch?: (url: string, init: { method: 'GET', headers?: Record<string, string> }) => Promise<{ json(): Promise<any> }>
    logger?: { debug: any, info: any, warn: any, error: any }
} = {}) {
    const settings = { ...baseSettings(), ...(opts.settings ?? {}) }
    const plugins = opts.plugins ?? []
    const fetchModelList = vi.fn(opts.fetch ?? (async () => ({ json: async () => ({}) })))
    const catalog = createModelCatalog({
        getSettings: () => settings,
        getPluginModels: () => plugins,
        fetchModelList,
        logger: opts.logger,
    })
    return { catalog, settings, plugins, fetchModelList }
}

function respond(json: unknown) {
    return async () => ({ json: async () => json })
}

describe('createModelCatalog: 목록 구성', () => {
    it('원본 목록은 312개, 첫 3개와 끝 3개의 id 가 원본 순서와 같다', () => {
        const ids = buildOriginalModelList().map(m => m.id)
        expect(ids.length).toBe(312)
        expect(ids.slice(0, 3)).toEqual(['gpt-5.5', 'gpt-5.5-2026-04-23', 'gpt-5.4'])
        expect(ids.slice(-3)).toEqual(['gemini-ultra-vision-vertex', 'gemini-pro-vertex', 'gemini-pro-vision-vertex'])
    })

    it('고를 수 있는 목록은 원본 목록에서 hf::: 3개만 뺀 것이다', () => {
        const { catalog } = makeCatalog()
        const original = buildOriginalModelList()
        expect(catalog.models).toEqual(original.filter(m => !m.id.startsWith('hf:::')))
        expect(catalog.models.length).toBe(309)
        expect(original.filter(m => m.id.startsWith('hf:::')).map(m => m.id)).toEqual([
            'hf:::Xenova/opt-350m', 'hf:::Xenova/tiny-random-mistral', 'hf:::Xenova/gpt2-large-conversational',
        ])
        expect(catalog.models.filter(m => m.provider === LLMProvider.WebLLM).length).toBe(0)
    })

    it('원본에 중복된 id (gpt-5, gemini-3.8-flash)와 그 파생 항목이 그대로 중복되어 있다', () => {
        const { catalog } = makeCatalog()
        const count = (id: string) => catalog.models.filter(m => m.id === id).length
        expect(count('gpt-5')).toBe(2)
        expect(count('gpt-5-response-api')).toBe(2)
        expect(count('gemini-3.8-flash')).toBe(2)
        expect(count('gemini-3.8-flash-vertex')).toBe(2)
    })

    it('공급자별 개수: OpenAI 111(56 + Response API 55), Google 50 + Vertex 50, DeepInfra 27, Anthropic 31, AWS 11', () => {
        const { catalog } = makeCatalog()
        const count = (p: number) => catalog.models.filter(m => m.provider === p).length
        expect(count(LLMProvider.OpenAI)).toBe(111)
        expect(count(LLMProvider.GoogleCloud)).toBe(50)
        expect(count(LLMProvider.VertexAI)).toBe(50)
        expect(count(LLMProvider.DeepInfra)).toBe(27)
        expect(count(LLMProvider.Anthropic)).toBe(31)
        expect(count(LLMProvider.AWS)).toBe(11)
        expect(count(LLMProvider.DeepSeek)).toBe(4)
    })

    it('recommended 가 참인 모델은 61개', () => {
        const { catalog } = makeCatalog()
        expect(catalog.models.filter(m => m.recommended).length).toBe(61)
    })

    it('원본 목록(hf::: 포함)의 해시와 같다', () => {
        // 기대 해시: reference/src/ts/model/types.ts, providers/*.ts, modellist.ts 의 목록 만드는 부분을
        // 따로 평가해 아래와 같은 순서·형식으로 직렬화한 값의 sha256 (이 구현과 무관하게 계산)
        const norm = buildOriginalModelList().map(m => [
            m.id, m.name, m.shortName, m.fullName, m.internalID, m.provider, m.format,
            m.flags, m.parameters, m.tokenizer, m.recommended, m.endpoint, m.keyIdentifier,
        ])
        const hash = createHash('sha256').update(JSON.stringify(norm)).digest('hex')
        expect(hash).toBe('e7b8b51ccf53cf9814daa116351c474356e6e271886ecae79571070c110c3ffa')
    })

    it('shortName, internalID, fullName 을 채운다: 공급자 이름 + 이름 (AsIs 는 이름만)', () => {
        const { catalog } = makeCatalog()
        const get = (id: string) => catalog.models.find(m => m.id === id)!
        expect(get('mistral-small-latest').fullName).toBe('MistralAI Mistral Small Latest')
        expect(get('mistral-small-latest').shortName).toBe('Mistral S')
        expect(get('ooba').fullName).toBe('Ooba')
        expect(get('ooba').internalID).toBe('ooba')
        expect(get('gpt41').internalID).toBe('gpt-4.1')
        expect(get('gpt41').fullName).toBe('OpenAI GPT 4.1')
        expect(get('deepinfra_microsoft/phi-4').fullName).toBe('DeepInfra microsoft/phi-4')
        expect(get('echo_model').fullName).toBe('For Developer Echo')
    })

    it('Response API 파생 항목: id·이름·플래그(+hasPrefill)·recommended 거짓, shortName 은 원본 이름', () => {
        const { catalog } = makeCatalog()
        const m = catalog.models.find(x => x.id === 'gpt-5.5-response-api')!
        expect(m.name).toBe('GPT 5.5 (Response API)')
        expect(m.fullName).toBe('OpenAI GPT 5.5 (Response API)')
        expect(m.shortName).toBe('GPT 5.5')
        expect(m.internalID).toBe('gpt-5.5')
        expect(m.format).toBe(LLMFormat.OpenAIResponseAPI)
        expect(m.recommended).toBe(false)
        expect(m.flags).toEqual([
            LLMFlags.hasStreaming, LLMFlags.OAICompletionTokens, LLMFlags.hasFullSystemPrompt,
            LLMFlags.hasImageInput, LLMFlags.DeveloperRole, LLMFlags.hasPrefill,
        ])
        // InstructGPT 는 OpenAICompatible 이 아니므로 파생 항목이 없다
        expect(catalog.models.some(x => x.id === 'instructgpt35-response-api')).toBe(false)
    })

    it('Vertex 파생 항목: provider·format 이 바뀌고 recommended 는 원본 값을 불리언으로 옮긴다', () => {
        const { catalog } = makeCatalog()
        const v = catalog.models.find(x => x.id === 'gemini-flash-latest-vertex')!
        expect(v.name).toBe('Gemini Flash Latest Vertex')
        expect(v.fullName).toBe('Google Cloud Gemini Flash Latest Vertex')
        expect(v.provider).toBe(LLMProvider.VertexAI)
        expect(v.format).toBe(LLMFormat.VertexAIGemini)
        expect(v.recommended).toBe(true)
        // recommended 가 정의되지 않은 원본은 false (undefined 가 아님)
        const v2 = catalog.models.find(x => x.id === 'gemini-2.5-pro-vertex')!
        expect(v2.recommended).toBe(false)
        const orig = catalog.models.find(x => x.id === 'gemini-2.5-pro')!
        expect(orig.recommended).toBeUndefined()
    })

    it('같은 플래그가 두 번 들어 있는 원본 항목(gemini-1.5-pro-latest 의 hasStreaming)을 그대로 둔다', () => {
        const { catalog } = makeCatalog()
        const m = catalog.models.find(x => x.id === 'gemini-1.5-pro-latest')!
        expect(m.flags).toEqual([
            LLMFlags.hasImageInput, LLMFlags.hasFirstSystemPrompt, LLMFlags.hasStreaming,
            LLMFlags.hasStreaming, LLMFlags.requiresAlternateRole,
        ])
    })

    it('DeepInfra 모델 정의', () => {
        const { catalog } = makeCatalog()
        const m = catalog.models.find(x => x.id === 'deepinfra_Gryphe/MythoMax-L2-13b')!
        expect(m.internalID).toBe('Gryphe/MythoMax-L2-13b')
        expect(m.endpoint).toBe('https://api.deepinfra.com/v1/openai/chat/completions')
        expect(m.keyIdentifier).toBe('deepinfra')
        expect(m.tokenizer).toBe(LLMTokenizer.DeepSeek)
        expect(m.parameters).toEqual(['frequency_penalty', 'presence_penalty', 'temperature', 'top_p'])
    })

    it('두 번 만든 목록은 서로 영향을 주지 않는다', () => {
        const a = makeCatalog().catalog
        const b = makeCatalog().catalog
        a.models[0].name = '바뀜'
        a.models[0].flags.push(LLMFlags.hasCache)
        a.models.pop()
        expect(b.models[0].name).toBe('GPT 5.5')
        expect(b.models[0].flags.length).toBe(5)
        expect(b.models.length).toBe(LISTED)
    })

    it('ProviderNames: 17개 공급자의 표시 이름', () => {
        expect(ProviderNames.size).toBe(17)
        expect(ProviderNames.get(LLMProvider.Echo)).toBe('For Developer')
        expect(ProviderNames.get(LLMProvider.GoogleCloud)).toBe('Google Cloud')
        expect(ProviderNames.get(LLMProvider.Mistral)).toBe('MistralAI')
    })

    it('NanoGPT 상수', () => {
        expect(NANOGPT_CHAT_ENDPOINT).toBe('https://nano-gpt.com/api/v1/chat/completions')
        expect(NANOGPT_SUBSCRIPTION_MODELS_ENDPOINT).toBe('https://nano-gpt.com/api/subscription/v1/models')
    })
})

describe('resolveClaudeThinkingType', () => {
    it('budget 이고 claudeThinking 이 없고 claudeAdaptiveThinking 이 있을 때만 adaptive 로 바꾼다', () => {
        expect(resolveClaudeThinkingType([LLMFlags.claudeAdaptiveThinking], 'budget')).toBe('adaptive')
        expect(resolveClaudeThinkingType([LLMFlags.claudeThinking, LLMFlags.claudeAdaptiveThinking], 'budget')).toBe('budget')
        expect(resolveClaudeThinkingType([], 'budget')).toBe('budget')
        expect(resolveClaudeThinkingType([LLMFlags.claudeAdaptiveThinking], 'off')).toBe('off')
        expect(resolveClaudeThinkingType([LLMFlags.claudeAdaptiveThinking], 'adaptive')).toBe('adaptive')
    })
})

describe('getModelInfo', () => {
    it('id 가 비어 있거나 null/undefined 이면 Unknown 모델', () => {
        const { catalog } = makeCatalog()
        for (const id of ['', null, undefined]) {
            expect(catalog.getModelInfo(id)).toEqual({
                id: '',
                name: 'Unknown',
                shortName: 'Unknown',
                fullName: 'Unknown',
                internalID: '',
                provider: LLMProvider.AsIs,
                format: LLMFormat.OpenAICompatible,
                flags: [],
                parameters: OpenAIParameters,
                tokenizer: LLMTokenizer.Unknown,
            })
        }
    })

    it('알려진 id 는 목록의 복사본을 돌려준다 (고쳐도 목록은 그대로)', () => {
        const { catalog } = makeCatalog()
        const info = catalog.getModelInfo('gpt4o')
        expect(info.name).toBe('GPT-4o')
        expect(info.internalID).toBe('gpt-4o')
        expect(info.fullName).toBe('OpenAI GPT-4o')
        info.name = '바뀜'
        info.flags.push(LLMFlags.hasCache)
        const again = catalog.getModelInfo('gpt4o')
        expect(again.name).toBe('GPT-4o')
        expect(again.flags).toEqual([LLMFlags.hasImageInput, LLMFlags.hasFullSystemPrompt, LLMFlags.hasStreaming])
        expect(catalog.models.find(m => m.id === 'gpt4o')!.name).toBe('GPT-4o')
    })

    it('id 가 중복이면 첫 번째 항목을 돌려준다 (gpt-5 는 internalID 가 gpt-5 인 쪽)', () => {
        const { catalog } = makeCatalog()
        const info = catalog.getModelInfo('gpt-5')
        expect(info.name).toBe('GPT 5')
        expect(info.internalID).toBe('gpt-5')
    })

    it('enableCustomFlags 가 참이면 플래그를 설정의 customFlags 로 바꾼다 (같은 배열)', () => {
        const customFlags = [LLMFlags.hasStreaming, LLMFlags.hasCache]
        const { catalog, settings } = makeCatalog({ settings: { enableCustomFlags: true, customFlags } })
        const info = catalog.getModelInfo('gpt4o')
        expect(info.flags).toBe(settings.customFlags)
        expect(info.flags).toEqual([LLMFlags.hasStreaming, LLMFlags.hasCache])
        // 알려지지 않은 id 에는 적용하지 않는다
        expect(catalog.getModelInfo('unknown-model-x').flags).toEqual([])
    })

    it('hf::: 접두사는 WebLLM 모델로 접두사를 뗀 이름을 쓴다 (첫 번째만 뗀다)', () => {
        const { catalog } = makeCatalog()
        expect(catalog.getModelInfo('hf:::org/name:hf:::x')).toEqual({
            id: 'hf:::org/name:hf:::x',
            name: 'org/name:hf:::x',
            shortName: 'org/name:hf:::x',
            fullName: 'org/name:hf:::x',
            internalID: 'org/name:hf:::x',
            provider: LLMProvider.WebLLM,
            format: LLMFormat.WebLLM,
            flags: [],
            parameters: OpenAIParameters,
            tokenizer: LLMTokenizer.Local,
        })
    })

    it('목록에서 뺀 hf::: id 는 hf::: 분기 결과를 돌려준다', () => {
        const { catalog } = makeCatalog()
        expect(catalog.getModelInfo('hf:::Xenova/opt-350m')).toEqual({
            id: 'hf:::Xenova/opt-350m',
            name: 'Xenova/opt-350m',
            shortName: 'Xenova/opt-350m',
            fullName: 'Xenova/opt-350m',
            internalID: 'Xenova/opt-350m',
            provider: LLMProvider.WebLLM,
            format: LLMFormat.WebLLM,
            flags: [],
            parameters: OpenAIParameters,
            tokenizer: LLMTokenizer.Local,
        })
    })

    it('horde::: 접두사는 Horde 모델', () => {
        const { catalog } = makeCatalog()
        const info = catalog.getModelInfo('horde:::koboldcpp/Llama')
        expect(info).toEqual({
            id: 'horde:::koboldcpp/Llama',
            name: 'koboldcpp/Llama',
            shortName: 'koboldcpp/Llama',
            fullName: 'koboldcpp/Llama',
            internalID: 'koboldcpp/Llama',
            provider: LLMProvider.Horde,
            format: LLMFormat.Horde,
            flags: [],
            parameters: OpenAIParameters,
            tokenizer: LLMTokenizer.Unknown,
        })
    })

    it('xcustom::: 은 설정의 customModels 에서 찾고, 없으면 알 수 없는 id 로 처리한다', () => {
        const custom = {
            id: 'xcustom:::abc',
            internalId: 'real-model',
            url: 'http://x',
            format: LLMFormat.Anthropic,
            tokenizer: LLMTokenizer.Claude,
            key: 'k',
            name: '내 모델',
            params: 'a=b',
            flags: [LLMFlags.hasPrefill],
        }
        const { catalog } = makeCatalog({ settings: { customModels: [custom] } })
        expect(catalog.getModelInfo('xcustom:::abc')).toEqual({
            id: 'xcustom:::abc',
            name: '내 모델',
            shortName: '내 모델',
            fullName: '내 모델',
            internalID: 'real-model',
            provider: LLMProvider.AsIs,
            format: LLMFormat.Anthropic,
            flags: [LLMFlags.hasPrefill],
            parameters: ['temperature', 'top_p', 'frequency_penalty', 'presence_penalty', 'repetition_penalty', 'min_p', 'top_a', 'top_k', 'thinking_tokens'],
            tokenizer: LLMTokenizer.Claude,
        })
        const missing = catalog.getModelInfo('xcustom:::nope')
        expect(missing.name).toBe('xcustom:::nope')
        expect(missing.provider).toBe(LLMProvider.AsIs)
        expect(missing.format).toBe(LLMFormat.OpenAICompatible)
    })

    it('pluginmodel::: 은 플러그인이 등록한 모델 객체를 그대로 돌려준다', () => {
        const pm: LLMModel = {
            id: 'pluginmodel:::p1', name: 'P1', provider: LLMProvider.AsIs, format: LLMFormat.Plugin,
            flags: [], parameters: [], tokenizer: LLMTokenizer.Unknown,
        }
        const { catalog, plugins } = makeCatalog({ plugins: [pm] })
        expect(catalog.getModelInfo('pluginmodel:::p1')).toBe(pm)
        // 플러그인 목록은 부를 때마다 읽는다
        const late: LLMModel = { ...pm, id: 'pluginmodel:::late', name: 'Late' }
        plugins.push(late)
        expect(catalog.getModelInfo('pluginmodel:::late')).toBe(late)
        // 없는 플러그인 모델은 알 수 없는 id
        const none = catalog.getModelInfo('pluginmodel:::none')
        expect(none.name).toBe('pluginmodel:::none')
        expect(none.provider).toBe(LLMProvider.AsIs)
    })

    it('알 수 없는 id 는 id 를 이름으로 쓰는 OpenAI 호환 모델', () => {
        const { catalog } = makeCatalog()
        expect(catalog.getModelInfo('some-random-model')).toEqual({
            id: 'some-random-model',
            name: 'some-random-model',
            shortName: 'some-random-model',
            fullName: 'some-random-model',
            internalID: 'some-random-model',
            provider: LLMProvider.AsIs,
            format: LLMFormat.OpenAICompatible,
            flags: [],
            parameters: OpenAIParameters,
            tokenizer: LLMTokenizer.Unknown,
        })
    })
})

describe('registerModelDynamic', () => {
    it('dynamicModelRegistry 가 거짓이면 아무것도 요청하지 않는다', async () => {
        const { catalog, fetchModelList } = makeCatalog({
            settings: { dynamicModelRegistry: false, openAIKey: 'k', claudeAPIKey: 'c', google: { accessToken: 't', projectId: '' } },
        })
        await catalog.registerModelDynamic()
        expect(fetchModelList).not.toHaveBeenCalled()
        expect(catalog.models.length).toBe(LISTED)
    })

    it('dynamicModelRegistry 가 정해지지 않은(undefined) 설정도 등록하지 않는다', async () => {
        const { catalog, fetchModelList } = makeCatalog({
            settings: { dynamicModelRegistry: undefined, openAIKey: 'k' },
        })
        await catalog.registerModelDynamic()
        expect(fetchModelList).not.toHaveBeenCalled()
    })

    it('키가 없으면 요청하지 않는다', async () => {
        const { catalog, fetchModelList } = makeCatalog()
        await catalog.registerModelDynamic()
        expect(fetchModelList).not.toHaveBeenCalled()
        expect(catalog.models.length).toBe(LISTED)
    })

    it('Google: 요청 주소, generateContent 를 지원하는 새 모델만 더한다', async () => {
        const { catalog, fetchModelList } = makeCatalog({
            settings: { google: { accessToken: 'TOKEN', projectId: '' } },
            fetch: respond({
                models: [
                    { name: 'models/gemini-new', displayName: 'New G', supportedGenerationMethods: ['generateContent', 'x'] },
                    { name: 'models/embed-1', displayName: 'Embed', supportedGenerationMethods: ['embedContent'] },
                    { name: 'models/gemini-2.5-pro', displayName: 'Pro', supportedGenerationMethods: ['generateContent'] },
                    { name: 'plainname', supportedGenerationMethods: ['generateContent'] },
                    { name: 'models/nomethods', displayName: 'N' },
                    { name: 'models/gemini-new', displayName: 'Again', supportedGenerationMethods: ['generateContent'] },
                ],
            }),
        })
        await catalog.registerModelDynamic()
        expect(fetchModelList).toHaveBeenCalledTimes(1)
        expect(fetchModelList).toHaveBeenCalledWith(
            'https://generativelanguage.googleapis.com/v1beta/models?key=TOKEN',
            { method: 'GET' },
        )
        const added = catalog.models.slice(LISTED)
        expect(added.map(m => m.id)).toEqual(['dynamic_google_gemini-new', 'dynamic_google_plainname'])
        expect(added[0]).toEqual({
            id: 'dynamic_google_gemini-new',
            name: 'New G',
            shortName: 'New G',
            fullName: 'New G',
            internalID: 'gemini-new',
            provider: LLMProvider.GoogleCloud,
            format: LLMFormat.GoogleCloud,
            flags: [
                LLMFlags.hasImageInput, LLMFlags.poolSupported, LLMFlags.hasAudioInput, LLMFlags.hasVideoInput,
                LLMFlags.hasStreaming, LLMFlags.requiresAlternateRole, LLMFlags.geminiThinking,
            ],
            parameters: ['thinking_tokens', 'temperature', 'top_k', 'top_p', 'presence_penalty', 'frequency_penalty'],
            tokenizer: LLMTokenizer.GoogleCloud,
        })
        expect(added[1].name).toBe('plainname')
        expect(added[1].internalID).toBe('plainname')
    })

    it('Google: 응답에 models 가 없으면 아무것도 더하지 않는다', async () => {
        const { catalog } = makeCatalog({
            settings: { google: { accessToken: 'T', projectId: '' } },
            fetch: respond({}),
        })
        await catalog.registerModelDynamic()
        expect(catalog.models.length).toBe(LISTED)
    })

    it('Anthropic: 요청 헤더, 새 모델만 더하고 recommended 는 참', async () => {
        const { catalog, fetchModelList } = makeCatalog({
            settings: { claudeAPIKey: 'KEY' },
            fetch: respond({
                data: [
                    { id: 'claude-opus-5', display_name: '이미 있음' },
                    { id: 'claude-new', display_name: 'Claude New' },
                    { id: 'claude-nodisp' },
                    { id: 'claude-opus-4-8', display_name: 'id 로 이미 있음' },
                ],
            }),
        })
        await catalog.registerModelDynamic()
        expect(fetchModelList).toHaveBeenCalledWith('https://api.anthropic.com/v1/models', {
            method: 'GET',
            headers: { 'anthropic-version': '2023-06-01', 'x-api-key': 'KEY' },
        })
        const added = catalog.models.slice(LISTED)
        expect(added.map(m => m.id)).toEqual(['dynamic_anthropic_claude-new', 'dynamic_anthropic_claude-nodisp'])
        expect(added[0]).toEqual({
            name: 'Claude New',
            id: 'dynamic_anthropic_claude-new',
            shortName: 'Claude New',
            fullName: 'Claude New',
            internalID: 'claude-new',
            provider: LLMProvider.Anthropic,
            format: LLMFormat.Anthropic,
            flags: [
                LLMFlags.hasImageInput, LLMFlags.hasFirstSystemPrompt, LLMFlags.hasStreaming,
                LLMFlags.claudeThinking, LLMFlags.claudeAdaptiveThinking,
            ],
            parameters: ['temperature', 'top_k', 'top_p', 'thinking_tokens'],
            tokenizer: LLMTokenizer.Claude,
            recommended: true,
        })
        expect(added[1].name).toBe('claude-nodisp')
    })

    it('OpenAI: gpt- 로 시작하는 새 모델과 Response API 짝을 더하고, 앞의 7개만 recommended', async () => {
        const data = [
            { id: 'o9-mini' },
            { id: 'gpt-5' },
            { id: 'gpt-4.1' },
            ...Array.from({ length: 9 }, (_, k) => ({ id: `gpt-n${k + 1}` })),
        ]
        const { catalog, fetchModelList } = makeCatalog({ settings: { openAIKey: 'OAI' }, fetch: respond({ data }) })
        await catalog.registerModelDynamic()
        expect(fetchModelList).toHaveBeenCalledWith('https://api.openai.com/v1/models', {
            method: 'GET',
            headers: { Authorization: 'Bearer OAI' },
        })
        const added = catalog.models.slice(LISTED)
        expect(added.length).toBe(18)
        expect(added.slice(0, 4).map(m => m.id)).toEqual(['gpt-n1', 'gpt-n1-response-api', 'gpt-n2', 'gpt-n2-response-api'])
        const a = added[0]
        expect(a).toEqual({
            id: 'gpt-n1',
            internalID: 'gpt-n1',
            name: 'gpt-n1',
            shortName: 'gpt-n1',
            fullName: 'gpt-n1',
            provider: LLMProvider.OpenAI,
            format: LLMFormat.OpenAICompatible,
            flags: [
                LLMFlags.hasStreaming, LLMFlags.OAICompletionTokens, LLMFlags.hasFullSystemPrompt,
                LLMFlags.hasImageInput, LLMFlags.DeveloperRole,
            ],
            parameters: [
                'temperature', 'top_p', 'frequency_penalty', 'presence_penalty', 'reasoning_effort', 'verbosity',
                'reasoning_effort_none', 'reasoning_effort_xhigh',
            ],
            tokenizer: LLMTokenizer.tiktokenO200Base,
            recommended: true,
        })
        const r = added[1]
        expect(r.format).toBe(LLMFormat.OpenAIResponseAPI)
        expect(r.name).toBe('gpt-n1 (Response API)')
        expect(r.fullName).toBe('gpt-n1 (Response API)')
        expect(r.shortName).toBe('gpt-n1')
        expect(r.internalID).toBe('gpt-n1')
        expect(r.recommended).toBe(false)
        expect(r.flags).toEqual([...a.flags, LLMFlags.hasPrefill])
        // i < 8 : n1..n7 은 recommended, n8, n9 는 아님
        const base = added.filter(m => m.format === LLMFormat.OpenAICompatible)
        expect(base.map(m => m.recommended)).toEqual([true, true, true, true, true, true, true, false, false])
    })

    it('OpenAI: 응답에 data 가 없으면 아무것도 더하지 않고 오류도 남기지 않는다', async () => {
        const logger = { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }
        const { catalog } = makeCatalog({ settings: { openAIKey: 'OAI' }, fetch: respond({ error: 'x' }), logger })
        await catalog.registerModelDynamic()
        expect(catalog.models.length).toBe(LISTED)
        expect(logger.error).not.toHaveBeenCalled()
    })

    it('같은 응답으로 여러 번 불러도 중복해서 더하지 않는다', async () => {
        const { catalog } = makeCatalog({
            settings: { openAIKey: 'OAI', claudeAPIKey: 'C', google: { accessToken: 'T', projectId: '' } },
            fetch: async (url) => ({
                json: async () => url.includes('googleapis')
                    ? { models: [{ name: 'models/g-x', displayName: 'GX', supportedGenerationMethods: ['generateContent'] }] }
                    : url.includes('anthropic')
                        ? { data: [{ id: 'c-x', display_name: 'CX' }] }
                        : { data: [{ id: 'gpt-zz' }] },
            }),
        })
        await catalog.registerModelDynamic()
        const afterFirst = catalog.models.length
        expect(afterFirst).toBe(LISTED + 1 + 1 + 2)
        await catalog.registerModelDynamic()
        expect(catalog.models.length).toBe(afterFirst)
    })

    it('Google 요청이 실패해도 오류를 남기고 Anthropic, OpenAI 는 계속한다 (요청 순서: Google, Anthropic, OpenAI)', async () => {
        const logger = { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }
        const calls: string[] = []
        const { catalog } = makeCatalog({
            settings: { openAIKey: 'OAI', claudeAPIKey: 'C', google: { accessToken: 'T', projectId: '' } },
            logger,
            fetch: async (url) => {
                calls.push(url)
                if (url.includes('googleapis')) {
                    throw new Error('network')
                }
                return { json: async () => (url.includes('anthropic') ? { data: [{ id: 'c-y' }] } : { data: [{ id: 'gpt-yy' }] }) }
            },
        })
        await catalog.registerModelDynamic()
        expect(calls).toEqual([
            'https://generativelanguage.googleapis.com/v1beta/models?key=T',
            'https://api.anthropic.com/v1/models',
            'https://api.openai.com/v1/models',
        ])
        expect(logger.error).toHaveBeenCalledTimes(1)
        expect(logger.error.mock.calls[0][0]).toBe('Error fetching Google models')
        expect(catalog.models.slice(LISTED).map(m => m.id)).toEqual(['dynamic_anthropic_c-y', 'gpt-yy', 'gpt-yy-response-api'])
    })

    it('Anthropic 요청이 실패하면 "Error fetching Anthropic models" 를 남긴다. OpenAI 실패는 남기지 않는다', async () => {
        const logger = { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }
        const { catalog } = makeCatalog({
            settings: { openAIKey: 'OAI', claudeAPIKey: 'C' },
            logger,
            fetch: async () => { throw new Error('boom') },
        })
        await catalog.registerModelDynamic()
        expect(logger.error).toHaveBeenCalledTimes(1)
        expect(logger.error.mock.calls[0][0]).toBe('Error fetching Anthropic models')
        expect(catalog.models.length).toBe(LISTED)
    })

    it('Google 응답 처리 중간에 오류가 나면 그 앞에서 더한 모델은 남는다', async () => {
        const { catalog } = makeCatalog({
            settings: { google: { accessToken: 'T', projectId: '' } },
            fetch: respond({
                models: [
                    { name: 'models/ok-1', displayName: 'OK1', supportedGenerationMethods: ['generateContent'] },
                    { name: 123, supportedGenerationMethods: ['generateContent'] },
                    { name: 'models/ok-2', displayName: 'OK2', supportedGenerationMethods: ['generateContent'] },
                ],
            }),
        })
        await catalog.registerModelDynamic()
        expect(catalog.models.slice(LISTED).map(m => m.id)).toEqual(['dynamic_google_ok-1'])
    })

    it('등록한 모델은 getModelInfo 로 찾을 수 있다', async () => {
        const { catalog } = makeCatalog({
            settings: { claudeAPIKey: 'C' },
            fetch: respond({ data: [{ id: 'claude-zz', display_name: 'ZZ' }] }),
        })
        await catalog.registerModelDynamic()
        const info = catalog.getModelInfo('dynamic_anthropic_claude-zz')
        expect(info.internalID).toBe('claude-zz')
        expect(info.name).toBe('ZZ')
    })
})

describe('getModelList', () => {
    const plugin = (id: string): LLMModel => ({
        id, name: id, provider: LLMProvider.AsIs, format: LLMFormat.Plugin,
        flags: [], parameters: [], tokenizer: LLMTokenizer.Unknown,
    })

    it('recommendedOnly 는 recommended 가 참인 것만 돌려주고 플러그인 모델도 이 사본에만 더한다', () => {
        const { catalog } = makeCatalog({ plugins: [plugin('pluginmodel:::a')] })
        const list = catalog.getModelList<false>({ recommendedOnly: true })
        expect(list.length).toBe(61 + 1)
        expect(list[list.length - 1].id).toBe('pluginmodel:::a')
        expect(catalog.models.length).toBe(LISTED)
    })

    it('인자 없이 부르면 목록 배열 자체를 돌려주고, 플러그인 모델을 목록에 더한다 (부를 때마다 중복해서 더해진다)', () => {
        const { catalog } = makeCatalog({ plugins: [plugin('pluginmodel:::a'), plugin('pluginmodel:::b')] })
        const first = catalog.getModelList()
        expect(first).toBe(catalog.models)
        expect(first.length).toBe(LISTED + 2)
        const second = catalog.getModelList()
        expect(second.length).toBe(LISTED + 4)
        expect(catalog.models.slice(LISTED).map(m => m.id)).toEqual([
            'pluginmodel:::a', 'pluginmodel:::b', 'pluginmodel:::a', 'pluginmodel:::b',
        ])
    })

    it('플러그인 모델이 없으면 목록은 그대로', () => {
        const { catalog } = makeCatalog()
        expect(catalog.getModelList().length).toBe(LISTED)
        expect(catalog.getModelList({ groupedByProvider: false }).length).toBe(LISTED)
    })

    it('groupedByProvider: 공급자 이름별로 묶고 AsIs·NanoGPT 는 항목마다 @as-is 그룹, 플러그인 그룹은 마지막', () => {
        const pm = plugin('pluginmodel:::a')
        const { catalog } = makeCatalog({ plugins: [pm] })
        const groups = catalog.getModelList({ groupedByProvider: true })
        expect(groups.map(g => g.providerName)).toEqual([
            'OpenAI', 'Anthropic', 'AWS',
            '@as-is', '@as-is', '@as-is',
            'MistralAI', 'Google Cloud',
            '@as-is',
            'NovelList', 'Cohere', 'NovelAI', 'Ollama', 'DeepSeek', 'DeepInfra',
            '@as-is', '@as-is', '@as-is',
            'For Developer', 'Vertex AI', 'Plugins',
        ])
        const byName = (n: string) => groups.find(g => g.providerName === n)!
        expect(byName('OpenAI').models.length).toBe(111)
        expect(byName('Google Cloud').models.length).toBe(50)
        expect(byName('Vertex AI').models.length).toBe(50)
        expect(byName('Anthropic').models.length).toBe(31)
        expect(groups[3].models.map(m => m.id)).toEqual(['ooba'])
        expect(groups[4].models.map(m => m.id)).toEqual(['mancer'])
        expect(groups[5].models.map(m => m.id)).toEqual(['openrouter'])
        expect(byName('Plugins').models).toEqual([pm])
        // 묶기는 목록을 바꾸지 않는다
        expect(catalog.models.length).toBe(LISTED)
    })

    it('groupedByProvider: 플러그인 모델이 없으면 플러그인 그룹이 없다', () => {
        const { catalog } = makeCatalog()
        const groups = catalog.getModelList({ groupedByProvider: true })
        expect(groups[groups.length - 1].providerName).toBe('Vertex AI')
    })

    it('groupedByProvider + recommendedOnly', () => {
        const { catalog } = makeCatalog()
        const groups = catalog.getModelList({ groupedByProvider: true, recommendedOnly: true })
        const total = groups.reduce((n, g) => n + g.models.length, 0)
        expect(total).toBe(61)
        expect(groups.every(g => g.models.every(m => m.recommended))).toBe(true)
    })
})
