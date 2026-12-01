// 원본: reference/src/lib/Setting/botpreset.svelte (전체)
//
// 프리셋 목록 창. 동작은 src/app/actions/Setting/preset/BotpresetActions.ts 에 있다(핸들러와 동작의 대응표가 그 파일 머리에 있다).
// editMode, isDragging, dragOverIndex, showDiffModal 등 컴포넌트 안의 $state 는 지역 상태이다. ✖ 단추는 부모가 준 close 동작 참조를 바로 단다.
// 원본 <style> 의 .break-any, .draggable-preset, .h-0\.5, .h-1 은 범위 class(scopeClass)로 단다. 원본 컴파일 결과와 같은 요소(안쪽 상자, 구분선, 프리셋 줄)에 달린다.
//
// 끌어서 순서 바꾸기(원본 54-64, 117-135, 144-190, 272-292행)
// - 동작: BotpresetActions.ts 의 dragStart, dragEnd, dragOverItem, dragOverDivider, dragLeave, dropItem, dropDivider.
// - 브라우저가 하는 일: 끌기 데이터(setData, effectAllowed)와 끄는 동안의 dropEffect 는 data-client(drag-set-data, drop-effect)가 한다.
//   끌기 종류 가리기(isPresetDrag)는 data-dragtype 조건이, 줄의 위·아래 절반 가르기(getBoundingClientRect)는 data-measure="self" 와 clientY 가 한다.
//
// 원본과 다른 점
// - 끄는 그림: 원본은 ondragstart 에서 프리셋 이름만 든 작은 상자(document.body 에 잠깐 붙임)를 만들어 setDragImage(상자, 10, 10) 로 쓴다.
//   규약의 drag-set-data 는 이 요소 자신(image: self)만 그림으로 삼을 수 있어, 끌고 있는 줄 전체가 그림이 된다.
// - 지우기·복사·내보내기·비교 단추의 onkeydown(Enter 이면 e.currentTarget.click())은 같은 동작을 keydown(Enter)에도 다는 것으로 옮겼다.
// - 비교 창(PromptDiffModal)은 아직 옮겨지지 않았다(notMoved).
// DB(botPresets, botPresetsId, showPromptComparison)가 바뀌면 이 창이 다시 그려지도록 자기 영역을 가진다(원본은 DBState 를 직접 읽었다).
import { BOTPRESET, BOTPRESET_ACTION, botpresetLocalState, RISU_PRESET_DRAG_TYPE } from '../../app/actions/Setting/preset/BotpresetActions'
import type { ActionValue } from '../../app/session/actions'
import { acts, av, classAttr, dep, EMPTY, html, icon, notMoved, regionId, scopeClass } from '../core'
import type { ActRef, Component, Html } from '../core'
import { refArg } from '../core/refArg'
import { TextInput } from '../UI/GUI/TextInput'

const SCOPE = scopeClass('lib/Setting/botpreset.svelte')

export interface BotpresetProps {
    // 원본의 close 콜백. 동작 참조로 받는다.
    close?: ActRef
}

// 원본의 구분선 줄(role="listitem", 원본 117-136행, 272-293행). index 번째 프리셋 앞에 있고, 마지막에 프리셋 수 번째가 하나 더 있다.
function divider(index: number, isDragging: boolean, dragOverIndex: number): Html {
    const A = BOTPRESET_ACTION
    return html`<div${classAttr('w-full transition-all duration-200 ' + SCOPE, {
        'h-0.5': !isDragging || dragOverIndex !== index,
        'h-1': isDragging && dragOverIndex === index,
        'bg-blue-500': isDragging && dragOverIndex === index,
        'shadow-lg': isDragging && dragOverIndex === index,
        'hover:bg-gray-600': !isDragging,
    })} role="listitem"${acts(
        { name: A.dragOverDivider, event: 'dragover', args: { index }, fields: ['dataTransferTypes'], dragtype: RISU_PRESET_DRAG_TYPE, prevent: true, stop: true, client: 'drop-effect', clientArg: 'move' },
        { name: A.dragLeave, event: 'dragleave' },
        { name: A.dropDivider, event: 'drop', args: { index }, fields: ['dataTransferTypes', 'dragData'], dragtype: RISU_PRESET_DRAG_TYPE, prevent: true, stop: true },
    )}></div>`
}

// 아이콘 단추(div role="button"). 클릭과 Enter 키가 같은 동작이다(원본의 onkeydown).
function iconButton(cls: string, ref: ActRef, content: Html): Html {
    return html`<div class="${av(cls)}" role="button" tabindex="0"${acts({ ...ref, event: 'click', stop: true }, { ...ref, event: 'keydown', keys: ['Enter'], stop: true })}>${content}</div>`
}

