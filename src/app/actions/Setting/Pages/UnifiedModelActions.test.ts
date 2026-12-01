import { describe, expect, it } from 'vitest'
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
})
