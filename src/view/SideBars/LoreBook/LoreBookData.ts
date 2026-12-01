// 원본: reference/src/lib/SideBars/LoreBook/LoreBookData.svelte
//
// 로어북 항목 하나(일반·폴더·자식)를 그리는 화면. 동작은 src/app/actions/SideBars/LoreBook/LoreBookDataActions.ts 에 있다(핸들러와 동작의 대응표가 그 파일 머리에 있다).
//
// 옮긴 방식
// - value 는 부모 목록이 넘겨 준 항목이다. 고치는 동작은 배열의 출처(source)와 순번(index)으로 DB 에서 그 항목을 다시 찾는다.
// - open 은 원본의 $derived(isOpen) 이다. 원본은 단추를 누를 때 open 에 값을 넣지만, 그 값은 부모의 openedRefs 가 정한다(부모가 다시 그린다).
//   서버판도 isOpen(부모가 정한 값)만 보고, 열림/닫힘은 부모의 onOpen/onClose 동작이 정한다.
// - 토큰 수: 원본의 {#await getTokens(value.content)} 를 서버가 기다렸다가 then 쪽을 그린다(원본의 pending 쪽은 쓰지 않는다).
// - 폴더의 자식 목록은 원본이 LoreBookList 를 직접 import 한다. 이 저장소는 순환 import 를 금지하므로, 부모 목록이 folderList prop 으로 자기 자신을 넘긴다.
//   LoreBookData 는 LoreBookList 를 import 하지 않는다.
// - 끌기: 원본은 SortableJS 가 항목 전체를 끌게 한다. 서버판은 머리 줄을 끌기 손잡이로 삼고(draggable), 바깥 칸을 놓는 자리로 삼는다.
//   끌기 데이터는 PromptDataItem 과 같은 JSON 모양이다. SortableJS 의 chosenClass·ghostClass 표시는 HTML5 끌기로는 나오지 않는다(보고에 적었다).
// - 범위 class: 원본 svelte 가 .valuer·.endflex 선택자에 걸리는 단추 넷에만 svelte-13vm1c4 를 단다(도구 --show 로 확인). 그 단추들에만 단다.
import { LOREBOOK_DATA_ACTION as A, getParentLoreName, isLocallyActivated } from '../../../app/actions/SideBars/LoreBook/LoreBookDataActions'
import { LOREBOOK_DRAG_TYPE, LOREBOOK_LIST_ACTION } from '../../../app/actions/SideBars/LoreBook/LoreBookListActions'
import type { LoreBookSource } from '../../../app/actions/SideBars/LoreBook/LoreBookListActions'
import type { loreBook } from '../../../domain/lorebook'
import { act, acts, attr, classAttr, EMPTY, html, icon, scopeClass } from '../../core'
import type { ActRef, Component, Html, ViewContext } from '../../core'
import { refArg } from '../../core/refArg'
import { Help } from '../../Others/Help'
import { CheckInput } from '../../UI/GUI/CheckInput'
import { NumberInput } from '../../UI/GUI/NumberInput'
import { TextAreaInput } from '../../UI/GUI/TextAreaInput'
import { TextInput } from '../../UI/GUI/TextInput'

const SCOPE = scopeClass('lib/SideBars/LoreBook/LoreBookData.svelte')

// 폴더의 자식 목록을 그리는 함수. LoreBookList 가 자기 자신을 넘긴다(순환 import 를 피하려고 모양만 여기서 정한다).
export interface LoreBookFolderListProps {
    externalLoreBooks?: loreBook[] | null
    showFolder?: string
    source?: LoreBookSource
    globalMode?: boolean
    submenu?: number
    lorePlus?: boolean
}
export type LoreBookFolderList = (props: LoreBookFolderListProps, ctx: ViewContext) => Promise<Html>

export interface LoreBookDataProps {
    value: loreBook
    idx: number
    idgroup: string
    isOpen?: boolean
    openFolders?: number
    isLastInContainer?: boolean
    lorePlus?: boolean
    externalLoreBooks?: loreBook[]
    // 서버만 쓰는 prop: 동작이 배열을 찾는 서술자. 부모 목록이 늘 넘긴다.
    source: LoreBookSource
    onRemove?: ActRef
    onClose?: ActRef
    onOpen?: ActRef
    folderList?: LoreBookFolderList
    // 서버만 쓰는 prop: 원본은 상세가 열려 있으면 SortableJS 를 없앤다. 목록이 그 값을 넘긴다.
    dragDisabled?: boolean
}

