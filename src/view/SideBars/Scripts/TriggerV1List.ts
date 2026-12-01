// 원본: reference/src/lib/SideBars/Scripts/TriggerV1List.svelte
//
// 트리거 V1 목록 하나. 동작은 src/app/actions/SideBars/Scripts/TriggerV1ListActions.ts 에 있다(핸들러와 동작의 대응표가 그 파일 머리에 있다).
//
// 옮긴 방식
// - props: value(그릴 트리거 배열), lowLevelAble. 서버만 쓰는 prop locator 는 이 배열이 DB 어디에 있는지이다.
// - 원본의 value 는 부모(TriggerList)가 bind:value 로 묶은 DB 의 배열이다. 서버판은 영역을 그릴 때 locator 로 DB 에서 다시 읽는다.
//   DB 에 그 자리가 없으면 받은 value 로 그린다.
// - 원본의 $state sorted({#key sorted} 로 다시 그리기)와 ele·stb, onMount/onDestroy 의 SortableJS 만들기·없애기는 서버판에 없다
//   (서버가 영역을 다시 그린다). 끌어서 순서 바꾸기는 브라우저 일이라 옮기지 않았다(남은 것).
// - 원본의 onOpen/onClose 는 SortableJS 를 잠시 없애고 다시 만드는 일만 한다(브라우저 일). 서버판은 TriggerV1Data 에 넘기지 않는다.
// - <style> 블록이 없어 범위 class 가 없다.
import {
    TRIGGER_V1_LIST, TRIGGER_V1_LIST_ACTION as A, resolveTriggerV1List, triggerV1ListInstance,
} from '../../../app/actions/SideBars/Scripts/TriggerV1ListActions'
import type { TriggerV1ListLocator } from '../../../app/actions/SideBars/Scripts/TriggerV1ListActions'
import type { triggerscript } from '../../../domain/script'
import { act, dep, EMPTY, html, icon, regionId } from '../../core'
import type { Component, Html, ViewContext } from '../../core'
import { TriggerV1Data } from './TriggerV1Data'

export interface TriggerV1ListProps {
    value?: triggerscript[]
    lowLevelAble?: boolean
    // 서버만 쓰는 값: 이 배열이 DB 어디에 있는지(동작이 DB 를 고칠 때 찾는다)
    locator: TriggerV1ListLocator
}

export const TriggerV1List: Component<TriggerV1ListProps> = async (props, ctx) => {
    return ctx.region(regionId(TRIGGER_V1_LIST, triggerV1ListInstance(props.locator)), [dep.db], (c) => renderTriggerV1List(props, c))
}

async function renderTriggerV1List(props: TriggerV1ListProps, ctx: ViewContext): Promise<Html> {
    const lowLevelAble = props.lowLevelAble ?? false
    const value = resolveTriggerV1List(ctx.getDatabase(), props.locator) ?? props.value ?? []

    const items: Html[] = []
    for (let i = 0; i < value.length; i++) {
        items.push(await TriggerV1Data({
            value: value[i],
            idx: i,
            lowLevelAble,
            locator: props.locator,
            onRemove: { name: A.remove, args: { locator: props.locator, index: i } },
        }, ctx))
    }

    const empty = value.length === 0 ? html`<div class="text-textcolor2">No Scripts</div>` : EMPTY

    return html`<div class="contain w-full max-w-full mt-2 flex flex-col border-selected border-1 bg-darkbg rounded-md p-3">${empty}${items}</div><button class="font-medium cursor-pointer hover:text-textcolor mb-2 text-textcolor2"${act({ name: A.add, args: { locator: props.locator } })}>${icon('PlusIcon')}</button>`
}
