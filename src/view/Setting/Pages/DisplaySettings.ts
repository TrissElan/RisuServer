// 원본: reference/src/lib/Setting/Pages/DisplaySettings.svelte (전체)
//
// 설정의 화면 쪽. 동작은 src/app/actions/Setting/Pages/Display/DisplaySettingsActions.ts 에 있다(핸들러와 동작의 대응표가 그 파일 머리에 있다).
// - submenu($state)는 지역 상태이다(처음 값은 DB 의 useLegacyGUI 에 따라 -1 또는 0). -1 이면 단추 줄 없이 세 목록을 모두 그린다.
// - 원본 svelte 는 맨 바깥 조각 사이의 줄바꿈을 한 칸 공백으로 남긴다. 조각 사이에 한 칸씩 둔다.
// - 항목 목록 셋(테마·크기와 속도·그 밖)은 SettingRenderer 가 그린다. 항목 데이터는 src/app/setting(createSettingCatalog(언어 표)로 그릴 때 만든다. 캐시 없음).
import { DISPLAY_SETTINGS, DISPLAY_SETTINGS_ACTION as A, displaySettingsLocalState } from '../../../app/actions/Setting/Pages/Display/DisplaySettingsActions'
import { createSettingCatalog } from '../../../app/setting/catalog'
import { act, classAttr, dep, EMPTY, html, regionId } from '../../core'
import type { Component } from '../../core'
import { SettingRenderer } from '../SettingRenderer'

export const DisplaySettings: Component = async (_props, ctx) => {
    return ctx.region(regionId(DISPLAY_SETTINGS), [dep.local(DISPLAY_SETTINGS)], async (c) => {
        const language = c.language
        const submenu = displaySettingsLocalState(c.local, c.getDatabase()!).submenu.get()
        const catalog = createSettingCatalog(language)
        const menu = submenu !== -1
            ? html`<div class="flex w-full rounded-md border border-darkborderc mb-4 overflow-x-auto h-16 min-h-16 overflow-y-clip"><button${act({ name: A.setSubmenu, args: { index: 0 } })}${classAttr('p-2 flex-1 border-r border-darkborderc', { 'bg-darkbutton': submenu === 0 })}><span>${language.theme}</span></button><button${act({ name: A.setSubmenu, args: { index: 1 } })}${classAttr('p2 flex-1 border-r border-darkborderc', { 'bg-darkbutton': submenu === 1 })}><span>${language.sizeAndSpeed}</span></button><button${act({ name: A.setSubmenu, args: { index: 2 } })}${classAttr('p-2 flex-1 border-r border-darkborderc', { 'bg-darkbutton': submenu === 2 })}><span>${language.others}</span></button></div>`
            : EMPTY
        const theme = submenu === 0 || submenu === -1 ? await SettingRenderer({ items: catalog.displayThemeSettingsItems }, c) : EMPTY
        const size = submenu === 1 || submenu === -1 ? await SettingRenderer({ items: catalog.displaySizeSettingsItems }, c) : EMPTY
        const other = submenu === 2 || submenu === -1 ? await SettingRenderer({ items: catalog.displayOtherSettingsItems }, c) : EMPTY
        return html`<h2 class="mb-2 text-2xl font-bold mt-2">${language.display}</h2> ${menu} ${theme} ${size} ${other}`
    })
}
