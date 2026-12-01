// 원본: reference/src/lib/Others/ChatList.svelte (전체)
//
// 채팅 목록 창. 동작은 src/app/actions/Others/ChatListActions.ts 에 있다(핸들러와 동작의 대응표가 그 파일 머리에 있다).
//
// 옮긴 방식
// - close 는 부모의 동작 참조(ActRef)이다. 원본이 close() 로 부르던 자리는 그 동작을 입력 없이 부른다.
// - 원본의 $state editMode 는 ctx.local 에 둔다.
// - 원본의 <style> .break-any 는 범위 class(scopeClass)로 안쪽 상자에 단다(원본 107-111행).
// - 원본의 TextInput bind:value 는 TextInput 의 bind 로 옮긴다(값이 바뀔 때마다 setChatName 동작).
// - 원본의 onkeydown={() => {}} (내려받기·휴지통 div)는 아무 일도 하지 않으므로 옮기지 않는다(DOM 에도 나타나지 않는다).
import { CHAT_LIST, CHAT_LIST_ACTION as A, chatListLocalState } from '../../app/actions/Others/ChatListActions'
import { act, classAttr, dep, html, icon, regionId, scopeClass } from '../core'
import type { ActRef, Component, Html } from '../core'
import { refArg } from '../core/refArg'
import { TextInput } from '../UI/GUI/TextInput'

const SCOPE = scopeClass(CHAT_LIST)

export interface ChatListProps {
    // 원본: close = () => {}. 부모의 동작 참조
    close?: ActRef
}

export const ChatList: Component<ChatListProps> = async (props, ctx) => {
    return ctx.region(regionId(CHAT_LIST), [dep.db, dep.session('selectedCharID'), dep.local(CHAT_LIST)], async (c) => {
        const { close } = props
        const language = c.language
        const db = c.getDatabase()!
        const selectedCharID = c.stores.selectedCharID.get()
        const char = db.characters[selectedCharID]
        const editMode = chatListLocalState(c.local).editMode.get()
        const closeArgs = { close: refArg(close) }

        // 원본 28-69행 (채팅 항목 하나)
        const rows: Html[] = []
        for (let i = 0; i < char.chats.length; i++) {
            const chat = char.chats[i]
            const name = editMode
                ? await TextInput({ value: chat.name, padding: false, bind: { name: A.setChatName, args: { index: i } } }, c)
                : html`<span>${chat.name}</span>`
            const download = html`<div class="text-textcolor2 hover:text-green-500 mr-2 cursor-pointer" role="button" tabindex="0"${act({ name: A.exportChat, args: { index: i }, stop: true })}>${icon('DownloadIcon', { size: 18 })}</div>`
            const trash = html`<div class="text-textcolor2 hover:text-green-500 cursor-pointer" role="button" tabindex="0"${act({ name: A.removeChat, args: { index: i }, stop: true })}>${icon('TrashIcon', { size: 18 })}</div>`
            rows.push(html`<button${act({ name: A.selectChat, args: { index: i, ...closeArgs } })}${classAttr('flex items-center text-textcolor border-t-1 border-solid border-0 border-darkborderc p-2 cursor-pointer', { 'bg-selected': i === char.chatPage })}>${name}<div class="grow flex justify-end">${download}${trash}</div></button>`)
        }

        // 원본 18-105행 (창 전체)
        return html`<div class="absolute w-full h-full z-40 bg-black/50 flex justify-center items-center"><div class="bg-darkbg p-4 break-any rounded-md flex flex-col max-w-3xl w-72 max-h-full overflow-y-auto ${SCOPE}"><div class="flex items-center text-textcolor mb-4"><h2 class="mt-0 mb-0">${language.chatList}</h2><div class="grow flex justify-end"><button class="text-textcolor2 hover:text-green-500 mr-2 cursor-pointer items-center"${act({ name: A.close, args: closeArgs })}>${icon('XIcon', { size: 24 })}</button></div></div>${rows}<div class="flex mt-2 items-center"><button class="text-textcolor2 hover:text-green-500 cursor-pointer mr-1"${act({ name: A.newChat, args: closeArgs })}>${icon('PlusIcon')}</button><button class="text-textcolor2 hover:text-green-500 mr-2 cursor-pointer"${act({ name: A.importChat })}>${icon('HardDriveUploadIcon', { size: 18 })}</button><button class="text-textcolor2 hover:text-green-500 cursor-pointer"${act({ name: A.toggleEditMode })}>${icon('SquarePenIcon', { size: 18 })}</button></div></div></div>`
    })
}
