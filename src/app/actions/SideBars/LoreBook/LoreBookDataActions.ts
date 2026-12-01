// 로어북 항목 하나(원본 reference/src/lib/SideBars/LoreBook/LoreBookData.svelte)의 이벤트 핸들러에 해당하는 동작.
//
// 원본 핸들러 → 동작
//   머리 단추 onclick (110-120행: secondkey 를 채우고 열림/닫힘을 부모에 알린다)                 → toggle
//   해/링크 단추 onclick (138-147행: alwaysActive 를 뒤집는다. 폴더면 자식도 함께)               → toggleAlwaysActive
//   X 단추 onclick (155-174행: 확인창을 거쳐 지운다)                                            → remove
//   자식 항목의 책 단추 onclick (178행: alertMd(childLoreDesc))                                  → childDesc
//   자식 항목의 X 단추 onclick (182-192행: 확인창을 거쳐 지운다)                                 → childRemove
//   폴더의 '+' 단추 onclick (206-220행: 폴더에 새 항목을 넣는다)                                 → addChild
//   이름·키·보조키·내용·삽입순서·확률·alwaysActive·selective·useRegex 의 bind (199, 226, 231, 236, 243, 255, 258, 265, 274, 280행) → setField
//   확률 칸의 onChange (243-250행: 0~100 으로 자른다)                                            → clampActivationPercent
//   '채팅에서 항상 활성' 체크의 onChange (269행: 채팅의 localLore 에 넣거나 뺀다)                  → toggleLocalActive
//
// 원본의 value 는 부모가 bind:value={배열[순번]} 으로 묶어 준 항목이다. 서버판은 요소의 동작 인자에 배열의 출처(source)와 순번(index)을 싣고,
// 동작이 DB 에서 그 배열을 다시 찾아 항목을 고친다. 화면과 서버의 상태가 어긋난 채 눌린(순번이 배열 밖) 동작은 무시한다.
import type { Database } from '../../../../domain/database'
import type { loreBook } from '../../../../domain/lorebook'
import type { IdGenerator } from '../../../../ports/id'
import type { Logger } from '../../../../ports/logger'
import type { LanguageTable } from '../../../../shared/lang'
import { ActionInputError } from '../../../session/actions'
import type { ActionRegistry, ActionValue } from '../../../session/actions'
import type { Session } from '../../../session/session'
import { callActionRef } from '../../core/callRef'
import type { ActionRef } from '../../core/callRef'
import { isRecord, parseActionRef, parseBoolean, parseNone } from '../../core/args'
import { resolveLoreBookArray, sourceField } from './LoreBookListActions'
import type { LoreBookSource } from './LoreBookListActions'

export const LOREBOOK_DATA = 'lib/SideBars/LoreBook/LoreBookData.svelte'

export const LOREBOOK_DATA_ACTION = {
    toggle: `${LOREBOOK_DATA}#toggle`,
    toggleAlwaysActive: `${LOREBOOK_DATA}#toggleAlwaysActive`,
    remove: `${LOREBOOK_DATA}#remove`,
    childDesc: `${LOREBOOK_DATA}#childDesc`,
    childRemove: `${LOREBOOK_DATA}#childRemove`,
    addChild: `${LOREBOOK_DATA}#addChild`,
    setField: `${LOREBOOK_DATA}#setField`,
    clampActivationPercent: `${LOREBOOK_DATA}#clampActivationPercent`,
    toggleLocalActive: `${LOREBOOK_DATA}#toggleLocalActive`,
} as const

// 원본이 bind:value 로 묶어 고치던 칸. 이 이름 밖의 칸은 받지 않는다.
const FIELD_KINDS = {
    comment: 'string',
    key: 'string',
    secondkey: 'string',
    content: 'string',
    activationPercent: 'number',
    insertorder: 'number',
    alwaysActive: 'boolean',
    selective: 'boolean',
    useRegex: 'boolean',
} as const

type FieldName = keyof typeof FIELD_KINDS

export interface LoreBookDataActionDeps {
    logger: Logger
    getDatabase: () => Database
    getLanguage: () => LanguageTable
    ids: Pick<IdGenerator, 'uuid'>
}

