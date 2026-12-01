import { describe, expect, it } from 'vitest'
import { html } from '../../core'
import { createTestView } from '../../core/view.testkit'
import { IconButton } from './IconButton'

// 기대 HTML 은 원본 IconButton.svelte(17-26행)를 읽어 구했다. 원본 mount 와의 견주기는 parity/viewUiGuiBasic.test.ts.
describe('IconButton', () => {
    it('기본', async () => {
        const { ctx } = createTestView()
        const got = (await IconButton({ onclick: { name: 'a/B.svelte#go' } }, ctx)).html
        expect(got).toBe('<button class="flex items-center hover:text-blue-500 transition-colors" data-act="a/B.svelte#go"></button>')
    })

    it('name 이 있으면 뒤에 span, className 과 id 와 children', async () => {
        const { ctx } = createTestView()
        const got = (await IconButton({ onclick: { name: 'a/B.svelte#go', args: [1] }, name: 'Details <1>', className: 'mt-2 text-red-500', id: 'x', children: html`<i>i</i>` }, ctx)).html
        expect(got).toContain('class="flex items-center hover:text-blue-500 transition-colors mt-2 text-red-500" id="x"')
        expect(got).toContain(' data-args="[1]"')
        expect(got).toContain('><i>i</i><span class="ml-1">Details &lt;1&gt;</span></button>')
    })

    it('name 이 빈 글이면 span 이 없다', async () => {
        const { ctx } = createTestView()
        expect((await IconButton({ onclick: { name: 'a/B.svelte#go' }, name: '' }, ctx)).html).not.toContain('<span')
    })
})
