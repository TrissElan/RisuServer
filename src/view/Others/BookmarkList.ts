// 원본: reference/src/lib/Others/BookmarkList.svelte (전체, 213줄)
//
// 북마크 창. 지금 고른 캐릭터의 지금 채팅에서 북마크를 순서대로 보인다. 펼친 항목은 원본과 같은 인자로 Chat 을 그린다.
// 동작: src/app/actions/Others/BookmarkListActions.ts (핸들러와 동작의 대응표와 잇는 방법이 그 파일 머리에 있다).
// 영역: 'lib/Others/BookmarkList.svelte'.
//
// 옮긴 방식
// - props 가 없다. 창을 여는 쪽이 bookmarkListOpen 을 세운 뒤 이 화면을 그린다.
// - 원본의 $state expandedBookmarks·expandAll 은 ctx.local(bookmarkListLocalState)에 둔다. 원본의 $derived 는 그릴 때 계산한다.
// - 원본의 window keydown(Escape)은 창 전체의 문서 키 입력(dockeydown)으로 한다.
// - 원본의 바깥 배경 onclick 은 대상이 자기 자신일 때만(self), 안쪽 단추의 stopPropagation 은 stop 으로 한다.
// - 원본의 바깥 배경 onkeydown(Enter·빈칸)은 Enter 만 옮긴다. 빈칸은 키 조건에 쓸 수 없다(client/actions.js 의 parseCondition 이 공백을 지운다).
//   이 바깥 배경은 키 초점을 받지 않으므로 대상이 자신인 키 입력은 사실상 오지 않는다(보고에 적음).
// - 펼친 항목의 Chat 은 원본과 같은 인자로 그린다. 그룹이면 메시지의 saying 캐릭터를 findCharacterbyId 로 찾는다.
import { BOOKMARK_LIST, BOOKMARK_LIST_ACTION as A, bookmarkEntries, bookmarkListLocalState } from '../../app/actions/Others/BookmarkListActions'
import type { BookmarkEntry } from '../../app/actions/Others/BookmarkListActions'
import type { character, groupChat } from '../../domain/character'
import type { Database } from '../../domain/database'
import { findCharacterbyId } from '../../domain/characterLookup'
import { createSimpleCharacter } from '../../domain/createSimpleCharacter'
import { getUserIcon, getUserName } from '../../domain/userName'
import { Chat } from '../ChatScreens/Chat'
import { EMPTY, act, dep, html, icon, item, regionId } from '../core'
import type { Component, Html, ViewContext } from '../core'

