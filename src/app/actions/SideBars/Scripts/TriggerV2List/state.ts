// 트리거 V2 목록(원본 reference/src/lib/SideBars/Scripts/TriggerV2List.svelte)의 스크립트 쪽 상태와 연산.
//
// 원본의 <script> 1-2305행 가운데 이 파일이 맡는 것:
//   $state 목록(147-176), scrollManager(176-329), clipboard(332-339), lastClickTime(147)
//   목록 연산(480-563): close, isMultipleSelected, isTriggerSelected, clearTriggerSelection, importTriggers, selectTriggerRange, handleTriggerClick
//   이펙트·트리거 연산(1530-1786): deleteEffect, copyEffect, getInsertIndent, pasteEffect, copyTrigger, pasteTrigger, deleteTrigger, moveTrigger, moveMultipleTriggers
//   블록 범위·이동(1831-2000): getBlockRange, canMoveEffect, moveEffect
//   드래그 판정(1788-1790, 2002-2004): isTriggerDrag, isEffectDrag
//   키보드·컨텍스트 메뉴·표시(2045-2262): handleKeydown, handleContextMenu, escapeDisplayValue, formatEffectDisplay, updateGuideLines
//   $effect(341-451) 가운데 서버 쪽에서 값·상태를 고치는 부분: ensureDefaultTrigger, syncSelection, applyMenuModeChange
//
// 원본은 컴포넌트 지역 상태(value, selectedIndex ...)를 닫아 두고 썼다. 서버판은 상태를 모듈 전역에 두지 않고
// 인자로 받는다(AGENTS.md 구조 > 규칙). 상태는 세션의 지역 상태(session.local)에 컴포넌트·목록 식별자별로 담고,
// 이 파일의 연산은 그 상태 객체와 DB 의 트리거 배열을 인자로 받아 고친다.
//
// 원본의 value 는 부모(TriggerList)가 bind:value 로 묶은 DB 의 트리거 배열이다. 서버판은 locator 로 DB 에서 그 배열을 찾는다.
// locator 는 캐릭터의 triggerscript({kind:'character', charIndex}) 또는 모듈의 trigger({kind:'module', moduleId})이다.
//
// 브라우저에서만 되는 것(옮기지 않았다. 보고의 '남은 것' 참고):
//   scrollManager 의 DOM 스크롤 저장·복원·자동 스크롤(176-329), menu0Container·triggerScrollRef·effectElements(170-171, 165),
//   드래그 시작·지나감의 dataTransfer 조작(1788-1830, 2002-2043), 안내선 그리기(2260-2262 의 실제 SVG), 모바일 판별·전역 리스너(2267-2304).
import type { Database } from '../../../../../domain/database'
import type { triggerscript, triggerEffect, triggerEffectV2 } from '../../../../../domain/script'
import type { LanguageTable } from '../../../../../shared/lang'
import { safeStructuredClone } from '../../../../../shared/clone'
import type { LocalStateAccess } from '../../../../session/localState'
import { isRecord } from '../../../core/args'

export const TRIGGER_V2_LIST = 'lib/SideBars/Scripts/TriggerV2List.svelte'

// 원본: reference/src/ts/dragTypes.ts:26
export const RISU_EFFECT_DRAG_TYPE = 'application/x-risu-effect-drag'
// 원본: reference/src/ts/dragTypes.ts:38
export const RISU_TRIGGER_DRAG_TYPE = 'application/x-risu-trigger-drag'

// 이 목록이 DB 어디에 있는지. 캐릭터의 triggerscript 또는 모듈의 trigger.
export type TriggerV2ListLocator =
    | { kind: 'character', charIndex: number }
    | { kind: 'module', moduleId: string }

// 목록 하나를 가리키는 이름(영역 id·지역 상태 식별자).
export function triggerV2ListInstance(locator: TriggerV2ListLocator): string {
    return locator.kind === 'character' ? `character:${locator.charIndex}` : `module:${locator.moduleId}`
}

// locator 가 가리키는 DB 의 트리거 배열. 없으면 undefined.
export function resolveTriggerV2List(db: Database | undefined, locator: TriggerV2ListLocator): triggerscript[] | undefined {
    if (!db) {
        return undefined
    }
    if (locator.kind === 'character') {
        const char = db.characters[locator.charIndex]
        if (!char || char.type === 'group') {
            return undefined
        }
        return char.triggerscript
    }
    const module = db.modules.find((m) => m.id === locator.moduleId)
    return module?.trigger
}

// 이 목록이 든 DB 의 최상위 필드 이름(바뀜 알림에 쓴다).
export function triggerV2ListDbField(locator: TriggerV2ListLocator): string {
    return locator.kind === 'character' ? 'characters' : 'modules'
}

// 원본 332-339행: 복사해 둔 트리거 또는 이펙트.
export type VirtualClipboard =
    | { type: 'trigger', value: triggerscript[] }
    | { type: 'effect', value: triggerEffect[] }

// 원본 176-329행의 scrollManager 가운데 서버가 들 수 있는 값(스크롤 위치·속도·경계).
// DOM 을 읽고 쓰는 메서드(save/restore/startAutoScroll/stopAutoScroll/handleTriggerScroll/handleMenu0Scroll)는 브라우저 일이라 옮기지 않았다.
export interface ScrollManagerState {
    mode0ScrollPosition: { menu0: number, trigger: number }
    otherModeScrollPositions: Map<number, { menu0: number, trigger: number }>
    scrollSpeed: number
    scrollThreshold: number
}

