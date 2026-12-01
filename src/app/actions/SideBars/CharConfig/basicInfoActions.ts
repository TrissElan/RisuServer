// 원본: reference/src/lib/SideBars/CharConfig.svelte (SubMenu 0, 280-364행)
//
// 원본 핸들러 → 동작
//   TextInput bind:value={char.name} (282, 291행)                                  → setName
//   TextAreaInput bind:value={char.desc} (284행)                                   → setDesc
//   TextAreaInput bind:value={char.firstMessage} (287행)                           → setFirstMessage
//   BarIcon onClick={() => rmCharFromGroup(i)} (302-310행)                         → removeGroupChar
//   talkness bar button onclick (314-325행)                                        → setTalkness
//   Check bind:check={characterActive[i]} (329행)                                  → setCharacterActive
//   PlusIcon button onclick={addGroupChar} (335행)                                 → addGroupChar
//   TextAreaInput bind:value={chats[chatPage].note} (342-348행)                    → setNote
//   Check bind:check={orderByOrder} (356행)                                        → setOrderByOrder
//   private 분기의 IIFE $CharConfigSubMenu = 0 (362-364행)                          → open
//   $effect.pre licensed (79, 112-114행)                                           → open 이 지역 상태 licensed 를 맞춘다
//   $effect.pre 그룹 서브메뉴 리셋 (178-183행)                                      → open
//
// 원본은 DBState·스토어를 모듈 전역에서 읽었다. 서버판은 getDatabase·session.stores 로 받는다.
// 그룹에 캐릭터 더하기·빼기는 이미 옮겨진 src/app/characters/groupMembers.ts 의 함수를 인자 의존으로 부른다.
// 캐릭터·그룹 데이터의 필드 이름·값의 모양·기본값은 원본 그대로다(AGENTS.md 캐릭터 카드 호환).
import type { GroupMembersDeps } from '../../../characters/groupMembers'
import type { character, groupChat } from '../../../../domain/character'
import type { Database } from '../../../../domain/database'
import type { IdGenerator } from '../../../../ports/id'
import type { LanguageTable } from '../../../../shared/lang'
import { ActionInputError } from '../../../session/actions'
import type { ActionRegistry } from '../../../session/actions'
import type { Session } from '../../../session/session'
import { isRecord, parseBoolean, parseNone, parseText } from '../../core/args'
import { CHAR_CONFIG, charConfigLocalState, getLicensed } from './charConfigState'

export { CHAR_CONFIG, charConfigLocalState, getLicensed }

export const CHAR_CONFIG_ACTION = {
    open: `${CHAR_CONFIG}#open`,
    setName: `${CHAR_CONFIG}#setName`,
    setDesc: `${CHAR_CONFIG}#setDesc`,
    setFirstMessage: `${CHAR_CONFIG}#setFirstMessage`,
    setNote: `${CHAR_CONFIG}#setNote`,
    setTalkness: `${CHAR_CONFIG}#setTalkness`,
    setCharacterActive: `${CHAR_CONFIG}#setCharacterActive`,
    removeGroupChar: `${CHAR_CONFIG}#removeGroupChar`,
    addGroupChar: `${CHAR_CONFIG}#addGroupChar`,
    setOrderByOrder: `${CHAR_CONFIG}#setOrderByOrder`,
} as const

export interface BasicInfoActionDeps {
    getDatabase: () => Database
    getLanguage: () => LanguageTable
    ids: Pick<IdGenerator, 'uuid'>
    // 원본: reference/src/ts/process/group.ts:9-33 (src/app/characters/groupMembers.ts)
    addGroupChar: (deps: GroupMembersDeps) => Promise<void>
    // 원본: reference/src/ts/process/group.ts:36-44
    rmCharFromGroup: (deps: Pick<GroupMembersDeps, 'db' | 'stores'>, index: number) => void
    // 원본의 나머지 $effect.pre 들(TTS 설정 기본값, 음성 목록 받기). 이 쪽이 열릴 때 부른다.
    // 이 파일만 등록하는 시험은 주지 않아도 된다(그때는 기본정보 부분만 한다).
    onOpen?: (session: Session) => Promise<void> | void
}

interface IndexArgs {
    index: number
}

interface TalknessArgs {
    index: number
    barIndex: number
}

function parseIndexArgs(raw: unknown): IndexArgs {
    if (!isRecord(raw) || typeof raw.index !== 'number' || !Number.isInteger(raw.index) || raw.index < 0) {
        throw new ActionInputError('index 가 0 이상의 정수가 아니다')
    }
    return { index: raw.index }
}

function parseTalknessArgs(raw: unknown): TalknessArgs {
    if (!isRecord(raw) || typeof raw.index !== 'number' || !Number.isInteger(raw.index) || raw.index < 0) {
        throw new ActionInputError('index 가 0 이상의 정수가 아니다')
    }
    if (typeof raw.barIndex !== 'number' || !Number.isInteger(raw.barIndex) || raw.barIndex < 1 || raw.barIndex > 6) {
        throw new ActionInputError('barIndex 가 1 이상 6 이하의 정수가 아니다')
    }
    return { index: raw.index, barIndex: raw.barIndex }
}

function currentChar(deps: BasicInfoActionDeps, session: Session): character | groupChat | undefined {
    return deps.getDatabase().characters[session.stores.selectedCharID.get()]
}

