// CharConfig 의 '고급 설정' 서브메뉴(원본 reference/src/lib/SideBars/CharConfig.svelte 1070-1301행)의 이벤트 핸들러에 해당하는 동작.
//
// 원본 핸들러 → 동작
//   Bias '+' 단추 onclick (1084-1088행: bias.push(['', 0]))                                  → addBias
//   bias[i][0] TextInput bind:value (1100행)                                                 → setField
//   bias[i][1] NumberInput bind:value (1103행)                                               → setField
//   Bias 지우기 단추 onclick (1106-1110행: bias.splice(i, 1))                                 → removeBias (인자 index)
//   exampleMessage·systemPrompt·replaceGlobalNote·additionalText·personality·scenario·
//     defaultVariables·translatorNote·customModuleToggle 글칸 bind:value (1120-1152행)        → setField
//   creatorNotes MultiLangInput bind:value + onInput (1123-1125행: removedQuotes = false)     → setField + afterCreatorNotesInput
//   additionalData.creator·character_version TextInput bind:value (1155, 1158행)              → setField
//   nickname TextInput bind:value (1161행)                                                   → setField
//   depth_prompt.depth NumberInput·prompt TextInput bind:value (1165, 1166행)                 → setField
//   altGreet '+' 단추 onclick (1176-1184행: alternateGreetings.push(''))                      → addAlternateGreeting
//   alternateGreetings[i] TextAreaInput bind:value (1195행)                                   → setField
//   altGreet 위·아래 단추 onclick (1199, 1202행: 자리 바꾸기)                                  → moveAlternateGreetingUp, moveAlternateGreetingDown
//   altGreet 지우기 단추 onclick (1205-1214행: fmIndex=-1, splice)                             → removeAlternateGreeting (인자 index)
//   lowLevelAccess·hideChatIcon·utilityBot·escapeOutput 체크 bind:check (1224-1238, 1297행)   → setField
//   HypaV3 단추 onclick (1256-1263행: hypaV3ModalOpen = true)                                 → openHypaV3Modal
//   모듈 적용 단추 onclick (1269-1274행: applyModule)                                          → applyModule
//   모듈로 바꾸기 단추 onclick (1276-1289행: convertCharacterToModule)                          → convertToModule
//
// 제외하는 기능(AGENTS.md '제외하는 기능' > HypaV3를 뺀 기억 방식 전부): HypaV2 단추(1242-1254행)와 SupaMemory 글칸(1266, 1291-1294행)은 그리지 않는다.
// HypaV3 단추는 남긴다.
// 원본은 DBState.db.characters[$selectedCharID] 를 직접 읽고 고쳤다. 서버판은 동작이 그 세션의 선택된 캐릭터를 DB 에서 찾아 고친다.
// 모듈 적용·변환은 이미 옮겨진 src/domain/moduleCollect·src/domain/interchange 의 함수를 쓴다.
import type { character, groupChat } from '../../../../domain/character'
import type { Database } from '../../../../domain/database'
import { convertCharacterToModule } from '../../../../domain/interchange'
import { applyModuleToCharacter } from '../../../../domain/moduleCollect'
import type { IdGenerator } from '../../../../ports/id'
import type { Logger } from '../../../../ports/logger'
import type { LanguageTable } from '../../../../shared/lang'
import { ActionInputError } from '../../../session/actions'
import type { ActionRegistry } from '../../../session/actions'
import { isRecord, parseNone } from '../../core/args'
import { registerCharFieldAction } from './charFieldAction'
import type { CharFieldRule } from './charFieldAction'
import { CHAR_CONFIG } from './charConfigState'

export const CHAR_CONFIG_ADVANCED_ACTION = {
    addBias: `${CHAR_CONFIG}#addBias`,
    removeBias: `${CHAR_CONFIG}#removeBias`,
    addAlternateGreeting: `${CHAR_CONFIG}#addAlternateGreeting`,
    removeAlternateGreeting: `${CHAR_CONFIG}#removeAlternateGreeting`,
    moveAlternateGreetingUp: `${CHAR_CONFIG}#moveAlternateGreetingUp`,
    moveAlternateGreetingDown: `${CHAR_CONFIG}#moveAlternateGreetingDown`,
    afterCreatorNotesInput: `${CHAR_CONFIG}#afterCreatorNotesInput`,
    openHypaV3Modal: `${CHAR_CONFIG}#openHypaV3Modal`,
    applyModule: `${CHAR_CONFIG}#applyModule`,
    convertToModule: `${CHAR_CONFIG}#convertToModule`,
    setField: `${CHAR_CONFIG}#setAdvancedField`,
} as const

