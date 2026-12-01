import { describe, expect, it } from 'vitest'
import { createTestView } from '../../core/view.testkit'
import { TextAreaResizable } from './TextAreaResizable'

// 기대 HTML 은 원본 TextAreaResizable.svelte(33-41행)를 읽어 구했다. 높이 맞춤(onMount·oninput 의 resize)은 브라우저의 일이라 render·input 때 data-client="autosize" 를 단다(파일 머리 주석).
describe('TextAreaResizable', () => {
    it('글과 class, 글자 크기·줄 높이 style', async () => {
        const { ctx } = createTestView({ db: { zoomsize: 100 } })
        const got = (await TextAreaResizable({ value: 'a<b & "c"' }, ctx)).html
        expect(got).toBe('<textarea data-client-input="autosize" data-client-render="autosize" class="rounded-md p-2 text-textcolor bg-transparent resize-none overflow-y-hidden border border-darkborderc w-full message-edit-area" style="font-size: 0.875rem; line-height: 1.25rem;">a&lt;b &amp; &quot;c&quot;</textarea>')
    })

    it('zoomsize 와 lineHeight 를 곱한다', async () => {
        const { ctx } = createTestView({ db: { zoomsize: 200, lineHeight: 1.5 } })
        const got = (await TextAreaResizable({ value: '' }, ctx)).html
        expect(got).toContain('style="font-size: 1.75rem; line-height: 3rem;"')
    })

    it('bind 가 있으면 input 이벤트에 글을 실어 보내고 높이도 맞춘다', async () => {
        const { ctx } = createTestView({ db: { zoomsize: 100 } })
        const got = (await TextAreaResizable({ value: 'x', bind: { name: 'a/B.svelte#set' } }, ctx)).html
        expect(got).toContain(' data-act-input="a/B.svelte#set" data-val-input="self" data-client-input="autosize"')
        expect(got).toContain(' data-client-render="autosize"')
    })

    it('handleLongPress 가 있으면 길게 누르기(longpress)에 그 동작을 단다. 없으면 달지 않는다', async () => {
        const { ctx } = createTestView({ db: { zoomsize: 100 } })
        const some = (await TextAreaResizable({ value: 'x', handleLongPress: { name: 'a/B.svelte#long', args: { n: 1 } } }, ctx)).html
        expect(some).toContain(' data-act-longpress="a/B.svelte#long" data-args-longpress="{&quot;n&quot;:1}"')
        expect((await TextAreaResizable({ value: 'x' }, ctx)).html).not.toContain('longpress')
    })

    it('글이 줄바꿈으로 시작하면 브라우저가 첫 줄바꿈을 버리므로 하나 더 붙인다', async () => {
        const { ctx } = createTestView({ db: { zoomsize: 100 } })
        expect((await TextAreaResizable({ value: '\nline' }, ctx)).html).toContain('>\n\nline</textarea>')
    })
})
