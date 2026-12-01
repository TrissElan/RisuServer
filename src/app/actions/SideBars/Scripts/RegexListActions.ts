// 정규식 스크립트 목록(원본 reference/src/lib/SideBars/Scripts/RegexList.svelte)의 이벤트 핸들러에 해당하는 동작과, 이 목록이 들고 있는 상태.
//
// 원본 핸들러 → 동작
//   '+' 단추 onclick (빈 스크립트를 value 에 더한다. 83-92행)                                  → add
//   내려받기 단추 onclick (exportRegex(value). 93-95행)                                        → exportRegex
//   가져오기 단추 onclick (value = await importRegex(value). 96-98행)                          → importRegex
//   RegexData 의 onRemove (73-77행: value.splice(i, 1))                                        → remove
//   RegexData 의 onOpen (42-49행: opened += 1)                                                 → open
//   RegexData 의 onClose (50-55행: opened -= 1, 0 이면 SortableJS 다시 만든다)                  → close
//   SortableJS onEnd (21-37행: DOM 순서(data-risu-idx)로 배열을 다시 만든다)                    → drop, dropContainer
//
// 배열의 출처(source). 원본은 props(value)를 부모가 bind:value 로 묶어 준 DB 배열이다. 서버판은 그 자리를 서술자로 받아 DB 에서 다시 찾는다.
//   { kind: 'global' }        → db.globalscript (원본 GlobalRegex 의 bind:value={DBState.db.globalscript})
//   { kind: 'preset' }        → db.presetRegex (원본 BotSettings 의 bind:value={DBState.db.presetRegex})
//   { kind: 'character' }     → db.characters[selectedCharID].customscript (원본 CharConfig)
//   { kind: 'module', id }    → db.modules[id].regex (원본 ModuleMenu)
//
// 끌어서 순서 바꾸기(SortableJS). 원본은 sortablejs 가 끄는 동안 DOM 의 요소를 직접 옮기고, onEnd 가 끝난 뒤의 DOM 순서(data-risu-idx)를 읽는다.
// 서버판은 끌기를 요소의 dragstart·dragover·drop 으로 받고(브라우저 일은 data-client 말투), 놓은 자리를 요소의 위치(data-measure="self")와 clientY 로 가른다.
// 원본의 SortableJS 시각 표시(chosenClass·ghostClass)와 300ms 지연(delayOnTouchOnly)은 HTML5 끌기로는 나오지 않는다(보고에 적었다).
//
// 원본의 opened 는 SortableJS 를 없앴다 다시 만드는 데만 쓰는 평범한 변수다(화면에 영향이 없다). 서버판은 지역 상태로 들고, 항목이 열려 있으면 끌기를 끈다.
import type { Database } from '../../../../domain/database'
import type { customscript } from '../../../../domain/script'
import { buildRegexExportFile, importRegexFile, REGEX_EXPORT_FILE_NAME } from '../../../../engine/regex/regexFile'
import type { Logger } from '../../../../ports/logger'
import type { LanguageTable } from '../../../../shared/lang'
import { ActionInputError } from '../../../session/actions'
import type { ActionRegistry } from '../../../session/actions'
import type { LocalStateAccess } from '../../../session/localState'
import type { Session } from '../../../session/session'
import type { SettingEnv } from '../../../setting/env'
import { isRecord, parseInputMeasures, parseNone, requireMeasure } from '../../core/args'

export const REGEX_LIST = 'lib/SideBars/Scripts/RegexList.svelte'

export const REGEX_LIST_ACTION = {
    add: `${REGEX_LIST}#add`,
    exportRegex: `${REGEX_LIST}#exportRegex`,
    importRegex: `${REGEX_LIST}#importRegex`,
    remove: `${REGEX_LIST}#remove`,
    open: `${REGEX_LIST}#open`,
    close: `${REGEX_LIST}#close`,
    drop: `${REGEX_LIST}#drop`,
    dropContainer: `${REGEX_LIST}#dropContainer`,
} as const

