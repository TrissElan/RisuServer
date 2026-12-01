// TriggerV2List 의 목록 모드(원본 reference/src/lib/SideBars/Scripts/TriggerV2List.svelte 2465-2896행).
//
// 왼쪽: 트리거 목록(첫 항목은 머리라 건너뛴다)과 더하기·내려받기·올리기·Close.
// 오른쪽: 이름·트리거 시점 칸과 효과 목록(효과마다 표시 글, v2EndIndent 는 '...').
//
// 끌어서 순서 바꾸기(dragstart·dragover·dragleave·drop)와 스크롤 저장·복원은 dragScroll.ts 의 규약 수단으로 옮겼다.
// 안내선은 계산을 요청하는 요소가 아직 없어 빈 목록을 그린다(guideLines.ts 와 보고의 '남은 것' 참고).
import { TRIGGER_V2_LIST_ACTION as A } from '../../../../app/actions/SideBars/Scripts/TriggerV2ListActions'
import { checkSupported } from '../../../../app/actions/SideBars/Scripts/TriggerV2List/defaultEditType'
import { RISU_EFFECT_DRAG_TYPE, RISU_TRIGGER_DRAG_TYPE, formatEffectDisplay } from '../../../../app/actions/SideBars/Scripts/TriggerV2List/state'
import type { TriggerV2ListLocator, TriggerV2ListState } from '../../../../app/actions/SideBars/Scripts/TriggerV2List/state'
import type { triggerEffect, triggerEffectV2, triggerscript } from '../../../../domain/script'
import { act, acts, attr, classAttr, EMPTY, html, icon, raw, styleAttr } from '../../../core'
import type { Html, ViewContext } from '../../../core'
import { Button } from '../../../UI/GUI/Button'
import { OptionInput } from '../../../UI/GUI/OptionInput'
import { SelectInput } from '../../../UI/GUI/SelectInput'
import { TextInput } from '../../../UI/GUI/TextInput'
import { dragOverEffectOnly, effectDragOver, effectDragOverLine, effectDragStart, scrollCapture, scrollRestore, triggerDragOver, triggerDragOverLine, triggerDragStart } from './dragScroll'
import { renderGuideLines } from './guideLines'
import { finiteOrZero, options } from './shared'

// 원본 svelte 는 class:지시문을 classList.toggle 로 적용한다. 처음 그릴 때는 to_class 가 겹친 class(h-0.5)를 그대로
// 붙이지만, 한 번이라도 다시 그리면 toggle 이라 겹친 class 가 하나로 줄어든다. 이쪽은 매번 새로 그리므로, 끌기 상태가
// 한 번이라도 바뀐 목록(touched)은 toggle 과 같은 결과로 그린다(원본 HTML 은 그대로다).
function dropLineClass(base: string, directives: Record<string, boolean>, touched: boolean): Html {
    if (!touched) {
        return classAttr(base, directives)
    }
    const words = base.split(/\s+/).filter((word) => word !== '')
    for (const [name, on] of Object.entries(directives)) {
        const at = words.indexOf(name)
        if (on) {
            if (at === -1) {
                words.push(name)
            }
        } else if (at !== -1) {
            words.splice(at, 1)
        }
    }
    return classAttr(words.join(' '))
}

