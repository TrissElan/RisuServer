// TriggerV2List/state.ts 의 연산 시험. 기대값은 원본 reference/src/lib/SideBars/Scripts/TriggerV2List.svelte 의 같은 함수에서 구했다.
import { describe, expect, it } from 'vitest'
import type { triggerscript, triggerEffectV2 } from '../../../../../domain/script'
import { languageFor } from '../../../../../shared/lang'
import { createReactive } from '../../../../session/store'
import {
    RISU_EFFECT_DRAG_TYPE,
    RISU_TRIGGER_DRAG_TYPE,
    applyMenuModeChange,
    canMoveEffect,
    checkAutoScrollZone,
    clearTriggerSelection,
    close,
    copyEffect,
    copyTrigger,
    createTriggerV2ListState,
    deleteEffect,
    deleteTrigger,
    ensureDefaultTrigger,
    escapeDisplayValue,
    formatEffectDisplay,
    getBlockRange,
    getInsertIndent,
    handleContextMenu,
    handleKeydown,
    handleTriggerClick,
    importTriggers,
    isEffectDrag,
    isMultipleSelected,
    isTriggerDrag,
    isTriggerSelected,
    moveEffect,
    moveTrigger,
    parseImportedTriggers,
    pasteEffect,
    pasteTrigger,
    selectTriggerRange,
    syncSelection,
    updateGuideLines,
} from './state'

function trigger(comment: string, effect: triggerEffectV2[] = []): triggerscript {
    return { comment, type: 'manual', conditions: [], effect }
}

function list(): triggerscript[] {
    return [
        trigger('header', [{ type: 'v2Header', indent: 0 }]),
        trigger('a', [{ type: 'v2Comment', value: 'a', indent: 0 }]),
        trigger('b', [{ type: 'v2Comment', value: 'b', indent: 0 }]),
        trigger('c', [{ type: 'v2Comment', value: 'c', indent: 0 }]),
    ]
}

