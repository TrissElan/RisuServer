// 원본 Sidebar.svelte 의 캐릭터·폴더 목록(542-827행).
// 원본의 {#each charImages as char, ind} 는 buildCharImages(db) 의 결과를 그린다(원본 83-130행의 $effect 와 같은 값).
import { SIDEBAR_ACTION as A } from '../../../app/actions/SideBars/SidebarActions'
import type { sortType, sortTypeNormal } from '../../../app/actions/SideBars/SidebarActions'
import { acts, EMPTY, html, icon, item } from '../../core'
import type { Html } from '../../core'
import { BaseRoundedButton } from '../../UI/BaseRoundedButton'
import { SidebarAvatar } from '../SidebarAvatar'
import { SidebarIndicator } from '../SidebarIndicator'
import { DRAG_END, DRAG_ENTER, DRAG_OVER, dragStartAct, dropAct } from './drag'
import type { SidebarEnv } from './env'

// 원본 694-703행의 폴더 배경색 분기. 그 밖의 값은 bg-darkbg/20.
const FOLDER_COLOR: Record<string, string> = {
    red: 'bg-red-700/20',
    yellow: 'bg-yellow-700/20',
    green: 'bg-green-700/20',
    blue: 'bg-blue-700/20',
    indigo: 'bg-indigo-700/20',
    purple: 'bg-purple-700/20',
    pink: 'bg-pink-700/20',
}

// 원본 542-827행: 맨 위 빈 자리, 캐릭터·폴더 항목, 폴더 안, 항목 아래 빈 자리, 더하기 단추.
export async function renderCharacters(env: SidebarEnv): Promise<Html> {
    const { ctx, charImages, openFolders } = env
    const parts: Html[] = []
    // 원본 543-562행: 맨 위 빈 자리에 놓으면 0번으로 옮긴다.
    parts.push(html`<div class="h-4 min-h-4 w-14" role="listitem"${acts(DRAG_OVER, DRAG_ENTER, dropAct(A.dropTop))}></div>`)
    for (let ind = 0; ind < charImages.length; ind++) {
        const char = charImages[ind]
        parts.push(await characterItem(env, char, ind))
        if (char.type === 'folder' && openFolders.includes(char.id)) {
            parts.push(await folderContents(env, char))
        }
        // 원본 790-809행: 항목 아래 빈 자리에 놓으면 그 다음 자리로 옮긴다. 원본 805행은 inserter(drag,{index:ind+1}) 이므로
        // 화면은 ind 를 보내고 동작(dropAfter)이 +1 한다.
        parts.push(html`<div class="h-4 min-h-4 w-14" role="listitem"${acts(DRAG_OVER, DRAG_ENTER, dropAct(A.dropAfter, { index: ind }))}></div>`)
    }
    // 원본 811-827행: 더하기 단추.
    const addButton = await BaseRoundedButton({
        onClick: { name: A.addCharacter },
        children: html`<svg viewBox="0 0 24 24" width="1.2em" height="1.2em"><path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 6v6m0 0v6m0-6h6m-6 0H6" /></svg>`,
    }, ctx)
    parts.push(html`<div class="flex flex-col items-center gap-2 px-2">${addButton}</div>`)
    return html`${parts}`
}

// 원본 563-690행: 캐릭터 하나 또는 폴더 머리 하나.
async function characterItem(env: SidebarEnv, char: sortType, ind: number): Promise<Html> {
    const { ctx, db, selectedCharID, sideBarMode, IconRounded } = env
    const isNormal = char.type === 'normal'
    const indicator = await SidebarIndicator({ isActive: isNormal && selectedCharID === char.index && sideBarMode !== 1 }, ctx)
    const avatar = isNormal
        ? await normalAvatar(env, char)
        : await folderAvatar(env, char, ind)
    // 원본 579-590행: normal 일 때만 changeChar. 폴더는 SidebarAvatar 의 onClick(toggleFolder)이 맡는다.
    const click = isNormal
        ? acts(
            { name: A.changeChar, args: { index: char.index } },
            { name: A.changeChar, event: 'keydown', keys: ['Enter'], args: { index: char.index } },
        )
        : EMPTY
    return html`<div class="group relative flex items-center px-2" role="listitem" draggable="true"${item(isNormal ? `c:${char.index}` : `f:${char.id}`)}${acts(
        dragStartAct({ index: ind }),
        DRAG_END,
        DRAG_OVER,
        dropAct(A.drop, { index: ind }),
        DRAG_ENTER,
    )}>${indicator}<div role="button" tabindex="0"${click}>${avatar}</div></div>`
}

