// TriggerV2List 의 끌기·놓기·스크롤 표시. 원본 reference/src/lib/SideBars/Scripts/TriggerV2List.svelte
// 176-329(스크롤), 1788-1830(트리거 끌기), 2002-2043(이펙트 끌기), 2467-2603(트리거 목록), 2698-2878(이펙트 목록)행.
//
// 원본의 ondragstart/ondragover/ondragleave/ondrop/onscroll 을 규약의 수단으로 옮긴다.
// - drag-set-data: 원본 markTriggerDrag/markEffectDrag 의 setData·effectAllowed. 원본은 임시 dragElement 를 만들어
//   setDragImage 로 쓴다(2521-2533, 2840-2848행). 규약에는 image:'self' 만 있어 그 차이를 보고의 '남은 것'에 적는다.
// - drop-effect: 원본의 e.dataTransfer.dropEffect = 'move'.
// - data-dragtype: 원본 isTriggerDrag/isEffectDrag 의 types.includes(종류).
// - data-fields/data-measure: 원본이 읽는 clientY·clientX·dataTransferTypes·dragData 와 요소 크기.
// - scroll-to: 원본 restoreMode0ScrollPositions/restoreOtherModeScrollPositions(200-248행)의 scrollTop 대입.
import { TRIGGER_V2_LIST_ACTION as A } from '../../../../app/actions/SideBars/Scripts/TriggerV2ListActions'
import { RISU_EFFECT_DRAG_TYPE, RISU_TRIGGER_DRAG_TYPE } from '../../../../app/actions/SideBars/Scripts/TriggerV2List/state'
import type { TriggerV2ListLocator } from '../../../../app/actions/SideBars/Scripts/TriggerV2List/state'
import type { Act } from '../../../core'

// 목록 동작이 보내는 인자: 위치(locator)와 원본 prop lowLevelAble(분류 보정에 쓴다).
export type ListArgs = {
    locator: TriggerV2ListLocator
    lowLevelAble: boolean
}

// 원본 markTriggerDrag(1814-1819행): text/plain='trigger', RISU_TRIGGER_DRAG_TYPE=index, effectAllowed='move'.
export function triggerDragData(index: number): string {
    return JSON.stringify({
        data: { 'text/plain': 'trigger', [RISU_TRIGGER_DRAG_TYPE]: String(index) },
        effectAllowed: 'move',
        image: 'self',
    })
}

// 원본 markEffectDrag(2028-2033행): text/plain='effect', RISU_EFFECT_DRAG_TYPE=index, effectAllowed='move'.
export function effectDragData(index: number): string {
    return JSON.stringify({
        data: { 'text/plain': 'effect', [RISU_EFFECT_DRAG_TYPE]: String(index) },
        effectAllowed: 'move',
        image: 'self',
    })
}

// 원본 2513-2539행: 트리거 단추의 dragstart·dragend.
export function triggerDragStart(args: ListArgs, index: number): Act[] {
    return [
        { name: A.handleTriggerDragStart, event: 'dragstart', args, client: 'drag-set-data', clientArg: triggerDragData(index) },
        { name: A.handleTriggerDragEnd, event: 'dragend', args },
    ]
}

// 원본 2540-2571행: 트리거 단추의 dragover·dragleave·drop. 놓기는 targetIndex 를 null 로 보낸다:
// 원본은 dragOverIndex(위쪽 절반이면 i, 아래쪽 절반이면 i+1)로 놓았고, 그 값은 dragover 가 세션 상태에 적는다.
export function triggerDragOver(args: ListArgs, index: number): Act[] {
    return [
        { name: A.handleTriggerDragOver, event: 'dragover', args: { ...args, index }, fields: ['dataTransferTypes', 'clientY'], measure: ['self'], dragtype: RISU_TRIGGER_DRAG_TYPE, prevent: true, stop: true, client: 'drop-effect', clientArg: 'move' },
        { name: A.handleTriggerDragLeave, event: 'dragleave', args, fields: ['clientX', 'clientY'], measure: ['self'] },
        { name: A.handleTriggerDrop, event: 'drop', args: { ...args, targetIndex: null }, fields: ['dataTransferTypes', 'dragData'], dragtype: RISU_TRIGGER_DRAG_TYPE, prevent: true, stop: true },
    ]
}

