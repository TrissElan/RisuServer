import { describe, expect, it } from 'vitest'
import { getGenerationModelString } from './modelString'
import type { ModelStringSettings } from './modelString'

function db(over: Partial<ModelStringSettings> = {}): ModelStringSettings {
    return {
        aiModel: 'gpt4o',
        reverseProxyOobaMode: false,
        customProxyRequestModel: 'my-proxy-model',
        openrouterRequestModel: 'meta/llama',
        nanogptRequestModelName: 'Nano Name',
        nanogptRequestModel: 'nano-id',
        nanogptUseSubscriptionEndpoint: false,
        ollamaCloudModelName: 'Cloud Name',
        ollamaCloudModel: 'cloud-id',
        ollamaModelName: 'Local Name',
        ollamaModel: 'local-id',
        ...over,
    }
}

describe('getGenerationModelString', () => {
    it('이름이 없으면 설정의 aiModel 을 쓰고, 특수 모델이 아니면 그대로', () => {
        expect(getGenerationModelString(db())).toBe('gpt4o')
        expect(getGenerationModelString(db(), 'claude-x')).toBe('claude-x')
    })

    it('reverse_proxy: custom- + 요청 모델, Ooba 모드면 custom-ooba', () => {
        expect(getGenerationModelString(db({ aiModel: 'reverse_proxy' }))).toBe('custom-my-proxy-model')
        expect(getGenerationModelString(db({ aiModel: 'reverse_proxy', reverseProxyOobaMode: true }))).toBe('custom-ooba')
        expect(getGenerationModelString(db(), 'reverse_proxy')).toBe('custom-my-proxy-model')
    })

    it('reverse_proxy 에서 요청 모델이 없으면 undefined 가 글자로 붙는다 (원본 동작)', () => {
        expect(getGenerationModelString(db({ aiModel: 'reverse_proxy', customProxyRequestModel: undefined as unknown as string })))
            .toBe('custom-undefined')
    })

    it('openrouter: openrouter- + 요청 모델', () => {
        expect(getGenerationModelString(db({ aiModel: 'openrouter' }))).toBe('openrouter-meta/llama')
    })

    it('nanogpt: 이름이 있으면 이름, 없으면 id, 구독 엔드포인트면 [SUB]', () => {
        expect(getGenerationModelString(db({ aiModel: 'nanogpt' }))).toBe('NanoGPT Nano Name')
        expect(getGenerationModelString(db({ aiModel: 'nanogpt', nanogptRequestModelName: '' }))).toBe('NanoGPT nano-id')
        expect(getGenerationModelString(db({ aiModel: 'nanogpt', nanogptUseSubscriptionEndpoint: true }))).toBe('NanoGPT Nano Name [SUB]')
        expect(getGenerationModelString(db({ aiModel: 'nanogpt', nanogptRequestModelName: '', nanogptRequestModel: '' }))).toBe('NanoGPT ')
    })

    it('ollama: 이름을 명시하면 Local/Cloud 를 구분', () => {
        expect(getGenerationModelString(db(), 'ollama-hosted')).toBe('Ollama Local Local Name')
        expect(getGenerationModelString(db(), 'ollama-cloud')).toBe('Ollama Cloud Cloud Name')
        expect(getGenerationModelString(db({ ollamaModelName: '' }), 'ollama-hosted')).toBe('Ollama Local local-id')
        expect(getGenerationModelString(db({ ollamaCloudModelName: '' }), 'ollama-cloud')).toBe('Ollama Cloud cloud-id')
    })

    it('ollama: 이름 없이 설정의 aiModel 이 ollama-cloud 이면 Local 로 나온다 (원본 동작: name 이 비어 있어 Cloud 판정이 거짓)', () => {
        expect(getGenerationModelString(db({ aiModel: 'ollama-cloud' }))).toBe('Ollama Local Local Name')
        expect(getGenerationModelString(db({ aiModel: 'ollama-hosted' }))).toBe('Ollama Local Local Name')
    })

    it('이름이 설정의 aiModel 보다 우선', () => {
        expect(getGenerationModelString(db({ aiModel: 'openrouter' }), 'gpt4')).toBe('gpt4')
    })

    it('빈 문자열 이름은 ?? 가 대체하지 않아 그대로 빈 문자열', () => {
        expect(getGenerationModelString(db(), '')).toBe('')
    })
})
