// 트리거 V2 편집기(menuMode 2·3)의 서버 쪽 연산.
//
// 원본 reference/src/lib/SideBars/Scripts/TriggerV2List.svelte 의 다음 부분을 옮긴 것이다.
//   editEffect(2363-2394행: 컨텍스트 메뉴의 Edit)          → editEffect
//   selectEffectType(2953-2961행: 분류 목록의 이펙트 종류)  → selectEffectType
//   backFromEditor(2982-2989행: 편집기의 뒤로 단추)         → backFromEditor
//   setAddElse(3064행: addElse CheckInput)                  → setAddElse
//   Save(4027-4140행)                                       → saveEditedEffect
//   Delete(4142-4152행)                                     → deleteEditedEffect
//   내보내기(2618-2633행)                                   → buildTriggersExport
//   menuMode $effect(365-420행)                             → 각 전환 뒤 applyMenuModeChange
//
// 원본은 컴포넌트 지역 상태(editTrigger, addElse, menuMode ...)를 닫아 두고 썼다. 서버판은 상태를 인자로 받는다.
// editTrigger 는 원본처럼 DB 의 이펙트 객체를 그대로 가리킨다(mode 3). 그래서 setEditField 가 Save 전에 DB 를 고친다.
// 새 이펙트(mode 2)는 makeDefaultEditType 이 만든 초안을 가리킨다.
import type { triggerscript, triggerEffectV2 } from '../../../../../domain/script'
import { safeStructuredClone } from '../../../../../shared/clone'
import { effectCategories, makeDefaultEditType } from './defaultEditType'
import { applyMenuModeChange, deleteEffect, updateGuideLines } from './state'
import type { TriggerV2ListState } from './state'

// 분류 목록에서 고를 수 있는 이펙트 종류(원본 effectCategories 의 값 전부). v2Header·v2EndIndent 는 구조용이라 없다.
const SELECTABLE_TYPES: ReadonlySet<string> = new Set(Object.values(effectCategories).flat())

export function isSelectableEffectType(type: string): boolean {
    return SELECTABLE_TYPES.has(type)
}

// 원본 2363-2394행: 컨텍스트 메뉴의 Edit. 고른 이펙트를 편집기(mode 3)로 연다.
// v2If·v2IfAdvanced 면 지금 else 블록이 있는지(addElse)를 맞춘다.
// editTrigger 는 원본처럼 DB 의 이펙트 객체를 가리킨다(참조 의미 보존).
export function editEffect(state: TriggerV2ListState, value: readonly triggerscript[]): boolean {
    const trigger = value[state.selectedIndex]
    if (!trigger || !trigger.effect) {
        return false
    }
    const index = state.selectedEffectIndex
    if (index < 0 || index >= trigger.effect.length) {
        return false
    }
    const currentEffect = trigger.effect[index] as triggerEffectV2
    if (currentEffect.type === 'v2If' || currentEffect.type === 'v2IfAdvanced') {
        let hasExistingElse = false
        let pointer = index + 1
        const indent = currentEffect.indent
        while (pointer < trigger.effect.length) {
            const effect = trigger.effect[pointer] as triggerEffectV2
            if (effect.type === 'v2EndIndent' && effect.indent === indent + 1) {
                if (pointer + 1 < trigger.effect.length) {
                    const nextEffect = trigger.effect[pointer + 1] as triggerEffectV2
                    if (nextEffect.type === 'v2Else' && nextEffect.indent === indent) {
                        hasExistingElse = true
                    }
                }
                break
            }
            pointer++
        }
        state.addElse = hasExistingElse
    }
    state.editTrigger = currentEffect
    if (state.selectedIndex > 0) {
        state.selectedTriggerIndex = state.selectedIndex
        state.selectedEffectIndexSaved = state.selectedEffectIndex
    }
    state.menuMode = 3
    state.contextMenu = false
    // 원본 $effect 365-420: mode 0 을 떠나면 트리거 다중 선택을 푼다.
    applyMenuModeChange(state, value)
    return true
}

