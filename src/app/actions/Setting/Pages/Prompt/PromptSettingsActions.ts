// 설정의 프롬프트 쪽(원본 reference/src/lib/Setting/Pages/PromptSettings.svelte)의 이벤트 핸들러에 해당하는 동작과 지역 상태.
//
// 원본 핸들러 → 동작
//   '템플릿' 단추 onclick (subMenu = 0. 138-142행), '설정' 단추 onclick (subMenu = 1. 143-147행)  → setSubMenu (인자 instance, value)
//   PromptDataItem 의 bind:draggedIndex, bind:dragOverIndex, bind:openedItemIndices (171-173행)  → bindDraggedIndex, bindDragOverIndex, bindOpenedItemIndices
//   PromptDataItem 의 onDrop={handlePromptDrop} (75-110행)                                      → drop
//   PromptDataItem 의 onRemove (177-196행)                                                       → removeItem
//   PromptDataItem 의 moveDown (197-218행), moveUp (219-240행)                                    → moveDown, moveUp
//   '+' 단추 onclick (새 항목. 245-254행)                                                         → addItem
//   document 의 keydown 의 handleKeyDown (Ctrl+Alt+O 이면 모든 항목 열기·닫기. 111-118행)          → toggleAllOpened
//   설정 칸들의 bind:value, bind:check (표 promptSettingsModel.ts 의 PROMPT_FIELDS)                → set<키> (키마다 하나)
//   fallbackModelList 의 ModelList bind:value (317행)                                             → setFallbackModel (인자 kind, index)
//   fallbackModelList 의 '+' 단추 (320-324행), 휴지통 단추 (325-329행)                              → addFallbackModel, removeFallbackModel (인자 kind)
//   '뒤로' 단추 onclick={onGoBack} (131행)는 부모가 준 동작 참조를 요소에 바로 단다(동작 없음).
//
// 이 화면은 같은 쪽에 여러 번 그려질 수 있다(원본 BotSettings 가 PromptSettings 를 둘 안에 넣는다). 서버만 쓰는 인자 instance 로 지역 상태(열린 항목, 끌기, 쪽 번호)를 가른다.
// 항목의 값을 고치는 동작은 PromptDataItem 의 것(src/app/actions/UI/PromptDataItemActions.ts)이 한다. 이 동작들은 목록 자체(더하기, 지우기, 순서)와 설정 칸을 다룬다.
//
// document 의 keydown(handleKeyDown. onMount 에서 달고 onDestroy 에서 뗀다)은 화면의 요소에 단 dockeydown 이벤트(조건 ctrl+alt+o)가 대신한다. 서버 쪽 일은 toggleAllOpened 이다.
// 원본은 e.key === 'o' 로 가리므로(shift 나 CapsLock 이면 'O' 라 맞지 않는다) 브라우저가 보낸 key 를 서버가 한 번 더 비교한다.
// 이 동작들은 DB 를 고치는 것(addItem, removeItem, moveUp, moveDown, drop, 설정 칸, 대체 모델)과 화면 상태만 바꾸는 것(setSubMenu, bind*, toggleAllOpened)으로 나뉜다.
import type { Database } from '../../../../../domain/database'
import type { Logger } from '../../../../../ports/logger'
import { ActionInputError } from '../../../../session/actions'
import type { ActionRegistry } from '../../../../session/actions'
import type { LocalStateAccess } from '../../../../session/localState'
import { isRecord, parseBoolean, parseNone, parseNullableNumber, parseText } from '../../../core/args'
import {
    FALLBACK_KINDS,
    PROMPT_FIELDS,
    PROMPT_SETTINGS,
    dropResult,
    openedAfterRemove,
    openedAfterSwap,
    promptFieldAction,
    fallbackModelsOf,
    promptTemplateOf,
    writePath,
} from './promptSettingsModel'
import type { FallbackKind, PromptFieldKey } from './promptSettingsModel'

export { PROMPT_SETTINGS } from './promptSettingsModel'

