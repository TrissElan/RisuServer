// 프롬프트 템플릿 항목 하나(원본 reference/src/lib/UI/PromptDataItem.svelte)의 화면과 동작이 함께 쓰는 판정과 값 계산.
// 항목 객체를 제자리에서 고치는 것은 원본도 같다(원본의 promptItem 은 DBState.db.promptTemplate[순번] 을 묶은 값이라 고치면 DB 가 바뀐다).
import type { PromptItem } from '../../../domain/prompt'

// 원본: reference/src/ts/dragTypes.ts:32
export const RISU_PROMPT_DRAG_TYPE = 'application/x-risu-prompt-drag'

// 항목 종류 선택 칸의 값. 원본 PromptDataItem.svelte:272-285 의 OptionInput 순서와 같다(cot 은 customChainOfThought 가 켜져 있을 때만 목록에 나온다).
export const PROMPT_ITEM_TYPES = [
    'plain', 'jailbreak', 'chat', 'persona', 'description', 'authornote', 'lorebook', 'memory', 'postEverything', 'chatML', 'cache', 'cot',
] as const

export type PromptItemType = typeof PROMPT_ITEM_TYPES[number]

// 항목을 제자리에서 고치는 틀(원본 타입들의 합집합이라 느슨하게 둔다)
export type EditablePromptItem = Record<string, unknown> & { type: string }

// 원본: reference/src/lib/UI/PromptDataItem.svelte:56-58
export function hasPromptBlockRole(item: { type: string }): boolean {
    return item.type === 'persona' || item.type === 'description' || item.type === 'authornote' || item.type === 'memory'
}

// 원본: reference/src/lib/UI/PromptDataItem.svelte:60-62
export function isPromptRole(role: unknown): boolean {
    return role === 'user' || role === 'bot' || role === 'system' || role === 'assistant'
}

// 원본: reference/src/lib/UI/PromptDataItem.svelte:252-271 (종류 선택 칸의 onchange. bind:value 가 type 을 먼저 바꾼 뒤에 돈다)
export function applyPromptTypeChange(item: EditablePromptItem): void {
    if (item.type === 'plain' || item.type === 'jailbreak' || item.type === 'cot') {
        item.text = ''
        item.role = 'system'
    }
    if (item.type === 'cache') {
        item.depth = 1
        item.role = 'all'
    }
    if (item.type === 'chat') {
        item.rangeStart = -1000
        item.rangeEnd = 'end'
    }
    if (hasPromptBlockRole(item) && !isPromptRole(item.role2)) {
        item.role2 = 'system'
    }
}

// 원본: reference/src/lib/UI/PromptDataItem.svelte:44-54 (chatPromptChange)
export function applyChatPromptChange(item: EditablePromptItem): void {
    if (item.rangeStart === -1000) {
        item.rangeStart = 0
        item.rangeEnd = 'end'
    } else {
        item.rangeStart = -1000
        item.rangeEnd = 'end'
    }
}

// 원본: reference/src/lib/UI/PromptDataItem.svelte:125-127 (isPromptDrag)
export function isPromptDrag(types: readonly string[]): boolean {
    return types.includes(RISU_PROMPT_DRAG_TYPE)
}

// 원본: reference/src/lib/UI/PromptDataItem.svelte:167-186 (ondragover 의 끝부분: 요소의 위쪽 절반이면 이 순번, 아래쪽 절반이면 다음 순번)
export function dragOverIndexFor(args: { currentIndex: number, clientY: number, rectTop: number, rectHeight: number }): number {
    const elementCenter = args.rectTop + args.rectHeight / 2
    return args.clientY < elementCenter ? args.currentIndex : args.currentIndex + 1
}

// 원본: reference/src/lib/UI/PromptDataItem.svelte:220-229 (헤더 onclick: 열린 항목 순번 집합에서 이 순번을 넣거나 뺀다)
export function toggleOpenedIndices(opened: readonly number[], currentIndex: number, isOpened: boolean): number[] {
    const next = new Set(opened)
    if (isOpened) {
        next.delete(currentIndex)
    } else {
        next.add(currentIndex)
    }
    return [...next]
}

// 화면이 항목을 고르는 틀(PromptItem 의 느슨한 보기)
export function asEditable(item: PromptItem): EditablePromptItem {
    return item as unknown as EditablePromptItem
}
