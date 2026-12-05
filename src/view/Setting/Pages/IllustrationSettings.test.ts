import { describe, expect, it } from 'vitest'
import { illustrationSettingsLocalState } from '../../../app/actions/Setting/Pages/IllustrationSettingsActions'
import { defaultIllustrationSettings } from '../../../domain/illustration'
import { createTestView } from '../../core/view.testkit'
import { IllustrationSettings } from './IllustrationSettings'

describe('IllustrationSettings 화면 렌더링', () => {
    it('기본 설정·그림체 프리셋·참고 사진·보관함 4개 탭이 오류 없이 렌더링된다', async () => {
        const t = createTestView()
        for (const tab of ['general', 'presets', 'references', 'gallery'] as const) {
            illustrationSettingsLocalState(t.session.local).activeTab.set(tab)
            const out = await IllustrationSettings({}, t.ctx)
            expect(out.html).toContain('삽화 관리')
            if (tab === 'general') {
                expect(out.html).toContain('시드 고정 모드')
                expect(out.html).toContain('태그 자동 보정 규칙')
            } else if (tab === 'presets') {
                expect(out.html).toContain('기본 프리셋 불러오기')
                expect(out.html).toContain('애니 기본 (고품질)')
            } else if (tab === 'references') {
                expect(out.html).toContain('트리거 조건 테스트')
                expect(out.html).toContain('JSON 불러오기')
                expect(out.html).toContain('JSON 내보내기')
            }
        }
    })

    it('참고 사진 탭에서 테스트 프롬프트 입력 시 매칭 결과와 예상 Anlas를 표시한다', async () => {
        const t = createTestView()
        t.db.illustrationSettings = {
            ...defaultIllustrationSettings(),
            referenceSets: [{
                id: 'r1',
                kind: 'character',
                title: '앨리스 교복',
                trigger: 'alice&school uniform',
                outfit: true,
                enabled: true,
                images: [{ id: 'i1', assetId: 'assets/illref_1.png', strength: 1, width: 1024, height: 1024 }],
            }],
        }
        const local = illustrationSettingsLocalState(t.session.local)
        local.activeTab.set('references')
        local.referenceTestPrompt.set('1girl, alice, school uniform')
        const out = await IllustrationSettings({}, t.ctx)
        expect(out.html).toContain('앨리스 교복')
        expect(out.html).toContain('5 Anlas')
    })
})