// 원본 592-600행: 보통 캐릭터의 그림.
async function normalAvatar(env: SidebarEnv, char: sortTypeNormal): Promise<Html> {
    const { ctx, db, IconRounded } = env
    const src = char.img ? (await ctx.services.getCharImage(char.img, 'plain')) ?? '/none.webp' : '/none.webp'
    return SidebarAvatar({ src, size: '56', rounded: IconRounded, name: char.name, chaId: db.characters[char.index]?.chaId }, ctx)
}

// 원본 601-688행: 폴더 머리. 이름·색·그림을 바꾸는 우클릭 메뉴와 펼치기 클릭.
async function folderAvatar(env: SidebarEnv, char: Extract<sortType, { type: 'folder' }>, ind: number): Promise<Html> {
    const { ctx, db, IconRounded, openFolders } = env
    const backgroundimg = char.img ? (await ctx.services.getCharImage(char.img, 'plain')) ?? '' : ''
    const children = db.showFolderName
        ? html`<div class="h-full w-full flex justify-center items-center"><span class="hyphens-auto truncate font-bold">${char.name}</span></div>`
        : openFolders.includes(char.id)
            ? icon('FolderOpenIcon')
            : icon('FolderIcon')
    return SidebarAvatar({
        src: 'slot',
        size: '56',
        rounded: IconRounded,
        bordered: true,
        name: char.name,
        color: char.color,
        backgroundimg,
        // 원본 604-606행: 우클릭은 preventDefault 로 브라우저 메뉴를 막고 폴더 메뉴를 연다.
        oncontextmenu: { name: A.folderMenu, args: { index: ind }, prevent: true },
        onClick: { name: A.toggleFolder, args: { id: char.id } },
        children,
    }, ctx)
}

// 원본 691-789행: 펼친 폴더의 안쪽(맨 위 빈 자리, 캐릭터들, 항목 아래 빈 자리).
async function folderContents(env: SidebarEnv, char: Extract<sortType, { type: 'folder' }>): Promise<Html> {
    const { ctx, db, selectedCharID, sideBarMode, IconRounded } = env
    const colorClass = FOLDER_COLOR[char.color] ?? 'bg-darkbg/20'
    const parts: Html[] = []
    parts.push(html`<div class="absolute top-0 left-1 border border-selected w-full h-full rounded-lg z-0 ${colorClass}"></div>`)
    // 원본 704-725행: 폴더 안 맨 위.
    parts.push(html`<div class="h-4 min-h-4 w-14 relative z-10" role="listitem"${acts(DRAG_OVER, DRAG_ENTER, dropAct(A.dropFolderTop, { folder: char.id }))}></div>`)
    for (let i = 0; i < char.folder.length; i++) {
        const char2 = char.folder[i]
        const indicator = await SidebarIndicator({ isActive: selectedCharID === char2.index && sideBarMode !== 1 }, ctx)
        const src = char2.img ? (await ctx.services.getCharImage(char2.img, 'plain')) ?? '/none.webp' : '/none.webp'
        const avatar = await SidebarAvatar({ src, size: '56', rounded: IconRounded, name: char2.name, chaId: db.characters[char2.index]?.chaId }, ctx)
        // 원본 726-763행: 폴더 안 캐릭터 하나.
        parts.push(html`<div class="group relative flex items-center px-2 z-10" role="listitem" draggable="true"${item(`c:${char2.index}`)}${acts(
            dragStartAct({ index: i, folder: char.id }),
            DRAG_END,
            DRAG_OVER,
            dropAct(A.drop, { index: i, folder: char.id }),
            DRAG_ENTER,
        )}>${indicator}<div role="button" tabindex="0"${acts(
            { name: A.changeChar, args: { index: char2.index } },
            { name: A.changeChar, event: 'keydown', keys: ['Enter'], args: { index: char2.index } },
        )}>${avatar}</div></div>`)
        // 원본 764-785행: 폴더 안 항목 아래.
        parts.push(html`<div class="h-4 min-h-4 w-14 relative z-20" role="listitem"${acts(DRAG_OVER, DRAG_ENTER, dropAct(A.dropFolderAfter, { index: i, folder: char.id }))}></div>`)
    }
    return html`<div class="p-1 flex flex-col items-center py-1 mt-1 rounded-lg relative">${parts}</div>`
}