// 프리셋 줄(button)의 끌기 동작(원본 144-190행). 고치기 모드에서는 끌기를 시작하지 않는다(원본 ondragstart 의 e.preventDefault()).
function rowDragActs(index: number, editMode: boolean): Html {
    const A = BOTPRESET_ACTION
    // 원본 markPresetDrag(55-59행)
    const markPresetDrag = JSON.stringify({
        data: { 'text/plain': 'preset', [RISU_PRESET_DRAG_TYPE]: index.toString() },
        effectAllowed: 'move',
        image: 'self',
    })
    return acts(
        editMode
            ? { name: '', event: 'dragstart', prevent: true }
            : { name: A.dragStart, event: 'dragstart', client: 'drag-set-data', clientArg: markPresetDrag },
        { name: A.dragEnd, event: 'dragend' },
        { name: A.dragOverItem, event: 'dragover', args: { index }, fields: ['dataTransferTypes', 'clientY'], measure: ['self'], dragtype: RISU_PRESET_DRAG_TYPE, prevent: true, stop: true, client: 'drop-effect', clientArg: 'move' },
        { name: A.dropItem, event: 'drop', fields: ['dataTransferTypes', 'dragData'], dragtype: RISU_PRESET_DRAG_TYPE, prevent: true, stop: true },
    )
}

export const Botpreset: Component<BotpresetProps> = async ({ close }, ctx) => {
    return ctx.region(regionId(BOTPRESET), [dep.db, dep.local(BOTPRESET)], async (c) => {
        const language = c.language
        const db = c.getDatabase()!
        const s = botpresetLocalState(c.local)
        const editMode = s.editMode.get()
        const isDragging = s.isDragging.get()
        const dragOverIndex = s.dragOverIndex.get()
        const showDiffModal = s.showDiffModal.get()
        const selectedDiffPreset = s.selectedDiffPreset.get()
        const firstPresetId = s.firstPresetId.get()
        const secondPresetId = s.secondPresetId.get()
        const closeButton = close ? acts({ ...close, event: 'click' }) : ''
        const ref = (name: string, index: number): ActRef => ({ name, args: { index } })

        const rows = await Promise.all(db.botPresets.map(async (preset, i) => {
            const label: Html = editMode
                ? await TextInput({ value: preset.name, bind: ref(BOTPRESET_ACTION.setName, i), placeholder: 'string', padding: false }, c)
                : html`${i < 9 ? html`<span class="w-2 text-center mr-2 text-textcolor2">${i + 1}</span>` : EMPTY}${preset.image ? html`<img src="${av(preset.image)}" alt="icon" class="mr-2 min-w-6 min-h-6 w-6 h-6 rounded-md" decoding="async">` : EMPTY}<span>${preset.name}</span>`
            const diff = db.showPromptComparison
                ? iconButton(`${selectedDiffPreset === i ? 'text-green-500' : 'text-textcolor2 hover:text-green-500'} cursor-pointer mr-2`, ref(BOTPRESET_ACTION.toggleDiff, i), icon('GitCompare', { size: 18 }))
                : EMPTY
            return html`${divider(i, isDragging, dragOverIndex)}<button${acts({ name: BOTPRESET_ACTION.select, args: { index: i, close: refArg(close) } as ActionValue })}${classAttr('flex items-center text-textcolor border-t-1 border-solid border-0 border-darkborderc p-2 cursor-pointer ' + SCOPE, { 'bg-selected': i === db.botPresetsId, 'draggable-preset': !editMode })} draggable="${editMode ? 'false' : 'true'}"${rowDragActs(i, editMode)}>${label}<div class="grow flex justify-end">${diff}${
                iconButton('text-textcolor2 hover:text-green-500 cursor-pointer mr-2', ref(BOTPRESET_ACTION.copy, i), icon('CopyIcon', { size: 18 }))
            }${
                iconButton('text-textcolor2 hover:text-green-500 cursor-pointer mr-2', ref(BOTPRESET_ACTION.exportPreset, i), icon('Share2Icon', { size: 18 }))
            }${
                iconButton('text-textcolor2 hover:text-green-500 cursor-pointer', ref(BOTPRESET_ACTION.remove, i), icon('TrashIcon', { size: 18 }))
            }</div></button>`
        }))

        // AGENTS.md 제외하는 기능 > PromptDiffModal
        const diffModal = EMPTY

        return html`<div class="absolute w-full h-full z-40 bg-black/50 flex justify-center items-center"><div class="bg-darkbg p-4 break-any rounded-md flex flex-col max-w-3xl w-124 max-h-full overflow-y-auto ${SCOPE}"><div class="flex items-center text-textcolor mb-4"><h2 class="mt-0 mb-0">${language.presets}</h2><div class="grow flex justify-end"><button class="text-textcolor2 hover:text-green-500 mr-2 cursor-pointer items-center"${closeButton}>${icon('XIcon', { size: 24 })}</button></div></div>${rows}${divider(db.botPresets.length, isDragging, dragOverIndex)}<div class="flex mt-2 items-center"><button class="text-textcolor2 hover:text-green-500 cursor-pointer mr-1"${acts({ name: BOTPRESET_ACTION.add })}>${icon('PlusIcon')}</button><button class="text-textcolor2 hover:text-green-500 mr-2 cursor-pointer"${acts({ name: BOTPRESET_ACTION.importPreset })}>${icon('HardDriveUploadIcon', { size: 18 })}</button><button class="text-textcolor2 hover:text-green-500 cursor-pointer"${acts({ name: BOTPRESET_ACTION.toggleEdit })}>${icon('PencilIcon', { size: 18 })}</button></div><span class="text-textcolor2 text-sm">${language.quickPreset}</span></div></div>${diffModal}`
    })
}
