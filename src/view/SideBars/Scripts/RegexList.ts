// 원본: reference/src/lib/SideBars/Scripts/RegexList.svelte
//
// 정규식 스크립트 목록 하나를 그리는 화면. 동작은 src/app/actions/SideBars/Scripts/RegexListActions.ts 에 있다(핸들러와 동작의 대응표가 그 파일 머리에 있다).
//
// 옮긴 방식
// - 배열의 출처: 원본은 props(value)를 부모가 bind:value 로 묶어 준 DB 배열이다. 서버판은 source 서술자로 DB 에서 다시 찾는다.
//   source 를 주지 않으면 받은 value 로 그린다(고치는 동작은 source 가 있어야 한다).
// - 원본의 $state sorted({#key sorted} 로 SortableJS 를 다시 만든다)는 화면에 영향이 없다(서버가 영역을 다시 그린다). 옮기지 않았다.
// - 원본의 $state ele(bind:this)와 onMount/onDestroy 의 SortableJS 만들기·없애기는 서버판에 없다.
// - 원본의 opened(열린 항목 수)는 SortableJS 를 없앴다 다시 만드는 데만 쓴다. 서버판은 지역 상태로 들고, 항목이 열려 있으면 끌기를 끈다.
// - 끌기: 원본은 SortableJS 가 목록 전체를 끌게 한다. 서버판은 항목(RegexData)의 머리 줄을 끌기 손잡이로, 목록 칸을 빈 자리에 놓는 자리로 삼는다.
import {
    REGEX_DRAG_TYPE, REGEX_LIST, REGEX_LIST_ACTION as A, regexListLocalState, resolveRegexArray,
} from '../../../app/actions/SideBars/Scripts/RegexListActions'
import type { RegexListSource } from '../../../app/actions/SideBars/Scripts/RegexListActions'
import type { customscript } from '../../../domain/script'
import { act, acts, attr, dep, EMPTY, html, icon, regionId } from '../../core'
import type { Component, Html } from '../../core'
import { RegexData } from './RegexData'

export interface RegexListProps {
    value?: customscript[]
    buttons?: boolean
    // 서버만 쓰는 prop: 이 목록이 DB 어디에 있는지(동작이 배열을 찾는다). 주지 않으면 value 로만 그린다.
    source?: RegexListSource
}

export const RegexList: Component<RegexListProps> = async (props, ctx) => {
    const source = props.source
    const instance = source ? JSON.stringify(source) : 'default'
    return ctx.region(regionId(REGEX_LIST, instance), [dep.local(REGEX_LIST), dep.db], async (c) => {
        const db = c.getDatabase()
        const array = source && db ? (resolveRegexArray(db, c.session, source) ?? props.value ?? []) : (props.value ?? [])
        const opened = source ? regexListLocalState(c.local, source).opened.get() : 0
        const dragDisabled = opened > 0

        // 원본 68행의 목록 칸. 빈 자리에 놓으면 배열의 끝으로 옮긴다(원본 SortableJS 의 컨테이너).
        const containerDropActs = source && !dragDisabled ? acts(
            { name: A.dropContainer, event: 'drop', args: { source }, fields: ['dataTransferTypes', 'dragData'], dragtype: REGEX_DRAG_TYPE, prevent: true, stop: true },
            { name: '', event: 'dragover', dragtype: REGEX_DRAG_TYPE, prevent: true, stop: true, client: 'drop-effect', clientArg: 'move' },
        ) : EMPTY

        // 원본 69-78행: 빈 목록 안내와 항목들
        const parts: Html[] = []
        if (array.length === 0) {
            parts.push(html`<div class="text-textcolor2">No Scripts</div>`)
        }
        for (let i = 0; i < array.length; i++) {
            parts.push(await RegexData({
                value: array[i],
                idx: i,
                source: source ?? { kind: 'global' },
                dragDisabled,
                onOpen: source ? { name: A.open, args: { source } } : undefined,
                onClose: source ? { name: A.close, args: { source } } : undefined,
                onRemove: source ? { name: A.remove, args: { source, index: i } } : undefined,
            }, c))
        }
        const container = html`<div class="contain w-full max-w-full mt-2 flex flex-col p-3 border-selected border-1 bg-darkbg rounded-md"${containerDropActs}>${parts}</div>`

        // 원본 81-100행: 단추 줄
        let buttons: Html = EMPTY
        if (props.buttons) {
            const button = (name: string, iconName: string) =>
                html`<button class="rounded-md text-textcolor2 hover:text-textcolor focus-within:text-textcolor"${source ? act({ name, args: { source } }) : ''}>${icon(iconName)}</button>`
            buttons = html`<div class="flex gap-2 mt-2">${button(A.add, 'PlusIcon')}${button(A.exportRegex, 'DownloadIcon')}${button(A.importRegex, 'HardDriveUploadIcon')}</div>`
        }

        return html`${container}${buttons}`
    })
}