// 원본: reference/src/ts/storage/database.svelte.ts:773-776 (getCurrentChat)
export function currentChat(db: Database, session: Session) {
    const char = db.characters[session.stores.selectedCharID.get()]
    return char ? char.chats?.[char.chatPage] : undefined
}

// 원본: reference/src/lib/SideBars/LoreBook/LoreBookData.svelte:52-54 (isLocallyActivated)
export function isLocallyActivated(db: Database, session: Session, book: loreBook): boolean {
    if (!book.id) {
        return false
    }
    return currentChat(db, session)?.localLore?.some((e) => e.id === book.id) ?? false
}

// 원본: reference/src/lib/SideBars/LoreBook/LoreBookData.svelte:88-95 (getParentLoreName)
export function getParentLoreName(db: Database, session: Session, book: loreBook): string | undefined {
    if (book.mode !== 'child') {
        return undefined
    }
    const char = db.characters[session.stores.selectedCharID.get()]
    const value = char?.globalLore?.find((e) => e.id === book.id)
    if (value) {
        return value.comment.length === 0 ? (value.key.length === 0 ? 'Unnamed Lore' : value.key) : value.comment
    }
    return undefined
}

// 원본: reference/src/lib/SideBars/LoreBook/LoreBookData.svelte:55-72 (activateLocally)
export function activateLocally(db: Database, session: Session, book: loreBook, newId: () => string): void {
    if (!book.id) {
        book.id = newId()
    }
    const chat = currentChat(db, session)
    if (!chat) {
        return
    }
    const childLore: loreBook = {
        key: '',
        comment: '',
        content: '',
        mode: 'child',
        insertorder: 100,
        alwaysActive: true,
        secondkey: '',
        selective: false,
        id: book.id,
    }
    chat.localLore.push(childLore)
}

// 원본: reference/src/lib/SideBars/LoreBook/LoreBookData.svelte:73-80 (deactivateLocally)
export function deactivateLocally(db: Database, session: Session, book: loreBook): void {
    if (!book.id) {
        return
    }
    const chat = currentChat(db, session)
    if (!chat) {
        return
    }
    const childLore = chat.localLore?.find((e) => e.id === book.id)
    if (childLore) {
        chat.localLore = chat.localLore.filter((e) => e.id !== book.id)
    }
}

function parseIndex(raw: unknown): number {
    if (typeof raw !== 'number' || !Number.isInteger(raw) || raw < 0) {
        throw new ActionInputError('index 가 0 이상의 정수가 아니다')
    }
    return raw
}

function parseSource(raw: unknown): LoreBookSource {
    if (!isRecord(raw)) {
        throw new ActionInputError('source 가 객체가 아니다')
    }
    if (raw.kind === 'module') {
        if (typeof raw.id !== 'string') {
            throw new ActionInputError('module id 가 글자가 아니다')
        }
        return { kind: 'module', id: raw.id }
    }
    if (raw.kind === 'global') {
        return { kind: 'global' }
    }
    if (raw.kind === 'character') {
        if (raw.submenu !== 0 && raw.submenu !== 1) {
            throw new ActionInputError('submenu 가 0 또는 1 이 아니다')
        }
        return { kind: 'character', submenu: raw.submenu }
    }
    throw new ActionInputError('source.kind 가 틀렸다')
}

interface IndexSourceArgs {
    index: number
    source: LoreBookSource
}

function parseIndexSourceArgs(raw: unknown): IndexSourceArgs {
    if (!isRecord(raw)) {
        throw new ActionInputError('인자가 틀렸다')
    }
    return { index: parseIndex(raw.index), source: parseSource(raw.source) }
}

interface ToggleArgs extends IndexSourceArgs {
    isOpen: boolean
    onOpen: ActionRef | null
    onClose: ActionRef | null
}

function parseToggleArgs(raw: unknown): ToggleArgs {
    const base = parseIndexSourceArgs(raw)
    const record = raw as Record<string, unknown>
    if (typeof record.isOpen !== 'boolean') {
        throw new ActionInputError('isOpen 이 참/거짓이 아니다')
    }
    return { ...base, isOpen: record.isOpen, onOpen: parseActionRef(record.onOpen), onClose: parseActionRef(record.onClose) }
}

interface RemoveArgs extends IndexSourceArgs {
    isOpen: boolean
    onClose: ActionRef | null
    onRemove: ActionRef | null
}

