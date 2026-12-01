// 원본: reference/src/lib/Setting/Pages/Module/ModuleSettings.svelte (전체)
//
// 모듈 목록 쪽. 동작과 지역 상태(mode, moduleSearch, charConversionMode, tempModuleId, editModuleIndex)는 src/app/actions/Setting/Pages/Module/ModuleSettingsActions.ts 에 있다
// (핸들러와 동작의 대응표가 그 파일 머리에 있다).
// 옮긴 방식
// - tempModule 은 모듈 객체가 아니라 그 모듈의 id(tempModuleId)이다. 그리는 자리에서 목록에서 찾는다. 찾지 못하면(다른 곳에서 지워졌으면) 목록을 그린다.
// - onDestroy 의 refreshModules() 는 옮기지 않았다(동작 파일 머리 주석).
// - use:tooltip(전역 켜기·내려받기·고치기·지우기 단추의 도움말. 원본 81, 95, 107, 124행)은 브라우저 기본 말풍선 title 로 옮겼다.
//   원본의 tippy.js 말풍선은 설치된 패키지와 규약 수단이 없어 그대로 쓸 수 없으므로, 같은 글(language.enableGlobal, download, edit, remove)을 보이는 기본 말풍선으로 대신한다.
import {
    MODULE_SETTINGS, MODULE_SETTINGS_ACTION as A, moduleSettingsLocalState,
} from '../../../../app/actions/Setting/Pages/Module/ModuleSettingsActions'
import { act, attr, classAttr, dep, each, html, icon, regionId, when } from '../../../core'
import type { Component, Html } from '../../../core'
import { Button } from '../../../UI/GUI/Button'
import { TextInput } from '../../../UI/GUI/TextInput'
import { ModuleMenu } from './ModuleMenu'
import type { ModuleMenuProps } from './ModuleMenu'
import { sortModules } from './sortModules'

export interface ModuleSettingsProps {
    // 서버만 쓰는 prop: 모듈 화면(ModuleMenu)의 아직 옮겨지지 않은 목록 자리를 바꿔 끼운다
    menu?: Pick<ModuleMenuProps, 'loreBookList' | 'regexList' | 'triggerList'>
}

export const ModuleSettings: Component<ModuleSettingsProps> = async (props, ctx) => {
    return ctx.region(regionId(MODULE_SETTINGS), [dep.db, dep.local(MODULE_SETTINGS)], async (c) => {
        const language = c.language
        const db = c.getDatabase()!
        const state = moduleSettingsLocalState(c.local)
        const mode = state.mode.get()
        const moduleSearch = state.moduleSearch.get()
        const charConversionMode = state.charConversionMode.get()
        const tempModuleId = state.tempModuleId.get()
        // 지역 상태는 쓰는 화면이 아니어도 읽어 둔다(원본의 $state 는 컴포넌트가 사는 동안 남는다)
        state.editModuleIndex.get()
        const tempModule = tempModuleId === null ? undefined : db.modules.find((m) => m.id === tempModuleId)

        if (mode === 1 && tempModule) {
            const menu = await ModuleMenu({ currentModule: tempModule, ...props.menu }, c)
            const close = await Button({ className: 'mt-6', onclick: { name: A.closeCreate }, children: html`${language.close}` }, c)
            return html`<h2 class="mb-2 text-2xl font-bold mt-2">${language.createModule}</h2>${menu}${close}`
        }
        if (mode === 2 && tempModule) {
            const menu = await ModuleMenu({ currentModule: tempModule, ...props.menu }, c)
            const finish = tempModule.name !== ''
                ? await Button({ className: 'mt-6', onclick: { name: A.finishEdit }, children: html`${language.editModule}` }, c)
                : null
            return html`<h2 class="mb-2 text-2xl font-bold mt-2">${language.editModule}</h2>${menu}${finish}`
        }

        const search = await TextInput({ className: 'mt-4', placeholder: language.search, value: moduleSearch, bind: { name: A.setSearch } }, c)
        const enabledModules = db.enabledModules
        const integration = db.moduleIntergration?.split(',').map((s) => s.trim())
        const sorted = sortModules(db.modules, moduleSearch, c.clientInfo.language)

        const rows: Html = each(sorted, (rmodule, i) => {
            const args = { id: rmodule.id }
            const globalClass = enabledModules.includes(rmodule.id)
                ? 'mr-2 cursor-pointer text-blue-500'
                : rmodule.namespace && integration?.includes(rmodule.namespace)
                    ? 'text-amber-500 hover:text-green-500 mr-2 cursor-pointer'
                    : 'text-textcolor2 hover:text-green-500 mr-2 cursor-pointer'
            const actions = charConversionMode
                ? html`<button class="cursor-pointer text-violet-500 mr-2"${act({ name: A.convert, args, stop: true })}>${icon('UserIcon', { size: 18 })}</button>`
                : html`<button${classAttr(globalClass)}${attr('title', language.enableGlobal)}${act({ name: A.toggleEnabled, args, stop: true })}>${icon('Globe', { size: 18 })}</button>${rmodule.mcp
                    ? html`<button class="text-textcolor2 mr-2 cursor-not-allowed">${icon('Share2Icon', { size: 18 })}</button><button class="text-textcolor2 mr-2 cursor-not-allowed">${icon('SquarePen', { size: 18 })}</button>`
                    : html`<button class="text-textcolor2 hover:text-green-500 mr-2 cursor-pointer"${attr('title', language.download)}${act({ name: A.exportModule, args, stop: true })}>${icon('Share2Icon', { size: 18 })}</button><button class="text-textcolor2 hover:text-green-500 mr-2 cursor-pointer"${attr('title', language.edit)}${act({ name: A.edit, args, stop: true })}>${icon('SquarePen', { size: 18 })}</button>`}<button class="text-textcolor2 hover:text-green-500 mr-2 cursor-pointer"${attr('title', language.remove)}${act({ name: A.remove, args, stop: true })}>${icon('TrashIcon', { size: 18 })}</button>`
            return html`${when(i !== 0, () => html`<div class="border-t-1 border-selected"></div>`)}<div class="pl-3 pt-3 text-left flex items-center">${when(rmodule.mcp, () => icon('Waypoints', { size: 18, class: 'mr-2' }))}<span class="text-lg">${rmodule.name}</span><div class="grow flex justify-end">${actions}</div></div><div class="mt-1 mb-3 pl-3"><span class="text-sm text-textcolor2">${rmodule.description || 'No description provided'}</span></div>`
        })

        const list = db.modules.length === 0
            ? html`<div class="text-textcolor2 p-3">${language.noModules}</div>`
            : rows
        const iconButton = (name: string, iconName: string) =>
            html`<button class="text-textcolor2 hover:text-blue-500 mr-2 cursor-pointer"${act({ name })}>${icon(iconName)}</button>`
        return html`<h2 class="mb-2 text-2xl font-bold mt-2">${language.modules}</h2>${search}<div class="contain w-full max-w-full mt-4 flex flex-col border-selected border-1 rounded-md flex-1 overflow-y-auto">${list}</div><div class="flex mr-2 mt-4">${iconButton(A.add, 'PlusIcon')}${iconButton(A.toggleCharConversion, 'UserIcon')}${iconButton(A.importMcp, 'Waypoints')}${iconButton(A.importModule, 'HardDriveUpload')}</div>`
    })
}
