// 트리거 V2 목록의 끌기·스크롤·안내선 가운데 서버가 계산하는 부분.
//
// 원본 reference/src/lib/SideBars/Scripts/TriggerV2List.svelte 의 다음 부분을 옮긴 것이다.
//   scrollManager.handleTriggerScroll·handleMenu0Scroll (261-291행)  → captureScroll
//   handleTriggerDragOver 의 위·아래 절반 계산 (2540-2553, 2592-2597행) → triggerDragOverIndex
//   handleEffectDragOver 의 위·아래 절반 계산 (2766-2779행)          → effectDragOverIndex
//   ondragleave 의 바깥 판정 (2469-2480, 2554-2565, 2701-2713, 2780-2791행) → isOutsideRect
//   안내선 계산 (2714-2744행)                                        → computeGuideLines
//
// 브라우저가 하는 일(스크롤 위치 읽기, 요소 크기 재기, scroll-to, drag-set-data·drop-effect)은 화면의 규약 수단이 한다.
// 원본의 16ms 자동 스크롤(startAutoScroll, 293-315행)과 그 호출(1792-1803, 2006-2017행)은 옮기지 않았다(보고의 '남은 것').
import type { triggerEffect, triggerEffectV2 } from '../../../../../domain/script'
import type { ElementMeasure, MeasureTable, WindowMeasure } from '../../../core/args'
import type { GuideLineEntry, TriggerV2ListState } from './state'

// 안내선을 그릴 효과 요소의 id. 화면은 이 값을 요소의 id 로 달고, 크기를 잴 때는 '#' 을 붙인 대상을 쓴다.
export function effectElementId(index: number): string {
    return `trigger-v2-effect-${index}`
}

// data-measure 에 쓰는 대상 이름('#<id>').
export function effectMeasureTarget(index: number): string {
    return `#${effectElementId(index)}`
}

// 원본 261-291행: 지금 모드의 스크롤 위치를 기억한다. mode 0 이면 mode0ScrollPosition, 아니면 그 모드의 자리.
export function captureScroll(state: TriggerV2ListState, kind: 'trigger' | 'menu0', scrollTop: number): void {
    if (state.menuMode === 0) {
        state.scrollManager.mode0ScrollPosition[kind] = scrollTop
        return
    }
    const positions = state.scrollManager.otherModeScrollPositions.get(state.menuMode) ?? { menu0: 0, trigger: 0 }
    positions[kind] = scrollTop
    state.scrollManager.otherModeScrollPositions.set(state.menuMode, positions)
}

// 원본 2540-2553, 2592-2597행: 트리거 위에서 끌 때 놓일 자리.
// 맨 아래 빈 줄(index === value.length)은 그대로 value.length, 트리거 위에서는 위·아래 절반으로 가른다.
export function triggerDragOverIndex(index: number, valueLength: number, clientY: number, rect: { top: number, height: number }): number {
    if (index >= valueLength) {
        return valueLength
    }
    return clientY < rect.top + rect.height / 2 ? index : index + 1
}

// 원본 2766-2779행: 이펙트 위에서 끌 때 놓일 자리. 위·아래 절반으로 가른다.
export function effectDragOverIndex(index: number, clientY: number, rect: { top: number, height: number }): number {
    return clientY < rect.top + rect.height / 2 ? index : index + 1
}

// 원본 2469-2480, 2554-2565, 2701-2713, 2780-2791행: 끌고 있는 것이 요소 바깥으로 나갔는지.
export function isOutsideRect(clientX: number, clientY: number, rect: { left: number, right: number, top: number, bottom: number }): boolean {
    return clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom
}

const BLOCK_START_TYPES: ReadonlySet<string> = new Set(['v2If', 'v2IfAdvanced', 'v2Loop', 'v2LoopNTimes', 'v2Else'])

function asElementMeasure(measure: ElementMeasure | WindowMeasure | null | undefined): ElementMeasure | null {
    if (!measure) {
        return null
    }
    return 'top' in measure ? measure : null
}

// 원본 2714-2744행: 블록 머리마다 그 블록의 끝(v2EndIndent)까지 세로 안내선을 그린다.
// startTop 은 머리 요소의 아래, endTop 은 끝 요소의 위 + 높이의 절반이다. 둘 다 스크롤 영역 기준이다.
// 크기가 0 인 요소, 끝을 못 찾은 블록, endTop 이 startTop 이하인 블록은 넣지 않는다.
export function computeGuideLines(effects: readonly triggerEffect[], measures: MeasureTable): GuideLineEntry[] {
    const container = asElementMeasure(measures.self)
    if (!container) {
        return []
    }
    const entries: GuideLineEntry[] = []
    for (let i = 0; i < effects.length; i++) {
        const effect = effects[i] as triggerEffectV2
        if (!BLOCK_START_TYPES.has(effect.type)) {
            continue
        }
        const blockIndent = effect.indent
        let endIndex = -1
        for (let j = i + 1; j < effects.length; j++) {
            const candidate = effects[j] as triggerEffectV2
            if (candidate.type === 'v2EndIndent' && candidate.indent === blockIndent + 1) {
                endIndex = j
                break
            }
        }
        if (endIndex === -1) {
            continue
        }
        const startRect = asElementMeasure(measures[effectMeasureTarget(i)])
        const endRect = asElementMeasure(measures[effectMeasureTarget(endIndex)])
        if (!startRect || !endRect) {
            continue
        }
        if (!(startRect.width > 0 && endRect.width > 0 && startRect.height > 0 && endRect.height > 0)) {
            continue
        }
        const startTop = startRect.bottom - container.top + container.scrollTop
        const endTop = endRect.top - container.top + container.scrollTop + endRect.height * 0.5
        if (endTop > startTop) {
            entries.push({ indent: blockIndent, startTop, endTop })
        }
    }
    return entries
}
