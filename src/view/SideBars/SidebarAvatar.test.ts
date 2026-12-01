import { describe, expect, it } from 'vitest'
import { html } from '../core'
import { createTestView } from '../core/view.testkit'
import { SidebarAvatar } from './SidebarAvatar'

// 기대 HTML 은 원본 reference/src/lib/SideBars/SidebarAvatar.svelte 를 읽어 구했다. 원본 mount 와의 견주기는 parity/viewSideBarSidebarAvatar.test.ts.
async function render(props: Parameters<typeof SidebarAvatar>[0]): Promise<string> {
    const t = createTestView()
    return (await SidebarAvatar(props, t.ctx)).html
}

describe('SidebarAvatar', () => {
    it('보통 그림: img 에 rounded-full, 크기 style, alt, 바깥 span 에 data-char-id', async () => {
        const got = await render({ rounded: true, src: '/none.webp', name: 'A', size: '56', chaId: 'abc' })
        expect(got).toContain('<span class="flex shrink-0 items-center justify-center avatar" role="button" tabindex="0" data-char-id="abc">')
        expect(got).toContain('<img src="/none.webp" class="bg-skin-border sidebar-avatar object-cover object-top rounded-full"')
        expect(got).toContain('width: 56px')
        expect(got).toContain('height: 56px')
        expect(got).toContain('minWidth: 56px')
        expect(got).toContain('alt="avatar">')
    })

    it('rounded 가 거짓이면 rounded-md 지시문이 정적 class 뒤에 한 번 더 붙는다(원본 to_class 규칙)', async () => {
        const got = await render({ rounded: false, src: '/none.webp', name: 'A' })
        expect(got).toContain('class="bg-skin-border sidebar-avatar rounded-md object-cover object-top rounded-md"')
        expect(got).toContain('width: 22px')
    })

    it('slot + 배경 그림: 색 class, 배경 style, children 은 그리지 않는다', async () => {
        const got = await render({ rounded: true, src: 'slot', name: 'F', size: '56', color: 'red', backgroundimg: 'bg.png', children: html`<i>kid</i>` })
        expect(got).toContain('class="bg-skin-border sidebar-avatar bg-top flex items-center justify-center bg-red-700/50 rounded-full"')
        expect(got).toContain('background-image: url(&#39;bg.png&#39;)')
        expect(got).toContain('background-size: cover')
        expect(got).toContain('background-position: center')
        expect(got).not.toContain('<i>kid</i>')
    })

    it('slot + 배경 그림 없음: bg-darkbg/50 이고 children 을 그린다', async () => {
        const got = await render({ rounded: false, src: 'slot', name: 'F', color: 'unknown', children: html`<i>kid</i>` })
        expect(got).toContain('bg-darkbg/50')
        expect(got).toContain('<i>kid</i>')
        expect(got).not.toContain('background-image')
    })

    it('src 가 비면 빈 div 를 그린다', async () => {
        const got = await render({ rounded: true, src: '', name: 'A' })
        expect(got).toContain('<div class="bg-skin-border sidebar-avatar bg-top rounded-full"')
        expect(got).not.toContain('<img')
    })

    it('bordered 면 바깥 span 에 border·border-selected·rounded-md 를 단다', async () => {
        const got = await render({ rounded: true, src: '/none.webp', name: 'A', bordered: true })
        expect(got).toContain('class="flex shrink-0 items-center justify-center avatar border border-selected rounded-md"')
    })

    it('onClick·oncontextmenu 는 부모의 동작 참조를 요소에 바로 단다', async () => {
        const got = await render({
            rounded: true, src: '/none.webp', name: 'A',
            onClick: { name: 'test/P.svelte#click' },
            oncontextmenu: { name: 'test/P.svelte#menu' },
        })
        expect(got).toContain('data-act-contextmenu="test/P.svelte#menu"')
        expect(got).toContain('data-act="test/P.svelte#click"')
    })

    it('색 이름마다 다른 class, 모르는 색은 bg-darkbg/50', async () => {
        const colors: [string, string][] = [
            ['red', 'bg-red-700/50'], ['yellow', 'bg-yellow-700/50'], ['green', 'bg-green-700/50'],
            ['blue', 'bg-blue-700/50'], ['indigo', 'bg-indigo-700/50'], ['purple', 'bg-purple-700/50'],
            ['pink', 'bg-pink-700/50'], ['', 'bg-darkbg/50'],
        ]
        for (const [color, cls] of colors) {
            const got = await render({ rounded: true, src: 'slot', name: 'F', color })
            expect(got).toContain(cls)
        }
    })
})
