// 원본: reference/src/lib/SideBars/SideChatList.svelte
//
// 채팅 목록(캐릭터의 채팅방 목록)을 그리는 화면. 동작은 src/app/actions/SideBars/SideChatListActions.ts 에 있다(핸들러와 동작의 대응표가 그 파일 머리에 있다).
//
// 옮긴 방식
// - chara 는 원본의 $bindable prop 이다. 서버판은 값으로 받아 그리고, 고치는 동작은 세션의 selectedCharID 로 DB 의 캐릭터를 찾아 고친다.
// - 원본의 $state editMode 는 ctx.local 에 둔다. $state sorted·opened 와 bind:this(folderEles·listEle)는 SortableJS 를 다시 만드는 데 쓰던 값·요소라 서버판에 없다(서버가 영역을 다시 그린다).
// - 원본의 onMount/onDestroy 의 SortableJS 만들기·없애기는 서버판에 없다. 끌어서 순서 바꾸기는 HTML5 끌기(dragstart·dragover·drop)로 옮겼다(동작 파일 머리 주석).
// - 원본의 <style> 블록이 없다(원본 확인). 범위 class 도 없다.
// - 제외하는 기능(AGENTS.md '제외하는 기능' > 다중 사용자 방): 채팅 메뉴의 다중 사용자 방 항목은 동작에서 옮기지 않았다(화면은 AlertComp 가 그린다).
import { SIDE_CHAT_DRAG_TYPE, SIDE_CHAT_LIST_ACTION as A, sideChatListLocalState } from '../../app/actions/SideBars/SideChatListActions'
import type { Chat, ChatFolder } from '../../domain/chat'
import type { character, groupChat } from '../../domain/character'
import { act, acts, attr, classAttr, EMPTY, html, icon } from '../core'
import type { Component, Html } from '../core'
import { Button } from '../UI/GUI/Button'
import { CheckInput } from '../UI/GUI/CheckInput'
import { TextInput } from '../UI/GUI/TextInput'
import { ChatBindingPanel } from './ChatBindingPanel'
import { Toggles } from './Toggles'

export interface SideChatListProps {
    chara: character | groupChat
}

// 원본 39-121행 (createStb): SortableJS 대신 HTML5 끌기. 끌기 데이터는 { kind, idx }.
function dragStart(kind: 'chat' | 'folder', idx: number): string {
    return JSON.stringify({
        data: { [SIDE_CHAT_DRAG_TYPE]: JSON.stringify({ kind, idx }) },
        effectAllowed: 'move',
    })
}

// 원본 191-207, 259-302, 370-415행 (role=button div 의 onkeydown Enter → click)
const ENTER_CLICK = act({ name: '', event: 'keydown', keys: ['Enter'], client: 'click' })

