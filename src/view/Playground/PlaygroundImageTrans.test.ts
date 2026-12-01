import { describe, expect, it } from 'vitest'
import { playgroundImageTransLocalState, PLAYGROUND_IMAGE_TRANS_ACTION as A } from '../../app/actions/Playground/PlaygroundImageTransActions'
import { createTestView } from '../core/view.testkit'
import { PlaygroundImageTrans } from './PlaygroundImageTrans'

const body = (html: string) => html.replace(/<!--\/?r:[^>]*-->/g, '')

describe('PlaygroundImageTrans 화면', () => {
    it('모드·입력·JSON·canvas 상태를 원본 자리에 그린다', async () => {
        const t = createTestView()
        const state = playgroundImageTransLocalState(t.session.local)
        const initial = body((await PlaygroundImageTrans({}, t.ctx)).html)
        expect(initial).toContain('value="auto" selected')
        expect(initial).toContain(`data-act-change="${A.setMode}"`)
        expect(initial).toContain('fontSize')
        expect(initial).not.toContain(`data-act="${A.selectFile}"`)
        expect(initial).not.toContain('JSON</span>')
        state.mode.set('manual')
        state.imageSize.set({ width: 640, height: 480 })
        state.output.set('[{"content":"<x>"}]')
        state.loading.set(true)
        const got = body((await PlaygroundImageTrans({}, t.ctx)).html)
        expect(got).toContain(`data-act="${A.selectFile}"`)
        expect(got).toContain('>loading</button>')
        expect(got).toContain('&quot;content&quot;:&quot;&lt;x&gt;&quot;')
        expect(got).toContain('bg-blue-500 backdrop-blur')
        expect(got).toContain('width="640" height="480"')
        expect(got).toContain('overflow-x-auto')
        expect(got).not.toContain('data-act-pointerdown')
    })
})