export function createScrollManagerState(): ScrollManagerState {
    return {
        mode0ScrollPosition: { menu0: 0, trigger: 0 },
        otherModeScrollPositions: new Map([
            [1, { menu0: 0, trigger: 0 }],
            [2, { menu0: 0, trigger: 0 }],
            [3, { menu0: 0, trigger: 0 }],
        ]),
        scrollSpeed: 8,
        scrollThreshold: 50,
    }
}

// 원본 317-328행(checkAutoScrollZone)의 순수 계산. DOMRect 대신 top·bottom 만 받는다.
export function checkAutoScrollZone(mouseY: number, containerRect: { top: number, bottom: number }, scrollThreshold: number): 'up' | 'down' | null {
    const topZone = containerRect.top + scrollThreshold
    const bottomZone = containerRect.bottom - scrollThreshold
    if (mouseY < topZone) {
        return 'up'
    }
    if (mouseY > bottomZone) {
        return 'down'
    }
    return null
}

// 원본 2714-2744행의 안내선 하나. 화면은 이 항목마다 세로선과 가로선을 하나씩 그린다.
// indent 는 블록 머리의 indent, startTop·endTop 은 스크롤 영역(menu0Container) 기준 세로 위치(px)다.
export interface GuideLineEntry {
    indent: number
    startTop: number
    endTop: number
}

// 원본 147-176, 339행의 $state 전부(브라우저 DOM 참조는 뺐다).
export interface TriggerV2ListState {
    selectedIndex: number
    selectedEffectIndex: number
    selectedTriggerIndices: number[]
    lastSelectedTriggerIndex: number
    menuMode: number
    isDragging: boolean
    dragOverIndex: number
    isEffectDragging: boolean
    effectDragOverIndex: number
    // 원본 svelte 는 class:지시문을 classList.toggle 로 적용한다. 처음 그릴 때는 to_class 가 겹친 class(h-0.5)를 그대로
    // 붙이지만, 한 번이라도 다시 그리면 toggle 이라 겹친 class 가 하나로 줄어든다. 이쪽은 매번 새로 그리므로, 끌기 상태가
    // 한 번이라도 바뀐 목록은 toggle 과 같은 결과로 그리기 위해 이 값을 둔다(원본 HTML 은 그대로다).
    triggerDragTouched: boolean
    effectDragTouched: boolean
    editTrigger: triggerEffectV2 | null
    addElse: boolean
    selectMode: number
    contextMenu: boolean
    contextMenuLoc: { x: number, y: number, style: string }
    selectedTriggerIndex: number
    selectedEffectIndexSaved: number
    guideLineKey: number
    guideLines: GuideLineEntry[]
    selectedCategory: string
    isMobileScreen: boolean
    previousMenuMode: number
    isRestoringMode: boolean
    previousSelectedTriggerIndex: number
    scrollManager: ScrollManagerState
    clipboard: VirtualClipboard | null
    lastClickTime: number
}

// 원본의 $state 초기값 그대로.
export function createTriggerV2ListState(): TriggerV2ListState {
    return {
        selectedIndex: 0,
        selectedEffectIndex: -1,
        selectedTriggerIndices: [],
        lastSelectedTriggerIndex: -1,
        menuMode: 0,
        isDragging: false,
        dragOverIndex: -1,
        isEffectDragging: false,
        effectDragOverIndex: -1,
        triggerDragTouched: false,
        effectDragTouched: false,
        editTrigger: null,
        addElse: false,
        selectMode: 0,
        contextMenu: false,
        contextMenuLoc: { x: 0, y: 0, style: '' },
        selectedTriggerIndex: 0,
        selectedEffectIndexSaved: -1,
        guideLineKey: 0,
        guideLines: [],
        selectedCategory: 'Control',
        isMobileScreen: false,
        previousMenuMode: 0,
        isRestoringMode: false,
        previousSelectedTriggerIndex: -1,
        scrollManager: createScrollManagerState(),
        clipboard: null,
        lastClickTime: 0,
    }
}

// 목록 하나의 지역 상태. 원본 컴포넌트 인스턴스 하나에 해당한다(목록 식별자별로 따로).
export function triggerV2ListLocalState(local: LocalStateAccess, locator: TriggerV2ListLocator): TriggerV2ListState {
    return local.reactive(TRIGGER_V2_LIST, 'state', createTriggerV2ListState, triggerV2ListInstance(locator))
}

// 원본 341-350행의 $effect: value 가 비어 있으면 기본 start 트리거 하나를 넣는다.
// 원본은 value = [{...}] 로 새 배열을 넣었고, 서버판은 DB 배열에 push 한다(비어 있을 때만이라 결과가 같다).
export function ensureDefaultTrigger(value: triggerscript[]): boolean {
    if (value.length === 0) {
        value.push({ comment: '', type: 'start', conditions: [], effect: [] })
        return true
    }
    return false
}

