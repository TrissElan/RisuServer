// 프리셋 목록 창(원본 reference/src/lib/Setting/botpreset.svelte)의 이벤트 핸들러에 해당하는 동작과 지역 상태.
//
// 원본 핸들러 → 동작
//   ✖ 단추 onclick={close} (107행)                                                       → 부모가 준 close 동작 참조를 요소에 바로 단다(동작 없음)
//   프리셋 줄 onclick (changeToPreset(i); close(). 138-143행)                              → select (인자 index, close)
//   비교 단추 onclick (handleDiffMode(i). 205-209행, 함수 72-91행)                          → toggleDiff
//   복사 단추 onclick (copyPreset(i). 216-218행)                                           → copy
//   내보내기 단추 onclick (alertCardExport('preset') 뒤 downloadPreset 이나 허브 창. 226-236행) → exportPreset
//   지우기 단추 onclick (244-259행)                                                        → remove
//   이름 칸 bind:value={DBState.db.botPresets[i].name} (192행)                             → setName
//   '+' 단추 onclick (새 프리셋. 295-303행)                                                → add
//   올리기 단추 onclick (importPreset(). 305-307행)                                        → importPreset
//   연필 단추 onclick (editMode = !editMode. 310-312행)                                    → toggleEdit
//   비교 창의 onClose={closeDiff} (321-324행, 함수 93-98행)                                → closeDiff
//   줄의 ondragstart 의 isDragging = true (148-165행)                                      → dragStart (dataTransfer 와 끄는 그림은 data-client)
//   줄의 ondragend (166-169행)                                                            → dragEnd
//   줄의 ondragover 의 dragOverIndex (170-186행)                                          → dragOverItem (줄의 위치와 높이는 data-measure)
//   구분선의 ondragover (120-128행, 276-284행)                                             → dragOverDivider
//   구분선의 ondragleave (129-131행, 285-287행)                                            → dragLeave
//   구분선의 ondrop (132-135행, 288-291행)                                                 → dropDivider (handlePresetDrop 의 movePreset(함수 28-52행)과 dragOverIndex = -1)
//   줄의 ondrop (187-190행)                                                               → dropItem
//
// 끌어서 순서 바꾸기(48-70, 117-135, 144-190, 272-292행)에서 브라우저가 하는 일(dataTransfer.setData·effectAllowed, 끌기 중 dropEffect, 끄는 그림)은 요소의 data-client 말투(drag-set-data, drop-effect)가 하고,
// 끌기 종류를 가리는 isPresetDrag 는 요소의 data-dragtype 조건이 한다(서버도 입력의 종류 목록으로 한 번 더 가린다). 줄의 위·아래 절반은 요소의 위치와 높이(data-measure="self")와 clientY 로 가른다.
// 원본의 isDragging, dragOverIndex 는 끌기 중의 화면 상태라 지역 상태(기본 false, -1)이다.
//
// 내보내기는 AGENTS.md '연결할 때 지킬 것'대로 Clock 의 시각을 넘기고, 실패하면 오류만 알리고 끝낸다(성공 알림을 띄우지 않고 파일을 내려 주지 않는다).
// 허브로 올리기(type 'realm')는 원본처럼 ShowRealmFrameStore 에 `preset:<번호>` 를 넣는다.
import type { botPreset } from '../../../../domain/botpreset'
import type { Database } from '../../../../domain/database'
import { changeToPreset, copyPreset, saveCurrentPreset } from '../../../../domain/preset'
import { prebuiltPresets } from '../../../../domain/presetTemplates'
import { exportPresetRisup } from '../../../../formats/preset/presetFile'
import type { Clock } from '../../../../ports/clock'
import type { Logger } from '../../../../ports/logger'
import { safeStructuredClone } from '../../../../shared/clone'
import type { LanguageTable } from '../../../../shared/lang'
import { importPresetFromFile } from '../../../import/importPreset'
import { ActionInputError } from '../../../session/actions'
import type { ActionRegistry } from '../../../session/actions'
import type { LocalStateAccess } from '../../../session/localState'
import type { Session } from '../../../session/session'
import type { DownloadFile, PickedFile } from '../../../shared/fileTransfer'
import { isRecord, parseActionRef, parseInputMeasures, parseNone, parseText, requireMeasure } from '../../core/args'
import { callActionRef } from '../../core/callRef'
import type { ActionRef } from '../../core/callRef'

