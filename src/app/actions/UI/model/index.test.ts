import { describe, expect, it } from 'vitest'
import { createActionRegistry } from '../../../session/actions'
import { createTestSession } from '../../../session/session.testkit'
import { registerUiModelActions } from './index'
import { MODEL_GRID_ACTION } from './ModelGridActions'
import { MODEL_LIST_ACTION } from './ModelListActions'
import { NANOGPT_DASHBOARD_ACTION } from './NanoGPTDashboardActions'
import { NANOGPT_PROVIDER_PICKER_ACTION } from './NanoGPTProviderPickerActions'
import { OPENROUTER_PROVIDER_LIST_ACTION } from './OpenrouterProviderListActions'
import { setupModelActions } from './model.testkit'

describe('registerUiModelActions', () => {
    it('동작 20개를 한 번씩 등록한다', () => {
        const s = setupModelActions()
        const expected = [
            ...Object.values(MODEL_LIST_ACTION),
            ...Object.values(MODEL_GRID_ACTION),
            ...Object.values(NANOGPT_DASHBOARD_ACTION),
            ...Object.values(NANOGPT_PROVIDER_PICKER_ACTION),
            ...Object.values(OPENROUTER_PROVIDER_LIST_ACTION),
        ]
        expect(expected).toHaveLength(20)
        expect([...s.registry.names()].filter((n) => !n.startsWith('test/')).sort()).toEqual([...expected].sort())
    })

    it('같은 곳에 두 번 등록하면 중복 오류이다', () => {
        const t = createTestSession()
        const registry = createActionRegistry({ logger: t.logger })
        const deps = {
            logger: t.logger,
            getDatabase: () => t.db,
            remote: { horde: { getHordeModels: async () => [] }, nanoGPT: { getNanoGPTBalance: async () => null, getNanoGPTSubscription: async () => null, getNanoGPTModelProviders: async () => null } },
        }
        registerUiModelActions(registry, deps)
        expect(() => registerUiModelActions(registry, deps)).toThrow('이미 등록된 동작이다')
    })

    it('이름은 원본 경로#핸들러 모양이다', () => {
        const s = setupModelActions()
        for (const name of s.registry.names().filter((n) => !n.startsWith('test/'))) {
            expect(name).toMatch(/^lib\/UI\/(ModelList|ModelGrid|NanoGPTDashboard|NanoGPTProviderPicker|OpenrouterProviderList)\.svelte#[A-Za-z0-9_$]+$/)
        }
    })
})
