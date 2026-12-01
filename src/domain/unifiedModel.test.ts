import { describe, expect, it } from 'vitest'
import {
    createEmptyUnifiedModel,
    maskApiKey,
    parseUnifiedAdditionalParams,
    resolveUnifiedModelApiKey,
    resolveUnifiedModelUrl,
    resolveUnifiedSlotModel,
    resolveUnifiedTextModel,
} from './unifiedModel'
import type { UnifiedModel } from './unifiedModel'

describe('resolveUnifiedModelUrl', () => {
    it('Text 4종 포맷에서 앞 주소(v1/v1beta)만 넣으면 뒷경로를 자동 결합한다', () => {
        expect(resolveUnifiedModelUrl({ format: 'openai-chat', baseUrl: 'https://proxy.test/v1', model: 'gpt-4o' }))
            .toBe('https://proxy.test/v1/chat/completions')
        expect(resolveUnifiedModelUrl({ format: 'openai-chat', baseUrl: 'https://proxy.test/v1/', model: 'gpt-4o' }))
            .toBe('https://proxy.test/v1/chat/completions')
        expect(resolveUnifiedModelUrl({ format: 'openai-responses', baseUrl: 'https://proxy.test/v1', model: 'gpt-5' }))
            .toBe('https://proxy.test/v1/responses')
        expect(resolveUnifiedModelUrl({ format: 'anthropic', baseUrl: 'https://proxy.test/v1', model: 'claude-sonnet-4-5' }))
            .toBe('https://proxy.test/v1/messages')
        expect(resolveUnifiedModelUrl({ format: 'gemini', baseUrl: 'https://proxy.test/v1beta', model: 'gemini-2.5-pro' }))
            .toBe('https://proxy.test/v1beta/models/gemini-2.5-pro:generateContent')
        expect(resolveUnifiedModelUrl({ format: 'gemini', baseUrl: 'https://proxy.test/v1beta', model: 'gemini-2.5-pro' }, { streaming: true }))
            .toBe('https://proxy.test/v1beta/models/gemini-2.5-pro:streamGenerateContent')
    })

    it('이미지·TTS·임베딩 포맷에서도 뒷경로를 자동 결합하고 중복을 방지한다', () => {
        expect(resolveUnifiedModelUrl({ format: 'openai-images', baseUrl: 'https://img.test/v1', model: 'gpt-image-1' }))
            .toBe('https://img.test/v1/images/generations')
        expect(resolveUnifiedModelUrl({ format: 'openai-images', baseUrl: 'https://img.test/v1/images/generations', model: 'gpt-image-1' }))
            .toBe('https://img.test/v1/images/generations')
        expect(resolveUnifiedModelUrl({ format: 'webui', baseUrl: 'http://127.0.0.1:7860', model: '' }))
            .toBe('http://127.0.0.1:7860/sdapi/v1/txt2img')
        expect(resolveUnifiedModelUrl({ format: 'openai-speech', baseUrl: 'https://tts.test/v1', model: 'tts-1' }))
            .toBe('https://tts.test/v1/audio/speech')
        expect(resolveUnifiedModelUrl({ format: 'elevenlabs', baseUrl: 'https://api.elevenlabs.io/v1', model: '', ttsVoice: 'voice-1' }))
            .toBe('https://api.elevenlabs.io/v1/text-to-speech/voice-1')
        expect(resolveUnifiedModelUrl({ format: 'openai-embeddings', baseUrl: 'https://emb.test/v1', model: 'bge-m3' }))
            .toBe('https://emb.test/v1/embeddings')
        expect(resolveUnifiedModelUrl({ format: 'openai-embeddings', baseUrl: 'https://emb.test/v1/embeddings', model: 'bge-m3' }))
            .toBe('https://emb.test/v1/embeddings')
    })

    it('useFullUrl 체크박스가 켜지면 입력한 전체 주소를 가공 없이 그대로 사용한다', () => {
        expect(resolveUnifiedModelUrl({
            format: 'openai-chat',
            baseUrl: 'https://custom.gateway.example/api/my-special-endpoint?api-version=2025',
            useFullUrl: true,
            model: 'gpt-4o',
        })).toBe('https://custom.gateway.example/api/my-special-endpoint?api-version=2025')
        expect(resolveUnifiedModelUrl({
            format: 'gemini',
            baseUrl: 'https://custom.gateway.example/gemini-direct',
            useFullUrl: true,
            model: 'gemini-2.5-pro',
        }, { streaming: true })).toBe('https://custom.gateway.example/gemini-direct')
        expect(resolveUnifiedModelUrl({
            format: 'openai-embeddings',
            baseUrl: 'https://custom.gateway.example/embed',
            useFullUrl: true,
            model: 'bge-m3',
        })).toBe('https://custom.gateway.example/embed')
    })
})

