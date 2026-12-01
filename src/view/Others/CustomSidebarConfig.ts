// 원본: reference/src/lib/Others/CustomSidebarConfig.svelte (전체)
//
// 사용자 지정 사이드바 설정 창. 동작은 src/app/actions/Others/CustomSidebarConfigActions.ts 에 있다(핸들러와 동작의 대응표가 그 파일 머리에 있다).
//
// 옮긴 방식
// - 원본의 $state configPage, search 는 ctx.local 에 둔다(동작이 같은 상태를 고친다).
// - 배경 클릭은 close 동작, 안쪽 상자의 클릭은 data-stop(원본 e.stopPropagation())으로 옮긴다. 안쪽 상자에는 동작을 달지 않는다.
// - 원본의 {#if} 셋(list, add, addSettingsSubmenu)은 configPage 로 고른 한 갈래만 그린다.
// - 설정 항목 목록은 원본 getFullSettingsData(search) 를 createSettingCatalog(언어 표)로 얻는다.
import { CUSTOM_SIDEBAR_CONFIG, CUSTOM_SIDEBAR_CONFIG_ACTION as A, customSidebarConfigLocalState, customSidebarSettingLabel } from '../../app/actions/Others/CustomSidebarConfigActions'
import { createSettingCatalog } from '../../app/setting/catalog'
import { act, dep, html, regionId, when } from '../core'
import type { Component, Html, ViewContext } from '../core'
import { Button } from '../UI/GUI/Button'
import { TextInput } from '../UI/GUI/TextInput'

export const CustomSidebarConfig: Component = async (_props, ctx) => {
    return ctx.region(regionId(CUSTOM_SIDEBAR_CONFIG), [dep.db, dep.local(CUSTOM_SIDEBAR_CONFIG)], async (c: ViewContext) => {
        const language = c.language
        const state = customSidebarConfigLocalState(c.local)
        const configPage = state.configPage.get()
        const search = state.search.get()
        const db = c.getDatabase()!

        // 원본 55-69행 (list 갈래)
        const listBody = async (): Promise<Html> => {
            const rows: Html[] = db.customSidebarItems.map((item) => html`<div class="border-darkborderc p-2 border rounded-sm flex items-start"><div class="flex-1">${item.label}</div><button class="ml-2"${act({ name: A.deleteItem, args: { id: item.id } })}>Delete</button></div>`)
            const addButton = await Button({ onclick: { name: A.setPage, args: { page: 'add' } }, children: html`Add Item` }, c)
            const closeButton = await Button({ onclick: { name: A.close }, children: html`Close` }, c)
            return html`<div class="m-4 border-darkborderc p-2 border rounded-sm flex flex-col w-xl max-w-full">${when(db.customSidebarItems.length === 0, () => html`<div class="text-textcolor2">No custom sidebar items configured</div>`)}${rows}</div>${addButton}${closeButton}`
        }

        // 원본 71-144행 (add 갈래)
        const addBody = async (): Promise<Html> => {
            const pick = async (type: 'model' | 'preset' | 'loadout' | 'persona', text: string): Promise<Html> =>
                Button({ onclick: { name: A.addItem, args: { type } }, children: html`${text}` }, c)
            const items = [
                await pick('model', language.model),
                await pick('preset', language.presets),
                await pick('loadout', language.loadouts),
                await pick('persona', language.persona),
            ]
            const settings = await Button({ onclick: { name: A.setPage, args: { page: 'addSettingsSubmenu' } }, children: html`${language.settings}` }, c)
            const back = await Button({ onclick: { name: A.setPage, args: { page: 'list' } }, children: html`Back to List` }, c)
            return html`${items}${settings}${back}`
        }

        // 원본 146-173행 (addSettingsSubmenu 갈래)
        const submenuBody = async (): Promise<Html> => {
            const searchInput = await TextInput({ value: search, placeholder: 'Search...', bind: { name: A.setSearch } }, c)
            const back = await Button({ onclick: { name: A.setPage, args: { page: 'add' } }, children: html`Back` }, c)
            const options: Html[] = []
            for (const type of createSettingCatalog(language).getFullSettingsData(search)) {
                options.push(await Button({ onclick: { name: A.addSettingItem, args: { subType: type.id } }, children: html`${customSidebarSettingLabel(language, type)}` }, c))
            }
            return html`<div class="flex flex-col gap-2">${searchInput}${back}${options}</div>`
        }

        let inner: Html
        if (configPage === 'list') {
            inner = await listBody()
        } else if (configPage === 'add') {
            inner = await addBody()
        } else {
            inner = await submenuBody()
        }

        // 원본 15-20행 (배경과 안쪽 상자). 배경 클릭은 닫기, 안쪽 클릭은 전달을 막는다.
        return html`<div class="fixed inset-0 bg-black/50 z-50 flex items-center justify-center"${act({ name: A.close })}><div class="bg-darkbg p-4 rounded max-h-full overflow-auto flex flex-col gap-2"${act({ name: '', stop: true })}>${inner}</div></div>`
    })
}
