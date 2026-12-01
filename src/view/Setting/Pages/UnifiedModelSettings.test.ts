import { describe, expect, it } from 'vitest'
import { unifiedModelLocalState } from '../../../app/actions/Setting/Pages/UnifiedModelActions'
import { createTestView } from '../../core/view.testkit'
import { UnifiedModelSettings } from './UnifiedModelSettings'

describe('UnifiedModelSettings', () => {
    it('저장된 API 키 평문은 편집 화면 HTML 에 절대 내려보내지 않고 저장됨 배지와 키 삭제 버튼만 표시한다', async () => {
        const t = createTestView({
            db: {
                unifiedModels: [{
                    id: 'um-1',
                    name: 'My Claude',
                    kind: 'text',
                    format: 'anthropic',
                    baseUrl: 'https://proxy.test/v1',
                    useFullUrl: false,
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
        expect(rendered).toContain('저장됨')
        expect(rendered).toContain('키 삭제')
        expect(rendered).toContain('https://proxy.test/v1/messages')
    })
})
