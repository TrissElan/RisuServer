import { describe, expect, it } from 'vitest'
import { illustrationSettingsLocalState } from '../../../app/actions/Setting/Pages/IllustrationSettingsActions'
import { createTestView } from '../../core/view.testkit'
import { IllustrationSettings } from './IllustrationSettings'

describe('IllustrationSettings 화면 렌더링', () => {
    it('기본 설정·그림체 프리셋·참고 사진·보관함 4개 탭이 오류 없이 렌더링된다', async () => {
        const t = createTestView()
        for (const tab of ['general', 'presets', 'references', 'gallery'] as const) {
            illustrationSettingsLocalState(t.session.local).activeTab.set(tab)
            const out = await IllustrationSettings({}, t.ctx)
            expect(out.html).toContain('삽화 관리')
        }
    })
})
