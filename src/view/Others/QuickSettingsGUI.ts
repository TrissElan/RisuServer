// 원본: reference/src/lib/Others/QuickSettingsGUI.svelte (전체)
//
// 빠른 설정 창. 위에 단추 셋(봇, 그 밖의 봇, 모듈), 아래에 고른 쪽. 동작은 src/app/actions/Others/QuickSettingsGUIActions.ts 에 있다.
//
// 옮긴 방식
// - 고른 번호는 세션의 QuickSettings 스토어(index)다. 원본의 전역 $state QuickSettings 와 같다.
// - 고른 쪽은 BotSettings, OtherBotSettings, ModuleSettings 의 화면 함수를 그대로 쓴다(같은 상태에서 그 쪽이 원본과 같은 HTML).
// - pages: 서버만 쓰는 prop(바꿔 끼울 자리). 시험이 쪽 화면을 대역으로 바꿔 이 창의 단추와 틀만 견준다. 주지 않으면 진짜 쪽을 그린다.
// - 쪽이 열릴 때 부르는 동작은 동작 파일 머리에 있다.
import { QUICK_SETTINGS_GUI_ACTION as A } from '../../app/actions/Others/QuickSettingsGUIActions'
import { EMPTY, act, each, html, icon } from '../core'
import type { Component, Html, ViewContext } from '../core'
import { BotSettings } from '../Setting/Pages/BotSettings'
import { ModuleSettings } from '../Setting/Pages/Module/ModuleSettings'
import { OtherBotSettings } from '../Setting/Pages/OtherBotSettings'

// 서버만 쓰는 prop: 쪽 화면을 바꿔 끼운다. 주지 않으면 진짜 화면을 그린다.
export interface QuickSettingsPages {
    bot?: (ctx: ViewContext) => Promise<Html>
    otherBot?: (ctx: ViewContext) => Promise<Html>
    module?: (ctx: ViewContext) => Promise<Html>
}

export interface QuickSettingsGUIProps {
    pages?: QuickSettingsPages
}

// 원본 QuickSettingsGUI.svelte:9-17 (단추 셋. 아이콘 순서와 번호)
const TABS: readonly { index: number, icon: string }[] = [
    { index: 0, icon: 'BotIcon' },
    { index: 1, icon: 'Sailboat' },
    { index: 2, icon: 'PackageIcon' },
]

async function renderPage(index: number, pages: QuickSettingsPages, ctx: ViewContext): Promise<Html> {
    // 원본 QuickSettingsGUI.svelte:22-27
    if (index === 0) {
        return pages.bot ? pages.bot(ctx) : BotSettings({}, ctx)
    }
    if (index === 1) {
        return pages.otherBot ? pages.otherBot(ctx) : OtherBotSettings({}, ctx)
    }
    if (index === 2) {
        return pages.module ? pages.module(ctx) : ModuleSettings({}, ctx)
    }
    return EMPTY
}

// 원본: reference/src/lib/Others/QuickSettingsGUI.svelte (전체)
export const QuickSettingsGUI: Component<QuickSettingsGUIProps> = async (props, ctx) => {
    const current = ctx.stores.QuickSettings.index
    const tabs = each(TABS, ({ index, icon: name }) =>
        html`<button class="${current === index ? 'text-textcolor ' : 'text-textcolor2'}"${act({ name: A.selectPage, args: { index } })}>${icon(name)}</button>`)
    const page = await renderPage(current, props.pages ?? {}, ctx)
    return html`<div class="flex mb-2 gap-2">${tabs}</div><div class="py-6 px-4 flex flex-col text-textcolor overflow-y-auto relative rs-setting-cont-5">${page}</div>`
}