describe('TriggerV2List state', () => {
    it('초기값은 원본 $state 와 같다', () => {
        const s = createTriggerV2ListState()
        expect(s.selectedIndex).toBe(0)
        expect(s.selectedEffectIndex).toBe(-1)
        expect(s.selectedTriggerIndices).toEqual([])
        expect(s.lastSelectedTriggerIndex).toBe(-1)
        expect(s.menuMode).toBe(0)
        expect(s.selectMode).toBe(0)
        expect(s.selectedCategory).toBe('Control')
        expect(s.clipboard).toBeNull()
        expect(s.scrollManager.scrollSpeed).toBe(8)
        expect(s.scrollManager.scrollThreshold).toBe(50)
    })

    it('ensureDefaultTrigger: 비었을 때만 기본 start 트리거를 넣는다', () => {
        const empty: triggerscript[] = []
        expect(ensureDefaultTrigger(empty)).toBe(true)
        expect(empty).toEqual([{ comment: '', type: 'start', conditions: [], effect: [] }])
        expect(ensureDefaultTrigger(empty)).toBe(false)
    })

    it('syncSelection: 길이를 넘은 순번을 줄이고 목록 모드에서 selectedTriggerIndex 를 따라가게 한다', () => {
        const s = createTriggerV2ListState()
        const value = list()
        s.selectedIndex = 9
        syncSelection(s, value)
        expect(s.selectedIndex).toBe(3)
        expect(s.selectedTriggerIndex).toBe(3)

        s.selectedIndex = 2
        s.selectedTriggerIndex = 1
        s.selectedEffectIndex = 0
        syncSelection(s, value)
        expect(s.selectedTriggerIndex).toBe(2)
        expect(s.selectedEffectIndex).toBe(-1)
    })

    it('handleTriggerClick: 보통 클릭은 하나를 고르고, shift 클릭은 0 을 뺀 범위를 고른다', () => {
        const s = createTriggerV2ListState()
        const value = list()
        handleTriggerClick(s, value, 2, false)
        expect(s.selectedTriggerIndices).toEqual([2])
        expect(s.selectedIndex).toBe(2)
        expect(s.selectedTriggerIndex).toBe(2)
        expect(s.selectMode).toBe(0)

        handleTriggerClick(s, value, 3, true)
        expect(s.selectedTriggerIndices).toEqual([2, 3])
    })

    it('selectTriggerRange: 0 번(머리)은 고르지 않는다', () => {
        const s = createTriggerV2ListState()
        selectTriggerRange(s, 0, 2)
        expect(s.selectedTriggerIndices).toEqual([1, 2])
        selectTriggerRange(s, 3, 1)
        expect(s.selectedTriggerIndices).toEqual([1, 2, 3])
    })

    it('clearTriggerSelection·close', () => {
        const s = createTriggerV2ListState()
        s.selectedTriggerIndices = [1, 2]
        s.lastSelectedTriggerIndex = 2
        clearTriggerSelection(s)
        expect(s.selectedTriggerIndices).toEqual([])
        expect(s.lastSelectedTriggerIndex).toBe(-1)

        s.selectedIndex = 3
        s.selectedTriggerIndex = 3
        s.selectedEffectIndexSaved = 2
        close(s)
        expect(s.selectedIndex).toBe(0)
        expect(s.selectedTriggerIndex).toBe(0)
        expect(s.selectedEffectIndexSaved).toBe(-1)
    })

    it('deleteEffect: 보통 이펙트를 지우고 선택을 하나 줄인다', () => {
        const s = createTriggerV2ListState()
        const value = list()
        s.selectedIndex = 1
        s.selectedEffectIndex = 0
        expect(deleteEffect(s, value)).toBe(true)
        expect(value[1].effect).toEqual([])
        expect(s.selectedEffectIndex).toBe(0)
    })

    it('deleteEffect: if 블록을 지우면 짝 endIndent 를 지우고 안쪽 indent 를 하나 줄인다', () => {
        const s = createTriggerV2ListState()
        const value = [trigger('header', [{ type: 'v2Header', indent: 0 }]), trigger('a', [
            { type: 'v2If', condition: '=', targetType: 'value', target: 'x', source: 'y', indent: 0 },
            { type: 'v2Comment', value: 'in', indent: 1 },
            { type: 'v2EndIndent', indent: 1 },
            { type: 'v2Comment', value: 'after', indent: 0 },
        ])]
        s.selectedIndex = 1
        s.selectedEffectIndex = 0
        expect(deleteEffect(s, value)).toBe(true)
        expect(value[1].effect).toEqual([
            { type: 'v2Comment', value: 'in', indent: 0 },
            { type: 'v2Comment', value: 'after', indent: 0 },
        ])
    })

    it('copyEffect·pasteEffect: 복사한 이펙트를 골라 둔 자리에 넣는다', () => {
        const s = createTriggerV2ListState()
        const value = list()
        s.selectedIndex = 1
        s.selectedEffectIndex = 0
        copyEffect(s, value)
        expect(s.clipboard).toEqual({ type: 'effect', value: [{ type: 'v2Comment', value: 'a', indent: 0 }] })

        s.selectedEffectIndex = -1
        expect(pasteEffect(s, value)).toBe(true)
        expect(value[1].effect).toHaveLength(2)
        expect(value[1].effect[1]).toEqual({ type: 'v2Comment', value: 'a', indent: 0 })
        expect(s.selectedEffectIndex).toBe(1)
    })

    it('지역 상태 프록시(createReactive)에서도 복사·붙여넣기가 된다', () => {
        const s = createReactive(createTriggerV2ListState(), () => {})
        const value = list()
        s.selectedIndex = 1
        s.selectedEffectIndex = 0
        copyEffect(s, value)
        s.selectedEffectIndex = -1
        expect(pasteEffect(s, value)).toBe(true)
        expect(value[1].effect).toHaveLength(2)
        expect(value[1].effect[1]).toEqual({ type: 'v2Comment', value: 'a', indent: 0 })
    })

    it('copyTrigger·pasteTrigger: 여러 개를 고르면 그 순서대로 복사한다', () => {
        const s = createTriggerV2ListState()
        const value = list()
        s.selectedTriggerIndices = [1, 2]
        copyTrigger(s, value)
        expect(s.clipboard?.type).toBe('trigger')
        expect((s.clipboard as { value: triggerscript[] }).value.map((t) => t.comment)).toEqual(['a', 'b'])

        s.selectedIndex = 3
        expect(pasteTrigger(s, value)).toBe(true)
        expect(value.map((t) => t.comment)).toEqual(['header', 'a', 'b', 'a', 'b', 'c'])
        expect(s.selectedIndex).toBe(4)
        expect(s.selectedTriggerIndices).toEqual([])
    })

    it('deleteTrigger: 트리거가 둘 이하면 지우지 않는다', () => {
        const s = createTriggerV2ListState()
        const value = [trigger('header'), trigger('a')]
        s.selectedIndex = 1
        expect(deleteTrigger(s, value)).toBe(false)
        expect(value).toHaveLength(2)
    })

    it('deleteTrigger: 여러 개를 고르면 0 번을 빼고 지운다', () => {
        const s = createTriggerV2ListState()
        const value = list()
        s.selectedTriggerIndices = [1, 2]
        s.selectedIndex = 2
        expect(deleteTrigger(s, value)).toBe(true)
        expect(value.map((t) => t.comment)).toEqual(['header', 'c'])
        expect(s.selectedTriggerIndices).toEqual([])
    })

    it('moveTrigger: 0 번은 옮기지 않고, 옮긴 뒤 selectedIndex 를 따라가게 한다', () => {
        const s = createTriggerV2ListState()
        const value = list()
        expect(moveTrigger(s, value, 0, 2)).toBe(false)
        s.selectedIndex = 1
        expect(moveTrigger(s, value, 1, 3)).toBe(true)
        expect(value.map((t) => t.comment)).toEqual(['header', 'b', 'a', 'c'])
        expect(s.selectedIndex).toBe(2)
    })

    it('getBlockRange: if/else 블록의 끝을 찾는다', () => {
        const value = [trigger('header'), trigger('a', [
            { type: 'v2If', condition: '=', targetType: 'value', target: 'x', source: 'y', indent: 0 },
            { type: 'v2Comment', value: 'then', indent: 1 },
            { type: 'v2EndIndent', indent: 1 },
            { type: 'v2Else', indent: 0 },
            { type: 'v2Comment', value: 'else', indent: 1 },
            { type: 'v2EndIndent', indent: 1 },
        ])]
        expect(getBlockRange(value, 1, 0)).toEqual({ start: 0, end: 5 })
        expect(getBlockRange(value, 1, 1)).toEqual({ start: 1, end: 1 })
    })

    it('canMoveEffect·moveEffect: 블록 안으로는 옮기지 못하고, 보통 이펙트는 옮긴다', () => {
        const s = createTriggerV2ListState()
        const value = [trigger('header'), trigger('a', [
            { type: 'v2If', condition: '=', targetType: 'value', target: 'x', source: 'y', indent: 0 },
            { type: 'v2Comment', value: 'in', indent: 1 },
            { type: 'v2EndIndent', indent: 1 },
            { type: 'v2Comment', value: 'after', indent: 0 },
        ])]
        s.selectedIndex = 1
        expect(canMoveEffect(value, 1, 0, 2)).toBe(false)
        expect(canMoveEffect(value, 1, 3, 0)).toBe(true)
        expect(moveEffect(s, value, 3, 0)).toBe(true)
        expect(value[1].effect[0]).toEqual({ type: 'v2Comment', value: 'after', indent: 0 })
    })

    it('getInsertIndent: 블록 머리 뒤는 indent+1, endIndent 앞은 그 indent', () => {
        const value = [trigger('header'), trigger('a', [
            { type: 'v2If', condition: '=', targetType: 'value', target: 'x', source: 'y', indent: 0 },
            { type: 'v2EndIndent', indent: 1 },
        ])]
        expect(getInsertIndent(value, 1, 0)).toBe(0)
        expect(getInsertIndent(value, 1, 1)).toBe(1)
        expect(getInsertIndent(value, 1, 2)).toBe(0)
    })

    it('handleKeydown: Escape 는 contextMenu 를 닫고, 목록 모드면 close 한다', () => {
        const s = createTriggerV2ListState()
        const value = list()
        s.contextMenu = true
        expect(handleKeydown(s, value, { key: 'Escape', ctrlKey: false, shiftKey: false, altKey: false, metaKey: false })).toBe(false)
        expect(s.contextMenu).toBe(false)

        s.selectedIndex = 2
        s.selectedTriggerIndex = 2
        handleKeydown(s, value, { key: 'Escape', ctrlKey: false, shiftKey: false, altKey: false, metaKey: false })
        expect(s.selectedIndex).toBe(0)
    })

    it('handleKeydown: alt+화살표는 같은 indent 의 이웃과 자리를 바꾼다', () => {
        const s = createTriggerV2ListState()
        const value = [trigger('header'), trigger('a', [
            { type: 'v2Comment', value: 'one', indent: 0 },
            { type: 'v2Comment', value: 'two', indent: 0 },
        ])]
        s.selectedIndex = 1
        s.selectedTriggerIndex = 1
        s.selectedEffectIndex = 1
        s.selectMode = 1
        expect(handleKeydown(s, value, { key: 'ArrowUp', ctrlKey: false, shiftKey: false, altKey: true, metaKey: false })).toBe(true)
        expect(value[1].effect.map((e) => (e as unknown as { value: string }).value)).toEqual(['two', 'one'])
    })

    it('handleContextMenu: 창의 75% 를 넘으면 bottom·right 로 붙인다', () => {
        const s = createTriggerV2ListState()
        const value = list()
        s.selectedIndex = 1
        handleContextMenu(s, value, 1, 0, { clientX: 900, clientY: 800, windowWidth: 1000, windowHeight: 1000 })
        expect(s.contextMenu).toBe(true)
        expect(s.selectMode).toBe(1)
        expect(s.selectedEffectIndex).toBe(0)
        expect(s.contextMenuLoc.style).toBe('bottom: 200px; right: 100px;')
        expect(s.editTrigger).toEqual({ type: 'v2Comment', value: 'a', indent: 0 })
    })

    it('applyMenuModeChange: 목록으로 돌아오면 저장해 둔 트리거·이펙트를 복원한다', () => {
        const s = createTriggerV2ListState()
        const value = list()
        s.selectedTriggerIndex = 2
        s.selectedEffectIndexSaved = 0
        s.menuMode = 1
        applyMenuModeChange(s, value)
        expect(s.previousMenuMode).toBe(1)
        expect(s.selectedTriggerIndices).toEqual([])

        s.menuMode = 0
        applyMenuModeChange(s, value)
        expect(s.selectedIndex).toBe(2)
        expect(s.selectedEffectIndex).toBe(0)
        expect(s.addElse).toBe(false)
    })

    it('updateGuideLines: 표시만 올린다', () => {
        const s = createTriggerV2ListState()
        updateGuideLines(s)
        expect(s.guideLineKey).toBe(1)
    })

    it('escapeDisplayValue: 글자만 다섯 글자를 이스케이프한다', () => {
        expect(escapeDisplayValue('a&<>"\'')).toBe('a&amp;&lt;&gt;&quot;&#39;')
        expect(escapeDisplayValue(3)).toBe(3)
        expect(escapeDisplayValue(true)).toBe(true)
        expect(escapeDisplayValue(null)).toBeNull()
    })

    it('formatEffectDisplay: 지원하지 않는 종류는 빨간 글, 지원하면 언어 표의 설명을 쓴다', () => {
        const language = languageFor('en')
        const effect = { type: 'v2SetVar', operator: '=', var: 'x', valueType: 'value', value: '1', indent: 2 } as triggerEffectV2
        expect(formatEffectDisplay(effect, language, false)).toContain('Unsupported Trigger')
        const html = formatEffectDisplay(effect, language, true)
        expect(html).toContain('margin-left:2rem')
        expect(html).toContain('x')
        expect(html).toContain('1')
    })

    it('parseImportedTriggers: 모양이 맞으면 그대로, 아니면 null, JSON 이 아니면 던진다', () => {
        const good = [{ comment: '', type: 'manual', conditions: [], effect: [] }]
        expect(parseImportedTriggers(JSON.stringify(good))).toEqual(good)
        expect(parseImportedTriggers(JSON.stringify({}))).toBeNull()
        expect(parseImportedTriggers(JSON.stringify([{ comment: '', type: 'manual', conditions: [], effect: {} }]))).toBeNull()
        expect(() => parseImportedTriggers('{')).toThrow()
    })

    it('importTriggers: 검사를 통과한 트리거를 끝에 더한다', () => {
        const value = list()
        expect(importTriggers(value, [trigger('d')])).toBe(true)
        expect(value.map((t) => t.comment)).toEqual(['header', 'a', 'b', 'c', 'd'])
        expect(importTriggers(value, [])).toBe(false)
    })

    it('끌기 종류 판정과 자동 스크롤 경계', () => {
        expect(isTriggerDrag([RISU_TRIGGER_DRAG_TYPE])).toBe(true)
        expect(isTriggerDrag([RISU_EFFECT_DRAG_TYPE])).toBe(false)
        expect(isEffectDrag([RISU_EFFECT_DRAG_TYPE])).toBe(true)
        expect(checkAutoScrollZone(10, { top: 0, bottom: 200 }, 50)).toBe('up')
        expect(checkAutoScrollZone(190, { top: 0, bottom: 200 }, 50)).toBe('down')
        expect(checkAutoScrollZone(100, { top: 0, bottom: 200 }, 50)).toBeNull()
    })

    it('isMultipleSelected·isTriggerSelected', () => {
        const s = createTriggerV2ListState()
        expect(isMultipleSelected(s)).toBe(false)
        s.selectedTriggerIndices = [1]
        expect(isMultipleSelected(s)).toBe(true)
        expect(isTriggerSelected(s, 1)).toBe(true)
        expect(isTriggerSelected(s, 2)).toBe(false)
    })
})