// 원본 2468, 2493, 2592행: 트리거 목록 컨테이너·놓기 줄의 dragover·drop. 놓기 줄은 고정된 번호(index)로 놓는다.
export function triggerDragOverLine(args: ListArgs, index: number): Act[] {
    return [
        { name: A.handleTriggerDragOver, event: 'dragover', args: { ...args, index }, fields: ['dataTransferTypes', 'clientY'], measure: ['self'], dragtype: RISU_TRIGGER_DRAG_TYPE, prevent: true, stop: true, client: 'drop-effect', clientArg: 'move' },
        { name: A.handleTriggerDrop, event: 'drop', args: { ...args, targetIndex: index }, fields: ['dataTransferTypes', 'dragData'], dragtype: RISU_TRIGGER_DRAG_TYPE, prevent: true, stop: true },
    ]
}

// 원본 2832-2854행: 이펙트 손잡이의 dragstart·dragend.
export function effectDragStart(args: ListArgs, index: number): Act[] {
    return [
        { name: A.handleEffectDragStart, event: 'dragstart', args, client: 'drag-set-data', clientArg: effectDragData(index) },
        { name: A.handleEffectDragEnd, event: 'dragend', args },
    ]
}

// 원본 2766-2797행: 이펙트 줄의 dragover·dragleave·drop. 놓기는 targetIndex 를 null 로 보낸다(위와 같은 이유).
export function effectDragOver(args: ListArgs, index: number): Act[] {
    return [
        { name: A.handleEffectDragOver, event: 'dragover', args: { ...args, index }, fields: ['dataTransferTypes', 'clientY'], measure: ['self'], dragtype: RISU_EFFECT_DRAG_TYPE, prevent: true, stop: true, client: 'drop-effect', clientArg: 'move' },
        { name: A.handleEffectDragLeave, event: 'dragleave', args, fields: ['clientX', 'clientY'], measure: ['self'] },
        { name: A.handleEffectDrop, event: 'drop', args: { ...args, targetIndex: null }, fields: ['dataTransferTypes', 'dragData'], dragtype: RISU_EFFECT_DRAG_TYPE, prevent: true, stop: true },
    ]
}

// 원본 2700, 2754, 2872행: 이펙트 목록 컨테이너·놓기 줄의 dragover·drop. 놓기 줄은 고정된 번호(index)로 놓는다.
export function effectDragOverLine(args: ListArgs, index: number): Act[] {
    return [
        { name: A.handleEffectDragOver, event: 'dragover', args: { ...args, index }, fields: ['dataTransferTypes', 'clientY'], measure: ['self'], dragtype: RISU_EFFECT_DRAG_TYPE, prevent: true, stop: true, client: 'drop-effect', clientArg: 'move' },
        { name: A.handleEffectDrop, event: 'drop', args: { ...args, targetIndex: index }, fields: ['dataTransferTypes', 'dragData'], dragtype: RISU_EFFECT_DRAG_TYPE, prevent: true, stop: true },
    ]
}

// 원본 2468, 2700행: 목록 컨테이너의 dragover. 원본은 handleTriggerDragOver/handleEffectDragOver 로
// 자동 스크롤(남긴 것)과 dropEffect='move' 만 한다. dragOverIndex 는 단추·줄이 정하므로 여기서는 dropEffect 만 단다.
export function dragOverEffectOnly(dragtype: string): Act {
    return { name: '', event: 'dragover', dragtype, prevent: true, stop: true, client: 'drop-effect', clientArg: 'move' }
}

// 원본 2467, 2698행: 스크롤 위치를 기억한다.
export function scrollCapture(args: ListArgs, kind: 'trigger' | 'menu0'): Act {
    return { name: kind === 'trigger' ? A.handleTriggerScroll : A.handleMenu0Scroll, event: 'scroll', args, measure: ['self'] }
}

// 원본 200-248행: 모드가 바뀌어 컨테이너가 다시 나타날 때 저장한 위치로 되돌린다.
// render 이벤트의 scroll-to 는 요소가 처음 나타났을 때만 하므로, 영역을 다시 그릴 때마다 되풀이하지 않는다.
export function scrollRestore(top: number): Act {
    return { name: '', event: 'render', client: 'scroll-to', clientArg: JSON.stringify({ top }) }
}