// 원본 353-363, 422-427행의 $effect: 고른 순번을 배열 길이에 맞추고, 목록 모드에서 selectedIndex 가 바뀌면
// selectedTriggerIndex 를 따라가게 하고 이펙트 선택을 푼다.
export function syncSelection(state: TriggerV2ListState, value: readonly triggerscript[]): void {
    if (value.length > 0) {
        if (state.selectedIndex >= value.length) {
            state.selectedIndex = Math.max(0, value.length - 1)
            state.selectedTriggerIndex = state.selectedIndex
        } else if (state.selectedIndex < 0) {
            state.selectedIndex = 0
            state.selectedTriggerIndex = 0
        }
    }
    if (state.menuMode === 0 && state.selectedIndex !== state.selectedTriggerIndex && state.selectedIndex >= 0 && value.length > state.selectedIndex) {
        state.selectedTriggerIndex = state.selectedIndex
        state.selectedEffectIndex = -1
    }
}

// 원본 365-420행의 $effect: menuMode 가 바뀔 때의 서버 쪽 일.
// 스크롤 저장·복원과 setTimeout 은 브라우저 일이라 옮기지 않았다. 고른 트리거·이펙트 복원과 선택 풀기는 그대로 옮겼다.
export function applyMenuModeChange(state: TriggerV2ListState, value: readonly triggerscript[]): void {
    if (state.previousMenuMode === state.menuMode) {
        return
    }
    if (state.menuMode === 0 && state.previousMenuMode !== 0) {
        state.addElse = false
        state.isRestoringMode = true
        // 목록 모드로 돌아오면 원본은 목록을 새로 그린다(놓기 줄도 새로 만들어져 겹친 class 가 다시 생긴다).
        state.triggerDragTouched = false
        state.effectDragTouched = false
        if (state.selectedTriggerIndex > 0) {
            if (value.length > state.selectedTriggerIndex) {
                state.selectedIndex = state.selectedTriggerIndex
                const trigger = value[state.selectedTriggerIndex]
                if (state.selectedEffectIndexSaved >= 0 && trigger?.effect && state.selectedEffectIndexSaved < trigger.effect.length) {
                    state.selectedEffectIndex = state.selectedEffectIndexSaved
                }
            } else if (value.length > 1) {
                state.selectedIndex = 1
                state.selectedTriggerIndex = 1
            } else {
                state.selectedIndex = 0
                state.selectedTriggerIndex = 0
            }
        }
        state.isRestoringMode = false
    } else if (state.menuMode !== 0) {
        if (state.previousMenuMode === 0) {
            clearTriggerSelection(state)
        }
    }
    if (state.menuMode === 0) {
        state.previousSelectedTriggerIndex = state.selectedTriggerIndex
    }
    state.previousMenuMode = state.menuMode
}

// 원본 480-484행
export function close(state: TriggerV2ListState): void {
    state.selectedIndex = 0
    state.selectedTriggerIndex = 0
    state.selectedEffectIndexSaved = -1
}

// 원본 486-488행
export function isMultipleSelected(state: TriggerV2ListState): boolean {
    return state.selectedTriggerIndices.length > 0
}

// 원본 490-492행
export function isTriggerSelected(state: TriggerV2ListState, index: number): boolean {
    return state.selectedTriggerIndices.includes(index)
}

// 원본 494-497행
export function clearTriggerSelection(state: TriggerV2ListState): void {
    state.selectedTriggerIndices = []
    state.lastSelectedTriggerIndex = -1
}

// 원본 499-536행의 가져오기 가운데 파일 고르기·읽기(브라우저 일)를 뺀 검사.
// JSON 이 아니면 던진다(원본은 catch 해서 console.error 만 했다). 모양이 틀리면 null(원본은 조용히 돌아갔다).
export function parseImportedTriggers(text: string): triggerscript[] | null {
    const parsed: unknown = JSON.parse(text)
    if (!Array.isArray(parsed)) {
        return null
    }
    for (const trigger of parsed) {
        if (!isRecord(trigger)) {
            return null
        }
        if (!Object.prototype.hasOwnProperty.call(trigger, 'comment') ||
            !Object.prototype.hasOwnProperty.call(trigger, 'type') ||
            !Object.prototype.hasOwnProperty.call(trigger, 'conditions') ||
            !Object.prototype.hasOwnProperty.call(trigger, 'effect') ||
            !Array.isArray(trigger.conditions) ||
            !Array.isArray(trigger.effect)) {
            return null
        }
    }
    return parsed as triggerscript[]
}

// 원본 526-528행: 검사를 통과한 트리거를 배열 끝에 더한다.
export function importTriggers(value: triggerscript[], imported: readonly triggerscript[]): boolean {
    if (imported.length === 0) {
        return false
    }
    for (const trigger of imported) {
        value.push(trigger)
    }
    return true
}

// 원본 538-548행
export function selectTriggerRange(state: TriggerV2ListState, startIndex: number, endIndex: number): void {
    const start = Math.min(startIndex, endIndex)
    const end = Math.max(startIndex, endIndex)
    const range: number[] = []
    for (let i = start; i <= end; i++) {
        if (i > 0) {
            range.push(i)
        }
    }
    state.selectedTriggerIndices = range
}

// 원본 550-563행
export function handleTriggerClick(state: TriggerV2ListState, value: readonly triggerscript[], index: number, shiftKey: boolean): void {
    if (shiftKey && state.lastSelectedTriggerIndex !== -1) {
        selectTriggerRange(state, state.lastSelectedTriggerIndex, index)
    } else {
        state.selectedTriggerIndices = [index]
        state.lastSelectedTriggerIndex = index
        state.selectedIndex = index
        state.selectedTriggerIndex = index
    }
    state.selectMode = 0
    syncSelection(state, value)
}

