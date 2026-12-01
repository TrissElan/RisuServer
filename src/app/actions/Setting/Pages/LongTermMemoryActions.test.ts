import { describe, expect, it } from 'vitest'
import { createActionRegistry } from '../../../session/actions'
import { createTestSession } from '../../../session/session.testkit'
import { LONG_TERM_MEMORY_ACTION as A, registerLongTermMemoryActions } from './LongTermMemoryActions'

describe('LongTermMemoryActions', () => {
    function setup() {
        const t = createTestSession()
        const registry = createActionRegistry({ logger: t.logger })
        registerLongTermMemoryActions(registry, { getDatabase: () => t.db })
        const run = async (name: string, args: unknown = null, input: unknown = null) => {
            const r = registry.start(t.session, name, args, input)
            if (r.status === 'started') {
                await r.done
            }
            return r
        }
        return { t, run }
    }

    it('HypaV3 켜기, 요약 비율 변경(합≤1 자동 보정), 프리셋 추가·전환이 동작한다', async () => {
        const { t, run } = setup()
        await run(A.toggleHypaV3, null, true)
        expect(t.db.hypaV3).toBe(true)
        expect(t.db.hypaV3Presets.length).toBeGreaterThanOrEqual(1)

        await run(A.setNumberField, { field: 'memoryTokensRatio' }, '0.35')
        await run(A.setNumberField, { field: 'maxChatsPerSummary' }, '8')
        expect(t.db.hypaV3Presets[0].settings.memoryTokensRatio).toBe(0.35)
        expect(t.db.hypaV3Presets[0].settings.maxChatsPerSummary).toBe(8)

        // recent + similar > 1 이 되면 자동 보정된다
        await run(A.setNumberField, { field: 'recentMemoryRatio' }, '0.7')
        await run(A.setNumberField, { field: 'similarMemoryRatio' }, '0.6')
        const s = t.db.hypaV3Presets[0].settings
        expect(s.recentMemoryRatio + s.similarMemoryRatio).toBeLessThanOrEqual(1.0001)

        await run(A.addPreset)
        expect(t.db.hypaV3Presets).toHaveLength(2)
        expect(t.db.hypaV3PresetId).toBe(1)
    })

    it('프롬프트 템플릿 블록 추가·역할 변경·내용 수정·순서 이동·삭제가 ChatML 문자열로 저장된다', async () => {
        const { t, run } = setup()
        await run(A.toggleHypaV3, null, true)

        // 기본 2블록(user={{slot}}, system=기본)에 새 블록 추가
        await run(A.addPromptBlock, { target: 'summary', preset: 'plain' })
        await run(A.setPromptBlockRole, { target: 'summary', index: 2 }, 'assistant')
        await run(A.setPromptBlockContent, { target: 'summary', index: 2 }, '알겠습니다. 요약:')
        await run(A.movePromptBlock, { target: 'summary', index: 1, dir: -1 })

        const saved = t.db.hypaV3Presets[0].settings.summarizationPrompt
        expect(saved).toContain('<|im_start|>system\n')
        expect(saved).toContain('<|im_start|>user\n{{slot}}<|im_end|>')
        expect(saved).toContain('<|im_start|>assistant\n알겠습니다. 요약:<|im_end|>')

        // 이동 검증: system 블록이 user({{slot}}) 앞으로 갔는지
        expect(saved.indexOf('<|im_start|>system')).toBeLessThan(saved.indexOf('<|im_start|>user'))

        await run(A.removePromptBlock, { target: 'summary', index: 2 })
        expect(t.db.hypaV3Presets[0].settings.summarizationPrompt).not.toContain('알겠습니다. 요약:')
    })
})
