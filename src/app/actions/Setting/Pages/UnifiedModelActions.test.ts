import { describe, expect, it } from 'vitest'
import { LLMFlags } from '../../../../domain/llm'
import { createActionRegistry } from '../../../session/actions'
import { createTestSession } from '../../../session/session.testkit'
import {
    UNIFIED_MODEL_ACTION as A,
    registerUnifiedModelActions,
    unifiedModelLocalState,
} from './UnifiedModelActions'

describe('UnifiedModelActions', () => {
    function setup() {
        const t = createTestSession()
        const registry = createActionRegistry({ logger: t.logger })
        let seq = 0
        registerUnifiedModelActions(registry, {
            getDatabase: () => t.db,
            ids: { uuid: () => `um-${++seq}` },
            testUnifiedModel: async (_s, m) => ({ ok: true, message: `tested:${m.format}:${m.model}` }),
        })
        const run = async (name: string, args: unknown = null, input: unknown = null) => {
            const r = registry.start(t.session, name, args, input)
            if (r.status === 'started') {
                await r.done
            }
            return r
        }
        return { t, run }
    }

    it('새 모델 추가 시 해당 분류의 빈 전역 슬롯을 자동 연결하고 편집으로 연다', async () => {
        const { t, run } = setup()
        await run(A.addModel)
        expect(t.db.unifiedModels).toHaveLength(1)
        expect(t.db.unifiedModels![0].id).toBe('um-1')
        expect(t.db.unifiedModelSlots?.textMain).toBe('um-1')
        expect(unifiedModelLocalState(t.session.local).editingId.get()).toBe('um-1')
    })

    it('포맷 변경 시 기본 주소를 자동 갱신하고 useFullUrl 을 토글할 수 있다', async () => {
        const { t, run } = setup()
        await run(A.addModel)
        await run(A.setField, { id: 'um-1', field: 'format' }, 'gemini')
        expect(t.db.unifiedModels![0].format).toBe('gemini')
        expect(t.db.unifiedModels![0].baseUrl).toBe('https://generativelanguage.googleapis.com/v1beta')

        await run(A.setField, { id: 'um-1', field: 'useFullUrl' }, true)
        await run(A.setField, { id: 'um-1', field: 'baseUrl' }, 'https://custom.gateway/raw')
        expect(t.db.unifiedModels![0].useFullUrl).toBe(true)
        expect(t.db.unifiedModels![0].baseUrl).toBe('https://custom.gateway/raw')
    })

    it('복제·테스트·삭제 및 기존 모델 설정 숨김 토글이 동작한다', async () => {
        const { t, run } = setup()
        await run(A.addModel)
        await run(A.setField, { id: 'um-1', field: 'model' }, 'gpt-4o')
        await run(A.testModel, { id: 'um-1' })
        expect(unifiedModelLocalState(t.session.local).testResult.get()).toEqual({
            id: 'um-1',
            ok: true,
            message: 'tested:openai-chat:gpt-4o',
        })

        await run(A.duplicateModel, { id: 'um-1' })
        expect(t.db.unifiedModels).toHaveLength(2)

        const removePromise = run(A.removeModel, { id: 'um-1' })
        await Promise.resolve()
        t.session.stores.alertStore.set({ type: 'none', msg: 'yes' })
        await removePromise
        expect(t.db.unifiedModels).toHaveLength(1)
        expect(t.db.unifiedModelSlots?.textMain).toBe('')

        await run(A.toggleLegacySettings, null, true)
        expect(t.db.showLegacyModelSettings).toBe(true)
    })

    it('API 키는 빈 값으로 덮어써지지 않고 clearApiKey 로만 삭제된다', async () => {
        const { t, run } = setup()
        await run(A.addModel)
        await run(A.setField, { id: 'um-1', field: 'apiKey' }, 'sk-secret-999')
        expect(t.db.unifiedModels![0].apiKey).toBe('sk-secret-999')
        await run(A.setField, { id: 'um-1', field: 'apiKey' }, '')
        expect(t.db.unifiedModels![0].apiKey).toBe('sk-secret-999')
        await run(A.clearApiKey, { id: 'um-1' })
        expect(t.db.unifiedModels![0].apiKey).toBe('')
    })

    it('공용 API 키 추가·이름/값 수정·모델 연결 및 삭제 시 모델 참조가 해제된다', async () => {
        const { t, run } = setup()
        await run(A.addPoolKey)
        expect(t.db.apiKeyPool).toHaveLength(1)
        const keyId = t.db.apiKeyPool![0].id
        await run(A.setPoolKeyName, { id: keyId }, 'Anthropic 공용')
        await run(A.setPoolKeyValue, { id: keyId }, 'sk-ant-shared-9876')
        await run(A.setPoolKeyValue, { id: keyId }, '')
        expect(t.db.apiKeyPool![0]).toEqual({ id: keyId, name: 'Anthropic 공용', key: 'sk-ant-shared-9876' })

        await run(A.addModel)
        const modelId = t.db.unifiedModels![0].id
        await run(A.setField, { id: modelId, field: 'apiKeyRef' }, keyId)
        expect(t.db.unifiedModels![0].apiKeyRef).toBe(keyId)

        const removePromise = run(A.removePoolKey, { id: keyId })
        await Promise.resolve()
        t.session.stores.alertStore.set({ type: 'none', msg: 'yes' })
        await removePromise
        expect(t.db.apiKeyPool).toHaveLength(0)
        expect(t.db.unifiedModels![0].apiKeyRef).toBe('')
    })

    it('추론 강도·고급 파라미터를 저장하고 이종 포맷 전환 시 추론 필드를 초기화한다', async () => {
        const { t, run } = setup()
        await run(A.addModel)
        await run(A.setField, { id: 'um-1', field: 'reasoningEffort' }, 'high')
        await run(A.setField, { id: 'um-1', field: 'additionalParams' }, 'route=fallback\nprovider.allow_fallbacks=true')
        expect(t.db.unifiedModels![0].reasoningEffort).toBe('high')
        expect(t.db.unifiedModels![0].additionalParams).toBe('route=fallback\nprovider.allow_fallbacks=true')

        // OpenAI Chat -> OpenAI Responses 전환은 reasoningEffort 유지
        await run(A.setField, { id: 'um-1', field: 'format' }, 'openai-responses')
        expect(t.db.unifiedModels![0].reasoningEffort).toBe('high')

        // Anthropic 전환 시 초기화 후 예산·적응형 설정
        await run(A.setField, { id: 'um-1', field: 'format' }, 'anthropic')
        expect(t.db.unifiedModels![0].reasoningEffort).toBeUndefined()
        await run(A.setField, { id: 'um-1', field: 'thinkingMode' }, 'budget')
        await run(A.setField, { id: 'um-1', field: 'thinkingBudget' }, '4096')
        expect(t.db.unifiedModels![0].thinkingMode).toBe('budget')
        expect(t.db.unifiedModels![0].thinkingBudget).toBe(4096)

        // Gemini 전환 시 초기화 후 레벨 설정
        await run(A.setField, { id: 'um-1', field: 'format' }, 'gemini')
        expect(t.db.unifiedModels![0].thinkingMode).toBeUndefined()
        expect(t.db.unifiedModels![0].thinkingBudget).toBeUndefined()
        await run(A.setField, { id: 'um-1', field: 'thinkingMode' }, 'level')
        await run(A.setField, { id: 'um-1', field: 'reasoningEffort' }, 'medium')
        expect(t.db.unifiedModels![0].thinkingMode).toBe('level')
        expect(t.db.unifiedModels![0].reasoningEffort).toBe('medium')
    })

    it('모델별 플래그(toggleFlag)와 systemPromptMode 를 설정할 수 있으며 커스텀 설정은 포맷 변경 시에도 유지된다', async () => {
        const { t, run } = setup()
        await run(A.addModel)
        expect(t.db.unifiedModels![0].systemPromptMode).toBe('full')
        expect(t.db.unifiedModels![0].flags).not.toContain(LLMFlags.hasImageInput)

        await run(A.toggleFlag, { id: 'um-1', flag: LLMFlags.mustStartWithUserInput })
        await run(A.toggleFlag, { id: 'um-1', flag: LLMFlags.requiresAlternateRole })
        expect(t.db.unifiedModels![0].flags).toContain(LLMFlags.mustStartWithUserInput)
        expect(t.db.unifiedModels![0].flags).toContain(LLMFlags.requiresAlternateRole)

        await run(A.setField, { id: 'um-1', field: 'systemPromptMode' }, 'mergeTop')
        expect(t.db.unifiedModels![0].systemPromptMode).toBe('mergeTop')
        expect(t.db.unifiedModels![0].flags).not.toContain(LLMFlags.hasFullSystemPrompt)

        // 커스텀 설정이 있으므로 포맷을 바꿔도 유지된다
        await run(A.setField, { id: 'um-1', field: 'format' }, 'anthropic')
        expect(t.db.unifiedModels![0].systemPromptMode).toBe('mergeTop')
        expect(t.db.unifiedModels![0].flags).toContain(LLMFlags.mustStartWithUserInput)
    })
})