// 원본 1530-1558행
export function deleteEffect(state: TriggerV2ListState, value: triggerscript[]): boolean {
    const trigger = value[state.selectedIndex]
    if (!trigger || !trigger.effect) {
        return false
    }
    const index = state.selectedEffectIndex
    if (index < 0 || index >= trigger.effect.length) {
        return false
    }
    const type = trigger.effect[index] as triggerEffectV2
    trigger.effect.splice(index, 1)
    if (type.type === 'v2If' || type.type === 'v2IfAdvanced' || type.type === 'v2Loop' || type.type === 'v2Else' || type.type === 'v2LoopNTimes') {
        let pointer = index
        const indent = type.indent
        while (pointer < trigger.effect.length) {
            const current = trigger.effect[pointer] as triggerEffectV2
            if (current.type === 'v2EndIndent' && current.indent === indent + 1) {
                trigger.effect.splice(pointer, 1)
                if (trigger.effect[pointer]?.type === 'v2Else') {
                    trigger.effect.splice(pointer, 1)
                    continue
                } else {
                    break
                }
            }
            current.indent -= 1
            pointer += 1
        }
    }
    state.selectedEffectIndex -= 1
    if (state.selectedEffectIndex < 0) {
        state.selectedEffectIndex = 0
    }
    updateGuideLines(state)
    return true
}

// 원본 1560-1581행
export function copyEffect(state: TriggerV2ListState, value: readonly triggerscript[]): void {
    const trigger = value[state.selectedIndex]
    if (!trigger || !trigger.effect) {
        return
    }
    const index = state.selectedEffectIndex
    if (index < 0 || index >= trigger.effect.length) {
        return
    }
    const type = trigger.effect[index] as triggerEffectV2
    if (type.type === 'v2If' || type.type === 'v2IfAdvanced' || type.type === 'v2Loop' || type.type === 'v2LoopNTimes') {
        const blockRange = getBlockRange(value, state.selectedIndex, index)
        const blockEffects = trigger.effect.slice(blockRange.start, blockRange.end + 1)
        state.clipboard = { type: 'effect', value: safeStructuredClone(blockEffects) }
        return
    }
    if (type.type === 'v2Else') {
        return
    }
    state.clipboard = { type: 'effect', value: safeStructuredClone([type]) }
}

// 원본 1583-1628행
export function getInsertIndent(value: readonly triggerscript[], selectedIndex: number, insertIndex: number): number {
    const trigger = value[selectedIndex]
    if (!trigger || !trigger.effect) {
        return 0
    }
    const effects = trigger.effect
    if (insertIndex === 0) {
        return 0
    }
    if (insertIndex >= effects.length) {
        if (effects.length === 0) {
            return 0
        }
        const lastEffect = effects[effects.length - 1] as triggerEffectV2
        if (lastEffect.type === 'v2EndIndent') {
            return lastEffect.indent - 1
        }
        return lastEffect.indent
    }
    const targetEffect = effects[insertIndex] as triggerEffectV2
    const prevEffect = insertIndex > 0 ? effects[insertIndex - 1] as triggerEffectV2 : null
    if (targetEffect.type === 'v2EndIndent') {
        return targetEffect.indent
    }
    if (targetEffect.type === 'v2Else') {
        return targetEffect.indent
    }
    if (prevEffect && (prevEffect.type === 'v2If' || prevEffect.type === 'v2IfAdvanced' || prevEffect.type === 'v2Loop' || prevEffect.type === 'v2LoopNTimes')) {
        return prevEffect.indent + 1
    }
    if (prevEffect && prevEffect.type === 'v2Else') {
        return prevEffect.indent + 1
    }
    if (prevEffect && prevEffect.type === 'v2EndIndent') {
        return prevEffect.indent - 1
    }
    if (prevEffect) {
        return prevEffect.indent
    }
    return targetEffect.indent
}

// 원본 1630-1667행
export function pasteEffect(state: TriggerV2ListState, value: triggerscript[]): boolean {
    if (state.clipboard?.type !== 'effect') {
        return false
    }
    const trigger = value[state.selectedIndex]
    if (!trigger || !trigger.effect) {
        return false
    }
    let insertIndex = state.selectedEffectIndex === -1 ? trigger.effect.length : state.selectedEffectIndex
    const targetIndent = getInsertIndent(value, state.selectedIndex, insertIndex)
    const firstEffect = state.clipboard.value[0] as triggerEffectV2 | undefined
    const isBlock = firstEffect !== undefined && (
        firstEffect.type === 'v2If' ||
        firstEffect.type === 'v2IfAdvanced' ||
        firstEffect.type === 'v2Loop' ||
        firstEffect.type === 'v2LoopNTimes'
    )
    if (isBlock && firstEffect) {
        const baseIndent = firstEffect.indent
        const indentDifference = targetIndent - baseIndent
        for (const effect of state.clipboard.value) {
            const clonedEffect = safeStructuredClone(effect) as triggerEffectV2
            clonedEffect.indent = (effect as triggerEffectV2).indent + indentDifference
            trigger.effect.splice(insertIndex, 0, clonedEffect)
            insertIndex += 1
        }
    } else {
        for (const effect of state.clipboard.value) {
            const clonedEffect = safeStructuredClone(effect) as triggerEffectV2
            clonedEffect.indent = targetIndent
            trigger.effect.splice(insertIndex, 0, clonedEffect)
            insertIndex += 1
        }
    }
    state.selectedEffectIndex = insertIndex - 1
    updateGuideLines(state)
    return true
}