export const BOTPRESET = 'lib/Setting/botpreset.svelte'

export const BOTPRESET_ACTION = {
    select: `${BOTPRESET}#select`,
    toggleDiff: `${BOTPRESET}#toggleDiff`,
    copy: `${BOTPRESET}#copy`,
    exportPreset: `${BOTPRESET}#exportPreset`,
    remove: `${BOTPRESET}#remove`,
    setName: `${BOTPRESET}#setName`,
    add: `${BOTPRESET}#add`,
    importPreset: `${BOTPRESET}#importPreset`,
    toggleEdit: `${BOTPRESET}#toggleEdit`,
    closeDiff: `${BOTPRESET}#closeDiff`,
    dragStart: `${BOTPRESET}#dragStart`,
    dragEnd: `${BOTPRESET}#dragEnd`,
    dragOverItem: `${BOTPRESET}#dragOverItem`,
    dragOverDivider: `${BOTPRESET}#dragOverDivider`,
    dragLeave: `${BOTPRESET}#dragLeave`,
    dropItem: `${BOTPRESET}#dropItem`,
    dropDivider: `${BOTPRESET}#dropDivider`,
} as const

// 원본 botpreset.svelte:13-23 의 $state
export function botpresetLocalState(local: LocalStateAccess) {
    return {
        editMode: local.store(BOTPRESET, 'editMode', () => false),
        isDragging: local.store(BOTPRESET, 'isDragging', () => false),
        dragOverIndex: local.store(BOTPRESET, 'dragOverIndex', () => -1),
        showDiffModal: local.store(BOTPRESET, 'showDiffModal', () => false),
        selectedDiffPreset: local.store<number | null>(BOTPRESET, 'selectedDiffPreset', () => null),
        firstPresetId: local.store<number | null>(BOTPRESET, 'firstPresetId', () => null),
        secondPresetId: local.store<number | null>(BOTPRESET, 'secondPresetId', () => null),
    }
}

export interface BotpresetActionDeps {
    logger: Logger
    getDatabase: () => Database
    getLanguage: () => LanguageTable
    clock: Clock
    // 프리셋 틀. 프리셋 가져오기에 넘기는 같은 객체(AGENTS.md 연결할 때 지킬 것)
    presetTemplate: botPreset
    // 원본 selectSingleFile(accept). 사용자가 브라우저에서 파일을 고르게 한다. 고르지 않았으면 빈 목록.
    pickFiles: (session: Session, accept: string[]) => Promise<PickedFile[]>
    // 원본 downloadFile
    download: (session: Session, file: DownloadFile) => void
}

interface IndexArgs {
    index: number
}

function parseIndexArgs(raw: unknown): IndexArgs {
    if (!isRecord(raw) || typeof raw.index !== 'number' || !Number.isInteger(raw.index) || raw.index < 0) {
        throw new ActionInputError('index 가 0 이상의 정수가 아니다')
    }
    return { index: raw.index }
}

interface SelectArgs extends IndexArgs {
    close: ActionRef | null
}

function parseSelectArgs(raw: unknown): SelectArgs {
    const { index } = parseIndexArgs(raw)
    return { index, close: parseActionRef((raw as Record<string, unknown>).close) }
}

// 원본: reference/src/ts/dragTypes.ts (RISU_PRESET_DRAG_TYPE)
export const RISU_PRESET_DRAG_TYPE = 'application/x-risu-preset-drag'

// 원본: reference/src/lib/Setting/botpreset.svelte:51-53 (isPresetDrag). 브라우저의 dataTransfer.types 를 input.fields.dataTransferTypes 로 받아 가린다.
function isPresetDrag(types: readonly string[]): boolean {
    return types.includes(RISU_PRESET_DRAG_TYPE)
}

function parseDragTypes(raw: unknown): string[] {
    if (!isRecord(raw) || !isRecord(raw.fields)) {
        throw new ActionInputError('끌기 입력이 틀렸다')
    }
    const types = raw.fields.dataTransferTypes
    if (!Array.isArray(types) || !types.every((t) => typeof t === 'string')) {
        throw new ActionInputError('dataTransferTypes 가 글 목록이 아니다')
    }
    return types as string[]
}

interface DragTypesInput {
    types: string[]
}

