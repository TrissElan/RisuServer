import { describe, expect, it } from 'vitest'
import { playgroundInlayExplorerLocalState, PLAYGROUND_INLAY_EXPLORER_ACTION as A } from '../../app/actions/Playground/PlaygroundInlayExplorerActions'
import type { InlayAsset } from '../../engine/contracts/inlay'
import { createTestView } from '../core/view.testkit'
import { PlaygroundInlayExplorer } from './PlaygroundInlayExplorer'

const body = (html: string) => html.replace(/<!--\/?r:[^>]*-->/g, '')
const asset = (type: InlayAsset['type'], name: string): InlayAsset => ({
    data: { data: new Uint8Array(2048), type: `${type}/test` }, ext: 'bin', name, type, width: 20, height: 10,
})

describe('PlaygroundInlayExplorer 화면', () => {
    it('선택·미리보기·크기·추가 표시와 빈 상태를 원본 자리에 그린다', async () => {
        const t = createTestView()
        const state = playgroundInlayExplorerLocalState(t.session.local)
        state.allAssets.set([
            ['image-id', asset('image', '<image>.png')],
            ['video-id', asset('video', 'video.mp4')],
            ['audio-id', asset('audio', 'audio.mp3')],
        ])
        state.previewURLs.set({ 'image-id': '/_/inlay/image-id', 'video-id': '/_/inlay/video-id', 'audio-id': '/_/inlay/audio-id' })
        state.selection.set(['image-id'])
        state.displayCount.set(2)
        state.loading.set(false)
        const got = body((await PlaygroundInlayExplorer({}, t.ctx)).html)
        expect(got).toContain('Total 3 assets')
        expect(got).toContain('Deselect All (1)')
        expect(got).toContain(`data-act="${A.deleteSelected}"`)
        expect(got).toContain('alt="&lt;image&gt;.png"')
        expect(got).toContain('src="/_/inlay/image-id"')
        expect(got).toContain('src="/_/inlay/video-id"')
        expect(got).not.toContain('src="/_/inlay/audio-id"')
        expect(got).toContain('<span>20x10 •</span> <span>')
        expect(got).toContain('2.0 KB')
        expect(got).toContain(`data-act-visible="${A.loadMore}"`)
        expect(got).toContain('200px 0px')
        state.displayCount.set(3)
        const all = body((await PlaygroundInlayExplorer({}, t.ctx)).html)
        expect(all).toContain('<audio class="w-full" controls src="/_/inlay/audio-id">')
        expect(all).not.toContain(`data-act-visible="${A.loadMore}"`)
        state.allAssets.set([])
        expect(body((await PlaygroundInlayExplorer({}, t.ctx)).html)).toContain('No saved inlay assets')
        state.loading.set(true)
        expect(body((await PlaygroundInlayExplorer({}, t.ctx)).html)).not.toContain('No saved inlay assets')
    })
})
