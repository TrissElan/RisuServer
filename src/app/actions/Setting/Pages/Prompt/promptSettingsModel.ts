// 설정의 프롬프트 쪽(원본 reference/src/lib/Setting/Pages/PromptSettings.svelte)이 화면과 동작에서 함께 쓰는 값과 계산.
//
// 이 화면에서 DB 의 값 하나를 직접 묶는(bind:value, bind:check) 입력 칸은 아래 표(PROMPT_FIELDS)에 있다. 표의 키마다 동작 하나가 등록된다(이름은 `set<키>`).
// 브라우저가 보낸 값은 표의 종류와 선택지로 검사하고, 표에 없는 키·경로는 쓰지 않는다.
import type { Database } from '../../../../../domain/database'
import type { PromptItem } from '../../../../../domain/prompt'

export const PROMPT_SETTINGS = 'lib/Setting/Pages/PromptSettings.svelte'

export type PromptFieldKind = 'text' | 'boolean' | 'number'
export interface PromptField {
    // DB 안의 경로. 첫 칸이 DB 의 최상위 필드이다.
    path: readonly string[]
    kind: PromptFieldKind
    // 선택 칸이면 고를 수 있는 값(원본 OptionInput 의 value 들)
    options?: readonly string[]
}

// 원본 reference/src/lib/Setting/Pages/PromptSettings.svelte 의 bind: 자리(줄 번호는 원본 마크업의 줄)
export const PROMPT_FIELDS = {
    postEndInnerFormat: { path: ['promptSettings', 'postEndInnerFormat'], kind: 'text' },                  // 260행
    sendChatAsSystem: { path: ['promptSettings', 'sendChatAsSystem'], kind: 'boolean' },                   // 262행
    sendName: { path: ['promptSettings', 'sendName'], kind: 'boolean' },                                   // 263행
    trimStartNewChat: { path: ['promptSettings', 'trimStartNewChat'], kind: 'boolean' },                   // 264행
    utilOverride: { path: ['promptSettings', 'utilOverride'], kind: 'boolean' },                           // 265행
    jsonSchemaEnabled: { path: ['jsonSchemaEnabled'], kind: 'boolean' },                                   // 266행
    outputImageModal: { path: ['outputImageModal'], kind: 'boolean' },                                     // 267행
    strictJsonSchema: { path: ['strictJsonSchema'], kind: 'boolean' },                                     // 269행
    customChainOfThought: { path: ['promptSettings', 'customChainOfThought'], kind: 'boolean' },           // 272행
    maxThoughtTagDepth: { path: ['promptSettings', 'maxThoughtTagDepth'], kind: 'number' },                // 335행
    groupOtherBotRole: { path: ['groupOtherBotRole'], kind: 'text', options: ['user', 'system', 'assistant'] }, // 279행
    customPromptTemplateToggle: { path: ['customPromptTemplateToggle'], kind: 'text' },                    // 285행
    templateDefaultVariables: { path: ['templateDefaultVariables'], kind: 'text' },                        // 287행
    OAIPrediction: { path: ['OAIPrediction'], kind: 'text' },                                              // 289행
    autoSuggestPrompt: { path: ['autoSuggestPrompt'], kind: 'text' },                                      // 291행
    groupTemplate: { path: ['groupTemplate'], kind: 'text' },                                              // 293행
    systemContentReplacement: { path: ['systemContentReplacement'], kind: 'text' },                        // 295행
    systemRoleReplacement: { path: ['systemRoleReplacement'], kind: 'text', options: ['user', 'assistant'] }, // 297행
    jsonSchema: { path: ['jsonSchema'], kind: 'text' },                                                    // 303행
    extractJson: { path: ['extractJson'], kind: 'text' },                                                  // 305행
    fallbackWhenBlankResponse: { path: ['fallbackWhenBlankResponse'], kind: 'boolean' },                   // 334행
    doNotChangeFallbackModels: { path: ['doNotChangeFallbackModels'], kind: 'boolean' },                   // 335행
} as const satisfies Record<string, PromptField>

export type PromptFieldKey = keyof typeof PROMPT_FIELDS

export function promptFieldAction(key: PromptFieldKey): string {
    return `${PROMPT_SETTINGS}#set${key[0].toUpperCase()}${key.slice(1)}`
}

// 원본 fallbackModelList 가 받는 'model'|'memory'|'translate'|'emotion'|'otherAx'
export const FALLBACK_KINDS = ['model', 'memory', 'translate', 'emotion', 'otherAx'] as const
export type FallbackKind = typeof FALLBACK_KINDS[number]