// 원본의 bind: 자리(지금 캐릭터 기준 경로)
const FIELD_RULES: readonly CharFieldRule[] = [
    { path: 'bias.#.0', kind: 'text', allow: (c, p) => c.type === 'character' && Array.isArray((c as character).bias) && typeof p[1] === 'number' && p[1] < (c as character).bias.length },
    { path: 'bias.#.1', kind: 'number', allow: (c, p) => c.type === 'character' && Array.isArray((c as character).bias) && typeof p[1] === 'number' && p[1] < (c as character).bias.length },
    { path: 'exampleMessage', kind: 'text', allow: (c) => c.type === 'character' },
    { path: 'creatorNotes', kind: 'text', allow: (c) => c.type === 'character' },
    { path: 'systemPrompt', kind: 'text', allow: (c) => c.type === 'character' },
    { path: 'replaceGlobalNote', kind: 'text', allow: (c) => c.type === 'character' },
    { path: 'additionalText', kind: 'text', allow: (c) => c.type === 'character' },
    { path: 'personality', kind: 'text', allow: (c) => c.type === 'character' },
    { path: 'scenario', kind: 'text', allow: (c) => c.type === 'character' },
    { path: 'defaultVariables', kind: 'text', allow: (c) => c.type === 'character' },
    { path: 'translatorNote', kind: 'text', allow: (c) => c.type === 'character' },
    { path: 'customModuleToggle', kind: 'text', allow: (c) => c.type === 'character' },
    { path: 'additionalData.creator', kind: 'text', allow: (c) => c.type === 'character' && !!(c as character).additionalData },
    { path: 'additionalData.character_version', kind: 'text', allow: (c) => c.type === 'character' && !!(c as character).additionalData },
    { path: 'nickname', kind: 'text', allow: (c) => c.type === 'character' },
    { path: 'depth_prompt.depth', kind: 'number', allow: (c) => c.type === 'character' && !!(c as character).depth_prompt },
    { path: 'depth_prompt.prompt', kind: 'text', allow: (c) => c.type === 'character' && !!(c as character).depth_prompt },
    {
        path: 'alternateGreetings.#',
        kind: 'text',
        allow: (c, p) => c.type === 'character' && Array.isArray((c as character).alternateGreetings) && typeof p[1] === 'number' && p[1] < (c as character).alternateGreetings.length,
    },
    { path: 'lowLevelAccess', kind: 'boolean' },
    { path: 'hideChatIcon', kind: 'boolean', allow: (c) => c.type === 'character' },
    { path: 'utilityBot', kind: 'boolean', allow: (c) => c.type === 'character' },
    { path: 'escapeOutput', kind: 'boolean', allow: (c) => c.type === 'character' },
]

interface IndexArgs {
    index: number
}

function parseIndexArgs(raw: unknown): IndexArgs {
    if (!isRecord(raw) || typeof raw.index !== 'number' || !Number.isInteger(raw.index) || raw.index < 0) {
        throw new ActionInputError('index 가 0 이상의 정수가 아니다')
    }
    return { index: raw.index }
}

export interface AdvancedActionDeps {
    getDatabase: () => Database
    getLanguage: () => LanguageTable
    logger: Logger
    ids: Pick<IdGenerator, 'uuid'>
}