// 끄는 것이 정규식 항목의 끌기임을 알리는 끌기 데이터 종류. 원본에는 없다(sortablejs 는 'Text' 만 넣는다). 다른 끌기(글, 파일)와 가리려고 서버판이 더했다.
export const REGEX_DRAG_TYPE = 'application/x-risu-regex-drag'

// 배열의 출처. 화면과 동작이 함께 쓴다.
export type RegexListSource =
    | { kind: 'global' }
    | { kind: 'preset' }
    | { kind: 'character' }
    | { kind: 'module', id: string }

// 원본: reference/src/lib/SideBars/Scripts/RegexList.svelte:17-18 의 $state sorted·opened.
// opened 는 항목이 열린 수이다(원본은 SortableJS 를 없앴다 다시 만드는 데만 쓴다). 목록 하나마다 따로이다.
export function regexListLocalState(local: LocalStateAccess, source: RegexListSource) {
    return {
        opened: local.store(REGEX_LIST, 'opened', () => 0, regexListInstance(source)),
    }
}

// 목록 하나를 가리키는 이름. 같은 배열이라도 출처가 다르면 다른 목록이다.
export function regexListInstance(source: RegexListSource): string {
    return JSON.stringify(source)
}

// source 가 가리키는 DB 의 배열. 없으면 null.
export function resolveRegexArray(db: Database, session: Session, source: RegexListSource): customscript[] | null {
    if (source.kind === 'global') {
        return db.globalscript ?? null
    }
    if (source.kind === 'preset') {
        return db.presetRegex ?? null
    }
    if (source.kind === 'module') {
        return db.modules.find((m) => m.id === source.id)?.regex ?? null
    }
    const char = db.characters[session.stores.selectedCharID.get()]
    return char?.customscript ?? null
}

// 원본이 배열을 바꾼 뒤 알리던 DB 필드. 전역은 globalscript, 프리셋은 presetRegex, 캐릭터는 characters, 모듈은 modules 이다.
export function sourceField(source: RegexListSource): string {
    if (source.kind === 'global') {
        return 'globalscript'
    }
    if (source.kind === 'preset') {
        return 'presetRegex'
    }
    if (source.kind === 'module') {
        return 'modules'
    }
    return 'characters'
}

export interface RegexListActionDeps {
    logger: Logger
    getDatabase: () => Database
    getLanguage: () => LanguageTable
    getEnv: (session: Session) => Pick<SettingEnv, 'downloadFile' | 'pickFiles'>
}

function parseSource(raw: unknown): RegexListSource {
    if (!isRecord(raw)) {
        throw new ActionInputError('source 가 객체가 아니다')
    }
    if (raw.kind === 'global') {
        return { kind: 'global' }
    }
    if (raw.kind === 'preset') {
        return { kind: 'preset' }
    }
    if (raw.kind === 'character') {
        return { kind: 'character' }
    }
    if (raw.kind === 'module') {
        if (typeof raw.id !== 'string') {
            throw new ActionInputError('module id 가 글자가 아니다')
        }
        return { kind: 'module', id: raw.id }
    }
    throw new ActionInputError('source.kind 가 틀렸다')
}

interface SourceArgs {
    source: RegexListSource
}

function parseSourceArgs(raw: unknown): SourceArgs {
    if (!isRecord(raw)) {
        throw new ActionInputError('인자가 틀렸다')
    }
    return { source: parseSource(raw.source) }
}

function parseIndex(raw: unknown): number {
    if (typeof raw !== 'number' || !Number.isInteger(raw) || raw < 0) {
        throw new ActionInputError('index 가 0 이상의 정수가 아니다')
    }
    return raw
}

interface IndexSourceArgs extends SourceArgs {
    index: number
}

function parseIndexSourceArgs(raw: unknown): IndexSourceArgs {
    const base = parseSourceArgs(raw)
    return { ...base, index: parseIndex((raw as Record<string, unknown>).index) }
}

