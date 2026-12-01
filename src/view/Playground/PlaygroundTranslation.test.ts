import { describe, expect, it } from 'vitest'
import { playgroundTranslationLocalState, PLAYGROUND_TRANSLATION_ACTION as A } from '../../app/actions/Playground/PlaygroundTranslationActions'
import { createTestView } from '../core/view.testkit'
import { PlaygroundTranslation } from './PlaygroundTranslation'

const body = (html: string) => html.replace(/<!--\/?r:[^>]*-->/g, '')

describe('PlaygroundTranslation 화면', () => {
    it('언어 선택, 입력, Bulk 와 진행 글을 원본 자리에 그린다', async () => {
        const t = createTestView({
            db: { language: 'en' },
            client: { screenWidth: 1280, screenHeight: 800, language: 'ko-KR', timeZone: 'Asia/Seoul' },
        })
        const state = playgroundTranslationLocalState(t.session.local, t.session.clientInfo().language)
        expect(state.outputLang.get()).toBe('ko')
        state.r.set('<hello>')
        state.output.set('번역 & 결과')
        state.bulk.set(true)
        state.keepContext.set(true)
        state.loading.set(true)
        state.bulkProgressText.set('(2 of 3)')
        const got = body((await PlaygroundTranslation({}, t.ctx)).html)
        expect(got).toContain(`data-act-change="${A.setSourceLang}"`)
        expect(got).toContain(`data-act-change="${A.setOutputLang}"`)
        expect(got).toContain('&lt;hello&gt;')
        expect(got).toContain('번역 &amp; 결과')
        expect(got).toContain('Keep Context')
        expect(got).toContain('Loading... (2 of 3)')
        expect(got).toContain(`data-act="${A.clearCache}"`)
        expect(got).toContain('value="ko" class="bg-darkbg appearance-none" selected')
    })
})