// 원본: reference/src/lib/SideBars/LoreBook/LoreBookData.svelte
export const LoreBookData: Component<LoreBookDataProps> = async (props, ctx) => {
    const {
        value, idx, idgroup, isOpen = false, openFolders = 0, isLastInContainer = false, lorePlus = false,
        externalLoreBooks, source, onRemove, onClose, onOpen, folderList, dragDisabled = false,
    } = props
    const language = ctx.language
    const db = ctx.getDatabase()
    const open = isOpen
    const tokens = await ctx.services.tokenizeAccurate(value.content)
    const noSort = value.mode === 'folder' && openFolders > 0
    const dragEnabled = !noSort && !dragDisabled
    const locallyActivated = db ? isLocallyActivated(db, ctx.session, value) : false
    const parentName = db ? getParentLoreName(db, ctx.session, value) : undefined
    const inGlobalLore = db ? (db.characters[ctx.session.stores.selectedCharID.get()]?.globalLore?.includes(value) ?? false) : false
    const localActivationEnabled = db?.localActivationInGlobalLorebook ?? false

    // 원본 markPromptDrag 와 같은 모양. 끌린 항목의 배열 순번과 목록 이름을 담는다.
    const dragData = JSON.stringify({
        data: { [LOREBOOK_DRAG_TYPE]: JSON.stringify({ idx, idgroup }) },
        effectAllowed: 'move',
    })
    const dragActs = dragEnabled ? act({ name: '', event: 'dragstart', client: 'drag-set-data', clientArg: dragData }) : EMPTY
    const dropActs = dragEnabled ? acts(
        { name: LOREBOOK_LIST_ACTION.drop, event: 'drop', args: { index: idx, source, showFolder: value.folder ?? '' }, fields: ['dataTransferTypes', 'dragData', 'clientY'], measure: ['self'], dragtype: LOREBOOK_DRAG_TYPE, prevent: true, stop: true },
        { name: '', event: 'dragover', dragtype: LOREBOOK_DRAG_TYPE, prevent: true, stop: true, client: 'drop-effect', clientArg: 'move' },
    ) : EMPTY

    const field = (name: string): ActRef => ({ name: A.setField, args: { index: idx, source, field: name } })

    // 머리 줄(원본 107-194행)
    let header: Html
    if (value.mode !== 'child') {
        const toggle = html`<button${classAttr('endflex valuer border-darkborderc flex items-center ' + SCOPE)}${act({ name: A.toggle, args: { index: idx, source, isOpen: open, onOpen: refArg(onOpen), onClose: refArg(onClose) } })}>${value.mode === 'folder' ? (open ? icon('FolderOpen', { size: 20, class: 'mr-1' }) : icon('FolderIcon', { size: 20, class: 'mr-1' })) : ''}${value.mode === 'folder' ? html`<span>${value.comment.length === 0 ? 'Unnamed Folder' : value.comment}</span>` : html`<span>${value.comment.length === 0 ? (value.key.length === 0 ? 'Unnamed Lore' : value.key) : value.comment}</span>`}</button>`
        const alwaysActive = html`<button${classAttr('mr-1', { 'text-textcolor2': !value.alwaysActive, 'text-textcolor': value.alwaysActive })}${act({ name: A.toggleAlwaysActive, args: { index: idx, source } })}>${value.alwaysActive ? icon('SunIcon', { size: 20 }) : icon('LinkIcon', { size: 20 })}</button>`
        const remove = html`<button${classAttr('valuer ' + SCOPE)}${act({ name: A.remove, args: { index: idx, source, isOpen: open, onClose: refArg(onClose), onRemove: refArg(onRemove) } })}>${icon('XIcon', { size: 20 })}</button>`
        header = html`${toggle}${alwaysActive}${remove}`
    } else {
        const desc = html`<button${classAttr('endflex valuer border-darkborderc ' + SCOPE)}${act({ name: A.childDesc })}>${icon('BookCopyIcon', { size: 20, class: 'mr-1' })}<span>${parentName}</span></button>`
        const remove = html`<button${classAttr('valuer ' + SCOPE)}${act({ name: A.childRemove, args: { index: idx, source, isOpen: open, onClose: refArg(onClose), onRemove: refArg(onRemove) } })}>${icon('XIcon', { size: 20 })}</button>`
        header = html`${desc}${remove}`
    }

    // 몸통(원본 195-286행)
    let body: Html = EMPTY
    if (open) {
        if (value.mode === 'folder') {
            const nested = folderList ? await folderList({ externalLoreBooks, showFolder: value.key, source }, ctx) : EMPTY
            body = html`<div class="border-0 outline-hidden w-full mt-2 flex flex-col mb-2"><span class="text-textcolor mt-6 mb-2">${language.folderName}</span>${await TextInput({ size: 'sm', value: value.comment, bind: field('comment') }, ctx)}<div class="mt-4">${nested}</div><div class="mt-2 flex gap-1"><button class="text-textcolor2 hover:text-textcolor"${act({ name: A.addChild, args: { index: idx, source } })}>${icon('PlusIcon', { size: 20 })}</button></div></div>`
        } else {
            const parts: Html[] = []
            parts.push(html`<span class="text-textcolor mt-6">${language.name} ${await Help({ key: 'loreName' }, ctx)}</span>`)
            parts.push(await TextInput({ size: 'sm', value: value.comment, bind: field('comment') }, ctx))
            if (!lorePlus) {
                if (!value.alwaysActive) {
                    parts.push(html`<span class="text-textcolor mt-6">${language.activationKeys} ${await Help({ key: 'loreActivationKey' }, ctx)}</span>`)
                    parts.push(html`<span class="text-xs text-textcolor2">${language.activationKeysInfo}</span>`)
                    parts.push(await TextInput({ size: 'sm', value: value.key, bind: field('key') }, ctx))
                    if (value.selective) {
                        parts.push(html`<span class="text-textcolor mt-6">${language.SecondaryKeys}</span>`)
                        parts.push(html`<span class="text-xs text-textcolor2">${language.activationKeysInfo}</span>`)
                        parts.push(await TextInput({ size: 'sm', value: value.secondkey, bind: field('secondkey') }, ctx))
                    }
                }
            }
            if (!lorePlus) {
                if (!(value.activationPercent === undefined || value.activationPercent === null)) {
                    parts.push(html`<span class="text-textcolor mt-6">${language.activationProbability}</span>`)
                    parts.push(await NumberInput({ size: 'sm', value: value.activationPercent, bind: field('activationPercent'), onChange: { name: A.clampActivationPercent, args: { index: idx, source } } }, ctx))
                }
            }
            if (!lorePlus) {
                parts.push(html`<span class="text-textcolor mt-4">${language.insertOrder} ${await Help({ key: 'loreorder' }, ctx)}</span>`)
                parts.push(await NumberInput({ size: 'sm', value: value.insertorder, bind: field('insertorder'), min: 0, max: 1000 }, ctx))
            }
            parts.push(html`<span class="text-textcolor mt-4 mb-2">${language.prompt}</span>`)
            parts.push(await TextAreaInput({ highlight: true, autocomplete: 'off', value: value.content, bind: field('content'), instance: `lorebook-${idgroup}-${idx}-content` }, ctx))
            parts.push(html`<span class="text-textcolor2 mt-2 mb-2 text-sm">${tokens} ${language.tokens}</span>`)
            parts.push(html`<div class="flex items-center mt-4">${await CheckInput({ check: value.alwaysActive, bind: field('alwaysActive'), name: language.alwaysActive }, ctx)}</div>`)
            if (!value.alwaysActive && inGlobalLore && localActivationEnabled) {
                parts.push(html`<div class="flex items-center mt-2">${await CheckInput({ check: locallyActivated, onChange: { name: A.toggleLocalActive, args: { index: idx, source } }, name: language.alwaysActiveInChat }, ctx)}</div>`)
            }
            if (!lorePlus && !value.useRegex) {
                parts.push(html`<div class="flex items-center mt-2">${await CheckInput({ check: value.selective, bind: field('selective'), name: language.selective }, ctx)}${await Help({ key: 'loreSelective', name: language.selective }, ctx)}</div>`)
            }
            if (!lorePlus && !value.alwaysActive) {
                parts.push(html`<div class="flex items-center mt-2">${await CheckInput({ check: value.useRegex, bind: field('useRegex'), name: language.useRegexLorebook }, ctx)}${await Help({ key: 'useRegexLorebook', name: language.useRegexLorebook }, ctx)}</div>`)
            }
            body = html`<div class="border-0 outline-hidden w-full mt-2 flex flex-col mb-2">${parts}</div>`
        }
    }

    const outerClass = 'w-full flex flex-col ' + (isLastInContainer ? 'pb-0 mb-0 border-0' : 'pb-2 mb-2 border-b border-b-selected last:pb-0 last:mb-0 last:border-0') + ' ' + SCOPE
    return html`<div${classAttr(outerClass, { 'no-sort': noSort })}${attr('data-risu-idx', idx)}${attr('data-risu-idgroup', idgroup)}${dropActs}><div class="flex items-center transition-colors w-full p-1"${dragEnabled ? attr('draggable', 'true') : ''}${dragActs}>${header}</div>${body}</div>`
}
