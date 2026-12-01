import { describe, expect, it } from 'vitest'
import { createTestView } from '../../core/view.testkit'
import { SideBarArrow } from './SideBarArrow'

// 기대 HTML 은 원본 SideBarArrow.svelte(7-19행)를 읽어 구했다. 원본 mount 와의 견주기는 parity/viewUiGuiBasic.test.ts.
describe('SideBarArrow', () => {
    const body = (html: string) => html.replace(/<!--\/?r:[^>]*-->/g, '')

    it('모바일이면 그리지 않는다', async () => {
        const t = createTestView()
        t.session.stores.MobileGUI.set(true)
        expect(body((await SideBarArrow({}, t.ctx)).html)).toBe('')
    })

    it('사이드바가 열려 있고 DynamicGUI 가 아니면 닫기 화살표(ArrowLeft)', async () => {
        const t = createTestView()
        t.session.stores.sideBarStore.set(true)
        t.session.stores.DynamicGUI.set(false)
        const got = body((await SideBarArrow({}, t.ctx)).html)
        expect(got).toContain('data-act="lib/UI/GUI/SideBarArrow.svelte#close"')
        expect(got).toContain('border-transparent  rounded-r-md')
        expect(got).toContain('lucide-arrow-left')
    })

    it('DynamicGUI 이거나 사이드바가 닫혀 있으면 열기 화살표(ArrowRight)', async () => {
        for (const [bar, dyn] of [[true, true], [false, false], [false, true]]) {
            const t = createTestView()
            t.session.stores.sideBarStore.set(bar)
            t.session.stores.DynamicGUI.set(dyn)
            const got = body((await SideBarArrow({}, t.ctx)).html)
            expect(got).toContain('data-act="lib/UI/GUI/SideBarArrow.svelte#open"')
            expect(got).toContain('opacity-50 hover:opacity-90 z-20')
            expect(got).toContain('lucide-arrow-right')
        }
    })

    it('영역은 MobileGUI, sideBarStore, DynamicGUI 가 바뀔 때 다시 그려진다', async () => {
        const t = createTestView()
        await SideBarArrow({}, t.ctx)
        expect(t.ctx.regions.affected(['MobileGUI'])).toEqual(['lib/UI/GUI/SideBarArrow.svelte'])
        expect(t.ctx.regions.affected(['sideBarStore'])).toEqual(['lib/UI/GUI/SideBarArrow.svelte'])
        expect(t.ctx.regions.affected(['DynamicGUI'])).toEqual(['lib/UI/GUI/SideBarArrow.svelte'])
        expect(t.ctx.regions.affected(['sideBarClosing'])).toEqual([])
    })
})