// 원본 1669-1682행
export function copyTrigger(state: TriggerV2ListState, value: readonly triggerscript[]): void {
    if (isMultipleSelected(state)) {
        const selectedTriggers = state.selectedTriggerIndices.map((index) => value[index]).filter((t): t is triggerscript => t !== undefined)
        state.clipboard = { type: 'trigger', value: safeStructuredClone(selectedTriggers) }
    } else {
        const trigger = value[state.selectedIndex]
        if (!trigger) {
            return
        }
        state.clipboard = { type: 'trigger', value: safeStructuredClone([trigger]) }
    }
}

// 원본 1684-1696행
export function pasteTrigger(state: TriggerV2ListState, value: triggerscript[]): boolean {
    if (state.clipboard?.type !== 'trigger') {
        return false
    }
    let insertIndex = state.selectedIndex
    for (const trigger of state.clipboard.value) {
        value.splice(insertIndex, 0, safeStructuredClone(trigger))
        insertIndex += 1
    }
    state.selectedIndex = insertIndex - 1
    clearTriggerSelection(state)
    syncSelection(state, value)
    return true
}

// 원본 1698-1724행
export function deleteTrigger(state: TriggerV2ListState, value: triggerscript[]): boolean {
    if (isMultipleSelected(state)) {
        if (state.selectedTriggerIndices.length >= value.length - 1) {
            return false
        }
        const sortedIndices = [...state.selectedTriggerIndices].sort((a, b) => b - a)
        for (const index of sortedIndices) {
            if (index > 0 && index < value.length) {
                value.splice(index, 1)
            }
        }
        clearTriggerSelection(state)
        state.selectedIndex = Math.max(1, Math.min(state.selectedIndex, value.length - 1))
    } else {
        if (value.length <= 2) {
            return false
        }
        value.splice(state.selectedIndex, 1)
        state.selectedIndex -= 1
        if (state.selectedIndex < 1) {
            state.selectedIndex = 1
        }
        clearTriggerSelection(state)
    }
    syncSelection(state, value)
    return true
}

// 원본 1726-1751행
export function moveTrigger(state: TriggerV2ListState, value: triggerscript[], fromIndex: number, toIndex: number): boolean {
    if (fromIndex === toIndex || fromIndex === 0 || toIndex === 0) {
        return false
    }
    if (fromIndex < 0 || toIndex < 0 || fromIndex >= value.length || toIndex > value.length) {
        return false
    }
    if (!value[fromIndex]) {
        return false
    }
    if (isMultipleSelected(state) && isTriggerSelected(state, fromIndex)) {
        return moveMultipleTriggers(state, value, toIndex)
    }
    const triggers = [...value]
    const movedItem = triggers.splice(fromIndex, 1)[0]
    if (!movedItem) {
        return false
    }
    const adjustedToIndex = fromIndex < toIndex ? toIndex - 1 : toIndex
    triggers.splice(adjustedToIndex, 0, movedItem)
    if (state.selectedIndex === fromIndex) {
        state.selectedIndex = adjustedToIndex
    } else if (fromIndex < state.selectedIndex && adjustedToIndex >= state.selectedIndex) {
        state.selectedIndex = state.selectedIndex - 1
    } else if (fromIndex > state.selectedIndex && adjustedToIndex <= state.selectedIndex) {
        state.selectedIndex = state.selectedIndex + 1
    }
    value.splice(0, value.length, ...triggers)
    syncSelection(state, value)
    return true
}

// 원본 1753-1786행
export function moveMultipleTriggers(state: TriggerV2ListState, value: triggerscript[], toIndex: number): boolean {
    const sortedIndices = [...state.selectedTriggerIndices].sort((a, b) => a - b)
    const triggersToMove = sortedIndices.map((index) => value[index] as triggerscript)
    const triggers = [...value]
    for (let i = sortedIndices.length - 1; i >= 0; i--) {
        triggers.splice(sortedIndices[i], 1)
    }
    let insertIndex = toIndex
    for (let i = 0; i < sortedIndices.length; i++) {
        if (sortedIndices[i] < toIndex) {
            insertIndex--
        }
    }
    insertIndex = Math.max(1, insertIndex)
    for (let i = 0; i < triggersToMove.length; i++) {
        triggers.splice(insertIndex + i, 0, triggersToMove[i])
    }
    const newSelectedIndices: number[] = []
    for (let i = 0; i < triggersToMove.length; i++) {
        newSelectedIndices.push(insertIndex + i)
    }
    state.selectedTriggerIndices = newSelectedIndices
    state.selectedIndex = newSelectedIndices[0]
    state.lastSelectedTriggerIndex = newSelectedIndices[0]
    value.splice(0, value.length, ...triggers)
    syncSelection(state, value)
    return true
}

// 원본 1788-1790행
export function isTriggerDrag(types: readonly string[]): boolean {
    return types.includes(RISU_TRIGGER_DRAG_TYPE)
}