// 정규화된 DB 에는 promptTemplate 이 늘 있다(원본은 DBState.db.promptTemplate 을 바로 읽는다).
export function promptTemplateOf(db: Database): PromptItem[] {
    return db.promptTemplate as PromptItem[]
}

// 정규화된 DB 에는 fallbackModels 가 늘 있다(원본 DBState.db.fallbackModels).
export function fallbackModelsOf(db: Database): Record<FallbackKind, string[]> {
    return db.fallbackModels as unknown as Record<FallbackKind, string[]>
}

export function readPath(db: Database, path: readonly string[]): unknown {
    let cur: unknown = db
    for (const key of path) {
        cur = (cur as Record<string, unknown> | undefined)?.[key]
    }
    return cur
}

export function writePath(db: Database, path: readonly string[], value: unknown): void {
    let cur = db as unknown as Record<string, unknown>
    for (let i = 0; i < path.length - 1; i++) {
        cur = cur[path[i]] as Record<string, unknown>
    }
    cur[path[path.length - 1]] = value
}

// 원본 50-57행 (getDisplayTemplate)
export interface DisplayItem {
    item: PromptItem
    originalIndex: number
    displayIndex: number
}

export function getDisplayTemplate(template: PromptItem[] | undefined): DisplayItem[] {
    return (template ?? []).map((item, i) => ({ item, originalIndex: i, displayIndex: i }))
}

// 원본 58-74행 (getReorderedTemplate)
export function getReorderedTemplate(template: PromptItem[] | undefined, draggedIndex: number, dragOverIndex: number): DisplayItem[] {
    if (draggedIndex === -1 || dragOverIndex === -1 || draggedIndex === dragOverIndex) {
        return getDisplayTemplate(template)
    }

    const items = getDisplayTemplate(template)
    const [movedItem] = items.splice(draggedIndex, 1)

    const adjustedDropIndex = draggedIndex < dragOverIndex ? dragOverIndex - 1 : dragOverIndex
    items.splice(adjustedDropIndex, 0, movedItem)

    return items.map((item, displayIndex) => ({
        ...item,
        displayIndex,
    }))
}

// 원본 75-110행 (handlePromptDrop). 끌어 놓은 결과(새 목록과 새 열린 순번)를 돌려준다. 할 일이 없으면 null.
export function dropResult(template: PromptItem[], opened: readonly number[], draggedIndex: number, dragOverIndex: number): { template: PromptItem[], opened: number[] } | null {
    if (draggedIndex === -1 || dragOverIndex === -1 || draggedIndex === dragOverIndex) {
        return null
    }

    const templates = [...template]
    const [movedItem] = templates.splice(draggedIndex, 1)

    const adjustedDropIndex = draggedIndex < dragOverIndex ? dragOverIndex - 1 : dragOverIndex
    templates.splice(adjustedDropIndex, 0, movedItem)

    const newOpened = new Set<number>()
    opened.forEach((index) => {
        if (index === draggedIndex) {
            newOpened.add(adjustedDropIndex)
        } else if (draggedIndex < adjustedDropIndex) {
            if (index > draggedIndex && index <= adjustedDropIndex) {
                newOpened.add(index - 1)
            } else {
                newOpened.add(index)
            }
        } else {
            if (index >= adjustedDropIndex && index < draggedIndex) {
                newOpened.add(index + 1)
            } else {
                newOpened.add(index)
            }
        }
    })
    return { template: templates, opened: [...newOpened] }
}

// 원본 onRemove (177-196행)의 열린 순번 갱신
export function openedAfterRemove(opened: readonly number[], originalIndex: number): number[] {
    const out = new Set<number>()
    opened.forEach((index) => {
        if (index === originalIndex) {
            return
        } else if (index > originalIndex) {
            out.add(index - 1)
        } else {
            out.add(index)
        }
    })
    return [...out]
}

// 원본 moveDown (197-218행), moveUp (219-240행)의 열린 순번 갱신: a 와 b 번의 자리를 서로 바꾼다.
export function openedAfterSwap(opened: readonly number[], a: number, b: number): number[] {
    const out = new Set<number>()
    opened.forEach((index) => {
        if (index === a) {
            out.add(b)
        } else if (index === b) {
            out.add(a)
        } else {
            out.add(index)
        }
    })
    return [...out]
}
