import { describe, expect, it } from 'vitest'
import { html } from '../../core'
import { createTestView } from '../../core/view.testkit'
import { CheckInput } from './CheckInput'

// 기대 HTML 은 원본 CheckInput.svelte(28-63행)의 마크업을 읽어 구했다. 원본과 같은 모양인지는 parity/viewUiGuiBasic.test.ts 가 원본을 mount 해 견준다.
describe('CheckInput', () => {
    it('체크 안 됨: 빈 칸 색, 체크 표시 없음, 이름 자리', async () => {
        const { ctx } = createTestView()
        const got = (await CheckInput({ check: false, name: 'N' }, ctx)).html
        expect(got).toContain('class="flex items-center gap-2 cursor-pointer text-textcolor mr-2"')
        expect(got).toContain('aria-describedby="N disabled" aria-labelledby="N disabled"')
        expect(got).toContain('bg-darkbutton')
        expect(got).not.toContain('<svg')
        expect(got).toContain('<span>N </span></label>')
    })

    it('체크 됨: 칸 색과 체크 표시', async () => {
        const { ctx } = createTestView()
        const got = (await CheckInput({ check: true, name: 'N' }, ctx)).html
        expect(got).toContain('aria-describedby="N abled"')
        expect(got).toContain('bg-darkborderc')
        expect(got).toContain('<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7"/>')
        expect(got).toContain(' checked=""')
    })

    it('margin, className, grayText', async () => {
        const { ctx } = createTestView()
        const got = (await CheckInput({ margin: false, className: 'a b', grayText: true }, ctx)).html
        expect(got).toContain('<label class="flex items-center gap-2 cursor-pointer a b text-textcolor2"')
        expect(got).not.toContain('mr-2')
    })

    it('hiddenName 이면 이름 자리가 없고, reverse 이면 입력 앞에 나온다', async () => {
        const { ctx } = createTestView()
        const hidden = (await CheckInput({ name: 'N', hiddenName: true, children: html`<i>k</i>` }, ctx)).html
        expect(hidden).not.toContain('<i>k</i>')
        const reverse = (await CheckInput({ name: 'N', reverse: true, children: html`<i>k</i>` }, ctx)).html
        expect(reverse.indexOf('<span>N <i>k</i></span>')).toBeGreaterThan(-1)
        expect(reverse.indexOf('<span>N <i>k</i></span>')).toBeLessThan(reverse.indexOf('<input'))
        const normal = (await CheckInput({ name: 'N', children: html`<i>k</i>` }, ctx)).html
        expect(normal.indexOf('<span>N <i>k</i></span>')).toBeGreaterThan(normal.indexOf('<input'))
    })

    it('이름은 이스케이프된다', async () => {
        const { ctx } = createTestView()
        const got = (await CheckInput({ name: 'a"<b>&' }, ctx)).html
        expect(got).toContain('alt="a&quot;&lt;b&gt;&amp;"')
        expect(got).toContain('<span>a&quot;&lt;b&gt;&amp; </span>')
    })

    it('bind·onChange 가 있으면 change 이벤트에 체크 여부를 실어 보낸다', async () => {
        const { ctx } = createTestView()
        const got = (await CheckInput({ check: true, bind: { name: 'a/B.svelte#set' }, onChange: { name: 'a/B.svelte#done', args: { k: 1 } } }, ctx)).html
        expect(got).toContain(' data-act-change="lib/UI/GUI/CheckInput.svelte#change"')
        expect(got).toContain(' data-val-change="checked"')
        expect(got).toContain('data-args-change="{&quot;bind&quot;:{&quot;name&quot;:&quot;a/B.svelte#set&quot;},&quot;onChange&quot;:{&quot;name&quot;:&quot;a/B.svelte#done&quot;,&quot;args&quot;:{&quot;k&quot;:1}}}"')
    })

    it('bind 도 onChange 도 없으면 동작 표시가 없다', async () => {
        const { ctx } = createTestView()
        expect((await CheckInput({ check: true }, ctx)).html).not.toContain('data-act')
    })
})
