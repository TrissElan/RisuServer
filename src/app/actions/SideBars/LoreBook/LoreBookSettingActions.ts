// 로어북 설정(원본 reference/src/lib/SideBars/LoreBook/LoreBookSetting.svelte)의 이벤트 핸들러에 해당하는 동작과 지역 상태.
//
// 원본 핸들러 → 동작
//   탭 단추 셋 onclick (57-71행: submenu = 0/1/2)                                              → showCharacter, showChat, showSettings
//   'Use Global Settings' 체크의 onChange (82-84행: loreSettings = undefined)                    → useGlobalSettings
//   'Use Global Settings' 체크의 onChange (100-106행: loreSettings = { tokenBudget, scanDepth, recursiveScanning: false }) → enableLoreSettings
//   recursiveScanning 체크의 bind:check (89행)                                                  → setRecursiveScanning
//   fullWordMatching 체크의 bind:check (92행)                                                   → setFullWordMatching
//   scanDepth 숫자 칸의 bind:value (95행)                                                       → setScanDepth
//   tokenBudget 숫자 칸의 bind:value (97행)                                                     → setTokenBudget
//   lorePlus 체크의 bind:check (113행)                                                          → setLorePlus
//   더하기 단추 onclick (123행: addLorebook(globalMode ? -1 : submenu))                          → addLorebook
//   내려받기 단추 onclick (126-128행: exportLoreBook(...))                                       → exportLoreBook
//   폴더 더하기 단추 onclick (131-133행: addLorebookFolder(globalMode ? -1 : submenu))           → addLorebookFolder
//   올리기 단추 onclick (136-138행: importLoreBook(...))                                         → importLoreBook
//   CHAR 단추 onclick (142-144행: toggleCharacterLoreAlwaysActive())                             → toggleCharacterLoreAlwaysActive
//   CHAT 단추 onclick (152-154행: toggleChatLoreAlwaysActive())                                  → toggleChatLoreAlwaysActive
//
// 원본은 DBState.db.characters[$selectedCharID] 를 직접 읽고 고친다. 서버판은 동작이 그 세션의 선택된 캐릭터를 DB 에서 찾아 고친다.
// 로어북 처리는 이미 옮겨진 src/engine/lorebook 의 함수(addLorebook, addLorebookFolder, importLorebookFile, buildLorebookExportFile)를 인자로 받은 의존으로 부른다.
// 새 항목·폴더의 기본값은 원본 핸들러가 넣는 값 그대로이다(카드·호환).
// 파일 고르기·내려받기·알림은 그 동작을 일으킨 세션의 것이다(deps.getFiles, session.dialog).
import type { character, groupChat } from '../../../../domain/character'
import type { Database } from '../../../../domain/database'
import { addLorebook, addLorebookFolder } from '../../../../engine/lorebook/editing'
import { buildLorebookExportFile, getLorebookTarget, importLorebookFile, LOREBOOK_EXPORT_FILE_NAME } from '../../../../engine/lorebook/importExport'
import type { LorebookMode } from '../../../../engine/lorebook/importExport'
import type { IdGenerator } from '../../../../ports/id'
import type { Logger } from '../../../../ports/logger'
import type { LanguageTable } from '../../../../shared/lang'
import type { SettingEnv } from '../../../setting/env'
import { ActionInputError } from '../../../session/actions'
import type { ActionRegistry } from '../../../session/actions'
import type { LocalStateAccess } from '../../../session/localState'
import type { Session } from '../../../session/session'
import { isRecord, parseBoolean, parseNone, parseNullableNumber } from '../../core/args'

export const LOREBOOK_SETTING = 'lib/SideBars/LoreBook/LoreBookSetting.svelte'

export const LOREBOOK_SETTING_ACTION = {
    showCharacter: `${LOREBOOK_SETTING}#showCharacter`,
    showChat: `${LOREBOOK_SETTING}#showChat`,
    showSettings: `${LOREBOOK_SETTING}#showSettings`,
    useGlobalSettings: `${LOREBOOK_SETTING}#useGlobalSettings`,
    enableLoreSettings: `${LOREBOOK_SETTING}#enableLoreSettings`,
    setRecursiveScanning: `${LOREBOOK_SETTING}#setRecursiveScanning`,
    setFullWordMatching: `${LOREBOOK_SETTING}#setFullWordMatching`,
    setScanDepth: `${LOREBOOK_SETTING}#setScanDepth`,
    setTokenBudget: `${LOREBOOK_SETTING}#setTokenBudget`,
    setLorePlus: `${LOREBOOK_SETTING}#setLorePlus`,
    addLorebook: `${LOREBOOK_SETTING}#addLorebook`,
    addLorebookFolder: `${LOREBOOK_SETTING}#addLorebookFolder`,
    exportLoreBook: `${LOREBOOK_SETTING}#exportLoreBook`,
    importLoreBook: `${LOREBOOK_SETTING}#importLoreBook`,
    toggleCharacterLoreAlwaysActive: `${LOREBOOK_SETTING}#toggleCharacterLoreAlwaysActive`,
    toggleChatLoreAlwaysActive: `${LOREBOOK_SETTING}#toggleChatLoreAlwaysActive`,
} as const

