import { describe, expect, it } from 'vitest'
import { playgroundSubtitleLocalState, PLAYGROUND_SUBTITLE_ACTION as A } from '../../app/actions/Playground/PlaygroundSubtitleActions'
import { createTestView } from '../core/view.testkit'
import { PlaygroundSubtitle } from './PlaygroundSubtitle'

const body = (html: string) => html.replace(/<!--\/?r:[^>]*-->/g, '')

describe('PlaygroundSubtitle 화면', () => {
    it('LLM·Whisper 선택지와 경고·결과·다운로드를 원본 자리에 그린다', async () => {
        const t = createTestView({ db: { language: 'en', useStreaming: false } })
        const state = playgroundSubtitleLocalState(t.session.local, t.db.language)
        const initial = body((await PlaygroundSubtitle({}, t.ctx)).html)
        expect(initial).toContain('Subtitles')
        expect(initial).toContain('value="llm"')
        expect(initial).toContain('value="whisper"')
        expect(initial).not.toContain('whisperLocal')
        expect(initial).not.toContain('WebGPU')
        expect(initial).toContain(t.ctx.language.subtitlesWarning1)
        expect(initial).toContain(t.ctx.language.subtitlesWarning2)
        expect(initial).toContain(`data-act="${A.run}"`)
        state.mode.set('whisper')
        expect(body((await PlaygroundSubtitle({}, t.ctx)).html)).not.toContain(t.ctx.language.subtitlesWarning1)
        state.outputText.set('<vtt>')
        expect(body((await PlaygroundSubtitle({}, t.ctx)).html)).toContain('<pre>&lt;vtt&gt;</pre>')
        state.fileB64.set('data:audio/mp3;base64,AA')
        state.vttB64.set('data:text/vtt;base64,BB')
        const got = body((await PlaygroundSubtitle({}, t.ctx)).html)
        expect(got).toContain('<details class="mt-4"><pre>&lt;vtt&gt;</pre></details>')
        expect(got).toContain('src="data:audio/mp3;base64,AA"')
        expect(got).toContain('src="data:text/vtt;base64,BB"')
        expect(got).toContain(`data-act="${A.reset}"`)
        expect(got).toContain(`data-act="${A.download}"`)
        state.outputText.set('')
        expect(body((await PlaygroundSubtitle({}, t.ctx)).html)).toContain(`data-act="${A.run}"`)
    })
})