// 원본은 아래 연산들 뒤에 $effect(422-427)가 selectedTriggerIndex 를 selectedIndex 에 맞추고
// selectedEffectIndex 를 -1 로 푼다. state.ts 는 그 효과를 syncSelection 으로 옮겨 연산 끝에서 부른다.
// 원본 함수 자체는 syncSelection 을 부르지 않으므로, 이 시험은 옮긴 호출이 원본 효과와 같은 결과를 내는지 본다.
// (handleTriggerClick 은 클릭이 두 순번을 이미 같게 만들어 효과가 아무것도 하지 않는 경우를 고정한다.)
describe('syncSelection 을 부르는 자리(원본 $effect 422-427 대응)', () => {
    it('handleTriggerClick: 보통 클릭은 두 순번을 같게 만들어 이펙트 선택을 풀지 않는다', () => {
        const s = createTriggerV2ListState()
        const value = list()
        s.selectedIndex = 2
        s.selectedTriggerIndex = 1
        s.selectedEffectIndex = 0
        handleTriggerClick(s, value, 2, false)
        expect(s.selectedIndex).toBe(2)
        expect(s.selectedTriggerIndex).toBe(2)
        expect(s.selectedEffectIndex).toBe(0)
    })

    it('pasteTrigger: 붙여 넣은 뒤 selectedTriggerIndex 를 맞추고 이펙트 선택을 푼다', () => {
        const s = createTriggerV2ListState()
        const value = list()
        s.clipboard = { type: 'trigger', value: [trigger('x'), trigger('y')] }
        s.selectedIndex = 1
        s.selectedTriggerIndex = 1
        s.selectedEffectIndex = 0
        expect(pasteTrigger(s, value)).toBe(true)
        expect(s.selectedIndex).toBe(2)
        expect(s.selectedTriggerIndex).toBe(2)
        expect(s.selectedEffectIndex).toBe(-1)
    })

    it('deleteTrigger: 지운 뒤 selectedTriggerIndex 를 맞추고 이펙트 선택을 푼다', () => {
        const s = createTriggerV2ListState()
        const value = list()
        s.selectedIndex = 3
        s.selectedTriggerIndex = 1
        s.selectedEffectIndex = 0
        expect(deleteTrigger(s, value)).toBe(true)
        expect(s.selectedIndex).toBe(2)
        expect(s.selectedTriggerIndex).toBe(2)
        expect(s.selectedEffectIndex).toBe(-1)
    })

    it('moveTrigger: 옮긴 뒤 selectedTriggerIndex 를 맞추고 이펙트 선택을 푼다', () => {
        const s = createTriggerV2ListState()
        const value = list()
        s.selectedIndex = 1
        s.selectedTriggerIndex = 1
        s.selectedEffectIndex = 0
        expect(moveTrigger(s, value, 1, 3)).toBe(true)
        expect(s.selectedIndex).toBe(2)
        expect(s.selectedTriggerIndex).toBe(2)
        expect(s.selectedEffectIndex).toBe(-1)
    })

    it('moveMultipleTriggers: 옮긴 뒤 selectedTriggerIndex 를 맞추고 이펙트 선택을 푼다', () => {
        const s = createTriggerV2ListState()
        const value = list()
        s.selectedTriggerIndices = [1, 2]
        s.selectedIndex = 2
        s.selectedTriggerIndex = 1
        s.selectedEffectIndex = 0
        expect(moveTrigger(s, value, 1, 4)).toBe(true)
        expect(s.selectedIndex).toBe(2)
        expect(s.selectedTriggerIndex).toBe(2)
        expect(s.selectedEffectIndex).toBe(-1)
    })

    it('handleKeydown: 트리거를 화살표로 옮기면 selectedTriggerIndex 를 맞추고 이펙트 선택을 푼다', () => {
        const s = createTriggerV2ListState()
        const value = list()
        s.selectedIndex = 1
        s.selectedTriggerIndex = 1
        s.selectedEffectIndex = 0
        s.selectMode = 0
        expect(handleKeydown(s, value, { key: 'ArrowDown', ctrlKey: false, shiftKey: false, altKey: false, metaKey: false })).toBe(false)
        expect(s.selectedIndex).toBe(2)
        expect(s.selectedTriggerIndex).toBe(2)
        expect(s.selectedEffectIndex).toBe(-1)
    })

    it('handleContextMenu: 트리거를 고르면 selectedTriggerIndex 를 맞추고 이펙트 선택을 푼다', () => {
        const s = createTriggerV2ListState()
        const value = list()
        s.selectedIndex = 1
        s.selectedTriggerIndex = 1
        s.selectedEffectIndex = 0
        handleContextMenu(s, value, 0, 2, { clientX: 10, clientY: 10, windowWidth: 1000, windowHeight: 1000 })
        expect(s.selectedIndex).toBe(2)
        expect(s.selectedTriggerIndex).toBe(2)
        expect(s.selectedEffectIndex).toBe(-1)
    })

    it('handleContextMenu: 이미 고른 트리거면 아무것도 바꾸지 않는다(원본 $effect 도 할 일이 없다)', () => {
        const s = createTriggerV2ListState()
        const value = list()
        s.selectedTriggerIndices = [2]
        s.selectedIndex = 2
        s.selectedTriggerIndex = 2
        s.selectedEffectIndex = 0
        handleContextMenu(s, value, 0, 2, { clientX: 10, clientY: 10, windowWidth: 1000, windowHeight: 1000 })
        expect(s.selectedIndex).toBe(2)
        expect(s.selectedTriggerIndex).toBe(2)
        expect(s.selectedEffectIndex).toBe(0)
    })
})
