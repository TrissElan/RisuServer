// 원본: reference/src/lib/ChatScreens/PartialEditController.svelte
import type { HtmlDomWindow } from '../../../../ports/htmlDom'

export interface PartialEditRect {
    left: number
    top: number
    right: number
    bottom: number
    width: number
    height: number
}

export type PartialEditButtonStyle = {
    position: 'fixed'
    top: string
    left: string
    display: 'flex' | 'none'
    gap: '4px'
    'z-index': '1000'
}

// 원본: PartialEditController.svelte:99-104. 버튼을 제외한 글이 있는지 검사한다.
export function hasTextContent(win: HtmlDomWindow, html: string): boolean {
    const holder = win.document.createElement('div')
    holder.innerHTML = html
    for (const button of Array.from(holder.querySelectorAll('button'))) {
        button.remove()
    }
    return !!holder.textContent?.trim()
}

// 원본: PartialEditController.svelte:156-187. 블록 왼쪽 위의 32px 단추와 4px 간격.
export function blockButtonStyle(rect: PartialEditRect, visible = true): PartialEditButtonStyle {
    return {
        position: 'fixed',
        top: `${rect.top - 32 - 4}px`,
        left: `${rect.left}px`,
        display: visible ? 'flex' : 'none',
        gap: '4px',
        'z-index': '1000',
    }
}

// 원본: PartialEditController.svelte:196-217. 선택 범위 아래 가운데(두 단추와 간격 72px).
export function dragButtonStyle(rect: PartialEditRect, visible = true): PartialEditButtonStyle {
    const centerX = (rect.left + rect.right) / 2
    return {
        position: 'fixed',
        top: `${rect.bottom + 4}px`,
        left: `${centerX - 72 / 2}px`,
        display: visible ? 'flex' : 'none',
        gap: '4px',
        'z-index': '1000',
    }
}

// 원본: PartialEditController.svelte:424-430.
export function editTextHeight(scrollHeight: number): string {
    return `${Math.max(60, scrollHeight)}px`
}

// 원본: PartialEditController.svelte:432-438. 보이지 않는 단추는 호출하는 쪽에서 rect null 로 둔다.
export function isMouseOnBlockButton(mouseX: number, mouseY: number, rect: PartialEditRect | null): boolean {
    if (!rect) return false
    return mouseX >= rect.left && mouseX <= rect.right
        && mouseY >= rect.top && mouseY <= rect.bottom
}

// 원본: PartialEditController.svelte:440-449. 블록 위 단추 영역보다 8px 더 넓힌 곳.
export function isMouseInButtonZone(mouseX: number, mouseY: number, block: PartialEditRect): boolean {
    const extendedTop = block.top - 32 - 4 - 8
    return mouseX >= block.left && mouseX <= block.right
        && mouseY >= extendedTop && mouseY < block.top
}

// 원본: PartialEditController.svelte:569-599. 선택 글·측정값에 적용하는 조건(본문 안인지는 브라우저가 확인한다).
export function canShowDragSelection(text: string, rect: PartialEditRect): boolean {
    if (!text.trim()) return false
    if (rect.width === 0 && rect.height === 0) return false
    return text.length >= 5
}
