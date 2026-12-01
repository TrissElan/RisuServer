// 원본: reference/src/lib/SideBars/SidebarIndicator.svelte
//
// 사이드바 항목의 활성 표시(작은 점). props 만으로 그려지고 스토어·지역 상태·이벤트 핸들러가 없다.
// 원본의 class 는 여러 줄 템플릿이지만 화면에 나오는 class 글은 공백으로 이어진 한 줄이다(비교 규칙 5).
import { html } from '../core'
import type { Component } from '../core'

export interface SidebarIndicatorProps {
    isActive: boolean
}

export const SidebarIndicator: Component<SidebarIndicatorProps> = async (props) => {
    const { isActive } = props
    return html`<div class="group-hover:bg-white absolute left-[-4px] h-[8px] w-[8px] rounded-full transition-all duration-300 ${isActive ? 'bg-white h-[20px]!' : 'group-hover:h-[10px]'}"></div>`
}