export const PROMPT_SETTINGS_ACTION = {
    setSubMenu: `${PROMPT_SETTINGS}#setSubMenu`,
    bindDraggedIndex: `${PROMPT_SETTINGS}#bindDraggedIndex`,
    bindDragOverIndex: `${PROMPT_SETTINGS}#bindDragOverIndex`,
    bindOpenedItemIndices: `${PROMPT_SETTINGS}#bindOpenedItemIndices`,
    drop: `${PROMPT_SETTINGS}#drop`,
    removeItem: `${PROMPT_SETTINGS}#removeItem`,
    moveDown: `${PROMPT_SETTINGS}#moveDown`,
    moveUp: `${PROMPT_SETTINGS}#moveUp`,
    addItem: `${PROMPT_SETTINGS}#addItem`,
    toggleAllOpened: `${PROMPT_SETTINGS}#toggleAllOpened`,
    setFallbackModel: `${PROMPT_SETTINGS}#setFallbackModel`,
    addFallbackModel: `${PROMPT_SETTINGS}#addFallbackModel`,
    removeFallbackModel: `${PROMPT_SETTINGS}#removeFallbackModel`,
} as const

// 원본 PromptSettings.svelte:21-25, 34 의 $state draggedIndex, dragOverIndex, openedItemIndices 와 prop subMenu($bindable. 독립 모드에서 쪽 단추가 바꾼다)
export function promptSettingsLocalState(local: LocalStateAccess, instance: string, initialSubMenu = 0) {
    return {
        subMenu: local.store(PROMPT_SETTINGS, 'subMenu', () => initialSubMenu, instance),
        draggedIndex: local.store(PROMPT_SETTINGS, 'draggedIndex', () => -1, instance),
        dragOverIndex: local.store(PROMPT_SETTINGS, 'dragOverIndex', () => -1, instance),
        openedItemIndices: local.store<number[]>(PROMPT_SETTINGS, 'openedItemIndices', () => [], instance),
    }
}

export interface PromptSettingsActionDeps {
    logger: Logger
    getDatabase: () => Database
}

const MAX_INSTANCE = 200

export function parseInstanceArg(raw: unknown): string {
    if (typeof raw !== 'string' || raw.length === 0 || raw.length > MAX_INSTANCE) {
        throw new ActionInputError('instance 가 틀렸다')
    }
    return raw
}

interface InstanceArgs {
    instance: string
}

function parseInstanceArgs(raw: unknown): InstanceArgs {
    if (!isRecord(raw)) {
        throw new ActionInputError('인자가 틀렸다')
    }
    return { instance: parseInstanceArg(raw.instance) }
}

interface IndexArgs extends InstanceArgs {
    index: number
}

function parseIndexArgs(raw: unknown): IndexArgs {
    const base = parseInstanceArgs(raw)
    const index = (raw as Record<string, unknown>).index
    if (typeof index !== 'number' || !Number.isInteger(index) || index < 0) {
        throw new ActionInputError('index 가 0 이상의 정수가 아니다')
    }
    return { ...base, index }
}

interface SubMenuArgs extends InstanceArgs {
    value: 0 | 1
}

function parseSubMenuArgs(raw: unknown): SubMenuArgs {
    const base = parseInstanceArgs(raw)
    const value = (raw as Record<string, unknown>).value
    if (value !== 0 && value !== 1) {
        throw new ActionInputError('value 가 0 이나 1 이 아니다')
    }
    return { ...base, value }
}

function parseKind(raw: unknown): FallbackKind {
    if (typeof raw !== 'string' || !(FALLBACK_KINDS as readonly string[]).includes(raw)) {
        throw new ActionInputError('kind 가 틀렸다')
    }
    return raw as FallbackKind
}

interface KindArgs {
    kind: FallbackKind
}

function parseKindArgs(raw: unknown): KindArgs {
    if (!isRecord(raw)) {
        throw new ActionInputError('인자가 틀렸다')
    }
    return { kind: parseKind(raw.kind) }
}

interface FallbackModelArgs extends KindArgs {
    index: number
}

function parseFallbackModelArgs(raw: unknown): FallbackModelArgs {
    const base = parseKindArgs(raw)
    const index = (raw as Record<string, unknown>).index
    if (typeof index !== 'number' || !Number.isInteger(index) || index < 0) {
        throw new ActionInputError('index 가 0 이상의 정수가 아니다')
    }
    return { ...base, index }
}

function parseIndexInput(raw: unknown): number {
    if (typeof raw !== 'number' || !Number.isInteger(raw)) {
        throw new ActionInputError('정수가 아니다')
    }
    return raw
}

function parseIndexList(raw: unknown): number[] {
    if (!Array.isArray(raw) || raw.some((n) => typeof n !== 'number' || !Number.isInteger(n))) {
        throw new ActionInputError('정수 목록이 아니다')
    }
    return raw as number[]
}

