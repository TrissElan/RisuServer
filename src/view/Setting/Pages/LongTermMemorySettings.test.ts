import { describe, expect, it } from 'vitest'
import { longTermMemoryLocalState } from '../../../app/actions/Setting/Pages/LongTermMemoryActions'
import { createHypaV3Preset } from '../../../domain/memory'
import { createTestView } from '../../core/view.testkit'
import { LongTermMemorySettings } from './LongTermMemorySettings'

describe('LongTermMemorySettings', () => {
    it('요약 비율 탭과 프롬프트 템플릿 탭을 렌더링한다', async () => {
        const t = createTestView({
            db: {
                hypaV3: true,
                hypaV3PresetId: 0,
                hypaV3Presets: [createHypaV3Preset('기본 프리셋', { memoryTokensRatio: 0.3, recentMemoryRatio: 0.5, similarMemoryRatio: 0.3 })],
            } as never,
        })

        const ratiosHtml = (await LongTermMemorySettings({}, t.ctx)).html
        expect(ratiosHtml).toContain('장기기억 (HypaV3)')
        expect(ratiosHtml).toContain('장기기억 토큰 비율')
        expect(ratiosHtml).toContain('30%')
        expect(ratiosHtml).toContain('무작위 기억 비율')
        expect(ratiosHtml).toContain('20%')

        longTermMemoryLocalState(t.session.local).subTab.set('prompts')
        const promptsHtml = (await LongTermMemorySettings({}, t.ctx)).html
        expect(promptsHtml).toContain('요약 프롬프트 (Summarization)')
        expect(promptsHtml).toContain('재요약 프롬프트 (Re-Summarization)')
        expect(promptsHtml).toContain('{{slot}}')
        expect(promptsHtml).toContain('프롬프트 블록 추가')
    })
})
