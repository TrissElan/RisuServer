// 원본: reference/src/lib/SideBars/LoreBook/LoreBookList.svelte
//
// 로어북 목록 하나(부모 목록 또는 폴더의 자식 목록)를 그리는 화면. 동작은 src/app/actions/SideBars/LoreBook/LoreBookListActions.ts 에 있다(핸들러와 동작의 대응표가 그 파일 머리에 있다).
//
// 옮긴 방식
// - 배열의 출처: 원본은 props(externalLoreBooks)나 DBState.db 의 캐릭터·전역 로어북을 읽는다. 서버판은 source 서술자로 DB 에서 다시 찾는다.
//   externalLoreBooks 를 주는 부모(ModuleMenu 등)는 source 도 준다. 주지 않으면 submenu·globalMode 로 캐릭터·전역 로어북을 고른다.
// - 열린 항목: 원본의 $state openedRefs(객체 참조 집합)를 서버판은 배열 순번 목록(ctx.local)으로 들고 있는다. 목록 하나마다 따로이다.
// - 원본의 $state ele·sorted 와 onMount/onDestroy 의 SortableJS 만들기·없애기는 서버판에 없다(서버가 영역을 다시 그린다).
// - 원본의 openedDetails(상세가 열린 수)는 열린 순번 가운데 폴더가 아닌 것의 수로 계산한다. 그 값이 0 이 아니면 끌기를 끈다(원본은 SortableJS 를 없앤다).
// - 폴더의 자식 목록은 LoreBookData 가 folderList prop 으로 이 함수를 부른다(순환 import 를 피한다).
// - 원본의 idgroup 은 'a' + v4() 인데, 서버판은 showFolder 로 정해지는 값을 쓴다(화면에 영향이 없고, 원본 교차 확인은 이 값을 견주지 않는다).
import { LOREBOOK_DRAG_TYPE, LOREBOOK_LIST_ACTION as A, loreBookListInstance, loreBookListLocalState, resolveLoreBookArray } from '../../../app/actions/SideBars/LoreBook/LoreBookListActions'
import type { LoreBookSource } from '../../../app/actions/SideBars/LoreBook/LoreBookListActions'
import type { loreBook } from '../../../domain/lorebook'
import { acts, attr, EMPTY, html } from '../../core'
import type { Component, Html } from '../../core'
import { LoreBookData } from './LoreBookData'

export interface LoreBookListProps {
    globalMode?: boolean
    submenu?: number
    lorePlus?: boolean
    externalLoreBooks?: loreBook[] | null
    showFolder?: string
    // 서버만 쓰는 prop: 동작이 배열을 찾는 서술자. externalLoreBooks 를 주는 부모는 이것도 준다.
    source?: LoreBookSource
}

// 원본: reference/src/lib/SideBars/LoreBook/LoreBookList.svelte:171-186 (currentArray 를 고르는 식)
function defaultSource(globalMode: boolean, submenu: number): LoreBookSource {
    if (globalMode) {
        return { kind: 'global' }
    }
    return { kind: 'character', submenu: submenu === 1 ? 1 : 0 }
}

// 원본: reference/src/lib/SideBars/LoreBook/LoreBookList.svelte
export const LoreBookList: Component<LoreBookListProps> = async (props, ctx) => {
    const { globalMode = false, submenu = 0, lorePlus = false, externalLoreBooks = null, showFolder = '', source } = props
    const db = ctx.getDatabase()
    const resolvedSource = source ?? defaultSource(globalMode, submenu)
    const array = externalLoreBooks != null ? externalLoreBooks : (db ? resolveLoreBookArray(db, ctx.session, resolvedSource) : null)
    const instance = loreBookListInstance(resolvedSource, showFolder)
    const openedIndices = loreBookListLocalState(ctx.local, instance).openedIndices.get()
    const idgroup = 'a' + showFolder
    const openFolders = openedIndices.filter((i) => array?.[i]?.mode === 'folder').length
    const openedDetails = openedIndices.filter((i) => array?.[i] !== undefined && array[i].mode !== 'folder').length
    const dragDisabled = openedDetails > 0

    const containerDropActs = dragDisabled ? EMPTY : acts(
        { name: A.dropContainer, event: 'drop', args: { source: resolvedSource, showFolder }, fields: ['dataTransferTypes', 'dragData'], dragtype: LOREBOOK_DRAG_TYPE, prevent: true, stop: true },
        { name: '', event: 'dragover', dragtype: LOREBOOK_DRAG_TYPE, prevent: true, stop: true, client: 'drop-effect', clientArg: 'move' },
    )

    let content: Html = EMPTY
    if (!globalMode && array) {
        if (array.length === 0) {
            content = html`<span class="text-textcolor2">No Lorebook</span>`
        } else {
            const visibleIndices = array.map((book, i) => ((!showFolder && !book.folder) || (showFolder === book.folder) ? i : -1)).filter((i) => i >= 0)
            const lastVisibleIndex = visibleIndices[visibleIndices.length - 1]
            const items: Html[] = []
            for (let i = 0; i < array.length; i++) {
                const book = array[i]
                if ((!showFolder && !book.folder) || (showFolder === book.folder)) {
                    items.push(await LoreBookData({
                        value: book,
                        idx: i,
                        idgroup,
                        isOpen: openedIndices.includes(i),
                        openFolders,
                        isLastInContainer: i === lastVisibleIndex,
                        lorePlus,
                        externalLoreBooks: array,
                        source: resolvedSource,
                        onRemove: { name: A.remove, args: { index: i, source: resolvedSource, showFolder } },
                        onOpen: { name: A.open, args: { index: i, source: resolvedSource, showFolder } },
                        onClose: { name: A.close, args: { index: i, source: resolvedSource, showFolder } },
                        folderList: LoreBookList,
                        dragDisabled,
                    }, ctx))
                } else {
                    items.push(html`<div${attr('data-risu-idx', i)}${attr('data-risu-idgroup', idgroup)} style="display: none;"></div>`)
                }
            }
            content = html`${items}`
        }
    }

    return html`<div class="border-solid border-selected p-2 flex flex-col border-1 rounded-md"${attr('data-show-folder', showFolder || '')}${containerDropActs}>${content}</div>`
}