// 원본 2953-2961행: 분류 목록에서 이펙트 종류를 고른다. makeDefaultEditType 의 초안을 만들고 mode 2 로 간다.
export function selectEffectType(state: TriggerV2ListState, value: readonly triggerscript[], type: string): boolean {
    if (!isSelectableEffectType(type)) {
        return false
    }
    state.editTrigger = makeDefaultEditType(type)
    if (state.selectedIndex > 0) {
        state.selectedTriggerIndex = state.selectedIndex
        state.selectedEffectIndexSaved = state.selectedEffectIndex
    }
    state.menuMode = 2
    // 원본 $effect 365-420: mode 가 바뀐 뒤의 공통 처리.
    applyMenuModeChange(state, value)
    return true
}

// 원본 2982-2989행: 편집기의 뒤로 단추. mode 2 면 분류 목록(1), mode 3 이면 목록(0)으로 돌아간다.
export function backFromEditor(state: TriggerV2ListState, value: readonly triggerscript[]): void {
    if (state.menuMode === 3 && state.selectedIndex > 0) {
        state.selectedTriggerIndex = state.selectedIndex
        state.selectedEffectIndexSaved = state.selectedEffectIndex
    }
    state.menuMode = state.menuMode === 2 ? 1 : 0
    // 원본 $effect 365-420: mode 0 으로 돌아오면 고른 트리거·이펙트를 복원한다.
    applyMenuModeChange(state, value)
}

// 원본 3064행: addElse CheckInput. 세션의 지역 상태만 바꾼다(DB 아님).
export function setAddElse(state: TriggerV2ListState, value: boolean): void {
    state.addElse = value
}