// 끌기 데이터(원본에는 없다. PromptDataItem·LoreBookData 의 markPromptDrag 와 같은 JSON 모양). 끌린 항목의 배열 순번을 담는다.
interface DragData {
    idx: number
}

function parseDragData(raw: unknown): DragData | null {
    if (typeof raw !== 'string') {
        return null
    }
    try {
        const parsed = JSON.parse(raw) as unknown
        if (!isRecord(parsed) || typeof parsed.idx !== 'number' || !Number.isInteger(parsed.idx) || parsed.idx < 0) {
            return null
        }
        return { idx: parsed.idx }
    } catch {
        return null
    }
}

function parseTypes(raw: unknown): string[] {
    if (!isRecord(raw) || !isRecord(raw.fields)) {
        throw new ActionInputError('끌기 입력이 틀렸다')
    }
    const types = raw.fields.dataTransferTypes
    if (!Array.isArray(types) || !types.every((t) => typeof t === 'string')) {
        throw new ActionInputError('dataTransferTypes 가 글 목록이 아니다')
    }
    return types as string[]
}

interface DropInput {
    types: string[]
    clientY: number
    dragData: string | null
    rectTop: number
    rectHeight: number
}

function parseDropInput(raw: unknown): DropInput {
    const types = parseTypes(raw)
    const fields = (raw as { fields: Record<string, unknown> }).fields
    const clientY = fields.clientY
    if (typeof clientY !== 'number' || !Number.isFinite(clientY)) {
        throw new ActionInputError('clientY 가 숫자가 아니다')
    }
    const dragData = typeof fields.dragData === 'string' ? fields.dragData : null
    const self = requireMeasure(parseInputMeasures(raw), 'self')
    return { types, clientY, dragData, rectTop: self.top, rectHeight: self.height }
}

interface DropContainerInput {
    types: string[]
    dragData: string | null
}

function parseDropContainerInput(raw: unknown): DropContainerInput {
    const types = parseTypes(raw)
    const fields = (raw as { fields: Record<string, unknown> }).fields
    const dragData = typeof fields.dragData === 'string' ? fields.dragData : null
    return { types, dragData }
}