// 원본 LoreBookSetting.svelte:13 의 $state submenu. 컴포넌트 하나에 하나이다.
export function loreBookSettingLocalState(local: LocalStateAccess) {
    return {
        submenu: local.store(LOREBOOK_SETTING, 'submenu', () => 0),
    }
}

export interface LoreBookSettingActionDeps {
    logger: Logger
    getDatabase: () => Database
    getLanguage: () => LanguageTable
    ids: Pick<IdGenerator, 'uuid'>
    // 파일 고르기·내려받기(원본의 selectSingleFile, downloadFile). 그 동작을 일으킨 세션을 위한 것이다.
    getFiles: (session: Session) => Pick<SettingEnv, 'downloadFile' | 'pickFiles'>
}

// 원본이 DBState.db.characters[$selectedCharID] 로 읽던 캐릭터. 없으면 undefined.
function currentCharacter(db: Database, session: Session): character | groupChat | undefined {
    return db.characters[session.stores.selectedCharID.get()]
}

// 원본 LoreBookSetting.svelte:20-23, 25-28 (isAllCharacterLoreAlwaysActive, isAllChatLoreAlwaysActive)
export function isAllCharacterLoreAlwaysActive(char: character | groupChat | undefined): boolean | undefined {
    const globalLore = char?.globalLore
    return globalLore && globalLore.every((book) => book.alwaysActive)
}

export function isAllChatLoreAlwaysActive(char: character | groupChat | undefined): boolean | undefined {
    const localLore = char?.chats?.[char.chatPage]?.localLore
    return localLore && localLore.every((book) => book.alwaysActive)
}

// 원본 LoreBookSetting.svelte:30-40 (toggleCharacterLoreAlwaysActive)
export function toggleCharacterLoreAlwaysActive(char: character | groupChat): void {
    const globalLore = char.globalLore
    if (!globalLore) {
        return
    }
    const allActive = globalLore.every((book) => book.alwaysActive)
    globalLore.forEach((book) => {
        book.alwaysActive = !allActive
    })
}

// 원본 LoreBookSetting.svelte:42-52 (toggleChatLoreAlwaysActive)
export function toggleChatLoreAlwaysActive(char: character | groupChat): void {
    const localLore = char.chats?.[char.chatPage]?.localLore
    if (!localLore) {
        return
    }
    const allActive = localLore.every((book) => book.alwaysActive)
    localLore.forEach((book) => {
        book.alwaysActive = !allActive
    })
}

interface AddLorebookArgs {
    type: number
}

function parseAddLorebookArgs(raw: unknown): AddLorebookArgs {
    if (!isRecord(raw) || typeof raw.type !== 'number' || !Number.isInteger(raw.type)) {
        throw new ActionInputError('type 이 정수가 아니다')
    }
    return { type: raw.type }
}

interface ModeArgs {
    mode: LorebookMode
}

function parseModeArgs(raw: unknown): ModeArgs {
    if (!isRecord(raw) || (raw.mode !== 'global' && raw.mode !== 'local' && raw.mode !== 'sglobal')) {
        throw new ActionInputError('mode 가 global·local·sglobal 가 아니다')
    }
    return { mode: raw.mode }
}

