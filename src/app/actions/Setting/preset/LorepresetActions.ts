// 로어북 목록 창(원본 reference/src/lib/Setting/lorepreset.svelte)의 이벤트 핸들러에 해당하는 동작과 지역 상태.
//
// 원본 핸들러 → 동작
//   ✖ 단추 onclick={close} (18행)                                       → 부모가 준 close 동작 참조를 요소에 바로 단다(동작 없음)
//   로어북 줄 onclick (editMode 가 아니면 loreBookPage = ind. 24-28행)    → select
//   이름 칸 bind:value={DBState.db.loreBook[ind].name} (30행)             → setName
//   지우기 단추 onclick (35-48행)                                         → remove
//   '+' 단추 onclick (새 로어북. 58-68행)                                 → add
//   연필 단추 onclick (editMode = !editMode. 70-72행)                     → toggleEdit
import type { Database } from '../../../../domain/database'
import type { Logger } from '../../../../ports/logger'
import type { LanguageTable } from '../../../../shared/lang'
import { ActionInputError } from '../../../session/actions'
import type { ActionRegistry } from '../../../session/actions'
import type { LocalStateAccess } from '../../../session/localState'
import { isRecord, parseNone, parseText } from '../../core/args'

export const LOREPRESET = 'lib/Setting/lorepreset.svelte'

export const LOREPRESET_ACTION = {
    select: `${LOREPRESET}#select`,
    setName: `${LOREPRESET}#setName`,
    remove: `${LOREPRESET}#remove`,
    add: `${LOREPRESET}#add`,
    toggleEdit: `${LOREPRESET}#toggleEdit`,
} as const

// 원본 lorepreset.svelte:5 의 $state editMode
export function lorepresetLocalState(local: LocalStateAccess) {
    return {
        editMode: local.store(LOREPRESET, 'editMode', () => false),
    }
}

export interface LorepresetActionDeps {
    logger: Logger
    getDatabase: () => Database
    getLanguage: () => LanguageTable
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

export function registerLorepresetActions(registry: ActionRegistry, deps: LorepresetActionDeps): void {
    const A = LOREPRESET_ACTION

    registry.register<IndexArgs, null>({
        name: A.select,
        parseArgs: parseIndexArgs,
        parseInput: parseNone,
        run({ session, args, notifyDatabaseChanged }) {
            if (lorepresetLocalState(session.local).editMode.get()) {
                return
            }
            const db = deps.getDatabase()
            // 화면과 어긋난 채 눌린(목록이 줄어든) 줄은 무시한다.
            if (args.index >= db.loreBook.length) {
                return
            }
            db.loreBookPage = args.index
            notifyDatabaseChanged('loreBookPage')
        },
    })

    registry.register<IndexArgs, string>({
        name: A.setName,
        parseArgs: parseIndexArgs,
        parseInput: parseText,
        run({ args, input, notifyDatabaseChanged }) {
            const db = deps.getDatabase()
            if (args.index >= db.loreBook.length) {
                return
            }
            db.loreBook[args.index].name = input
            notifyDatabaseChanged('loreBook')
        },
    })

    registry.register<IndexArgs, null>({
        name: A.remove,
        parseArgs: parseIndexArgs,
        parseInput: parseNone,
        async run({ session, args, notifyDatabaseChanged }) {
            const before = deps.getDatabase()
            if (args.index >= before.loreBook.length) {
                return
            }
            if (before.loreBook.length === 1) {
                return
            }
            const d = await session.dialog.alertConfirm(`${deps.getLanguage().removeConfirm}${before.loreBook[args.index].name}`)
            if (d) {
                const db = deps.getDatabase()
                db.loreBookPage = 0
                const loreBook = db.loreBook
                loreBook.splice(args.index, 1)
                db.loreBook = loreBook
                notifyDatabaseChanged()
            }
        },
    })

    registry.register<null, null>({
        name: A.add,
        parseArgs: parseNone,
        parseInput: parseNone,
        run({ notifyDatabaseChanged }) {
            const db = deps.getDatabase()
            const loreBooks = db.loreBook
            const newLoreBook = {
                name: `New LoreBook`,
                data: [],
            }
            loreBooks.push(newLoreBook)
            db.loreBook = loreBooks
            notifyDatabaseChanged('loreBook')
        },
    })

    registry.register<null, null>({
        name: A.toggleEdit,
        parseArgs: parseNone,
        parseInput: parseNone,
        touchesDatabase: false,
        run({ session }) {
            const editMode = lorepresetLocalState(session.local).editMode
            editMode.set(!editMode.get())
        },
    })
}
