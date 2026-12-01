// 원본: reference/src/lib/Others/SavePopupIcon.svelte (전체)
//
// 원본의 `{:else if $AccountWarning}` 갈래(Risu 계정 경고 단추)는 그리지 않는다. Risu 계정 동기화는 AGENTS.md 제외하는 기능 > Risu 계정 동기화이고,
// 계정이 없을 때의 원본 동작에서 AccountWarning 은 늘 빈 글이라 그 갈래가 그려지지 않는다.
import { EMPTY, html, icon } from '../core'
import type { Component } from '../core'

// 원본: reference/src/lib/Others/SavePopupIcon.svelte:8-17
export const SavePopupIcon: Component = async (_props, ctx) => {
    if (ctx.getDatabase()?.showSavingIcon && ctx.stores.saving.state) {
        return html`<div class="absolute top-3 right-3 z-10 text-white p-2 rounded-sm bg-linear-to-br from-blue-500 to-purple-800 saving-animation pointer-events-none opacity-15">${icon('SaveIcon', { size: 24 })}</div>`
    }
    return EMPTY
}