// 원본 2002-2004행
export function isEffectDrag(types: readonly string[]): boolean {
    return types.includes(RISU_EFFECT_DRAG_TYPE)
}

// 원본 1831-1874행
export function getBlockRange(value: readonly triggerscript[], selectedIndex: number, startIndex: number): { start: number, end: number } {
    const trigger = value[selectedIndex]
    if (!trigger || !trigger.effect) {
        return { start: startIndex, end: startIndex }
    }
    const effects = trigger.effect
    const startEffect = effects[startIndex] as triggerEffectV2 | undefined
    if (!startEffect ||
        (startEffect.type !== 'v2If' && startEffect.type !== 'v2IfAdvanced' &&
            startEffect.type !== 'v2Loop' && startEffect.type !== 'v2LoopNTimes')) {
        return { start: startIndex, end: startIndex }
    }
    let pointer = startIndex + 1
    const indent = startEffect.indent
    while (pointer < effects.length) {
        const currentEffect = effects[pointer] as triggerEffectV2
        if (currentEffect.type === 'v2EndIndent' && currentEffect.indent === indent + 1) {
            let endIndex = pointer
            if (pointer + 1 < effects.length) {
                const nextEffect = effects[pointer + 1] as triggerEffectV2
                if (nextEffect.type === 'v2Else' && nextEffect.indent === indent) {
                    pointer += 2
                    while (pointer < effects.length) {
                        const elseEffect = effects[pointer] as triggerEffectV2
                        if (elseEffect.type === 'v2EndIndent' && elseEffect.indent === indent + 1) {
                            endIndex = pointer
                            break
                        }
                        pointer++
                    }
                }
            }
            return { start: startIndex, end: endIndex }
        }
        pointer++
    }
    return { start: startIndex, end: startIndex }
}

// 원본 1876-1937행
export function canMoveEffect(value: readonly triggerscript[], selectedIndex: number, fromIndex: number, toIndex: number): boolean {
    const trigger = value[selectedIndex]
    if (!trigger || !trigger.effect) {
        return false
    }
    const effects = trigger.effect
    if (fromIndex === toIndex) {
        return false
    }
    if (fromIndex < 0 || toIndex < 0) {
        return false
    }
    if (fromIndex >= effects.length || toIndex > effects.length) {
        return false
    }
    const fromEffect = effects[fromIndex] as triggerEffectV2 | undefined
    if (!fromEffect) {
        return false
    }
    if (fromEffect.type === 'v2EndIndent' || fromEffect.type === 'v2Else') {
        return false
    }
    if (fromEffect.type === 'v2If' || fromEffect.type === 'v2IfAdvanced' ||
        fromEffect.type === 'v2Loop' || fromEffect.type === 'v2LoopNTimes') {
        const blockRange = getBlockRange(value, selectedIndex, fromIndex)
        if (toIndex > blockRange.start && toIndex <= blockRange.end + 1) {
            return false
        }
    }
    if (toIndex < effects.length) {
        const targetEffect = effects[toIndex] as triggerEffectV2
        if (targetEffect && targetEffect.type === 'v2Else' && toIndex > 0) {
            const prevEffect = effects[toIndex - 1] as triggerEffectV2
            if (prevEffect && prevEffect.type === 'v2EndIndent') {
                const blockIndent = prevEffect.indent - 1
                for (let i = toIndex - 2; i >= 0; i--) {
                    const checkEffect = effects[i] as triggerEffectV2
                    if (checkEffect.indent === blockIndent) {
                        if (checkEffect.type === 'v2If' || checkEffect.type === 'v2IfAdvanced') {
                            return false
                        }
                        break
                    }
                }
            }
        }
    }
    if (toIndex > 0 && toIndex < effects.length) {
        const prevEffect = effects[toIndex - 1] as triggerEffectV2
        const targetEffect = effects[toIndex] as triggerEffectV2
        if (prevEffect && prevEffect.type === 'v2EndIndent' &&
            targetEffect && targetEffect.type === 'v2Else') {
            return false
        }
    }
    try {
        const targetIndent = getInsertIndent(value, selectedIndex, toIndex)
        if (targetIndent < 0 || targetIndent > 10) {
            return false
        }
    } catch {
        return false
    }
    return true
}