function parseRemoveArgs(raw: unknown): RemoveArgs {
    const base = parseIndexSourceArgs(raw)
    const record = raw as Record<string, unknown>
    if (typeof record.isOpen !== 'boolean') {
        throw new ActionInputError('isOpen 이 참/거짓이 아니다')
    }
    return { ...base, isOpen: record.isOpen, onClose: parseActionRef(record.onClose), onRemove: parseActionRef(record.onRemove) }
}

interface SetFieldArgs extends IndexSourceArgs {
    field: FieldName
}

function parseSetFieldArgs(raw: unknown): SetFieldArgs {
    const base = parseIndexSourceArgs(raw)
    const field = (raw as Record<string, unknown>).field
    if (typeof field !== 'string' || !Object.hasOwn(FIELD_KINDS, field)) {
        throw new ActionInputError('field 가 목록에 없다')
    }
    return { ...base, field: field as FieldName }
}

// 칸의 종류에 맞는 입력인지 검사한다. 숫자 칸은 비면 null 이다(원본 NumberInput 의 bind:value).
function parseFieldInput(field: FieldName, raw: unknown): string | number | boolean | null {
    const kind = FIELD_KINDS[field]
    if (kind === 'string') {
        if (typeof raw !== 'string') {
            throw new ActionInputError('글이 아니다')
        }
        return raw
    }
    if (kind === 'boolean') {
        if (typeof raw !== 'boolean') {
            throw new ActionInputError('참/거짓이 아니다')
        }
        return raw
    }
    if (raw === null || raw === undefined) {
        return null
    }
    if (typeof raw !== 'number' || !Number.isFinite(raw)) {
        throw new ActionInputError('숫자가 아니다')
    }
    return raw
}