function fieldParsers(key: PromptFieldKey): (raw: unknown) => string | boolean | number | null {
    const field = PROMPT_FIELDS[key]
    if (field.kind === 'boolean') {
        return parseBoolean
    }
    if (field.kind === 'number') {
        return (raw) => parseNullableNumber(raw, key)
    }
    const options = (field as { options?: readonly string[] }).options
    return (raw) => {
        const text = parseText(raw)
        if (options && !options.includes(text)) {
            throw new ActionInputError(`${key} 의 값이 틀렸다`)
        }
        return text
    }
}

export function registerPromptSettingsActions(registry: ActionRegistry, deps: PromptSettingsActionDeps): void {
    const A = PROMPT_SETTINGS_ACTION
    const local = (session: Parameters<ActionRegistry['start']>[0], instance: string) => promptSettingsLocalState(session.local, instance)

    // 원본 138-147행
    registry.register<SubMenuArgs, null>({
        name: A.setSubMenu,
        parseArgs: parseSubMenuArgs,
        parseInput: parseNone,
        touchesDatabase: false,
        run({ session, args }) {
            local(session, args.instance).subMenu.set(args.value)
        },
    })

    registry.register<InstanceArgs, number>({
        name: A.bindDraggedIndex,
        parseArgs: parseInstanceArgs,
        parseInput: parseIndexInput,
        touchesDatabase: false,
        run({ session, args, input }) {
            local(session, args.instance).draggedIndex.set(input)
        },
    })

    registry.register<InstanceArgs, number>({
        name: A.bindDragOverIndex,
        parseArgs: parseInstanceArgs,
        parseInput: parseIndexInput,
        touchesDatabase: false,
        run({ session, args, input }) {
            local(session, args.instance).dragOverIndex.set(input)
        },
    })

    registry.register<InstanceArgs, number[]>({
        name: A.bindOpenedItemIndices,
        parseArgs: parseInstanceArgs,
        parseInput: parseIndexList,
        touchesDatabase: false,
        run({ session, args, input }) {
            local(session, args.instance).openedItemIndices.set(input)
        },
    })

    // 원본 75-110행
    registry.register<InstanceArgs, null>({
        name: A.drop,
        parseArgs: parseInstanceArgs,
        parseInput: parseNone,
        run({ session, args, notifyDatabaseChanged }) {
            const s = local(session, args.instance)
            const db = deps.getDatabase()
            const result = dropResult(promptTemplateOf(db), s.openedItemIndices.get(), s.draggedIndex.get(), s.dragOverIndex.get())
            if (!result) {
                return
            }
            s.openedItemIndices.set(result.opened)
            db.promptTemplate = result.template
            s.draggedIndex.set(-1)
            s.dragOverIndex.set(-1)
            notifyDatabaseChanged('promptTemplate')
        },
    })

    // 원본 177-196행
    registry.register<IndexArgs, null>({
        name: A.removeItem,
        parseArgs: parseIndexArgs,
        parseInput: parseNone,
        run({ session, args, notifyDatabaseChanged }) {
            const s = local(session, args.instance)
            const db = deps.getDatabase()
            // 화면과 어긋난 채 눌린(목록이 줄어든) 단추는 무시한다.
            if (args.index >= promptTemplateOf(db).length) {
                return
            }
            const templates = promptTemplateOf(db)
            templates.splice(args.index, 1)
            db.promptTemplate = templates
            s.openedItemIndices.set(openedAfterRemove(s.openedItemIndices.get(), args.index))
            s.draggedIndex.set(-1)
            s.dragOverIndex.set(-1)
            notifyDatabaseChanged('promptTemplate')
        },
    })

    // 원본 197-218행
    registry.register<IndexArgs, null>({
        name: A.moveDown,
        parseArgs: parseIndexArgs,
        parseInput: parseNone,
        run({ session, args, notifyDatabaseChanged }) {
            const db = deps.getDatabase()
            if (args.index >= promptTemplateOf(db).length || args.index === promptTemplateOf(db).length - 1) {
                return
            }
            const templates = promptTemplateOf(db)
            const temp = templates[args.index]
            templates[args.index] = templates[args.index + 1]
            templates[args.index + 1] = temp
            db.promptTemplate = templates
            const s = local(session, args.instance)
            s.openedItemIndices.set(openedAfterSwap(s.openedItemIndices.get(), args.index, args.index + 1))
            notifyDatabaseChanged('promptTemplate')
        },
    })

    // 원본 219-240행
    registry.register<IndexArgs, null>({
        name: A.moveUp,
        parseArgs: parseIndexArgs,
        parseInput: parseNone,
        run({ session, args, notifyDatabaseChanged }) {
            const db = deps.getDatabase()
            if (args.index >= promptTemplateOf(db).length || args.index === 0) {
                return
            }
            const templates = promptTemplateOf(db)
            const temp = templates[args.index]
            templates[args.index] = templates[args.index - 1]
            templates[args.index - 1] = temp
            db.promptTemplate = templates
            const s = local(session, args.instance)
            s.openedItemIndices.set(openedAfterSwap(s.openedItemIndices.get(), args.index, args.index - 1))
            notifyDatabaseChanged('promptTemplate')
        },
    })

    // 원본 245-254행
    registry.register<null, null>({
        name: A.addItem,
        parseArgs: parseNone,
        parseInput: parseNone,
        run({ notifyDatabaseChanged }) {
            const db = deps.getDatabase()
            const value = db.promptTemplate ?? []
            value.push({
                type: 'plain',
                text: '',
                role: 'system',
                type2: 'normal',
            })
            db.promptTemplate = value
            notifyDatabaseChanged('promptTemplate')
        },
    })

    // 원본 111-118행 (handleKeyDown 의 Ctrl+Alt+O). 입력은 { value, fields: { key } }
    registry.register<InstanceArgs, string>({
        name: A.toggleAllOpened,
        parseArgs: parseInstanceArgs,
        parseInput(raw) {
            if (!isRecord(raw) || !isRecord(raw.fields) || typeof raw.fields.key !== 'string') {
                throw new ActionInputError('key 가 글이 아니다')
            }
            return raw.fields.key
        },
        touchesDatabase: false,
        run({ session, args, input }) {
            if (input !== 'o') {
                return
            }
            const s = local(session, args.instance)
            const length = promptTemplateOf(deps.getDatabase()).length
            if (new Set(s.openedItemIndices.get()).size === length) {
                s.openedItemIndices.set([])
            } else {
                s.openedItemIndices.set(Array.from({ length }, (_, i) => i))
            }
        },
    })

    // 설정 칸마다 하나
    for (const key of Object.keys(PROMPT_FIELDS) as PromptFieldKey[]) {
        const field = PROMPT_FIELDS[key]
        registry.register<null, string | boolean | number | null>({
            name: promptFieldAction(key),
            parseArgs: parseNone,
            parseInput: fieldParsers(key),
            run({ input, notifyDatabaseChanged }) {
                writePath(deps.getDatabase(), field.path, input)
                notifyDatabaseChanged(field.path[0])
            },
        })
    }

    // 원본 317행
    registry.register<FallbackModelArgs, string>({
        name: A.setFallbackModel,
        parseArgs: parseFallbackModelArgs,
        parseInput: parseText,
        run({ args, input, notifyDatabaseChanged }) {
            const list = deps.getDatabase().fallbackModels?.[args.kind]
            // 화면과 어긋난 채 보낸(목록이 줄어든) 값은 무시한다.
            if (!Array.isArray(list) || args.index >= list.length) {
                return
            }
            list[args.index] = input
            notifyDatabaseChanged('fallbackModels')
        },
    })

    // 원본 320-324행
    registry.register<KindArgs, null>({
        name: A.addFallbackModel,
        parseArgs: parseKindArgs,
        parseInput: parseNone,
        run({ args, notifyDatabaseChanged }) {
            const db = deps.getDatabase()
            const value = fallbackModelsOf(db)[args.kind] ?? []
            value.push('')
            fallbackModelsOf(db)[args.kind] = value
            notifyDatabaseChanged('fallbackModels')
        },
    })

    // 원본 325-329행
    registry.register<KindArgs, null>({
        name: A.removeFallbackModel,
        parseArgs: parseKindArgs,
        parseInput: parseNone,
        run({ args, notifyDatabaseChanged }) {
            const db = deps.getDatabase()
            const value = fallbackModelsOf(db)[args.kind] ?? []
            value.pop()
            fallbackModelsOf(db)[args.kind] = value
            notifyDatabaseChanged('fallbackModels')
        },
    })
}