// 원본 1939-2000행
export function moveEffect(state: TriggerV2ListState, value: triggerscript[], fromIndex: number, toIndex: number): boolean {
    if (!canMoveEffect(value, state.selectedIndex, fromIndex, toIndex)) {
        return false
    }
    const trigger = value[state.selectedIndex]
    if (!trigger || !trigger.effect) {
        return false
    }
    const effects = [...trigger.effect]
    const fromEffect = effects[fromIndex] as triggerEffectV2
    if (fromEffect.type === 'v2If' || fromEffect.type === 'v2IfAdvanced' ||
        fromEffect.type === 'v2Loop' || fromEffect.type === 'v2LoopNTimes') {
        const blockRange = getBlockRange(value, state.selectedIndex, fromIndex)
        const blockSize = blockRange.end - blockRange.start + 1
        const targetIndent = getInsertIndent(value, state.selectedIndex, toIndex)
        const movedBlock = effects.splice(blockRange.start, blockSize)
        if (movedBlock.length === 0) {
            return false
        }
        const adjustedToIndex = blockRange.start < toIndex ? toIndex - blockSize : toIndex
        const originalIndent = (movedBlock[0] as triggerEffectV2).indent
        const indentDifference = targetIndent - originalIndent
        movedBlock.forEach((effect) => {
            (effect as triggerEffectV2).indent += indentDifference
        })
        effects.splice(adjustedToIndex, 0, ...movedBlock)
        if (state.selectedEffectIndex >= blockRange.start && state.selectedEffectIndex <= blockRange.end) {
            const offsetInBlock = state.selectedEffectIndex - blockRange.start
            state.selectedEffectIndex = adjustedToIndex + offsetInBlock
        } else if (blockRange.start < state.selectedEffectIndex && adjustedToIndex >= state.selectedEffectIndex) {
            state.selectedEffectIndex = state.selectedEffectIndex - blockSize
        } else if (blockRange.start > state.selectedEffectIndex && adjustedToIndex <= state.selectedEffectIndex) {
            state.selectedEffectIndex = state.selectedEffectIndex + blockSize
        }
    } else {
        const targetIndent = getInsertIndent(value, state.selectedIndex, toIndex)
        const movedItem = effects.splice(fromIndex, 1)[0]
        if (!movedItem) {
            return false
        }
        const adjustedToIndex = fromIndex < toIndex ? toIndex - 1 : toIndex
        ;(movedItem as triggerEffectV2).indent = targetIndent
        effects.splice(adjustedToIndex, 0, movedItem)
        if (state.selectedEffectIndex === fromIndex) {
            state.selectedEffectIndex = adjustedToIndex
        } else if (fromIndex < state.selectedEffectIndex && adjustedToIndex >= state.selectedEffectIndex) {
            state.selectedEffectIndex = state.selectedEffectIndex - 1
        } else if (fromIndex > state.selectedEffectIndex && adjustedToIndex <= state.selectedEffectIndex) {
            state.selectedEffectIndex = state.selectedEffectIndex + 1
        }
    }
    trigger.effect = effects
    updateGuideLines(state)
    return true
}

// 원본 2045-2158행. 키보드 입력 하나를 처리한다. value 를 고쳤으면 true.
export interface KeyInput {
    key: string
    ctrlKey: boolean
    shiftKey: boolean
    altKey: boolean
    metaKey: boolean
}

function canSwapEffects(before: triggerEffectV2, after: triggerEffectV2): boolean {
    return before.type !== 'v2EndIndent' && after.type !== 'v2EndIndent'
        && before.type !== 'v2If' && after.type !== 'v2If'
        && before.type !== 'v2IfAdvanced' && after.type !== 'v2IfAdvanced'
        && before.type !== 'v2Loop' && after.type !== 'v2Loop'
        && before.type !== 'v2LoopNTimes' && after.type !== 'v2LoopNTimes'
        && before.indent === after.indent
}

export function handleKeydown(state: TriggerV2ListState, value: triggerscript[], input: KeyInput): boolean {
    let changed = false
    const { key, ctrlKey, altKey } = input
    if (key === 'Escape') {
        if (state.contextMenu) {
            state.contextMenu = false
            return false
        }
        if (state.menuMode === 0) {
            close(state)
        } else {
            if (state.selectedIndex > 0) {
                state.selectedTriggerIndex = state.selectedIndex
                state.selectedEffectIndexSaved = state.selectedEffectIndex
            }
            state.menuMode = 0
            applyMenuModeChange(state, value)
        }
    }
    if (state.selectedIndex > 0 && state.selectedEffectIndex !== -1 && state.menuMode === 0 && state.selectMode === 1) {
        const effects = value[state.selectedIndex]?.effect
        if (effects) {
            if (key === 'ArrowUp') {
                if (state.selectedEffectIndex > 0) {
                    state.selectedEffectIndex -= 1
                    if (altKey) {
                        const before = effects[state.selectedEffectIndex] as triggerEffectV2
                        const after = effects[state.selectedEffectIndex + 1] as triggerEffectV2
                        if (before && after && canSwapEffects(before, after)) {
                            effects[state.selectedEffectIndex] = after
                            effects[state.selectedEffectIndex + 1] = before
                            changed = true
                        }
                    }
                }
            }
            if (key === 'ArrowDown') {
                if (state.selectedEffectIndex < effects.length - 1) {
                    state.selectedEffectIndex += 1
                    if (altKey) {
                        const before = effects[state.selectedEffectIndex] as triggerEffectV2
                        const after = effects[state.selectedEffectIndex - 1] as triggerEffectV2
                        if (before && after && canSwapEffects(before, after)) {
                            effects[state.selectedEffectIndex] = after
                            effects[state.selectedEffectIndex - 1] = before
                            changed = true
                        }
                    }
                }
            }
        }
        if (key === 'c' && ctrlKey) {
            copyEffect(state, value)
        }
        if (key === 'v' && ctrlKey) {
            if (pasteEffect(state, value)) {
                changed = true
            }
        }
        if (key === 'Delete') {
            if (deleteEffect(state, value)) {
                changed = true
            }
        }
    }
    if (state.selectedIndex > 0 && state.menuMode === 0 && state.selectMode === 0) {
        if (key === 'ArrowUp') {
            if (state.selectedIndex > 1) {
                state.selectedIndex -= 1
                if (altKey) {
                    const before = value[state.selectedIndex]
                    const after = value[state.selectedIndex + 1]
                    value[state.selectedIndex] = after
                    value[state.selectedIndex + 1] = before
                    changed = true
                }
            }
        }
        if (key === 'ArrowDown') {
            if (state.selectedIndex < value.length - 1) {
                state.selectedIndex += 1
                if (altKey) {
                    const before = value[state.selectedIndex]
                    const after = value[state.selectedIndex - 1]
                    value[state.selectedIndex] = after
                    value[state.selectedIndex - 1] = before
                    changed = true
                }
            }
        }
        if (key === 'c' && ctrlKey) {
            copyTrigger(state, value)
        }
        if (key === 'v' && ctrlKey) {
            if (pasteTrigger(state, value)) {
                changed = true
            }
        }
    }
    syncSelection(state, value)
    return changed
}

