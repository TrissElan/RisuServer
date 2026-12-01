// 원본: reference/src/lib/SideBars/Toggles.svelte
//
// 원본 핸들러 → 동작
//   localToggle 핀 단추 onclick (105-109행: removeLocallyHandledGlobalChatVar('toggle_'+key)) → removeLocalToggle
//   select onchange (128-130행: setGlobalChatVar('toggle_'+key, e.currentTarget.value)) → setToggle
//   text onchange (139-141행) → setToggle
//   textarea onchange (146-153행) → setToggle
//   기본 체크 onChange (171-173행: 현재 값이 '1' 이면 '0', 아니면 '1') → toggleCheck
//   jailbreakToggle bind:check (187, 203행) → setJailbreakToggle
//   chara.supaMemory bind:check (194, 209행) → setSupaMemory
//   useLocallySetGlobalVariables onChange (215-221행: 현재 채팅의 값을 뒤집는다) → toggleLocalVariables
//
// 원본은 DBState·스토어를 모듈 전역에서 읽었다. 서버판은 getDatabase·session.stores 로 받는다.
// 전역 채팅 변수 읽기·쓰기는 src/engine/cbs/chatVar 의 함수를 쓴다.
import type { Database } from '../../../domain/database'
import { getGlobalChatVar, removeLocallyHandledGlobalChatVar, setGlobalChatVar } from '../../../engine/cbs/chatVar'
import type { ActionRegistry } from '../../session/actions'
import { ActionInputError } from '../../session/actions'
import { isRecord, parseBoolean, parseNone, parseText } from '../core/args'

export const TOGGLES = 'lib/SideBars/Toggles.svelte'
export const TOGGLES_ACTION = {
    removeLocalToggle: `${TOGGLES}#removeLocalToggle`,
    setToggle: `${TOGGLES}#setToggle`,
    toggleCheck: `${TOGGLES}#toggleCheck`,
    setJailbreakToggle: `${TOGGLES}#setJailbreakToggle`,
    setSupaMemory: `${TOGGLES}#setSupaMemory`,
    toggleLocalVariables: `${TOGGLES}#toggleLocalVariables`,
} as const

export interface TogglesActionDeps {
    getDatabase: () => Database
}

interface KeyArgs {
    key: string
}

interface IndexArgs {
    index: number
}

function parseKeyArgs(raw: unknown): KeyArgs {
    if (!isRecord(raw) || typeof raw.key !== 'string') {
        throw new ActionInputError('키가 틀렸다')
    }
    return { key: raw.key }
}

function parseIndexArgs(raw: unknown): IndexArgs {
    if (!isRecord(raw) || typeof raw.index !== 'number' || !Number.isInteger(raw.index) || raw.index < 0) {
        throw new ActionInputError('번호가 틀렸다')
    }
    return { index: raw.index }
}

// 원본 94-100행 (getGlobalChatVarNH): 'null' 을 빈 글로 본다.
function getGlobalChatVarNH(db: Database, selectedCharID: number, key: string): string {
    const value = getGlobalChatVar({ db, selectedCharID }, key)
    return value === 'null' ? '' : value
}

export function registerTogglesActions(registry: ActionRegistry, deps: TogglesActionDeps): void {
    // 원본 105-109행
    registry.register<KeyArgs, null>({
        name: TOGGLES_ACTION.removeLocalToggle,
        parseArgs: parseKeyArgs,
        parseInput: parseNone,
        run({ session, args, notifyDatabaseChanged }) {
            const db = deps.getDatabase()
            removeLocallyHandledGlobalChatVar({ db, selectedCharID: session.stores.selectedCharID.get() }, `toggle_${args.key}`)
            notifyDatabaseChanged('characters')
        },
    })

    // 원본 128-130, 139-141, 146-153행
    registry.register<KeyArgs, string>({
        name: TOGGLES_ACTION.setToggle,
        parseArgs: parseKeyArgs,
        parseInput: parseText,
        run({ session, args, input, notifyDatabaseChanged }) {
            const db = deps.getDatabase()
            setGlobalChatVar({ db, selectedCharID: session.stores.selectedCharID.get() }, `toggle_${args.key}`, input)
            notifyDatabaseChanged('globalChatVariables')
            notifyDatabaseChanged('characters')
        },
    })

    // 원본 171-173행
    registry.register<KeyArgs, boolean>({
        name: TOGGLES_ACTION.toggleCheck,
        parseArgs: parseKeyArgs,
        parseInput: parseBoolean,
        run({ session, args, notifyDatabaseChanged }) {
            const db = deps.getDatabase()
            const selectedCharID = session.stores.selectedCharID.get()
            const key = `toggle_${args.key}`
            const next = getGlobalChatVarNH(db, selectedCharID, key) === '1' ? '0' : '1'
            setGlobalChatVar({ db, selectedCharID }, key, next)
            notifyDatabaseChanged('globalChatVariables')
            notifyDatabaseChanged('characters')
        },
    })

    // 원본 187, 203행
    registry.register<null, boolean>({
        name: TOGGLES_ACTION.setJailbreakToggle,
        parseArgs: parseNone,
        parseInput: parseBoolean,
        run({ input, notifyDatabaseChanged }) {
            deps.getDatabase().jailbreakToggle = input
            notifyDatabaseChanged('jailbreakToggle')
        },
    })

    // 원본 194, 209행
    registry.register<IndexArgs, boolean>({
        name: TOGGLES_ACTION.setSupaMemory,
        parseArgs: parseIndexArgs,
        parseInput: parseBoolean,
        run({ args, input, notifyDatabaseChanged }) {
            const db = deps.getDatabase()
            const char = db.characters[args.index]
            if (!char) {
                throw new ActionInputError('캐릭터가 없다')
            }
            char.supaMemory = input
            // 서버판 장기기억은 HypaV3 단일 방식이므로 채팅방 하이파메모리 토글을 켜면 전역 HypaV3 도 자동 활성화한다.
            if (input) {
                db.hypaV3 = true
                db.memoryAlgorithmType = 'hypaMemoryV3'
                db.supaModelType = 'none'
                db.hanuraiEnable = false
                db.hypav2 = false
                notifyDatabaseChanged('hypaV3')
            }
            notifyDatabaseChanged('characters')
        },
    })

    // 원본 215-221행
    registry.register<null, boolean>({
        name: TOGGLES_ACTION.toggleLocalVariables,
        parseArgs: parseNone,
        parseInput: parseBoolean,
        run({ session, notifyDatabaseChanged }) {
            const db = deps.getDatabase()
            const selectedCharID = session.stores.selectedCharID.get()
            const char = db.characters[selectedCharID]
            const chat = char?.chats?.[char.chatPage]
            if (chat) {
                chat.useLocallySetGlobalVariables = !chat.useLocallySetGlobalVariables
            }
            notifyDatabaseChanged('characters')
        },
    })
}
