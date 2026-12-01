// 원본: reference/src/lib/Setting/Pages/Module/ModuleChatMenu.svelte (전체)
//
// 채팅에서 모듈을 켜는 창(alertMode 이면 모듈 하나를 고르는 창). 동작과 지역 상태(moduleSearch)는 src/app/actions/Setting/Pages/Module/ModuleChatMenuActions.ts 에 있다.
// 옮긴 방식
// - close 는 부모의 동작 참조(ActRef)이다. 원본이 close(값) 으로 부르던 자리는 그 동작에 값(글)을 입력으로 준다(닫기 단추는 '', 고르기 단추는 모듈 id).
// - $selectedCharID 는 이 세션의 selectedCharID 스토어이다. 캐릭터 단추의 oncontextmenu(오른쪽 단추) 는 contextmenu 이벤트의 동작이다(preventDefault, stopPropagation).
// - <style> 의 .break-any 는 범위 class(scopeClass)로 안쪽 상자에 단다(원본 133-138행).
import {
    MODULE_CHAT_MENU, MODULE_CHAT_MENU_ACTION as A, moduleChatMenuLocalState,
} from '../../../../app/actions/Setting/Pages/Module/ModuleChatMenuActions'
import { act, acts, classAttr, dep, each, EMPTY, html, icon, regionId, scopeClass, when } from '../../../core'
import type { ActRef, Component, Html } from '../../../core'
import { refArg } from '../../../core/refArg'
import { Button } from '../../../UI/GUI/Button'
import { TextInput } from '../../../UI/GUI/TextInput'
import { sortModules } from './sortModules'

const SCOPE = scopeClass('lib/Setting/Pages/Module/ModuleChatMenu.svelte')

export interface ModuleChatMenuProps {
    // 원본: close = (i:string) => {}. 값(글)을 입력으로 받는 부모의 동작
    close?: ActRef
    alertMode?: boolean
}

export const ModuleChatMenu: Component<ModuleChatMenuProps> = async (props, ctx) => {
    return ctx.region(regionId(MODULE_CHAT_MENU), [dep.db, dep.session('selectedCharID'), dep.local(MODULE_CHAT_MENU)], async (c) => {
        const { close, alertMode = false } = props
        const language = c.language
        const db = c.getDatabase()!
        const moduleSearch = moduleChatMenuLocalState(c.local).moduleSearch.get()
        const closeArgs = { close: refArg(close) }
        const selectedCharID = c.stores.selectedCharID.get()

        const search = await TextInput({ className: 'mt-4', placeholder: language.search, value: moduleSearch, bind: { name: A.setSearch } }, c)
        const sorted = sortModules(db.modules, moduleSearch, c.clientInfo.language)

        const rows: Html = each(sorted, (rmodule, i) => {
            const args = { id: rmodule.id }
            const globallyEnabled = db.enabledModules.includes(rmodule.id)
            let action: Html = EMPTY
            if (alertMode) {
                action = html`<button class="text-textcolor2 mr-2 cursor-pointer hover:text-blue-500 transition-colors"${act({ name: A.pick, args: { ...args, ...closeArgs }, stop: true })}>${icon('CircleCheckIcon', { size: 18 })}</button>`
            } else if (globallyEnabled) {
                action = html`<button class="mr-2 text-textcolor2 cursor-not-allowed" aria-labelledby="disabled"></button>`
            } else {
                const char = db.characters[selectedCharID]
                const chat = char.chats[char.chatPage]
                const cls = chat.modules!.includes(rmodule.id)
                    ? 'mr-2 cursor-pointer text-blue-500'
                    : db.characters[selectedCharID]?.modules?.includes(rmodule.id)
                        ? 'mr-2 cursor-pointer text-violet-500'
                        : 'text-textcolor2 hover:text-blue-400 mr-2 cursor-pointer'
                action = html`<button${classAttr(cls)}${acts(
                    { name: A.toggleChat, args, stop: true },
                    { name: A.toggleCharacter, event: 'contextmenu', args, prevent: true, stop: true },
                )}>${icon('CircleCheckIcon', { size: 18 })}</button>`
            }
            const name = !alertMode && globallyEnabled
                ? html`<span class="text-textcolor2">${rmodule.name}</span>`
                : html`<span class="">${rmodule.name}</span>`
            return html`${when(i !== 0, () => html`<div class="border-t-1 border-selected"></div>`)}<div class="pl-3 py-3 text-left flex items-center">${when(rmodule.mcp, () => icon('Waypoints', { size: 18, class: 'mr-2' }))}${name}<div class="grow flex justify-end">${action}</div></div>`
        })
        const list = db.modules.length === 0
            ? html`<div class="text-textcolor2 p-3">${language.noModules}</div>`
            : rows
        const edit = await Button({ className: 'mt-4 grow-0', size: 'sm', onclick: { name: A.openSettings, args: closeArgs }, children: html`${language.edit}` }, c)
        return html`<div class="absolute w-full h-full z-40 bg-black/50 flex justify-center items-center"><div class="bg-darkbg p-4 break-any rounded-md flex flex-col max-w-3xl w-full max-h-full overflow-y-auto ${SCOPE}"><div class="flex items-center text-textcolor"><h2 class="mt-0 mb-0 text-lg">${language.modules}</h2><div class="grow flex justify-end"><button class="text-textcolor2 hover:text-green-500 mr-2 cursor-pointer items-center"${act({ name: A.close, args: closeArgs })}>${icon('XIcon', { size: 24 })}</button></div></div><span class="text-sm text-textcolor2">${language.chatModulesInfo}</span>${search}<div class="contain w-full max-w-full mt-4 flex flex-col border-selected border-1 rounded-md">${list}</div><div>${edit}</div></div></div>`
    })
}