export const BookmarkList: Component<Record<string, never>> = async (_props, ctx) => {
    return ctx.region(regionId(BOOKMARK_LIST), [dep.db, dep.session('selectedCharID'), dep.local(BOOKMARK_LIST)], async (c) => {
        const language = c.language
        const db = c.getDatabase()
        const selected = c.stores.selectedCharID.get()
        const chara = db?.characters[selected]
        const state = bookmarkListLocalState(c.local)
        const expandAll = state.expandAll.get()
        const expanded = state.expandedBookmarks.get()
        const chat = chara ? chara.chats[chara.chatPage] : undefined
        const entries: BookmarkEntry[] = chara && db ? bookmarkEntries(chat) : []

        // 원본 56-62행 (bookmarkedMessages.map 의 한 항목). 항목마다 머리와 펼친 내용.
        const rows: Html[] = []
        for (const msg of entries) {
            const chatIdArgs = { chatId: msg.chatId }
            const name = chat?.bookmarkNames?.[msg.chatId] || msg.data.substring(0, 30) + '...'

            let body: Html = EMPTY
            if (expandAll || expanded.includes(msg.chatId)) {
                body = await renderExpanded(c, db!, chara!, selected, msg)
            }

            // 원본 154-211행 (항목 하나)
            rows.push(html`<div class="border border-darkborderc rounded-lg"${item(msg.chatId)}><div class="flex items-center p-3 cursor-pointer hover:bg-selected transition-colors" role="button" tabindex="0"${act({ name: A.toggleExpand, args: chatIdArgs })}${act({ name: A.toggleExpand, args: chatIdArgs, event: 'keydown', keys: ['Enter'] })}><span class="grow text-left truncate">${name}</span><div class="shrink-0 flex items-center gap-2 ml-2"><button class="text-textcolor2 hover:text-blue-500" title="${language.goToChat}"${act({ name: A.goToChat, args: chatIdArgs, stop: true })}>${icon('ArrowRightIcon', { size: 20 })}</button><button class="text-textcolor2 hover:text-green-500"${act({ name: A.editName, args: chatIdArgs, stop: true })}>${icon('PencilIcon', { size: 16 })}</button><button class="text-textcolor2 hover:text-red-500"${act({ name: A.removeBookmark, args: chatIdArgs, stop: true })}>${icon('TrashIcon', { size: 16 })}</button></div></div>${body}</div>`)
        }

        const list = chara && db && entries.length > 0
            ? html`<div class="flex flex-col gap-2">${rows}</div>`
            : html`<p class="text-textcolor2">${language.noBookmarks}</p>`

        // 원본 116-213행 (창 전체)
        return html`<div class="fixed top-0 left-0 w-full h-full z-30 bg-black/50 flex justify-center items-center"${act({ name: A.close, self: true })}${act({ name: A.close, event: 'keydown', self: true, keys: ['Enter'] })}${act({ name: A.close, event: 'dockeydown', keys: ['Escape'] })}><div class="bg-darkbg p-3 rounded-md flex flex-col max-w-4xl w-full max-h-[90%] overflow-y-auto"><div class="flex items-center text-textcolor mb-4"><h2 class="text-xl font-bold">${language.bookmarks}</h2><div class="ml-auto flex items-center gap-2"><button class="text-textcolor2 hover:text-green-500" title="${expandAll ? language.collapseAll : language.expandAll}"${act({ name: A.toggleExpandAll })}>${icon(expandAll ? 'BookLockIcon' : 'BookOpenCheckIcon', { size: 20 })}</button><button class="text-textcolor2 hover:text-green-500"${act({ name: A.close })}>${icon('XIcon', { size: 24 })}</button></div></div>${list}</div></div>`
    })
}

// 원본 179-208행. 펼친 내용(Chat 하나). 그룹과 아닌 경우의 인자가 다르다.
async function renderExpanded(ctx: ViewContext, db: Database, chara: character | groupChat, selected: number, msg: BookmarkEntry): Promise<Html> {
    if (chara.type === 'group') {
        const speaker = msg.saying ? findCharacterbyId(db, msg.saying, () => '') : null
        const img = (await ctx.services.getCharImage(speaker?.image ?? '', 'css')) ?? undefined
        return html`<div class="p-1 border-t border-darkborderc">${await Chat({
            idx: msg.index,
            message: msg.data,
            name: speaker?.name,
            img,
            role: msg.role,
            messageGenerationInfo: msg.generationInfo,
            rerollIcon: false,
            largePortrait: speaker?.largePortrait,
            character: msg.saying,
            isLastMemory: false,
        }, ctx)}</div>`
    }
    const isUser = msg.role === 'user'
    const img = (await ctx.services.getCharImage(isUser ? getUserIcon(db, selected) : (chara.image ?? ''), 'css')) ?? undefined
    return html`<div class="p-1 border-t border-darkborderc">${await Chat({
        idx: msg.index,
        message: msg.data,
        name: isUser ? getUserName(db, selected) : chara.name,
        img,
        role: msg.role,
        messageGenerationInfo: msg.generationInfo,
        rerollIcon: false,
        largePortrait: chara.largePortrait,
        character: createSimpleCharacter(chara) ?? undefined,
        isLastMemory: false,
    }, ctx)}</div>`
}
