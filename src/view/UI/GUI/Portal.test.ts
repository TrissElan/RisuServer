import { describe, expect, it } from 'vitest'
import { html } from '../../core'
import { createTestView } from '../../core/view.testkit'
import { lazyPortalLocalState } from '../../../app/actions/UI/GUI/LazyPortalActions'
import { portalId } from '../../core/clientElements'
import { LazyPortal } from './LazyPortal'
import { Portal } from './Portal'
import { PortalConsumer } from './PortalConsumer'

// 원본 PortalConsumer.svelte(8-12행), Portal.svelte, LazyPortal.svelte 를 읽어 구했다. 원본 mount 와의 견주기는 parity/viewUiGuiPortal.test.ts.
describe('PortalConsumer', () => {
    it('children 이 있으면 그 내용', async () => {
        const { ctx } = createTestView()
        expect((await PortalConsumer({ children: html`<b>x</b>` }, ctx)).html).toBe('<b>x</b>')
    })

    it('빈 children 도 있는 것으로 본다', async () => {
        const { ctx } = createTestView()
        expect((await PortalConsumer({ children: html`` }, ctx)).html).toBe('')
    })

    it('children 이 없으면 빈 자리 표시', async () => {
        const { ctx } = createTestView()
        expect((await PortalConsumer({}, ctx)).html).toBe('<div class="empty-portal"></div>')
    })
})

describe('Portal', () => {
    it('children 을 PortalConsumer 로 data-portal 요소에 그린다(브라우저가 body 끝으로 옮긴다)', async () => {
        const { ctx } = createTestView()
        const id = portalId('lib/UI/GUI/Portal.svelte', 'a b')
        expect((await Portal({ id, children: html`<b>x</b>` }, ctx)).html).toBe('<div data-portal="lib_UI_GUI_Portal.svelte:a_b" style="display: contents"><b>x</b></div>')
    })
})

describe('LazyPortal', () => {
    it('보기 전에는 화면 안에 고정된 1px 요소가 visible 이벤트로 seen 동작을 보내고 내용은 그리지 않는다', async () => {
        const t = createTestView()
        const got = (await LazyPortal({ id: 'lp1', children: html`<b>y</b>` }, t.ctx)).html
        expect(got).toContain('data-act-visible="lib/UI/GUI/LazyPortal.svelte#seen"')
        expect(JSON.parse(/data-args-visible="([^"]*)"/.exec(got)![1].replace(/&quot;/g, '"'))).toEqual({ instance: 'lp1' })
        expect(got).not.toContain('data-portal')
        expect(got).not.toContain('<b>y</b>')
    })

    it('본 뒤에는 내용을 data-portal 요소에 그리고 관찰 요소는 없다', async () => {
        const t = createTestView()
        lazyPortalLocalState(t.session.local, 'lp1').seen.set(true)
        const got = (await LazyPortal({ id: 'lp1', children: html`<b>y</b>` }, t.ctx)).html
        expect(got).toContain('<div data-portal="lp1" style="display: contents"><b>y</b></div>')
        expect(got).not.toContain('data-act-visible')
    })

    it('id 가 다르면 따로 본다', async () => {
        const t = createTestView()
        lazyPortalLocalState(t.session.local, 'lp1').seen.set(true)
        expect((await LazyPortal({ id: 'lp2', children: html`<b>y</b>` }, t.ctx)).html).not.toContain('data-portal')
    })
})