export const SideChatList: Component<SideChatListProps> = async (props, ctx) => {
    const { chara } = props
    const db = ctx.getDatabase()
    const language = ctx.language
    const editMode = sideChatListLocalState(ctx.local).editMode.get()
    const selectedCharID = ctx.stores.selectedCharID.get()

    // 원본 247-345, 356-457행 (채팅 항목 하나). inFolder 면 원본처럼 risu-chats class 를 더한다.
    const chatItem = async (chat: Chat, index: number, inFolder: boolean): Promise<Html> => {
        const selected = index === chara.chatPage
        const name = editMode
            ? await TextInput({ value: chat.name, className: 'grow min-w-0', padding: false, bind: { name: A.setChatName, args: { index } } }, ctx)
            : html`<span>${chat.name}</span>`
        const menu = html`<div role="button" tabindex="0"${ENTER_CLICK} class="text-textcolor2 hover:text-green-500 mr-1 cursor-pointer"${act({ name: A.chatMenu, args: { index } })}>${icon('MenuIcon', { size: 18 })}</div>`
        const pencil = html`<div role="button" tabindex="0"${ENTER_CLICK} class="text-textcolor2 hover:text-green-500 mr-1 cursor-pointer"${act({ name: A.toggleEditMode })}>${icon('PencilIcon', { size: 18 })}</div>`
        const download = html`<div role="button" tabindex="0"${ENTER_CLICK} class="text-textcolor2 hover:text-green-500 mr-1 cursor-pointer"${act({ name: A.exportChat, args: { index }, stop: true })}>${icon('DownloadIcon', { size: 18 })}</div>`
        const trash = html`<div role="button" tabindex="0"${ENTER_CLICK} class="text-textcolor2 hover:text-green-500 cursor-pointer"${act({ name: A.removeChat, args: { index }, stop: true })}>${icon('TrashIcon', { size: 18 })}</div>`
        const baseClass = inFolder
            ? 'risu-chats flex items-center text-textcolor border-solid border-0 border-darkborderc p-2 cursor-pointer rounded-md'
            : 'flex items-center text-textcolor border-solid border-0 border-darkborderc p-2 cursor-pointer rounded-md'
        return html`<button${attr('data-risu-chat-idx', index)}${act({ name: A.selectChat, args: { index } })}${classAttr(baseClass, { 'bg-selected': selected })}${acts(
            { name: '', event: 'dragstart', client: 'drag-set-data', clientArg: dragStart('chat', index) },
            { name: '', event: 'dragover', dragtype: SIDE_CHAT_DRAG_TYPE, prevent: true, stop: true, client: 'drop-effect', clientArg: 'move' },
            { name: A.dropChat, event: 'drop', args: { targetIdx: index }, fields: ['dataTransferTypes', 'dragData', 'clientY'], measure: ['self'], dragtype: SIDE_CHAT_DRAG_TYPE, prevent: true, stop: true },
        )} draggable="true">${name}<div class="grow flex justify-end">${menu}${pencil}${download}${trash}</div></button>`
    }

    // 원본 165-350행 (폴더 하나)
    const folderItem = async (folder: ChatFolder, i: number): Promise<Html> => {
        const folderChats = chara.chats.filter((chat) => chat.folderId === folder.id)
        const name = editMode
            ? await TextInput({ value: folder.name, className: 'grow min-w-0', padding: false, bind: { name: A.setFolderName, args: { index: i } } }, ctx)
            : html`<span>${folder.name}</span>`
        const colorMenu = html`<div role="button" tabindex="0"${ENTER_CLICK} class="text-textcolor2 hover:text-green-500 mr-1 cursor-pointer"${act({ name: A.changeFolderColor, args: { index: i }, stop: true })}>${icon('MenuIcon', { size: 18 })}</div>`
        const pencil = html`<div role="button" tabindex="0"${ENTER_CLICK} class="text-textcolor2 hover:text-green-500 mr-1 cursor-pointer"${act({ name: A.toggleEditMode })}>${icon('PencilIcon', { size: 18 })}</div>`
        const trash = html`<div role="button" tabindex="0"${ENTER_CLICK} class="text-textcolor2 hover:text-green-500 cursor-pointer"${act({ name: A.removeFolder, args: { index: i }, stop: true })}>${icon('TrashIcon', { size: 18 })}</div>`
        const header = html`<button${act({ name: A.toggleFolder, args: { index: i } })}${classAttr('flex items-center text-textcolor border-solid border-0 border-darkborderc p-2 cursor-pointer rounded-md', {
            'bg-red-900': folder.color === 'red',
            'bg-yellow-900': folder.color === 'yellow',
            'bg-green-900': folder.color === 'green',
            'bg-blue-900': folder.color === 'blue',
            'bg-indigo-900': folder.color === 'indigo',
            'bg-purple-900': folder.color === 'purple',
            'bg-pink-900': folder.color === 'pink',
        })}${acts(
            { name: '', event: 'dragstart', client: 'drag-set-data', clientArg: dragStart('folder', i) },
            { name: '', event: 'dragover', dragtype: SIDE_CHAT_DRAG_TYPE, prevent: true, stop: true, client: 'drop-effect', clientArg: 'move' },
            { name: A.dropFolder, event: 'drop', args: { targetIdx: i }, fields: ['dataTransferTypes', 'dragData', 'clientY'], measure: ['self'], dragtype: SIDE_CHAT_DRAG_TYPE, prevent: true, stop: true },
        )} draggable="true">${name}<div class="grow flex justify-end">${colorMenu}${pencil}${trash}</div></button>`
        let chatsHtml: Html
        if (folderChats.length === 0) {
            chatsHtml = html`<span class="no-sort flex justify-center text-textcolor2">Empty</span><div></div>`
        } else {
            const items: Html[] = []
            for (const chat of folderChats) {
                items.push(await chatItem(chat, chara.chats.indexOf(chat), true))
            }
            chatsHtml = html`${items}`
        }
        const chatContainer = html`<div${classAttr('risu-chat flex flex-col w-full text-textcolor border-solid border-0 border-darkborderc p-2 cursor-pointer rounded-md', { hidden: folder.folded })}${acts(
            { name: '', event: 'dragover', dragtype: SIDE_CHAT_DRAG_TYPE, prevent: true, stop: true, client: 'drop-effect', clientArg: 'move' },
            { name: A.dropChatContainer, event: 'drop', args: { folderIdx: i }, fields: ['dataTransferTypes', 'dragData'], dragtype: SIDE_CHAT_DRAG_TYPE, prevent: true, stop: true },
        )}>${chatsHtml}</div>`
        return html`<div${attr('data-risu-chat-folder-idx', i)} class="flex flex-col mb-2 border-solid border-1 border-darkborderc cursor-pointer rounded-md">${header}${chatContainer}</div>`
    }

    // 원본 163-351행 (폴더 컨테이너)
    const folderItems: Html[] = []
    for (let i = 0; i < chara.chatFolders.length; i++) {
        folderItems.push(await folderItem(chara.chatFolders[i], i))
    }
    const folderContainer = html`<div class="flex flex-col"${acts(
        { name: '', event: 'dragover', dragtype: SIDE_CHAT_DRAG_TYPE, prevent: true, stop: true, client: 'drop-effect', clientArg: 'move' },
        { name: A.dropFolderContainer, event: 'drop', fields: ['dataTransferTypes', 'dragData'], dragtype: SIDE_CHAT_DRAG_TYPE, prevent: true, stop: true },
    )}>${folderItems}</div>`

    // 원본 353-460행 (폴더가 없는 채팅 컨테이너)
    const nonFolderItems: Html[] = []
    for (let i = 0; i < chara.chats.length; i++) {
        const chat = chara.chats[i]
        if (chat.folderId == null) {
            nonFolderItems.push(await chatItem(chat, i, false))
        }
    }
    const nonFolderContainer = html`<div class="risu-chat flex flex-col"${acts(
        { name: '', event: 'dragover', dragtype: SIDE_CHAT_DRAG_TYPE, prevent: true, stop: true, client: 'drop-effect', clientArg: 'move' },
        { name: A.dropChatContainer, event: 'drop', args: { folderIdx: null }, fields: ['dataTransferTypes', 'dragData'], dragtype: SIDE_CHAT_DRAG_TYPE, prevent: true, stop: true },
    )}>${nonFolderItems}</div>`

    // 원본 160-462행 (목록)
    const list = html`<div class="flex flex-col mt-2 overflow-y-auto grow">${folderContainer}${nonFolderContainer}</div>`

    // 원본 139-158행 (새 채팅 단추)
    const newChatButton = await Button({ className: 'relative bottom-2', onclick: { name: A.newChat }, children: html`${language.newChat}` }, ctx)

    // 원본 512-514행 (Toggles). 원본은 DBState.db.characters[$selectedCharID]?.chaId !== '§playground' 일 때만 그린다.
    const showToggles = db?.characters[selectedCharID]?.chaId !== '§playground'
    const bindingPanel = showToggles ? await ChatBindingPanel({ chara }, ctx) : EMPTY
    const toggles = showToggles ? await Toggles({ chara }, ctx) : EMPTY

    // 원본 464-515행 (아래 도구 줄)
    const bottomBar = html`<div class="border-t border-selected mt-2"><div class="flex mt-2 ml-2 items-center"><button class="text-textcolor2 hover:text-green-500 mr-2 cursor-pointer"${act({ name: A.exportAllChats })}>${icon('DownloadIcon', { size: 18 })}</button><button class="text-textcolor2 hover:text-green-500 mr-2 cursor-pointer"${act({ name: A.importChat })}>${icon('HardDriveUploadIcon', { size: 18 })}</button><button class="text-textcolor2 hover:text-green-500 mr-2 cursor-pointer"${act({ name: A.toggleEditMode })}>${icon('PencilIcon', { size: 18 })}</button><button class="text-textcolor2 hover:text-green-500 mr-2 cursor-pointer"${act({ name: A.openBranches })}>${icon('SplitIcon', { size: 18 })}</button><button class="text-textcolor2 hover:text-green-500 mr-2 cursor-pointer"${act({ name: A.openBookmarkList })}>${icon('BookmarkCheckIcon', { size: 18 })}</button><button class="ml-auto text-textcolor2 hover:text-green-500 mr-2 cursor-pointer"${act({ name: A.addFolder })}>${icon('FolderPlusIcon', { size: 18 })}</button></div>${bindingPanel}${toggles}</div>`

    // 원본 516-520행 (그룹의 orderByOrder)
    const orderByOrder = chara.type === 'group'
        ? html`<div class="flex mt-2 items-center">${await CheckInput({ check: (chara as groupChat).orderByOrder, bind: { name: A.setOrderByOrder }, name: language.orderByOrder }, ctx)}</div>`
        : EMPTY

    return html`<div class="flex flex-col w-full h-[calc(100%-2rem)] max-h-[calc(100%-2rem)]">${newChatButton}${list}${bottomBar}${orderByOrder}</div>`
}