// 원본 4027-4140행: Save. 추가(끝에 붙이기)·삽입(고른 자리)·기존 편집(mode 3)을 모두 다룬다.
// 반환값: DB 를 고쳤으면 true(바뀜 알림에 쓴다).
export function saveEditedEffect(state: TriggerV2ListState, value: triggerscript[]): boolean {
    const trigger = value[state.selectedIndex]
    if (!trigger || state.selectedIndex < 0 || state.selectedIndex >= value.length) {
        return false
    }
    const editTrigger = state.editTrigger
    if (!editTrigger) {
        return false
    }
    const effects = trigger.effect
    if (state.selectedEffectIndex === -1) {
        // 끝에 붙이기. 원본은 editTrigger 를 그대로 넣지만, 서버판은 반응형 프록시가 DB 에 남지 않도록 복사해 넣는다.
        effects.push(safeStructuredClone(editTrigger))
        if (isBlockType(editTrigger.type)) {
            effects.push({
                type: 'v2EndIndent',
                indent: editTrigger.indent + 1,
                endOfLoop: editTrigger.type === 'v2Loop' || editTrigger.type === 'v2LoopNTimes',
            })
            if (state.addElse) {
                effects.push({ type: 'v2Else', indent: editTrigger.indent })
                effects.push({ type: 'v2EndIndent', indent: editTrigger.indent + 1 })
            }
        }
    } else if (state.menuMode === 2) {
        // 고른 자리 앞에 끼우기. indent 는 그 자리 이펙트의 것을 따른다.
        const target = effects[state.selectedEffectIndex] as triggerEffectV2 | undefined
        if (!target) {
            return false
        }
        const draft = safeStructuredClone(editTrigger)
        draft.indent = target.indent
        if (isBlockType(draft.type)) {
            effects.splice(state.selectedEffectIndex, 0, {
                type: 'v2EndIndent',
                indent: draft.indent + 1,
                endOfLoop: draft.type === 'v2Loop' || draft.type === 'v2LoopNTimes',
            })
            if (state.addElse) {
                effects.splice(state.selectedEffectIndex, 0, { type: 'v2Else', indent: draft.indent })
                effects.splice(state.selectedEffectIndex, 0, { type: 'v2EndIndent', indent: draft.indent + 1 })
            }
        }
        effects.splice(state.selectedEffectIndex, 0, draft)
    } else if (state.menuMode === 3) {
        // 기존 편집. editTrigger 는 DB 의 그 객체를 가리키므로 칸 고침은 이미 DB 에 들어가 있다.
        // 여기서는 v2If·v2IfAdvanced 의 else 블록을 addElse 에 맞춰 넣거나 뺀다.
        const originalEffect = effects[state.selectedEffectIndex] as triggerEffectV2 | undefined
        if (!originalEffect) {
            return false
        }
        const isIfType = editTrigger.type === 'v2If' || editTrigger.type === 'v2IfAdvanced'
        if (isIfType) {
            let hasExistingElse = false
            let elseIndex = -1
            let endIndentIndex = -1
            let pointer = state.selectedEffectIndex + 1
            const indent = originalEffect.indent
            while (pointer < effects.length) {
                const effect = effects[pointer] as triggerEffectV2
                if (effect.type === 'v2EndIndent' && effect.indent === indent + 1) {
                    endIndentIndex = pointer
                    break
                }
                pointer++
            }
            if (endIndentIndex !== -1 && endIndentIndex + 1 < effects.length) {
                const nextEffect = effects[endIndentIndex + 1] as triggerEffectV2
                if (nextEffect.type === 'v2Else' && nextEffect.indent === indent) {
                    hasExistingElse = true
                    elseIndex = endIndentIndex + 1
                }
            }
            if (state.addElse && !hasExistingElse) {
                effects.splice(endIndentIndex + 1, 0, { type: 'v2Else', indent })
                effects.splice(endIndentIndex + 2, 0, { type: 'v2EndIndent', indent: indent + 1 })
            } else if (!state.addElse && hasExistingElse) {
                let elseEndIndex = -1
                pointer = elseIndex + 1
                while (pointer < effects.length) {
                    const effect = effects[pointer] as triggerEffectV2
                    if (effect.type === 'v2EndIndent' && effect.indent === indent + 1) {
                        elseEndIndex = pointer
                        break
                    }
                    pointer++
                }
                if (elseEndIndex !== -1) {
                    effects.splice(elseIndex, elseEndIndex - elseIndex + 1)
                }
            }
        }
        // 원본 4129행: value[selectedIndex].effect[selectedEffectIndex] = editTrigger.
        // editTrigger 는 이 자리의 DB 객체(originalEffect)를 가리키므로, 같은 DB 객체를 다시 넣어 원본과 같은 결과를 낸다.
        // endIndentIndex 가 -1 이면 위 splice 가 0·1번에 넣고 이 대입이 그 자리를 덮어써 [v2If, v2EndIndent, v2If] 가 되는
        // 원본의 이상한 모양까지 같아진다(고치지 않는다). 반응형 프록시(editTrigger)가 아니라 DB 객체를 넣어 프록시가 DB 에 남지 않는다.
        effects[state.selectedEffectIndex] = originalEffect
    } else {
        const target = effects[state.selectedEffectIndex] as triggerEffectV2 | undefined
        if (!target) {
            return false
        }
        effects[state.selectedEffectIndex] = safeStructuredClone(editTrigger)
    }
    if (state.selectedIndex > 0) {
        state.selectedTriggerIndex = state.selectedIndex
        state.selectedEffectIndexSaved = state.selectedEffectIndex
    }
    state.menuMode = 0
    // 원본 $effect 365-420: mode 0 으로 돌아오면 고른 트리거·이펙트를 복원한다.
    applyMenuModeChange(state, value)
    updateGuideLines(state)
    return true
}

// 원본 4142-4152행: 편집기의 Delete. deleteEffect 로 지운 뒤 이펙트 선택을 풀고 목록으로 돌아간다.
export function deleteEditedEffect(state: TriggerV2ListState, value: triggerscript[]): boolean {
    const changed = deleteEffect(state, value)
    state.selectedEffectIndex = -1
    if (state.selectedIndex > 0) {
        state.selectedTriggerIndex = state.selectedIndex
        state.selectedEffectIndexSaved = state.selectedEffectIndex
    }
    state.menuMode = 0
    // 원본 $effect 365-420: mode 0 으로 돌아오면 고른 트리거·이펙트를 복원한다.
    applyMenuModeChange(state, value)
    return changed
}

// 원본 2618-2633행: 내보내기 글. 첫 트리거(머리)를 빼고 JSON.stringify(value.slice(1), null, 2) 그대로.
export function buildTriggersExport(value: readonly triggerscript[]): string {
    return JSON.stringify(value.slice(1), null, 2)
}

// 원본 4032, 4053행의 블록 종류(끝에 붙이기·끼워 넣기 모두 v2Else 를 포함한다).
function isBlockType(type: string): boolean {
    return type === 'v2If' || type === 'v2IfAdvanced' || type === 'v2Loop' || type === 'v2Else' || type === 'v2LoopNTimes'
}