function parseDragTypesInput(raw: unknown): DragTypesInput {
    return { types: parseDragTypes(raw) }
}

// 줄의 dragover 입력: { value, fields: { dataTransferTypes, clientY }, measures: { self: { top, height, ... } } }
interface ItemDragOverInput extends DragTypesInput {
    clientY: number
    rectTop: number
    rectHeight: number
}

function parseItemDragOverInput(raw: unknown): ItemDragOverInput {
    const types = parseDragTypes(raw)
    const clientY = (raw as { fields: Record<string, unknown> }).fields.clientY
    if (typeof clientY !== 'number' || !Number.isFinite(clientY)) {
        throw new ActionInputError('clientY 가 숫자가 아니다')
    }
    const self = requireMeasure(parseInputMeasures(raw), 'self')
    return { types, clientY, rectTop: self.top, rectHeight: self.height }
}

// drop 입력: { value, fields: { dataTransferTypes, dragData } }. dragData 는 요소의 data-dragtype 종류로 브라우저가 읽은 값이다.
interface DropInput extends DragTypesInput {
    dragData: string | null
}

function parseDropInput(raw: unknown): DropInput {
    const types = parseDragTypes(raw)
    const dragData = (raw as { fields: Record<string, unknown> }).fields.dragData
    if (dragData !== null && typeof dragData !== 'string') {
        throw new ActionInputError('dragData 가 글이 아니다')
    }
    return { types, dragData }
}

// 원본: reference/src/lib/Setting/botpreset.svelte:61-69 (handlePresetDrop). 끌기 종류가 맞지 않으면 아무것도 하지 않는다.
function handlePresetDrop(db: Database, input: DropInput, targetIndex: number, notifyDatabaseChanged: () => void): void {
    if (!isPresetDrag(input.types)) {
        return
    }
    const sourceIndex = parseInt(input.dragData || '0')
    if (movePreset(db, sourceIndex, targetIndex)) {
        notifyDatabaseChanged()
    }
}

// 원본: reference/src/lib/Setting/botpreset.svelte:28-52 (movePreset)
export function movePreset(db: Pick<Database, 'botPresets' | 'botPresetsId'>, fromIndex: number, toIndex: number): boolean {
    if (fromIndex === toIndex) return false
    if (fromIndex < 0 || toIndex < 0 || fromIndex >= db.botPresets.length || toIndex > db.botPresets.length) return false

    const botPresets = [...db.botPresets]
    const movedItem = botPresets.splice(fromIndex, 1)[0]
    if (!movedItem) return false

    const adjustedToIndex = fromIndex < toIndex ? toIndex - 1 : toIndex
    botPresets.splice(adjustedToIndex, 0, movedItem)

    const currentId = db.botPresetsId
    if (currentId === fromIndex) {
        db.botPresetsId = adjustedToIndex
    } else if (fromIndex < currentId && adjustedToIndex >= currentId) {
        db.botPresetsId = currentId - 1
    } else if (fromIndex > currentId && adjustedToIndex <= currentId) {
        db.botPresetsId = currentId + 1
    }

    db.botPresets = botPresets
    return true
}