// 원본: reference/src/lib/SideBars/LoreBook/LoreBookData.svelte:46-50, 52-95, 110-283 (핸들러 전부)
export function registerLoreBookDataActions(registry: ActionRegistry, deps: LoreBookDataActionDeps): void {
    const A = LOREBOOK_DATA_ACTION
    const find = (session: Session, args: IndexSourceArgs): loreBook | null => {
        const array = resolveLoreBookArray(deps.getDatabase(), session, args.source)
        if (!array || args.index >= array.length) {
            return null
        }
        return array[args.index]
    }

    // 원본 110-120행. secondkey 를 채운 뒤 열림/닫힘을 부모에 알린다.
    registry.register<ToggleArgs, null>({
        name: A.toggle,
        parseArgs: parseToggleArgs,
        parseInput: parseNone,
        async run({ session, args, notifyDatabaseChanged }) {
            const book = find(session, args)
            if (!book) {
                return
            }
            if (book.secondkey === undefined) {
                book.secondkey = ''
                notifyDatabaseChanged(sourceField(args.source))
            }
            const isDetail = book.mode !== 'folder'
            await callActionRef(registry, deps.logger, session, 'LoreBookData', args.isOpen ? args.onClose : args.onOpen, isDetail)
        },
    })

    // 원본 138-147행
    registry.register<IndexSourceArgs, null>({
        name: A.toggleAlwaysActive,
        parseArgs: parseIndexSourceArgs,
        parseInput: parseNone,
        run({ session, args, notifyDatabaseChanged }) {
            const book = find(session, args)
            if (!book) {
                return
            }
            const array = resolveLoreBookArray(deps.getDatabase(), session, args.source)
            if (!array) {
                return
            }
            if (book.mode === 'folder') {
                for (let i = 0; i < array.length; i++) {
                    if (array[i].folder === book.key) {
                        array[i].alwaysActive = !book.alwaysActive
                    }
                }
            }
            book.alwaysActive = !book.alwaysActive
            notifyDatabaseChanged(sourceField(args.source))
        },
    })

    // 원본 155-174행
    registry.register<RemoveArgs, null>({
        name: A.remove,
        parseArgs: parseRemoveArgs,
        parseInput: parseNone,
        async run({ session, args, notifyDatabaseChanged }) {
            const book = find(session, args)
            if (!book) {
                return
            }
            const array = resolveLoreBookArray(deps.getDatabase(), session, args.source)
            if (!array) {
                return
            }
            const language = deps.getLanguage()
            let shouldRemove = true
            if (book.mode === 'folder' && array.some((e) => e.folder === book.key)) {
                const firstConfirm = await session.dialog.alertConfirm(language.folderRemoveConfirm)
                if (!firstConfirm) {
                    shouldRemove = false
                }
            }
            if (shouldRemove) {
                const secondConfirm = await session.dialog.alertConfirm(language.removeConfirm + (book.comment || 'Unnamed Folder'))
                if (secondConfirm) {
                    if (!args.isOpen) {
                        await callActionRef(registry, deps.logger, session, 'LoreBookData', args.onClose, true)
                    }
                    deactivateLocally(deps.getDatabase(), session, book)
                    notifyDatabaseChanged('characters')
                    await callActionRef(registry, deps.logger, session, 'LoreBookData', args.onRemove, null)
                }
            }
        },
    })

    // 원본 178행
    registry.register<null, null>({
        name: A.childDesc,
        parseArgs: parseNone,
        parseInput: parseNone,
        touchesDatabase: false,
        run({ session }) {
            session.dialog.alertMd(deps.getLanguage().childLoreDesc)
        },
    })

    // 원본 182-192행
    registry.register<RemoveArgs, null>({
        name: A.childRemove,
        parseArgs: parseRemoveArgs,
        parseInput: parseNone,
        async run({ session, args }) {
            const book = find(session, args)
            if (!book) {
                return
            }
            const d = await session.dialog.alertConfirm(deps.getLanguage().removeConfirm + getParentLoreName(deps.getDatabase(), session, book))
            if (d) {
                if (!args.isOpen) {
                    await callActionRef(registry, deps.logger, session, 'LoreBookData', args.onClose, true)
                }
                await callActionRef(registry, deps.logger, session, 'LoreBookData', args.onRemove, null)
            }
        },
    })

    // 원본 206-220행
    registry.register<IndexSourceArgs, null>({
        name: A.addChild,
        parseArgs: parseIndexSourceArgs,
        parseInput: parseNone,
        run({ session, args, notifyDatabaseChanged }) {
            const book = find(session, args)
            if (!book) {
                return
            }
            const array = resolveLoreBookArray(deps.getDatabase(), session, args.source)
            if (!array) {
                return
            }
            array.push({
                key: '',
                comment: '',
                content: '',
                mode: 'normal',
                insertorder: 100,
                alwaysActive: true,
                secondkey: '',
                selective: false,
                folder: book.key,
            })
            notifyDatabaseChanged(sourceField(args.source))
        },
    })

    // 원본 199, 226, 231, 236, 243, 255, 258, 265, 274, 280행 (bind:value·bind:check)
    registry.register<SetFieldArgs, ActionValue>({
        name: A.setField,
        parseArgs: parseSetFieldArgs,
        run({ session, args, input, notifyDatabaseChanged }) {
            const book = find(session, args)
            if (!book) {
                return
            }
            const value = parseFieldInput(args.field, input)
            ;(book as unknown as Record<string, unknown>)[args.field] = value
            notifyDatabaseChanged(sourceField(args.source))
        },
    })

    // 원본 243-250행
    registry.register<IndexSourceArgs, ActionValue>({
        name: A.clampActivationPercent,
        parseArgs: parseIndexSourceArgs,
        run({ session, args, notifyDatabaseChanged }) {
            const book = find(session, args)
            if (!book) {
                return
            }
            const percent = book.activationPercent
            if (percent === undefined || Number.isNaN(percent) || !percent || percent < 0) {
                book.activationPercent = 0
            }
            if ((book.activationPercent as number) > 100) {
                book.activationPercent = 100
            }
            notifyDatabaseChanged(sourceField(args.source))
        },
    })

    // 원본 269행
    registry.register<IndexSourceArgs, boolean>({
        name: A.toggleLocalActive,
        parseArgs: parseIndexSourceArgs,
        parseInput: parseBoolean,
        run({ session, args, input, notifyDatabaseChanged }) {
            const book = find(session, args)
            if (!book) {
                return
            }
            if (input) {
                activateLocally(deps.getDatabase(), session, book, () => deps.ids.uuid())
            } else {
                deactivateLocally(deps.getDatabase(), session, book)
            }
            notifyDatabaseChanged('characters')
        },
    })
}