describe('resolveUnifiedTextModel / resolveUnifiedSlotModel', () => {
    const mainModel: UnifiedModel = { ...createEmptyUnifiedModel('m1', 'text', 'openai-chat'), name: 'Main' }
    const subModel: UnifiedModel = { ...createEmptyUnifiedModel('m2', 'text', 'anthropic'), name: 'Sub' }
    const chatOverride: UnifiedModel = { ...createEmptyUnifiedModel('m3', 'text', 'gemini'), name: 'ChatMain' }
    const embModel: UnifiedModel = { ...createEmptyUnifiedModel('e1', 'embedding', 'openai-embeddings'), name: 'Emb' }

    const db = {
        unifiedModels: [mainModel, subModel, chatOverride, embModel],
        unifiedModelSlots: { textMain: 'm1', textSub: 'm2', embedding: 'e1' },
    }

    it('채팅 바인딩이 있으면 채팅 모델을 우선 사용하고 없으면 전역 슬롯을 따른다', () => {
        expect(resolveUnifiedTextModel(db, { unifiedModelBinding: { main: 'm3' } }, 'model')?.id).toBe('m3')
        expect(resolveUnifiedTextModel(db, {}, 'model')?.id).toBe('m1')
        expect(resolveUnifiedTextModel(db, {}, 'submodel')?.id).toBe('m2')
        expect(resolveUnifiedTextModel(db, {}, 'memory')?.id).toBe('m2')
        expect(resolveUnifiedSlotModel(db, 'embedding')?.id).toBe('e1')
        expect(resolveUnifiedSlotModel(db, 'image')).toBeUndefined()
    })

    it('공용 API 키 풀(apiKeyRef)을 우선 해결하고 없으면 개별 apiKey 를 쓰며 마스킹은 끝 4자리만 보인다', () => {
        const poolDb = {
            apiKeyPool: [{ id: 'k1', name: 'OpenAI 공용', key: 'sk-pool-secret-1234' }],
        }
        expect(resolveUnifiedModelApiKey(poolDb, { apiKeyRef: 'k1', apiKey: 'sk-inline' })).toBe('sk-pool-secret-1234')
        expect(resolveUnifiedModelApiKey(poolDb, { apiKeyRef: 'missing', apiKey: 'sk-inline' })).toBe('sk-inline')
        expect(resolveUnifiedModelApiKey(poolDb, { apiKey: 'sk-inline' })).toBe('sk-inline')
        expect(maskApiKey('sk-pool-secret-1234')).toBe('••••1234')
        expect(maskApiKey('short')).toBe('••••')
        expect(maskApiKey('')).toBe('미설정')
    })

    it('고급 설정(additionalParams) 문자열을 주석·빈 줄 제외하고 key=value 쌍으로 파싱한다', () => {
        const raw = [
            '# OpenRouter fallback 설정',
            'route = fallback',
            'models=json::["anthropic/claude-sonnet-4","openai/gpt-4o"]',
            '// 공급자 우선순위',
            'provider=json::{"order":["Anthropic","Google"],"allow_fallbacks":true}',
            'header::X-Title=RisuServer',
            'invalid-line-without-equals',
            '',
        ].join('\n')
        expect(parseUnifiedAdditionalParams(raw)).toEqual([
            ['route', 'fallback'],
            ['models', 'json::["anthropic/claude-sonnet-4","openai/gpt-4o"]'],
            ['provider', 'json::{"order":["Anthropic","Google"],"allow_fallbacks":true}'],
            ['header::X-Title', 'RisuServer'],
        ])
        expect(parseUnifiedAdditionalParams('')).toEqual([])
    })
})