export function registerBotpresetActions(registry: ActionRegistry, deps: BotpresetActionDeps): void {
    const A = BOTPRESET_ACTION

    // 원본 138-143행
    registry.register<SelectArgs, null>({
        name: A.select,
        parseArgs: parseSelectArgs,
        parseInput: parseNone,
        async run({ session, args, notifyDatabaseChanged }) {
            if (botpresetLocalState(session.local).editMode.get()) {
                return
            }
            const db = deps.getDatabase()
            // 화면과 어긋난 채 눌린(목록이 줄어든) 줄은 무시한다.
            if (args.index >= db.botPresets.length) {
                return
            }
            changeToPreset(db, args.index)
            notifyDatabaseChanged()
            await callActionRef(registry, deps.logger, session, 'Botpreset', args.close, null)
        },
    })

    // 원본 72-91행 (handleDiffMode)
    registry.register<IndexArgs, null>({
        name: A.toggleDiff,
        parseArgs: parseIndexArgs,
        parseInput: parseNone,
        touchesDatabase: false,
        run({ session, args }) {
            const s = botpresetLocalState(session.local)
            const id = args.index
            if (s.selectedDiffPreset.get() === id) {
                s.selectedDiffPreset.set(null)
                s.firstPresetId.set(null)
                s.secondPresetId.set(null)
                return
            }

            s.selectedDiffPreset.set(id)

            if (s.firstPresetId.get() === null) {
                s.firstPresetId.set(id)
                s.secondPresetId.set(null)
                return
            }

            s.secondPresetId.set(id)
            s.selectedDiffPreset.set(null)
            s.showDiffModal.set(true)
        },
    })

    // 원본 93-98행 (closeDiff)
    registry.register<null, null>({
        name: A.closeDiff,
        parseArgs: parseNone,
        parseInput: parseNone,
        touchesDatabase: false,
        run({ session }) {
            const s = botpresetLocalState(session.local)
            s.showDiffModal.set(false)
            s.firstPresetId.set(null)
            s.secondPresetId.set(null)
            s.selectedDiffPreset.set(null)
        },
    })

    // 원본 216-218행
    registry.register<IndexArgs, null>({
        name: A.copy,
        parseArgs: parseIndexArgs,
        parseInput: parseNone,
        run({ args, notifyDatabaseChanged }) {
            const db = deps.getDatabase()
            if (args.index >= db.botPresets.length) {
                return
            }
            copyPreset(db, args.index)
            notifyDatabaseChanged()
        },
    })

    // 원본 226-236행, database.svelte.ts:2334-2380 (downloadPreset 의 'risupreset' 갈래)
    registry.register<IndexArgs, null>({
        name: A.exportPreset,
        parseArgs: parseIndexArgs,
        parseInput: parseNone,
        async run({ session, args, notifyDatabaseChanged }) {
            const data = await session.dialog.alertCardExport('preset')
            if (data.type === '') {
                try {
                    const db = deps.getDatabase()
                    saveCurrentPreset(db)
                    notifyDatabaseChanged('botPresets')
                    const result = await exportPresetRisup(db.botPresets[args.index], deps.clock.now())
                    deps.download(session, { name: result.fileName, data: result.buf })
                    session.dialog.alertNormal(deps.getLanguage().successExport)
                } catch (error) {
                    deps.logger.error('프리셋 내보내기 실패', error)
                    session.dialog.alertError(error as Error)
                }
            }
            if (data.type === 'realm') {
                session.stores.ShowRealmFrameStore.set(`preset:${args.index}`)
            }
        },
    })

    // 원본 244-259행
    registry.register<IndexArgs, null>({
        name: A.remove,
        parseArgs: parseIndexArgs,
        parseInput: parseNone,
        async run({ session, args, notifyDatabaseChanged }) {
            const before = deps.getDatabase()
            if (args.index >= before.botPresets.length) {
                return
            }
            const language = deps.getLanguage()
            if (before.botPresets.length === 1) {
                session.dialog.alertError(language.errors.onlyOneChat)
                return
            }
            const name = before.botPresets[args.index].name
            const d = await session.dialog.alertConfirm(`${language.removeConfirm}${name}`)
            if (d) {
                const db = deps.getDatabase()
                changeToPreset(db, 0)
                const botPresets = db.botPresets
                botPresets.splice(args.index, 1)
                db.botPresets = botPresets
                changeToPreset(db, 0, false)
                notifyDatabaseChanged()
            }
        },
    })

    // 원본 192행
    registry.register<IndexArgs, string>({
        name: A.setName,
        parseArgs: parseIndexArgs,
        parseInput: parseText,
        run({ args, input, notifyDatabaseChanged }) {
            const db = deps.getDatabase()
            if (args.index >= db.botPresets.length) {
                return
            }
            db.botPresets[args.index].name = input
            notifyDatabaseChanged('botPresets')
        },
    })

    // 원본 295-303행
    registry.register<null, null>({
        name: A.add,
        parseArgs: parseNone,
        parseInput: parseNone,
        run({ notifyDatabaseChanged }) {
            const db = deps.getDatabase()
            const botPresets = db.botPresets
            const newPreset = safeStructuredClone(prebuiltPresets.OAI2)
            newPreset.name = `New Preset`
            botPresets.push(newPreset)
            db.botPresets = botPresets
            notifyDatabaseChanged('botPresets')
        },
    })

    // 원본 305-307행, database.svelte.ts:2385-2394 (importPreset 의 파일 고르기)
    registry.register<null, null>({
        name: A.importPreset,
        parseArgs: parseNone,
        parseInput: parseNone,
        async run({ session, notifyDatabaseChanged }) {
            const f = (await deps.pickFiles(session, ['json', 'preset', 'risupreset', 'risup']))[0]
            if (!f) {
                return
            }
            await importPresetFromFile({ db: deps.getDatabase(), presetTemplate: deps.presetTemplate }, f)
            notifyDatabaseChanged('botPresets')
        },
    })

    // 원본 310-312행
    registry.register<null, null>({
        name: A.toggleEdit,
        parseArgs: parseNone,
        parseInput: parseNone,
        touchesDatabase: false,
        run({ session }) {
            const editMode = botpresetLocalState(session.local).editMode
            editMode.set(!editMode.get())
        },
    })

    // 원본 148-165행. 줄의 ondragstart 가 하는 서버 쪽 일(isDragging = true). dataTransfer 와 끄는 그림은 요소의 data-client 가 한다.
    registry.register<null, null>({
        name: A.dragStart,
        parseArgs: parseNone,
        parseInput: parseNone,
        touchesDatabase: false,
        run({ session }) {
            if (botpresetLocalState(session.local).editMode.get()) {
                return
            }
            botpresetLocalState(session.local).isDragging.set(true)
        },
    })

    // 원본 166-169행 (ondragend)
    registry.register<null, null>({
        name: A.dragEnd,
        parseArgs: parseNone,
        parseInput: parseNone,
        touchesDatabase: false,
        run({ session }) {
            const s = botpresetLocalState(session.local)
            s.isDragging.set(false)
            s.dragOverIndex.set(-1)
        },
    })

    // 원본 170-186행 (줄의 ondragover). 줄의 위쪽 절반이면 이 순번, 아래쪽 절반이면 다음 순번. 위치와 높이는 브라우저가 재어 보낸다.
    registry.register<IndexArgs, ItemDragOverInput>({
        name: A.dragOverItem,
        parseArgs: parseIndexArgs,
        parseInput: parseItemDragOverInput,
        touchesDatabase: false,
        run({ session, args, input }) {
            if (!isPresetDrag(input.types)) {
                return
            }
            const elementCenter = input.rectTop + input.rectHeight / 2
            botpresetLocalState(session.local).dragOverIndex.set(input.clientY < elementCenter ? args.index : args.index + 1)
        },
    })

    // 원본 120-128행, 276-284행 (구분선의 ondragover)
    registry.register<IndexArgs, DragTypesInput>({
        name: A.dragOverDivider,
        parseArgs: parseIndexArgs,
        parseInput: parseDragTypesInput,
        touchesDatabase: false,
        run({ session, args, input }) {
            if (!isPresetDrag(input.types)) {
                return
            }
            botpresetLocalState(session.local).dragOverIndex.set(args.index)
        },
    })

    // 원본 129-131행, 285-287행 (구분선의 ondragleave)
    registry.register<null, null>({
        name: A.dragLeave,
        parseArgs: parseNone,
        parseInput: parseNone,
        touchesDatabase: false,
        run({ session }) {
            botpresetLocalState(session.local).dragOverIndex.set(-1)
        },
    })

    // 원본 132-135행, 288-291행 (구분선의 ondrop: handlePresetDrop(그 구분선의 순번)). 끌기 데이터는 브라우저가 읽어 보낸다.
    registry.register<IndexArgs, DropInput>({
        name: A.dropDivider,
        parseArgs: parseIndexArgs,
        parseInput: parseDropInput,
        run({ session, args, input, notifyDatabaseChanged }) {
            handlePresetDrop(deps.getDatabase(), input, args.index, notifyDatabaseChanged)
            botpresetLocalState(session.local).dragOverIndex.set(-1)
        },
    })

    // 원본 187-190행 (줄의 ondrop: handlePresetDrop(dragOverIndex))
    registry.register<null, DropInput>({
        name: A.dropItem,
        parseArgs: parseNone,
        parseInput: parseDropInput,
        run({ session, input, notifyDatabaseChanged }) {
            const s = botpresetLocalState(session.local)
            handlePresetDrop(deps.getDatabase(), input, s.dragOverIndex.get(), notifyDatabaseChanged)
            s.dragOverIndex.set(-1)
        },
    })
}
