import { describe, expect, it } from 'vitest'
import { QUICK_SETTINGS_GUI_ACTION as A } from '../../app/actions/Others/QuickSettingsGUIActions'
import { html } from '../core'
import { createTestView } from '../core/view.testkit'
import { QuickSettingsGUI } from './QuickSettingsGUI'
import type { QuickSettingsPages } from './QuickSettingsGUI'

// 기대값은 원본 reference/src/lib/Others/QuickSettingsGUI.svelte 의 마크업을 읽어 구했다.
// 원본과 같은 모양인지는 parity/viewOthersQuickSettingsGUI.test.ts 가 원본을 mount 해 견준다.

const stub = (name: string) => async () => html`<i data-stub="${name}">[${name}]</i>`
const pages: QuickSettingsPages = { bot: stub('bot'), otherBot: stub('otherBot'), module: stub('module') }

function render(index: number, props: { pages?: QuickSettingsPages } = { pages }) {
    const t = createTestView()
    t.session.stores.QuickSettings.index = index
    return { t, render: async () => (await QuickSettingsGUI(props, t.ctx)).html }
}

// 단추 셋의 class 를 번호 순으로 꺼낸다(원본: 고른 쪽 'text-textcolor ' 끝에 빈칸, 나머지 'text-textcolor2').
function tabClasses(text: string): string[] {
    return Array.from(text.matchAll(/<button class="([^"]*)"/g), (m) => m[1])
}

describe('QuickSettingsGUI: 단추 셋', () => {
    it('번호 0 을 고르면 첫 단추만 text-textcolor 이다', async () => {
        const r = render(0)
        expect(tabClasses(await r.render())).toEqual(['text-textcolor ', 'text-textcolor2', 'text-textcolor2'])
    })

    it('번호 1, 2 를 고르면 그 단추만 text-textcolor 이다', async () => {
        expect(tabClasses(await render(1).render())).toEqual(['text-textcolor2', 'text-textcolor ', 'text-textcolor2'])
        expect(tabClasses(await render(2).render())).toEqual(['text-textcolor2', 'text-textcolor2', 'text-textcolor '])
    })

    it('단추는 봇, 배, 패키지 아이콘을 쓰고 번호 동작을 단다', async () => {
        const text = await render(0).render()
        expect(text).toContain('lucide-bot')
        expect(text).toContain('lucide-sailboat')
        expect(text).toContain('lucide-package')
        expect(text).toContain(A.selectPage)
    })

    it('단추 셋은 원본처럼 flex mb-2 gap-2 상자 안에 든다', async () => {
        const text = await render(0).render()
        expect(text.startsWith('<div class="flex mb-2 gap-2">')).toBe(true)
    })
})

describe('QuickSettingsGUI: 고른 쪽', () => {
    it('번호 0 이면 봇 쪽을 그린다', async () => {
        const text = await render(0).render()
        expect(text).toContain('[bot]')
        expect(text).not.toContain('[otherBot]')
        expect(text).not.toContain('[module]')
    })

    it('번호 1 이면 그 밖의 봇 쪽을 그린다', async () => {
        const text = await render(1).render()
        expect(text).toContain('[otherBot]')
        expect(text).not.toContain('[bot]')
        expect(text).not.toContain('[module]')
    })

    it('번호 2 이면 모듈 쪽을 그린다', async () => {
        const text = await render(2).render()
        expect(text).toContain('[module]')
        expect(text).not.toContain('[bot]')
        expect(text).not.toContain('[otherBot]')
    })

    it('쪽을 감싸는 상자는 원본의 class 를 가진다', async () => {
        const text = await render(0).render()
        expect(text).toContain('<div class="py-6 px-4 flex flex-col text-textcolor overflow-y-auto relative rs-setting-cont-5">')
    })
})