// 원본: reference/src/lib/SideBars/LoreBook/LoreBookSetting.svelte:13-52, 57-162 (핸들러 전부)
export function registerLoreBookSettingActions(registry: ActionRegistry, deps: LoreBookSettingActionDeps): void {
    const A = LOREBOOK_SETTING_ACTION

    // 원본 57-59행. 탭을 캐릭터로 바꾼다.
    registry.register<null, null>({
        name: A.showCharacter,
        parseArgs: parseNone,
        parseInput: parseNone,
        touchesDatabase: false,
        run({ session }) {
            loreBookSettingLocalState(session.local).submenu.set(0)
        },
    })

    // 원본 62-64행. 탭을 채팅으로 바꾼다.
    registry.register<null, null>({
        name: A.showChat,
        parseArgs: parseNone,
        parseInput: parseNone,
        touchesDatabase: false,
        run({ session }) {
            loreBookSettingLocalState(session.local).submenu.set(1)
        },
    })

    // 원본 67-69행. 탭을 설정으로 바꾼다.
    registry.register<null, null>({
        name: A.showSettings,
        parseArgs: parseNone,
        parseInput: parseNone,
        touchesDatabase: false,
        run({ session }) {
            loreBookSettingLocalState(session.local).submenu.set(2)
        },
    })

    // 원본 82-84행. 캐릭터의 로어 설정을 지워 전역 설정을 쓰게 한다.
    registry.register<null, boolean>({
        name: A.useGlobalSettings,
        parseArgs: parseNone,
        parseInput: parseBoolean,
        run({ session, notifyDatabaseChanged }) {
            const char = currentCharacter(deps.getDatabase(), session)
            if (!char) {
                return
            }
            char.loreSettings = undefined
            notifyDatabaseChanged('characters')
        },
    })

    // 원본 100-106행. 캐릭터의 로어 설정을 전역 값으로 새로 만든다.
    registry.register<null, boolean>({
        name: A.enableLoreSettings,
        parseArgs: parseNone,
        parseInput: parseBoolean,
        run({ session, notifyDatabaseChanged }) {
            const db = deps.getDatabase()
            const char = currentCharacter(db, session)
            if (!char) {
                return
            }
            // 원본 핸들러는 세 칸만 넣는다. 그 뒤 Check 의 bind:check 가 fullWordMatching(undefined)에 false 를 써 넣는다
            // (svelte bind_checked: 값이 null/undefined 면 input.checked=false 를 되쓴다). 서버판 CheckInput 은 되쓰지 않으므로
            // 원본이 남기는 결과와 같은 모양이 되게 여기서 false 를 넣는다.
            char.loreSettings = {
                tokenBudget: db.loreBookToken,
                scanDepth: db.loreBookDepth,
                recursiveScanning: false,
                fullWordMatching: false,
            }
            notifyDatabaseChanged('characters')
        },
    })

    // 원본 89행 (bind:check)
    registry.register<null, boolean>({
        name: A.setRecursiveScanning,
        parseArgs: parseNone,
        parseInput: parseBoolean,
        run({ session, input, notifyDatabaseChanged }) {
            const char = currentCharacter(deps.getDatabase(), session)
            const settings = char?.loreSettings
            if (!settings) {
                return
            }
            settings.recursiveScanning = input
            notifyDatabaseChanged('characters')
        },
    })

    // 원본 92행 (bind:check)
    registry.register<null, boolean>({
        name: A.setFullWordMatching,
        parseArgs: parseNone,
        parseInput: parseBoolean,
        run({ session, input, notifyDatabaseChanged }) {
            const char = currentCharacter(deps.getDatabase(), session)
            const settings = char?.loreSettings
            if (!settings) {
                return
            }
            settings.fullWordMatching = input
            notifyDatabaseChanged('characters')
        },
    })

    // 원본 95행 (bind:value). 숫자 칸이 비면 null 이 온다(원본 NumberInput 의 bind:value).
    registry.register<null, number | null>({
        name: A.setScanDepth,
        parseArgs: parseNone,
        parseInput: (raw) => parseNullableNumber(raw, 'scanDepth'),
        run({ session, input, notifyDatabaseChanged }) {
            const char = currentCharacter(deps.getDatabase(), session)
            const settings = char?.loreSettings
            if (!settings) {
                return
            }
            ;(settings as unknown as Record<string, unknown>).scanDepth = input
            notifyDatabaseChanged('characters')
        },
    })

    // 원본 97행 (bind:value)
    registry.register<null, number | null>({
        name: A.setTokenBudget,
        parseArgs: parseNone,
        parseInput: (raw) => parseNullableNumber(raw, 'tokenBudget'),
        run({ session, input, notifyDatabaseChanged }) {
            const char = currentCharacter(deps.getDatabase(), session)
            const settings = char?.loreSettings
            if (!settings) {
                return
            }
            ;(settings as unknown as Record<string, unknown>).tokenBudget = input
            notifyDatabaseChanged('characters')
        },
    })

    // 원본 113행 (bind:check)
    registry.register<null, boolean>({
        name: A.setLorePlus,
        parseArgs: parseNone,
        parseInput: parseBoolean,
        run({ session, input, notifyDatabaseChanged }) {
            const char = currentCharacter(deps.getDatabase(), session)
            if (!char) {
                return
            }
            char.lorePlus = input
            notifyDatabaseChanged('characters')
        },
    })

    // 원본 123행. type 이 0 이면 전역 로어북, 아니면 지금 채팅의 로컬 로어북에 넣는다(원본 addLorebook).
    registry.register<AddLorebookArgs, null>({
        name: A.addLorebook,
        parseArgs: parseAddLorebookArgs,
        parseInput: parseNone,
        run({ session, args, notifyDatabaseChanged }) {
            const char = currentCharacter(deps.getDatabase(), session)
            if (!char) {
                return
            }
            addLorebook(char as character, args.type)
            notifyDatabaseChanged('characters')
        },
    })

    // 원본 131-133행. 폴더 식별자는 원본처럼 갈래를 고르기 전에 한 번 만든다.
    registry.register<AddLorebookArgs, null>({
        name: A.addLorebookFolder,
        parseArgs: parseAddLorebookArgs,
        parseInput: parseNone,
        run({ session, args, notifyDatabaseChanged }) {
            const char = currentCharacter(deps.getDatabase(), session)
            if (!char) {
                return
            }
            addLorebookFolder(char as character, args.type, () => deps.ids.uuid())
            notifyDatabaseChanged('characters')
        },
    })

    // 원본 126-128행. 목록을 JSON 으로 만들어 내려받고 성공을 알린다. 실패하면 오류만 알린다.
    registry.register<ModeArgs, null>({
        name: A.exportLoreBook,
        parseArgs: parseModeArgs,
        parseInput: parseNone,
        touchesDatabase: false,
        async run({ session, args }) {
            const char = currentCharacter(deps.getDatabase(), session)
            if (!char) {
                return
            }
            try {
                const result = buildLorebookExportFile(char as character, args.mode)
                if ('error' in result) {
                    throw result.error
                }
                await deps.getFiles(session).downloadFile({ name: LOREBOOK_EXPORT_FILE_NAME, data: result.data })
                session.dialog.alertNormal(deps.getLanguage().successExport)
            } catch (error) {
                session.dialog.alertError(error as Error)
            }
        },
    })

    // 원본 136-138행. 고른 파일을 읽어 목록 뒤에 덧붙인다. 형식이 틀리면 오류만 알린다.
    registry.register<ModeArgs, null>({
        name: A.importLoreBook,
        parseArgs: parseModeArgs,
        parseInput: parseNone,
        async run({ session, args, notifyDatabaseChanged }) {
            const char = currentCharacter(deps.getDatabase(), session)
            if (!char) {
                return
            }
            // 원본은 파일을 고르기 전에 대상 목록을 읽는다(sglobal 이면 여기서 원본처럼 오류가 난다).
            const lore = getLorebookTarget(char as character, args.mode)
            const [selected] = await deps.getFiles(session).pickFiles(['json', 'lorebook'])
            if (!selected) {
                return
            }
            const { error } = importLorebookFile(lore, selected.data)
            if (error) {
                session.dialog.alertError(error as Error)
                return
            }
            notifyDatabaseChanged('characters')
        },
    })

    // 원본 142-144행. 캐릭터의 로어북 전체의 alwaysActive 를 뒤집는다.
    registry.register<null, null>({
        name: A.toggleCharacterLoreAlwaysActive,
        parseArgs: parseNone,
        parseInput: parseNone,
        run({ session, notifyDatabaseChanged }) {
            const char = currentCharacter(deps.getDatabase(), session)
            if (!char) {
                return
            }
            toggleCharacterLoreAlwaysActive(char)
            notifyDatabaseChanged('characters')
        },
    })

    // 원본 152-154행. 지금 채팅의 로컬 로어북 전체의 alwaysActive 를 뒤집는다.
    registry.register<null, null>({
        name: A.toggleChatLoreAlwaysActive,
        parseArgs: parseNone,
        parseInput: parseNone,
        run({ session, notifyDatabaseChanged }) {
            const char = currentCharacter(deps.getDatabase(), session)
            if (!char) {
                return
            }
            toggleChatLoreAlwaysActive(char)
            notifyDatabaseChanged('characters')
        },
    })
}
