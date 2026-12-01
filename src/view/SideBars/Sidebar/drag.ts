// 원본 Sidebar.svelte 의 끌기 핸들러(329-396행)를 규약의 act 로 옮긴 것.
// 원본은 HTML5 끌기(dragstart·dragover·dragenter·drop)와 currentDrag 지역 상태를 쓴다. 서버판은 규약의 끌기 수단으로 옮겼다.
//   - dragstart: 동작 dragStart(인자 index, folder?) + client 'drag-set-data'.
//   - dragover·dragenter: 서버 동작 없이 data-dragtype 조건 + prevent·stop + client 'drop-effect' 로 끝난다.
//   - drop: 동작 drop·dropTop·dropFolderTop·dropAfter·dropFolderAfter. 입력값 fields 에 dataTransferTypes 를 싣는다.
// 원본의 ondragleave(classList.remove('bg-green-500'))와 ondragover 의 classList.add('bg-green-500')는
// 규약에 class 를 켜고 끄는 data-client verb 가 없어 옮기지 않았다(보고의 남은 것: 원본 548, 550, 556, 709, 711, 717, 769, 771, 777, 795, 797, 803행).
import { RISU_SIDEBAR_DRAG_TYPE, SIDEBAR_ACTION as A } from '../../../app/actions/SideBars/SidebarActions'
import type { ActionValue } from '../../../app/session/actions'
import type { Act } from '../../core'

// 원본 329-337행 (avatarDragStart): text/plain '', RISU_SIDEBAR_DRAG_TYPE 'true', setDragImage(.avatar, 10, 10).
// 규약의 drag-set-data 는 image:'self' 로 끄는 요소 자신을 그림으로 쓴다(원본은 그 안의 .avatar).
export const DRAG_DATA = JSON.stringify({
    data: { 'text/plain': '', [RISU_SIDEBAR_DRAG_TYPE]: 'true' },
    image: 'self',
})

// 원본 364-371행 (avatarDragOver)
export const DRAG_OVER: Act = { name: '', event: 'dragover', dragtype: RISU_SIDEBAR_DRAG_TYPE, prevent: true, stop: true, client: 'drop-effect', clientArg: 'move' }

// 원본 389-396행 (preventAll)
export const DRAG_ENTER: Act = { name: '', event: 'dragenter', dragtype: RISU_SIDEBAR_DRAG_TYPE, prevent: true, stop: true }

// 원본 357-362행 (getCurrentSidebarDrag) + 373-387행 (avatarDrop)
export function dropAct(name: string, args?: ActionValue): Act {
    return { name, event: 'drop', ...(args === undefined ? {} : { args }), fields: ['dataTransferTypes'], dragtype: RISU_SIDEBAR_DRAG_TYPE, prevent: true, stop: true }
}

// 원본 567, 730행 (avatarDragStart)
export function dragStartAct(args: ActionValue): Act {
    return { name: A.dragStart, event: 'dragstart', args, client: 'drag-set-data', clientArg: DRAG_DATA }
}

// 원본 568, 731행 (clearCurrentDrag)
export const DRAG_END: Act = { name: A.clearDrag, event: 'dragend' }