export async function renderListMode(
    locator: TriggerV2ListLocator,
    value: triggerscript[],
    state: TriggerV2ListState,
    lowLevelAble: boolean,
    isMobile: boolean,
    ctx: ViewContext,
): Promise<Html> {
    const language = ctx.language
    const args = { locator, lowLevelAble }
    const selected = value[state.selectedIndex]
    const effects: triggerEffect[] = selected?.effect ?? []
    const isMultipleSelected = state.selectedTriggerIndices.length > 0
    const isTriggerSelected = (index: number) => state.selectedTriggerIndices.includes(index)

    // 트리거 목록(원본 2466-2646)
    const triggerItems: Html[] = []
    for (let i = 0; i < value.length; i++) {
        if (i === 0) {
            continue
        }
        const trigger = value[i]
        const selectedHere = isTriggerSelected(i)
        const current = state.selectedIndex === i
        triggerItems.push(html`<div${dropLineClass('w-full h-0.5 min-h-0.5 transition-all duration-200', {
            'hover:bg-gray-600': !isMobile && !state.isDragging,
            'h-0.5': !state.isDragging || state.dragOverIndex !== i,
            'h-1': state.isDragging && state.dragOverIndex === i,
            'bg-blue-500': state.isDragging && state.dragOverIndex === i,
            'shadow-lg': state.isDragging && state.dragOverIndex === i,
        }, state.triggerDragTouched)} role="listitem"${acts(...triggerDragOverLine(args, i))}></div><button${classAttr('p-2 text-start trigger-item select-none', {
            'hover:cursor-grab': !isMobile,
            'active:cursor-grabbing': !isMobile,
            'text-textcolor2': !selectedHere && !current,
            'text-textcolor': selectedHere || current,
            'hover:text-textcolor': !selectedHere && !current,
            'bg-darkbg': current && !isMultipleSelected,
            'bg-selected': selectedHere,
        })}${styleAttr('user-select: none;')}${attr('draggable', !isMobile)}${acts(
            ...triggerDragStart(args, i),
            ...triggerDragOver(args, i),
            { name: A.handleTriggerClick, args: { ...args, index: i }, fields: ['shiftKey'] },
            { name: A.handleContextMenu, event: 'contextmenu', args: { ...args, mode: 0, effectIndex: i }, fields: ['clientX', 'clientY'], measure: ['window'], prevent: true },
        )}>${trigger?.comment || 'Unnamed Trigger'}</button>`)
    }
    const endDrop = html`<div${dropLineClass('w-full h-0.5 min-h-0.5 transition-all duration-200', {
        'hover:bg-gray-600': !isMobile && !state.isDragging,
        'h-0.5': !state.isDragging || state.dragOverIndex !== value.length,
        'h-1': state.isDragging && state.dragOverIndex === value.length,
        'bg-blue-500': state.isDragging && state.dragOverIndex === value.length,
        'shadow-lg': state.isDragging && state.dragOverIndex === value.length,
    }, state.triggerDragTouched)} role="listitem"${acts(...triggerDragOverLine(args, value.length))}></div>`
    const triggerList = html`<div class="flex-1 flex flex-col overflow-y-auto"${acts(
        scrollCapture(args, 'trigger'),
        scrollRestore(state.scrollManager.mode0ScrollPosition.trigger),
        dragOverEffectOnly(RISU_TRIGGER_DRAG_TYPE),
        { name: A.handleTriggerDragLeave, event: 'dragleave', args, fields: ['clientX', 'clientY'], measure: ['self'] },
    )}>${triggerItems}${endDrop}</div>`

    const addButton = html`<button class="p-2 border-t-darkborderc text-start text-textcolor2 hover:text-textcolor focus:bg-bgcolor"${act({ name: A.addTrigger, args })}>${icon('PlusIcon')}</button>`
    const exportButton = html`<button class="p-2 border-t-darkborderc text-start text-textcolor2 hover:text-textcolor focus:bg-bgcolor"${act({ name: A.exportTriggers, args })}>${icon('DownloadIcon')}</button>`
    const importButton = html`<button class="p-2 border-t-darkborderc text-start text-textcolor2 hover:text-textcolor focus:bg-bgcolor"${act({ name: A.importTriggers, args })}>${icon('UploadIcon')}</button>`
    const closeButton = await Button({ className: 'mt-2', onclick: { name: A.close, args, stop: true }, children: html`Close` }, ctx)

    const leftColumn = html`<div class="pr-2 md:w-96 flex flex-col md:h-full mt-2 md:mt-0">${triggerList}<div class="flex gap-2">${addButton}${exportButton}${importButton}</div>${closeButton}</div>`

    // 이름·트리거 시점(원본 2648-2688)
    const nameInput = await TextInput({
        className: 'flex-1',
        value: selected ? (selected.comment || '') : '',
        onchange: { name: A.setComment, args },
    }, ctx)
    const typeSelect = selected
        ? await SelectInput({
            className: 'flex-1',
            value: selected.type,
            bind: { name: A.setTriggerType, args },
            children: await options([
                ['start', language.triggerStart],
                ['output', language.triggerOutput],
                ['input', language.triggerInput],
                ['manual', language.triggerManual],
                ['display', language.editDisplay],
                ['request', language.editProcess],
            ], selected.type, ctx),
        }, ctx)
        : EMPTY
    const header = html`<div class="mb-0 grid grid-cols-2 items-stretch"${act({ name: A.selectEffectArea, args })}><div class="p-2 flex flex-col h-full min-h-18"><span class="block text-textcolor2">${language.name}</span><div class="flex-1 min-h-10 flex">${nameInput}</div></div><div class="p-2 flex flex-col h-full min-h-18"><span class="block text-textcolor2">${language.triggerOn}</span>${selected ? html`<div class="flex-1 min-h-10 flex">${typeSelect}</div>` : EMPTY}</div></div>`

    // 효과 목록(원본 2698-2895)
    const effectItems: Html[] = []
    for (let i = 0; i < effects.length; i++) {
        const effect = effects[i]
        const supported = checkSupported(effect.type, value, state.selectedIndex, lowLevelAble)
        const display = effect.type === 'v2EndIndent'
            ? html`<div class="text-textcolor"${styleAttr(undefined, { 'margin-left': finiteOrZero((effect as triggerEffectV2).indent) + 'rem' })}>...</div>`
            : raw(formatEffectDisplay(effect, language, supported))
        const handle = effect.type !== 'v2EndIndent' && effect.type !== 'v2Else'
            ? html`<div class="w-8 h-full flex items-center justify-center cursor-move opacity-30 hover:opacity-70 transition-opacity"${attr('draggable', !isMobile)}${acts(
                ...effectDragStart(args, i),
                { name: '', stop: true },
                { name: '', event: 'contextmenu', stop: true, prevent: true },
            )}><div class="text-textcolor2 text-xs select-none">⋮⋮</div></div>`
            : html`<div class="w-8 h-full flex items-center justify-center"><div class="text-textcolor2 opacity-20 text-xs select-none"></div></div>`
        effectItems.push(html`<div${dropLineClass('w-full h-0.5 min-h-0.5 transition-all duration-200', {
            'hover:bg-gray-600': !isMobile && !state.isEffectDragging,
            'h-0.5': !state.isEffectDragging || state.effectDragOverIndex !== i,
            'h-1': state.isEffectDragging && state.effectDragOverIndex === i,
            'bg-blue-500': state.isEffectDragging && state.effectDragOverIndex === i,
            'shadow-lg': state.isEffectDragging && state.effectDragOverIndex === i,
        }, state.effectDragTouched)} role="listitem"${acts(...effectDragOverLine(args, i))}></div><div${classAttr('flex items-center w-full relative', {
            'hover:bg-selected': state.selectedEffectIndex !== i,
            'bg-selected': state.selectedEffectIndex === i,
        })}${acts(...effectDragOver(args, i))}><button class="flex-1 p-2 text-start text-purple-500 relative break-all whitespace-normal overflow-hidden"${act({ name: A.handleEffectClick, args: { ...args, index: i } })}${act({ name: A.handleContextMenu, event: 'contextmenu', args: { ...args, mode: 1, effectIndex: i }, fields: ['clientX', 'clientY'], measure: ['window'] })}>${display}</button>${handle}</div>`)
    }
    const effectEndDrop = html`<div${dropLineClass('w-full h-0.5 min-h-0.5 transition-all duration-200', {
        'hover:bg-gray-600': !isMobile && !state.isEffectDragging,
        'h-0.5': !state.isEffectDragging || state.effectDragOverIndex !== effects.length,
        'h-1': state.isEffectDragging && state.effectDragOverIndex === effects.length,
        'bg-blue-500': state.isEffectDragging && state.effectDragOverIndex === effects.length,
        'shadow-lg': state.isEffectDragging && state.effectDragOverIndex === effects.length,
    }, state.effectDragTouched)} role="listitem"${acts(...effectDragOverLine(args, effects.length))}></div>`
    const addEffectButton = html`<button class="p-2 w-full text-start hover:bg-selected"${act({ name: A.handleAddEffectClick, args })}${act({ name: A.handleContextMenu, event: 'contextmenu', args: { ...args, mode: 1 }, fields: ['clientX', 'clientY'], measure: ['window'] })}>...</button>`
    // 안내선은 app 의 computeGuideLines 가 state.guideLines 를 채워야 그려진다. 그 계산은 효과 요소마다의
    // DOM 크기를 재야 하는데, 규약의 data-measure 는 self/#id/window 만 받고 원본 효과 요소에는 id 가 없다.
    // 원본 HTML 에 id 를 더하지 않고는 잴 수 없어 지금은 빈 목록을 그린다(보고의 '남은 것'과 it.todo 참고).
    const effectList = html`<div class="border border-darkborderc mx-2 mb-2 rounded-md flex-1 overflow-x-hidden overflow-y-auto relative"${acts(
        scrollCapture(args, 'menu0'),
        scrollRestore(state.scrollManager.mode0ScrollPosition.menu0),
        dragOverEffectOnly(RISU_EFFECT_DRAG_TYPE),
        { name: A.handleEffectDragLeave, event: 'dragleave', args, fields: ['clientX', 'clientY'], measure: ['self'] },
        // 원본 handleKeydown 의 Delete: 이펙트를 고른 때만 기본 동작을 막는다(원본 2148-2156행). 트리거 모드의 Delete 는 막지 않는다.
        // 키 조건이 같은 요소에 한 번만 달리므로(acts 는 같은 이벤트를 두 번 받지 않는다) overlay 의 방향키 동작과 따로 둔다(open.ts).
        { name: A.handleKeydown, event: 'dockeydown', args, keys: ['Delete'], fields: ['key', 'ctrlKey', 'shiftKey', 'altKey', 'metaKey'], prevent: state.selectMode === 1 && state.selectedEffectIndex !== -1 },
    )}>${renderGuideLines(state.guideLines)}${effectItems}${effectEndDrop}${addEffectButton}</div>`

    const rightColumn = html`<div class="md:flex-1 bg-darkbg flex-col flex h-svh min-h-svh md:h-auto md:min-h-0">${header}${effectList}</div>`

    return html`${leftColumn}${rightColumn}`
}