export function registerBasicInfoActions(registry: ActionRegistry, deps: BasicInfoActionDeps): void {
    const A = CHAR_CONFIG_ACTION

    // 원본 79, 112-114, 178-183, 362-364행. 이 쪽이 열릴 때와 값을 쓴 뒤에 부른다.
    // onOpen 훅(runCharConfigOpen)이 TTS 기본값을 만들면 DB 를 고치므로 touchesDatabase 는 참이다(원본 115-176행).
    registry.register<null, null>({
        name: A.open,
        parseArgs: parseNone,
        parseInput: parseNone,
        run({ session }) {
            const db = deps.getDatabase()
            const selectedCharID = session.stores.selectedCharID.get()
            const char = db.characters[selectedCharID]
            const licensed = getLicensed(char)
            charConfigLocalState(session.local, db, selectedCharID).licensed.set(licensed)
            // 원본 178-183행: 그룹이면 4·5번 서브메뉴를 0 으로 되돌린다.
            if (char?.type === 'group') {
                const submenu = session.stores.CharConfigSubMenu.get()
                if (submenu === 4 || submenu === 5) {
                    session.stores.CharConfigSubMenu.set(0)
                }
            }
            // 원본 360-364행: private 이면 서브메뉴를 0 으로 되돌린다(원본은 그리는 중에 IIFE 로 했다).
            if (licensed === 'private' && session.stores.CharConfigSubMenu.get() !== 0) {
                session.stores.CharConfigSubMenu.set(0)
            }
            return deps.onOpen?.(session)
        },
    })

    // 원본 282, 291행
    registry.register<null, string>({
        name: A.setName,
        parseArgs: parseNone,
        parseInput: parseText,
        run({ session, input, notifyDatabaseChanged }) {
            const char = currentChar(deps, session)
            if (!char) {
                return
            }
            char.name = input
            notifyDatabaseChanged('characters')
        },
    })

    // 원본 284행
    registry.register<null, string>({
        name: A.setDesc,
        parseArgs: parseNone,
        parseInput: parseText,
        run({ session, input, notifyDatabaseChanged }) {
            const char = currentChar(deps, session)
            if (!char || char.type === 'group') {
                return
            }
            char.desc = input
            notifyDatabaseChanged('characters')
        },
    })

    // 원본 281-287행. 첫 메시지 칸은 그룹이 아닌 캐릭터에만 있다.
    registry.register<null, string>({
        name: A.setFirstMessage,
        parseArgs: parseNone,
        parseInput: parseText,
        run({ session, input, notifyDatabaseChanged }) {
            const char = currentChar(deps, session)
            if (!char || char.type === 'group') {
                return
            }
            char.firstMessage = input
            notifyDatabaseChanged('characters')
        },
    })

    // 원본 342-348행
    registry.register<null, string>({
        name: A.setNote,
        parseArgs: parseNone,
        parseInput: parseText,
        run({ session, input, notifyDatabaseChanged }) {
            const char = currentChar(deps, session)
            const chat = char?.chats?.[char.chatPage]
            if (!chat) {
                return
            }
            chat.note = input
            notifyDatabaseChanged('characters')
        },
    })

    // 원본 300-329행. talkness·active 칸은 그룹 구성원 배열의 자리마다 있다. 배열 밖의 순번은 무시한다.
    registry.register<TalknessArgs, null>({
        name: A.setTalkness,
        parseArgs: parseTalknessArgs,
        parseInput: parseNone,
        run({ session, args, notifyDatabaseChanged }) {
            const char = currentChar(deps, session)
            if (!char || char.type !== 'group' || args.index >= char.characterTalks.length) {
                return
            }
            char.characterTalks[args.index] = (1 / 6) * args.barIndex
            notifyDatabaseChanged('characters')
        },
    })

    // 원본 329행
    registry.register<IndexArgs, boolean>({
        name: A.setCharacterActive,
        parseArgs: parseIndexArgs,
        parseInput: parseBoolean,
        run({ session, args, input, notifyDatabaseChanged }) {
            const char = currentChar(deps, session)
            if (!char || char.type !== 'group' || args.index >= char.characterActive.length) {
                return
            }
            char.characterActive[args.index] = input
            notifyDatabaseChanged('characters')
        },
    })

    // 원본 302-310행
    registry.register<IndexArgs, null>({
        name: A.removeGroupChar,
        parseArgs: parseIndexArgs,
        parseInput: parseNone,
        run({ session, args, notifyDatabaseChanged }) {
            const db = deps.getDatabase()
            deps.rmCharFromGroup({ db, stores: session.stores }, args.index)
            notifyDatabaseChanged('characters')
        },
    })

    // 원본 335행
    registry.register<null, null>({
        name: A.addGroupChar,
        parseArgs: parseNone,
        parseInput: parseNone,
        async run({ session, notifyDatabaseChanged }) {
            const db = deps.getDatabase()
            await deps.addGroupChar({
                db,
                dialog: session.dialog,
                lang: deps.getLanguage(),
                stores: session.stores,
                ids: deps.ids,
            })
            notifyDatabaseChanged('characters')
        },
    })

    // 원본 356행
    registry.register<null, boolean>({
        name: A.setOrderByOrder,
        parseArgs: parseNone,
        parseInput: parseBoolean,
        run({ session, input, notifyDatabaseChanged }) {
            const char = currentChar(deps, session)
            if (!char || char.type !== 'group') {
                return
            }
            char.orderByOrder = input
            notifyDatabaseChanged('characters')
        },
    })
}