// 원본 2160-2196행. mode 0 = 트리거, 1 = 이펙트.
export interface ContextMenuInput {
    clientX: number
    clientY: number
    windowWidth: number
    windowHeight: number
}

export function handleContextMenu(
    state: TriggerV2ListState,
    value: readonly triggerscript[],
    mode: number,
    effectIndex: number,
    input: ContextMenuInput,
): void {
    state.contextMenu = true
    state.selectMode = mode
    const yPosition = input.clientY > input.windowHeight * 0.75
        ? `bottom: ${input.windowHeight - input.clientY}px;`
        : `top: ${input.clientY}px;`
    const xPosition = input.clientX > input.windowWidth * 0.75
        ? `right: ${input.windowWidth - input.clientX}px;`
        : `left: ${input.clientX}px;`
    state.contextMenuLoc = {
        x: input.clientX,
        y: input.clientY,
        style: `${yPosition} ${xPosition}`,
    }
    if (mode === 1) {
        state.selectedEffectIndex = effectIndex
        const effect = value[state.selectedIndex]?.effect?.[effectIndex]
        if (effect) {
            state.editTrigger = effect as triggerEffectV2
        }
    } else if (mode === 0) {
        if (!isTriggerSelected(state, effectIndex)) {
            state.selectedTriggerIndices = [effectIndex]
            state.lastSelectedTriggerIndex = effectIndex
            state.selectedIndex = effectIndex
            syncSelection(state, value)
        }
    }
}

// 원본 2198-2208행
export function escapeDisplayValue(value: unknown): string | number | boolean | null | undefined {
    if (value === undefined || value === null || typeof value === 'number' || typeof value === 'boolean') {
        return value
    }
    return String(value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;')
}

// 원본 2210-2258행. language.triggerDesc 를 쓰므로 언어 표를 인자로 받는다.
// checkSupported 는 원본에서 이 함수 안에서 불렀다. 서버판은 그 판정을 부르는 쪽(화면)이 해서 supported 로 넘긴다.
export function formatEffectDisplay(effect: triggerEffect, language: LanguageTable, supported: boolean): string {
    const type = effect.type
    const indent = Number((effect as triggerEffectV2).indent) || 0
    if (!supported) {
        return `<span class="text-red-500">${language.triggerDesc.v2UnsupportedTriggerDesc}</span>`
    }
    const desc = (language.triggerDesc as Record<string, string>)[type + 'Desc'] || String(escapeDisplayValue(type))
    const txt = desc.replace(/{{(.+?)}}/g, (_match, p1: string) => {
        const d = escapeDisplayValue((effect as unknown as Record<string, unknown>)[p1])
        if (type === 'v2Comment' && p1 === 'value') {
            return `<span class="text-gray-400">${d || ''}</span>`
        }
        if (typeof d === 'boolean') {
            return `<span class="text-blue-500">${d ? 'true' : 'false'}</span>`
        }
        if (p1.endsWith('Type')) {
            return `<span class="text-blue-500">${d || 'null'}</span>`
        }
        if (p1 === 'condition' || p1 === 'operator') {
            return `<span class="text-green-500">${d || 'null'}</span>`
        }
        if ((effect as unknown as Record<string, unknown>)[p1 + 'Type'] === 'var') {
            return `<span class="text-yellow-500">${d || 'null'}</span>`
        }
        if ((effect as unknown as Record<string, unknown>)[p1 + 'Type'] === 'value') {
            return `<span class="text-green-500">"${d}"</span>`
        }
        if (effect.type === 'v2If' && p1 === 'source') {
            return `<span class="text-yellow-500">${d || 'null'}</span>`
        }
        if (effect.type === 'v2SetVar' && p1 === 'var') {
            return `<span class="text-yellow-500">${d || 'null'}</span>`
        }
        if (effect.type === 'v2DeclareLocalVar' && p1 === 'var') {
            return `<span class="text-cyan-500">${d || 'null'}</span>`
        }
        return `<span class="text-blue-500">${d || 'null'}</span>`
    })
    if (type === 'v2Comment') {
        return `<div class="text-gray-500 italic line-clamp-4" style="margin-left:${indent}rem; word-break: break-all; overflow-wrap: break-word;">// ${txt}</div>`
    }
    return `<div class="text-purple-500 line-clamp-4" style="margin-left:${indent}rem; word-break: break-all; overflow-wrap: break-word;">${txt}</div>`
}

// 원본 2260-2262행. 안내선을 다시 그리게 하는 표시만 올린다(실제 SVG 그리기는 브라우저 일).
export function updateGuideLines(state: TriggerV2ListState): void {
    state.guideLineKey += 1
}
