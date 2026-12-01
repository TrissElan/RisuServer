// 트리거 V2 목록의 목록·분류·내비게이션 동작(원본 TriggerV2List.svelte 의 화면 상태를 고치는 부분).
//
// 원본의 $effect(365-420, 473-478)와 핸들러(2310-2317, 2330-2343, 2454-2463, 2649-2652, 2800-2811,
// 2881-2891, 2901-2909, 2919-2935)를 옮긴다. 스크롤·DOM 복원은 브라우저 일이라 옮기지 않았다(Wave 5).
//
// 원본은 컴포넌트 지역 상태를 닫아 두고 썼다. 서버판은 상태를 인자로 받는다(모듈 전역 변수를 두지 않는다).
import type { Database } from '../../../../../domain/database'
import type { triggerscript } from '../../../../../domain/script'
import { getAvailableCategories } from './defaultEditType'
import { applyMenuModeChange, clearTriggerSelection, ensureDefaultTrigger, syncSelection } from './state'
import type { TriggerV2ListState } from './state'

// 원본 473-478행: 지금 쓸 수 있는 카테고리에 고른 카테고리가 없으면 첫 카테고리로 바꾼다.
export function applySelectedCategoryFallback(
    state: TriggerV2ListState,
    db: Pick<Database, 'showDeprecatedTriggerV2'>,
    value: readonly triggerscript[] | undefined,
    lowLevelAble: boolean,
): void {
    const available = getAvailableCategories(db, value, state.selectedIndex, lowLevelAble)
    if (available.length > 0 && !available.includes(state.selectedCategory)) {
        state.selectedCategory = available[0]
    }
}

// 원본 2310-2317행 + $effect 341-478: Edit 단추. 기본 트리거를 맞추고 목록을 연다.
// 반환값: 기본 트리거를 새로 넣었으면 true(DB 바뀜 알림에 쓴다).
export function openTriggerV2List(
    state: TriggerV2ListState,
    value: triggerscript[],
    db: Pick<Database, 'showDeprecatedTriggerV2'>,
    lowLevelAble: boolean,
): boolean {
    const added = ensureDefaultTrigger(value)
    state.menuMode = 0
    state.selectedIndex = 1
    state.selectedTriggerIndices = [1]
    state.lastSelectedTriggerIndex = 1
    state.selectedTriggerIndex = 1
    applyMenuModeChange(state, value)
    syncSelection(state, value)
    applySelectedCategoryFallback(state, db, value, lowLevelAble)
    return added
}

// 원본 2800-2811행: 이펙트를 누른다. 같은 이펙트를 500ms 안에 다시 누르면 편집기(menuMode 1)를 연다.
export function handleEffectClick(state: TriggerV2ListState, value: readonly triggerscript[], index: number, now: number): void {
    if (state.selectedEffectIndex === index && state.lastClickTime + 500 > now) {
        if (state.selectedIndex > 0) {
            state.selectedTriggerIndex = state.selectedIndex
            state.selectedEffectIndexSaved = state.selectedEffectIndex
        }
        state.menuMode = 1
    }
    state.selectMode = 1
    state.lastClickTime = now
    state.selectedEffectIndex = index
    applyMenuModeChange(state, value)
}

// 원본 2881-2891행: "..." 단추. 500ms 안에 다시 누르면 편집기(menuMode 1)를 연다.
export function handleAddEffectClick(state: TriggerV2ListState, value: readonly triggerscript[], now: number): void {
    if (state.lastClickTime + 500 > now) {
        state.selectedEffectIndex = -1
        if (state.selectedIndex > 0) {
            state.selectedTriggerIndex = state.selectedIndex
            state.selectedEffectIndexSaved = state.selectedEffectIndex
        }
        state.menuMode = 1
    }
    state.lastClickTime = now
    applyMenuModeChange(state, value)
}

// 원본 2901-2909행: 분류 화면에서 목록으로 돌아간다.
export function backFromCategories(state: TriggerV2ListState, value: readonly triggerscript[]): void {
    if (state.selectedIndex > 0) {
        state.selectedTriggerIndex = state.selectedIndex
        state.selectedEffectIndexSaved = state.selectedEffectIndex
    }
    state.menuMode = 0
    applyMenuModeChange(state, value)
    syncSelection(state, value)
}

// 원본 2607-2615행: 트리거를 하나 더한다.
export function addTrigger(state: TriggerV2ListState, value: triggerscript[]): void {
    value.push({ comment: '', type: 'manual', conditions: [], effect: [] })
    state.selectedIndex = value.length - 1
    syncSelection(state, value)
}

// 원본 2656-2670행: 고른 트리거의 이름을 바꾸고, 그 이름을 target 으로 쓰던 v2RunTrigger 를 모두 새 이름으로 바꾼다.
export function setComment(state: TriggerV2ListState, value: triggerscript[], comment: string): boolean {
    const trigger = value[state.selectedIndex]
    if (!trigger || state.selectedIndex < 0 || state.selectedIndex >= value.length) {
        return false
    }
    const prev = trigger.comment
    for (let i = 1; i < value.length; i++) {
        const t = value[i]
        if (!t || !t.effect) continue
        for (let j = 0; j < t.effect.length; j++) {
            const effect = t.effect[j]
            if (effect && effect.type === 'v2RunTrigger' && effect.target === prev) {
                effect.target = comment
            }
        }
    }
    trigger.comment = comment
    return true
}

// 원본 2677-2684행: 고른 트리거의 시점(type)을 바꾼다.
export function setTriggerType(state: TriggerV2ListState, value: triggerscript[], type: triggerscript['type']): boolean {
    const trigger = value[state.selectedIndex]
    if (!trigger || state.selectedIndex < 0 || state.selectedIndex >= value.length) {
        return false
    }
    trigger.type = type
    return true
}

// 원본 2649-2652행: 이펙트 목록 영역을 누르면 이펙트 선택을 푼다.
export function selectEffectArea(state: TriggerV2ListState): void {
    state.selectMode = 1
    state.selectedEffectIndex = -1
}

// 원본 2919-2921, 2931-2935행: 고른 카테고리를 바꾼다.
export function selectCategory(state: TriggerV2ListState, category: string): void {
    state.selectedCategory = category
}

// 원본 2939, 2974행: 사용하지 않는(deprecated) 이펙트를 보일지 바꾼다.
export function setShowDeprecatedTriggerV2(db: Pick<Database, 'showDeprecatedTriggerV2'>, value: boolean): void {
    db.showDeprecatedTriggerV2 = value
}

// 원본 2330-2337행: 바깥(overlay)을 누르면 메뉴를 닫고, 목록 모드면 트리거 선택을 푼다.
export function handleOverlayClick(state: TriggerV2ListState, isSelf: boolean): void {
    if (!isSelf) {
        return
    }
    state.contextMenu = false
    if (state.menuMode === 0) {
        clearTriggerSelection(state)
    }
}

// 원본 2338-2343행: 바깥(overlay)을 오른쪽 클릭하면 메뉴를 닫는다.
export function handleOverlayContextMenu(state: TriggerV2ListState, isSelf: boolean): void {
    if (!isSelf) {
        return
    }
    state.contextMenu = false
}

// 원본 2278-2282, 2454-2458행: 바깥을 누르면 열린 메뉴를 닫는다.
export function dismissContextMenu(state: TriggerV2ListState): void {
    state.contextMenu = false
}