// 원본: reference/src/lib/SideBars/Scripts/RegexList.svelte:21-37, 42-55, 83-98 (핸들러 전부)
export function registerRegexListActions(registry: ActionRegistry, deps: RegexListActionDeps): void {
    const A = REGEX_LIST_ACTION

    // 원본 83-92행 ('+' 단추). 빈 스크립트를 배열 끝에 더한다.
    registry.register<SourceArgs, null>({
        name: A.add,
        parseArgs: parseSourceArgs,
        parseInput: parseNone,
        run({ session, args, notifyDatabaseChanged }) {
            const array = resolveRegexArray(deps.getDatabase(), session, args.source)
            if (!array) {
                return
            }
            array.push({
                comment: '',
                in: '',
                out: '',
                type: 'editinput',
            })
            notifyDatabaseChanged(sourceField(args.source))
        },
    })

    // 원본 93-95행 (내려받기 단추). exportRegex(value).
    registry.register<SourceArgs, null>({
        name: A.exportRegex,
        parseArgs: parseSourceArgs,
        parseInput: parseNone,
        touchesDatabase: false,
        async run({ session, args }) {
            const array = resolveRegexArray(deps.getDatabase(), session, args.source) ?? []
            await deps.getEnv(session).downloadFile({ name: REGEX_EXPORT_FILE_NAME, data: buildRegexExportFile(array) })
            session.dialog.alertNormal(deps.getLanguage().successExport)
        },
    })

    // 원본 96-98행 (가져오기 단추). value = await importRegex(value).
    registry.register<SourceArgs, null>({
        name: A.importRegex,
        parseArgs: parseSourceArgs,
        parseInput: parseNone,
        async run({ session, args, notifyDatabaseChanged }) {
            const array = resolveRegexArray(deps.getDatabase(), session, args.source)
            if (!array) {
                return
            }
            const file = (await deps.getEnv(session).pickFiles(['json']))[0]
            if (!file) {
                return
            }
            const result = importRegexFile(array, file.data)
            if (result.error !== undefined) {
                session.dialog.alertError(result.error)
            }
            notifyDatabaseChanged(sourceField(args.source))
        },
    })

    // 원본 73-77행 (RegexData 의 onRemove). 그 순번을 지운다.
    registry.register<IndexSourceArgs, null>({
        name: A.remove,
        parseArgs: parseIndexSourceArgs,
        parseInput: parseNone,
        run({ session, args, notifyDatabaseChanged }) {
            const array = resolveRegexArray(deps.getDatabase(), session, args.source)
            if (!array || args.index >= array.length) {
                return
            }
            array.splice(args.index, 1)
            notifyDatabaseChanged(sourceField(args.source))
        },
    })

    // 원본 42-49행 (RegexData 의 onOpen). 열린 수를 하나 올린다.
    registry.register<SourceArgs, null>({
        name: A.open,
        parseArgs: parseSourceArgs,
        parseInput: parseNone,
        touchesDatabase: false,
        run({ session, args }) {
            const state = regexListLocalState(session.local, args.source)
            state.opened.set(state.opened.get() + 1)
        },
    })

    // 원본 50-55행 (RegexData 의 onClose). 열린 수를 하나 내린다(0 이면 원본은 SortableJS 를 다시 만든다).
    registry.register<SourceArgs, null>({
        name: A.close,
        parseArgs: parseSourceArgs,
        parseInput: parseNone,
        touchesDatabase: false,
        run({ session, args }) {
            const state = regexListLocalState(session.local, args.source)
            state.opened.set(Math.max(0, state.opened.get() - 1))
        },
    })

    // 원본 21-37행 (SortableJS onEnd). 항목 위에 놓았을 때. 놓은 자리가 항목의 위쪽 절반이면 그 항목 앞에, 아래쪽 절반이면 뒤에 넣는다.
    registry.register<IndexSourceArgs, DropInput>({
        name: A.drop,
        parseArgs: parseIndexSourceArgs,
        parseInput: parseDropInput,
        run({ session, args, input, notifyDatabaseChanged }) {
            if (!input.types.includes(REGEX_DRAG_TYPE)) {
                return
            }
            const drag = parseDragData(input.dragData)
            if (!drag) {
                return
            }
            const array = resolveRegexArray(deps.getDatabase(), session, args.source)
            if (!array) {
                return
            }
            const oldIndex = drag.idx
            if (oldIndex >= array.length || args.index >= array.length) {
                return
            }
            if (oldIndex === args.index) {
                return
            }
            const after = input.clientY >= input.rectTop + input.rectHeight / 2
            let newIndex = after ? args.index + 1 : args.index
            if (oldIndex < newIndex) {
                newIndex -= 1
            }
            const [moved] = array.splice(oldIndex, 1)
            array.splice(newIndex, 0, moved)
            notifyDatabaseChanged(sourceField(args.source))
        },
    })

    // 원본 21-37행 (SortableJS onEnd). 목록의 빈 자리에 놓았을 때. 배열의 끝에 넣는다.
    registry.register<SourceArgs, DropContainerInput>({
        name: A.dropContainer,
        parseArgs: parseSourceArgs,
        parseInput: parseDropContainerInput,
        run({ session, args, input, notifyDatabaseChanged }) {
            if (!input.types.includes(REGEX_DRAG_TYPE)) {
                return
            }
            const drag = parseDragData(input.dragData)
            if (!drag) {
                return
            }
            const array = resolveRegexArray(deps.getDatabase(), session, args.source)
            if (!array) {
                return
            }
            const oldIndex = drag.idx
            if (oldIndex >= array.length) {
                return
            }
            const [moved] = array.splice(oldIndex, 1)
            array.push(moved)
            notifyDatabaseChanged(sourceField(args.source))
        },
    })
}
