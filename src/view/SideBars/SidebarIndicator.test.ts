import { describe, expect, it } from 'vitest'
import { createTestView } from '../core/view.testkit'
import { SidebarIndicator } from './SidebarIndicator'

// 기대 HTML 은 원본 reference/src/lib/SideBars/SidebarIndicator.svelte 를 읽어 구했다. 원본 mount 와의 견주기는 parity/viewSideBarSidebarIndicator.test.ts.
describe('SidebarIndicator', () => {
    it('활성이면 bg-white 와 h-[20px]! 를 더한다', async () => {
        const t = createTestView()
        const got = (await SidebarIndicator({ isActive: true }, t.ctx)).html
        expect(got).toBe('<div class="group-hover:bg-white absolute left-[-4px] h-[8px] w-[8px] rounded-full transition-all duration-300 bg-white h-[20px]!"></div>')
    })

    it('비활성이면 group-hover:h-[10px] 를 더한다', async () => {
        const t = createTestView()
        const got = (await SidebarIndicator({ isActive: false }, t.ctx)).html
        expect(got).toBe('<div class="group-hover:bg-white absolute left-[-4px] h-[8px] w-[8px] rounded-full transition-all duration-300 group-hover:h-[10px]"></div>')
    })
})