export function registerAdvancedActions(registry: ActionRegistry, deps: AdvancedActionDeps): void {
    const A = CHAR_CONFIG_ADVANCED_ACTION

    // 원본 1084-1088행
    registry.register<null, null>({
        name: A.addBias,
        parseArgs: parseNone,
        parseInput: parseNone,
        run({ session, notifyDatabaseChanged }) {
            const char = deps.getDatabase().characters[session.stores.selectedCharID.get()]
            if (!char || char.type !== 'character') {
                return
            }
            ;(char as character).bias.push(['', 0])
            notifyDatabaseChanged('characters')
        },
    })

    // 원본 1106-1110행
    registry.register<IndexArgs, null>({
        name: A.removeBias,
        parseArgs: parseIndexArgs,
        parseInput: parseNone,
        run({ session, args, notifyDatabaseChanged }) {
            const char = deps.getDatabase().characters[session.stores.selectedCharID.get()]
            if (!char || char.type !== 'character') {
                return
            }
            const bias = (char as character).bias
            if (args.index >= bias.length) {
                return
            }
            bias.splice(args.index, 1)
            notifyDatabaseChanged('characters')
        },
    })

    // 원본 1176-1184행
    registry.register<null, null>({
        name: A.addAlternateGreeting,
        parseArgs: parseNone,
        parseInput: parseNone,
        run({ session, notifyDatabaseChanged }) {
            const char = deps.getDatabase().characters[session.stores.selectedCharID.get()]
            if (!char || char.type !== 'character') {
                return
            }
            ;(char as character).alternateGreetings.push('')
            notifyDatabaseChanged('characters')
        },
    })

    // 원본 1205-1214행. 지울 자리가 있을 때만 fmIndex 를 -1 로 되돌린다(원본은 splice 전에 그 줄을 지나간다).
    registry.register<IndexArgs, null>({
        name: A.removeAlternateGreeting,
        parseArgs: parseIndexArgs,
        parseInput: parseNone,
        run({ session, args, notifyDatabaseChanged }) {
            const char = deps.getDatabase().characters[session.stores.selectedCharID.get()]
            if (!char || char.type !== 'character') {
                return
            }
            const c = char as character
            if (args.index >= c.alternateGreetings.length) {
                return
            }
            const chat = c.chats[c.chatPage]
            if (chat) {
                chat.fmIndex = -1
            }
            c.alternateGreetings.splice(args.index, 1)
            notifyDatabaseChanged('characters')
        },
    })

    // 원본 225-234행 (moveAlternateGreetingUp)
    registry.register<IndexArgs, null>({
        name: A.moveAlternateGreetingUp,
        parseArgs: parseIndexArgs,
        parseInput: parseNone,
        run({ session, args, notifyDatabaseChanged }) {
            if (args.index === 0) {
                return
            }
            const char = deps.getDatabase().characters[session.stores.selectedCharID.get()]
            if (!char || char.type !== 'character') {
                return
            }
            const greetings = (char as character).alternateGreetings
            if (args.index >= greetings.length) {
                return
            }
            const temp = greetings[args.index]
            greetings[args.index] = greetings[args.index - 1]
            greetings[args.index - 1] = temp
            notifyDatabaseChanged('characters')
        },
    })

    // 원본 236-245행 (moveAlternateGreetingDown)
    registry.register<IndexArgs, null>({
        name: A.moveAlternateGreetingDown,
        parseArgs: parseIndexArgs,
        parseInput: parseNone,
        run({ session, args, notifyDatabaseChanged }) {
            const char = deps.getDatabase().characters[session.stores.selectedCharID.get()]
            if (!char || char.type !== 'character') {
                return
            }
            const greetings = (char as character).alternateGreetings
            if (args.index === greetings.length - 1 || args.index >= greetings.length) {
                return
            }
            const temp = greetings[args.index]
            greetings[args.index] = greetings[args.index + 1]
            greetings[args.index + 1] = temp
            notifyDatabaseChanged('characters')
        },
    })

    // 원본 1123-1125행의 onInput
    registry.register<null, null>({
        name: A.afterCreatorNotesInput,
        parseArgs: parseNone,
        parseInput: parseNone,
        run({ session, notifyDatabaseChanged }) {
            const char = deps.getDatabase().characters[session.stores.selectedCharID.get()]
            if (!char || char.type !== 'character') {
                return
            }
            ;(char as character).removedQuotes = false
            notifyDatabaseChanged('characters')
        },
    })

    // 원본 1256-1263행
    registry.register<null, null>({
        name: A.openHypaV3Modal,
        parseArgs: parseNone,
        parseInput: parseNone,
        touchesDatabase: false,
        run({ session }) {
            session.stores.hypaV3ModalOpen.set(true)
        },
    })

    // 원본 1269-1274행 -> reference/src/ts/process/modules.ts:515-553 (applyModule)
    registry.register<null, null>({
        name: A.applyModule,
        parseArgs: parseNone,
        parseInput: parseNone,
        async run({ session, notifyDatabaseChanged }) {
            const db = deps.getDatabase()
            const sel = await session.dialog.alertModuleSelect()
            if (!sel) {
                return
            }
            const module = db.modules.find((m) => m.id === sel) ?? null
            const char = db.characters[session.stores.selectedCharID.get()]
            if (!applyModuleToCharacter(module, char)) {
                return
            }
            session.dialog.alertNormal(deps.getLanguage().successApplyModule)
            notifyDatabaseChanged('characters')
        },
    })

    // 원본 1276-1289행 -> reference/src/ts/interchangeability.ts:55-120 (convertCharacterToModule)
    registry.register<null, null>({
        name: A.convertToModule,
        parseArgs: parseNone,
        parseInput: parseNone,
        run({ session, notifyDatabaseChanged }) {
            const db = deps.getDatabase()
            const char = db.characters[session.stores.selectedCharID.get()]
            if (!char || char.type === 'group') {
                return
            }
            const m = convertCharacterToModule(char as character, () => deps.ids.uuid())
            db.modules.push(m)
            session.dialog.alertNormal(deps.getLanguage().successfullyConverted)
            notifyDatabaseChanged('modules')
        },
    })

    // 원본의 bind: 자리
    registerCharFieldAction(registry, {
        name: A.setField,
        rules: FIELD_RULES,
        getDatabase: deps.getDatabase,
        logger: deps.logger,
    })
}
