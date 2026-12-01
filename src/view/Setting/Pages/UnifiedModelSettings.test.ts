import { describe, expect, it } from 'vitest'
import { unifiedModelLocalState } from '../../../app/actions/Setting/Pages/UnifiedModelActions'
import { createTestView } from '../../core/view.testkit'
import { UnifiedModelSettings } from './UnifiedModelSettings'

describe('UnifiedModelSettings', () => {
    it('저장된 개별·공용 API 키 평문은 편집 화면과 API 키 관리 탭 HTML 에 절대 내려보내지 않는다', async () => {
        const t = createTestView({
            db: {
                apiKeyPool: [{
                    id: 'k1',
                    name: 'Anthropic 공용',
                    key: 'sk-ant-pool-secret-5678',
                }],
                unifiedModels: [{
                    id: 'um-1',
                    name: 'My Claude',
                    kind: 'text',
                    format: 'anthropic',
                    baseUrl: 'https://proxy.test/v1',
                    useFullUrl: false,
                    apiKeyRef: '',
                    apiKey: 'sk-ant-super-secret-value-999',
                    model: 'claude-sonnet-4-5',
                    useStreaming: true,
                }],
                unifiedModelSlots: { textMain: 'um-1' },
            } as never,
        })
        unifiedModelLocalState(t.session.local).editingId.set('um-1')
        const rendered = (await UnifiedModelSettings({}, t.ctx)).html
        expect(rendered).not.toContain('sk-ant-super-secret-value-999')
        expect(rendered).not.toContain('sk-ant-pool-secret-5678')
        expect(rendered).toContain('Anthropic 공용')
        expect(rendered).toContain('••••5678')
        expect(rendered).toContain('저장됨')
        expect(rendered).toContain('키 삭제')
        expect(rendered).toContain('https://proxy.test/v1/messages')

        unifiedModelLocalState(t.session.local).activeKind.set('keys')
        const poolHtml = (await UnifiedModelSettings({}, t.ctx)).html
        expect(poolHtml).not.toContain('sk-ant-pool-secret-5678')
        expect(poolHtml).toContain('Anthropic 공용')
        expect(poolHtml).toContain('••••5678')
    })

    it('포맷별 추론 강도 UI 와 고급 설정(OpenRouter Fallback 등) 입력칸을 렌더링한다', async () => {
        const t = createTestView({
            db: {
                unifiedModels: [
                    {
                        id: 'u-oai',
                        name: 'OpenRouter Main',
                        kind: 'text',
                        format: 'openai-chat',
                        baseUrl: 'https://openrouter.ai/api/v1',
                        apiKey: '',
                        model: 'anthropic/claude-sonnet-4',
                        reasoningEffort: 'high',
                        additionalParams: 'route=fallback\nprovider=json::{"allow_fallbacks":true}',
                    },
                    {
                        id: 'u-gem',
                        name: 'Gemini 3',
                        kind: 'text',
                        format: 'gemini',
                        baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
                        apiKey: '',
                        model: 'gemini-3-pro',
                        thinkingMode: 'level',
                        reasoningEffort: 'medium',
                    },
                ],
                unifiedModelSlots: { textMain: 'u-oai' },
            } as never,
        })

        // 목록 카드 배지 확인
        const listHtml = (await UnifiedModelSettings({}, t.ctx)).html
        expect(listHtml).toContain('추론: high')
        expect(listHtml).toContain('고급설정 2')
        expect(listHtml).toContain('추론: medium')

        // OpenAI 편집 화면 확인
        unifiedModelLocalState(t.session.local).editingId.set('u-oai')
        const oaiHtml = (await UnifiedModelSettings({}, t.ctx)).html
        expect(oaiHtml).toContain('추론 강도 (Reasoning Effort)')
        expect(oaiHtml).toContain('메시지 보정 · 모델 플래그')
        expect(oaiHtml).toContain('모든 System을 상단 하나로 병합')
        expect(oaiHtml).toContain('User 시작 강제')
        expect(oaiHtml).toContain('Gemini OFF 필터')
        expect(oaiHtml).not.toContain('이미지 입력')
        expect(oaiHtml).not.toContain('오디오 입력')
        expect(oaiHtml).not.toContain('비디오 입력')
        expect(oaiHtml).toContain('고급 설정 — 추가 요청 파라미터 / 헤더')
        expect(oaiHtml).toContain('2개 항목 적용 중')
        expect(oaiHtml).toContain('route=fallback')

        // Gemini 편집 화면 확인
        unifiedModelLocalState(t.session.local).editingId.set('u-gem')
        const gemHtml = (await UnifiedModelSettings({}, t.ctx)).html
        expect(gemHtml).toContain('Gemini ThinkingConfig')
        expect(gemHtml).toContain('추론 강도 레벨 (thinkingLevel)')
    })
})
