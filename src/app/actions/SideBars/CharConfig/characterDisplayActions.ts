// CharConfig 의 '캐릭터 표시' 서브메뉴(원본 reference/src/lib/SideBars/CharConfig.svelte 365-687행)의 이벤트 핸들러에 해당하는 동작.
//
// 원본 핸들러 → 동작
//   안쪽 탭 단추 셋 onclick (371-385행: viewSubMenu = 0/1/2)                                   → setViewSubMenu
//   그룹 그림 단추 onclick (390행: selectCharImg)                                              → selectGroupImage
//   캐릭터 그림 단추 onclick (400-413행: iconRemoveMode 면 image=''·changeCharImage(0))         → removeCharacterImage
//   ccAssets 그림 단추 onclick (430-438행: changeCharImage / 지우기)                            → selectCcAsset (인자 index)
//   그림 더하기 단추 onclick (453행: selectCharImg)                                            → addCharacterImage
//   휴지통 단추 onclick (463-467행: iconRemoveMode = !iconRemoveMode)                          → toggleIconRemoveMode
//   largePortrait 체크 bind:check (473행)                                                      → setField
//   그룹 그림 만들기 단추 onclick (478행: makeGroupImage)                                       → makeGroupImage
//   viewScreen select bind:value + onchange (488-505행: updateInlayScreen)                     → setViewScreen
//   감정 이름 TextInput bind:value (533행)                                                     → setField
//   감정 지우기 단추 onclick (536-538행: rmCharEmotion)                                        → removeEmotion (인자 index)
//   감정 더하기 단추 onclick (551행: addCharEmotion)                                           → addEmotion
//   감정 지시 글칸 bind:value (561행)                                                          → setField
//   inlayViewScreen 체크 bind:check + onChange (564-574행)                                     → setField + afterInlayViewScreenChange
//   이미지 생성 글칸 셋 bind:value (581, 583, 585행)                                            → setField
//   inlayViewScreen 체크 bind:check + onChange (587-591행)                                     → setField + afterInlayViewScreenChange
//   prebuiltAssetCommand 체크 bind:check (596행)                                               → setField
//   prebuiltAssetStyle select bind:value (599행)                                               → setField
//   에셋 더하기 단추 onclick (610-626행: selectMultipleFile + saveAsset)                        → addAdditionalAssets
//   에셋 이름 TextInput bind:value (649행)                                                     → setField
//   에셋 지우기 단추 onclick (653-660행: fmIndex=-1, splice)                                    → removeAdditionalAsset (인자 index)
//   에셋 제외 단추 onclick (664-672행: prebuiltAssetExclude 뒤집기)                             → togglePrebuiltAssetExclude (인자 index)
//
// 원본은 DBState.db.characters[$selectedCharID] 를 직접 읽고 고쳤다. 서버판은 동작이 그 세션의 선택된 캐릭터를 DB 에서 찾아 고친다.
// 그림·감정·그룹 그림은 이미 옮겨진 src/app/characters 의 함수를 부른다. 파일 고르기는 그 동작을 일으킨 세션의 것이다(deps.getFiles).
// 새 항목의 기본값은 원본 핸들러가 넣는 값 그대로이다(카드·호환).
import type { character, groupChat } from '../../../../domain/character'
import type { Database } from '../../../../domain/database'
import type { CardAssetStore, CardFallbackImageSource } from '../../../../formats/card/common/interfaces'
import { updateInlayScreen } from '../../../../engine/inlay/inlayScreen'
import type { IdGenerator } from '../../../../ports/id'
import type { ImageProcessor } from '../../../../ports/image'
import type { Logger } from '../../../../ports/logger'
import type { LanguageTable } from '../../../../shared/lang'
import { addCharEmotion, rmCharEmotion } from '../../../characters/emotion'
import { changeCharImage, selectCharImg } from '../../../characters/charIcon'
import { makeGroupImage } from '../../../characters/groupImage'
import type { PickedFile } from '../../../shared/fileTransfer'
import type { SettingEnv } from '../../../setting/env'
import { ActionInputError } from '../../../session/actions'
import type { ActionRegistry } from '../../../session/actions'
import type { Session } from '../../../session/session'
import { isRecord, parseBoolean, parseNone, parseText } from '../../core/args'
import { registerCharFieldAction } from './charFieldAction'
import type { CharFieldRule } from './charFieldAction'
import { CHAR_CONFIG, charConfigLocalState, currentChar } from './charConfigState'

export const CHAR_CONFIG_DISPLAY_ACTION = {
    setViewSubMenu: `${CHAR_CONFIG}#setViewSubMenu`,
    selectGroupImage: `${CHAR_CONFIG}#selectGroupImage`,
    removeCharacterImage: `${CHAR_CONFIG}#removeCharacterImage`,
    selectCcAsset: `${CHAR_CONFIG}#selectCcAsset`,
    addCharacterImage: `${CHAR_CONFIG}#addCharacterImage`,
    toggleIconRemoveMode: `${CHAR_CONFIG}#toggleIconRemoveMode`,
    makeGroupImage: `${CHAR_CONFIG}#makeGroupImage`,
    setViewScreen: `${CHAR_CONFIG}#setViewScreen`,
    removeEmotion: `${CHAR_CONFIG}#removeEmotion`,
    addEmotion: `${CHAR_CONFIG}#addEmotion`,
    afterInlayViewScreenChange: `${CHAR_CONFIG}#afterInlayViewScreenChange`,
    addAdditionalAssets: `${CHAR_CONFIG}#addAdditionalAssets`,
    removeAdditionalAsset: `${CHAR_CONFIG}#removeAdditionalAsset`,
    togglePrebuiltAssetExclude: `${CHAR_CONFIG}#togglePrebuiltAssetExclude`,
    setField: `${CHAR_CONFIG}#setField`,
} as const

// 원본 selectCharImg 의 파일 고르기 확장자(reference/src/ts/characters.ts:89)
const IMAGE_EXTENSIONS = ['png', 'webp', 'gif', 'jpg', 'jpeg']
// 원본 addCharEmotion 의 파일 고르기 확장자(reference/src/ts/characters.ts:163)
const EMOTION_EXTENSIONS = ['png', 'webp', 'gif']
// 원본 612행의 에셋 확장자
const ASSET_EXTENSIONS = ['png', 'webp', 'mp4', 'mp3', 'gif', 'jpeg', 'jpg', 'ttf', 'otf', 'css', 'webm', 'woff', 'woff2', 'svg', 'avif']

export interface CharacterDisplayActionDeps {
    getDatabase: () => Database
    getLanguage: () => LanguageTable
    logger: Logger
    ids: IdGenerator
    // 원본: reference/src/ts/globalApi.svelte.ts:234 (saveAsset), :272 (readImage)
    assets: Pick<CardAssetStore, 'saveAsset' | 'readImage'>
    // 원본: reference/src/ts/characters.ts:722-798 (makeGroupImage 의 canvas)
    image: Pick<ImageProcessor, 'gridPng'>
    noneImage: CardFallbackImageSource
    // 원본: reference/src/ts/util.ts:44-99 (selectSingleFile, selectMultipleFile)
    getFiles: (session: Session) => Pick<SettingEnv, 'pickFiles'>
}

// 원본 473, 533, 561, 581, 583, 585, 596, 599, 649행의 bind: 자리(지금 캐릭터 기준 경로)
const FIELD_RULES: readonly CharFieldRule[] = [
    { path: 'largePortrait', kind: 'boolean', allow: (c) => c.type === 'character' },
    { path: 'emotionImages.#.0', kind: 'text', allow: (c, p) => Array.isArray(c.emotionImages) && typeof p[1] === 'number' && p[1] < c.emotionImages.length },
    { path: 'newGenData.emotionInstructions', kind: 'text', allow: (c) => c.type === 'character' && !!(c as character).newGenData },
    { path: 'newGenData.prompt', kind: 'text', allow: (c) => c.type === 'character' && !!(c as character).newGenData },
    { path: 'newGenData.negative', kind: 'text', allow: (c) => c.type === 'character' && !!(c as character).newGenData },
    { path: 'newGenData.instructions', kind: 'text', allow: (c) => c.type === 'character' && !!(c as character).newGenData },
    { path: 'inlayViewScreen', kind: 'boolean', allow: (c) => c.type === 'character' },
    { path: 'prebuiltAssetCommand', kind: 'boolean', allow: (c) => c.type === 'character' },
    { path: 'prebuiltAssetStyle', kind: 'enum', options: ['', 'dynamic'], allow: (c) => c.type === 'character' },
    {
        path: 'additionalAssets.#.0',
        kind: 'text',
        allow: (c, p) => c.type === 'character' && Array.isArray((c as character).additionalAssets) && typeof p[1] === 'number' && p[1] < (c as character).additionalAssets!.length,
    },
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

interface ViewSubMenuArgs {
    index: number
}

function parseViewSubMenuArgs(raw: unknown): ViewSubMenuArgs {
    if (!isRecord(raw) || (raw.index !== 0 && raw.index !== 1 && raw.index !== 2)) {
        throw new ActionInputError('안쪽 탭 번호가 틀렸다')
    }
    return { index: raw.index }
}

interface InlayChangeArgs {
    mode: 'emotion' | 'imggen'
}

function parseInlayChangeArgs(raw: unknown): InlayChangeArgs {
    if (!isRecord(raw) || (raw.mode !== 'emotion' && raw.mode !== 'imggen')) {
        throw new ActionInputError('모드가 틀렸다')
    }
    return { mode: raw.mode }
}

// 원본 488-505행의 viewScreen select. 캐릭터와 그룹의 고를 수 있는 값이 다르다.
function parseViewScreenInput(raw: unknown, char: character | groupChat): string {
    const input = parseText(raw)
    const allowed = char.type === 'group' ? ['none', 'single', 'multiple', 'emp'] : ['none', 'emotion', 'imggen']
    if (!allowed.includes(input)) {
        throw new ActionInputError('viewScreen 값이 틀렸다')
    }
    return input
}

export function registerCharacterDisplayActions(registry: ActionRegistry, deps: CharacterDisplayActionDeps): void {
    const A = CHAR_CONFIG_DISPLAY_ACTION

    // 원본 371-385행
    registry.register<ViewSubMenuArgs, null>({
        name: A.setViewSubMenu,
        parseArgs: parseViewSubMenuArgs,
        parseInput: parseNone,
        touchesDatabase: false,
        run({ session, args }) {
            const db = deps.getDatabase()
            charConfigLocalState(session.local, db, session.stores.selectedCharID.get()).viewSubMenu.set(args.index)
        },
    })

    // 원본 390행
    registry.register<null, null>({
        name: A.selectGroupImage,
        parseArgs: parseNone,
        parseInput: parseNone,
        async run({ session, notifyDatabaseChanged }) {
            const db = deps.getDatabase()
            const charId = session.stores.selectedCharID.get()
            const [file] = await deps.getFiles(session).pickFiles(IMAGE_EXTENSIONS, 'single')
            await selectCharImg({ db, assets: deps.assets, logger: deps.logger }, charId, file ?? null)
            notifyDatabaseChanged('characters')
        },
    })

    // 원본 400-413행
    registry.register<null, null>({
        name: A.removeCharacterImage,
        parseArgs: parseNone,
        parseInput: parseNone,
        run({ session, notifyDatabaseChanged }) {
            const db = deps.getDatabase()
            const charId = session.stores.selectedCharID.get()
            const char = db.characters[charId]
            if (!char) {
                return
            }
            const state = charConfigLocalState(session.local, db, charId)
            if (char.type === 'character' && char.image !== '' && char.image && state.iconRemoveMode.get()) {
                char.image = ''
                const ccAssets = (char as character).ccAssets
                if (ccAssets && ccAssets.length > 0) {
                    changeCharImage(db, charId, 0)
                }
                state.iconRemoveMode.set(false)
                notifyDatabaseChanged('characters')
            }
        },
    })

    // 원본 430-438행. changeCharImage 는 ccAssets[index] 를 읽으므로, 두 갈래 모두 그 자리가 있는지 먼저 본다.
    registry.register<IndexArgs, null>({
        name: A.selectCcAsset,
        parseArgs: parseIndexArgs,
        parseInput: parseNone,
        run({ session, args, notifyDatabaseChanged }) {
            const db = deps.getDatabase()
            const charId = session.stores.selectedCharID.get()
            const char = db.characters[charId]
            if (!char || char.type !== 'character') {
                return
            }
            const c = char as character
            const ccAssets = c.ccAssets
            if (!ccAssets || args.index >= ccAssets.length) {
                return
            }
            const state = charConfigLocalState(session.local, db, charId)
            if (!state.iconRemoveMode.get()) {
                changeCharImage(db, charId, args.index)
                notifyDatabaseChanged('characters')
            } else {
                ccAssets.splice(args.index, 1)
                state.iconRemoveMode.set(false)
                notifyDatabaseChanged('characters')
            }
        },
    })

    // 원본 453행
    registry.register<null, null>({
        name: A.addCharacterImage,
        parseArgs: parseNone,
        parseInput: parseNone,
        async run({ session, notifyDatabaseChanged }) {
            const db = deps.getDatabase()
            const charId = session.stores.selectedCharID.get()
            const [file] = await deps.getFiles(session).pickFiles(IMAGE_EXTENSIONS, 'single')
            await selectCharImg({ db, assets: deps.assets, logger: deps.logger }, charId, file ?? null)
            notifyDatabaseChanged('characters')
        },
    })

    // 원본 463-467행
    registry.register<null, null>({
        name: A.toggleIconRemoveMode,
        parseArgs: parseNone,
        parseInput: parseNone,
        touchesDatabase: false,
        run({ session }) {
            const db = deps.getDatabase()
            const state = charConfigLocalState(session.local, db, session.stores.selectedCharID.get())
            state.iconRemoveMode.set(!state.iconRemoveMode.get())
        },
    })

    // 원본 478행
    registry.register<null, null>({
        name: A.makeGroupImage,
        parseArgs: parseNone,
        parseInput: parseNone,
        async run({ session, notifyDatabaseChanged }) {
            await makeGroupImage({
                db: deps.getDatabase(),
                dialog: session.dialog,
                stores: session.stores,
                ids: deps.ids,
                assets: deps.assets,
                noneImage: deps.noneImage,
                image: deps.image,
            })
            notifyDatabaseChanged('characters')
        },
    })

    // 원본 488-505행 (bind:value + onchange 를 한 동작으로)
    registry.register<null, string>({
        name: A.setViewScreen,
        parseArgs: parseNone,
        parseInput: (raw) => parseText(raw),
        run({ session, input, notifyDatabaseChanged }) {
            const db = deps.getDatabase()
            const charId = session.stores.selectedCharID.get()
            const char = db.characters[charId]
            if (!char) {
                return
            }
            const value = parseViewScreenInput(input, char)
            char.viewScreen = value as character['viewScreen']
            if (char.type === 'character') {
                db.characters[charId] = updateInlayScreen(char as character)
            }
            notifyDatabaseChanged('characters')
        },
    })

    // 원본 536-538행
    registry.register<IndexArgs, null>({
        name: A.removeEmotion,
        parseArgs: parseIndexArgs,
        parseInput: parseNone,
        run({ session, args, notifyDatabaseChanged }) {
            rmCharEmotion(deps.getDatabase(), session.stores.selectedCharID.get(), args.index)
            notifyDatabaseChanged('characters')
        },
    })

    // 원본 551행
    registry.register<null, null>({
        name: A.addEmotion,
        parseArgs: parseNone,
        parseInput: parseNone,
        async run({ session, notifyDatabaseChanged }) {
            const db = deps.getDatabase()
            const charId = session.stores.selectedCharID.get()
            session.stores.addingEmotion.set(true)
            try {
                const files = await deps.getFiles(session).pickFiles(EMOTION_EXTENSIONS, 'multiple')
                await addCharEmotion({ db, assets: deps.assets, stores: { addingEmotion: session.stores.addingEmotion } }, charId, files.length > 0 ? files : null)
                notifyDatabaseChanged('characters')
            } finally {
                session.stores.addingEmotion.set(false)
            }
        },
    })

    // 원본 564-574, 587-591행의 onChange. bind 가 값을 먼저 넣은 뒤 이 동작이 돈다.
    // CheckInput.change 는 bind 와 onChange 에 같은 참/거짓을 입력으로 준다(CheckInputActions.ts:35-38). 그래서 입력은 참/거짓이다.
    registry.register<InlayChangeArgs, boolean>({
        name: A.afterInlayViewScreenChange,
        parseArgs: parseInlayChangeArgs,
        parseInput: parseBoolean,
        run({ session, args, notifyDatabaseChanged }) {
            const db = deps.getDatabase()
            const charId = session.stores.selectedCharID.get()
            const char = db.characters[charId]
            if (!char || char.type !== 'character') {
                return
            }
            const c = char as character
            if (args.mode === 'emotion') {
                if (c.inlayViewScreen && c.additionalAssets === undefined) {
                    c.additionalAssets = []
                } else if (!c.inlayViewScreen && c.additionalAssets!.length === 0) {
                    c.additionalAssets = undefined
                }
            }
            db.characters[charId] = updateInlayScreen(c)
            notifyDatabaseChanged('characters')
        },
    })

    // 원본 610-626행
    registry.register<null, null>({
        name: A.addAdditionalAssets,
        parseArgs: parseNone,
        parseInput: parseNone,
        async run({ session, notifyDatabaseChanged }) {
            const db = deps.getDatabase()
            const charId = session.stores.selectedCharID.get()
            const char = db.characters[charId]
            if (!char || char.type !== 'character') {
                return
            }
            const c = char as character
            const files = await deps.getFiles(session).pickFiles(ASSET_EXTENSIONS, 'multiple')
            c.additionalAssets = c.additionalAssets ?? []
            if (files.length === 0) {
                notifyDatabaseChanged('characters')
                return
            }
            for (const f of files) {
                const name = f.name
                const extension = (name.split('.').pop() as string).toLowerCase()
                const imgp = await deps.assets.saveAsset(f.data, '', extension)
                c.additionalAssets.push([name, imgp, extension])
            }
            notifyDatabaseChanged('characters')
        },
    })

    // 원본 653-660행. 지울 자리가 있을 때만 fmIndex 를 -1 로 되돌린다(원본은 splice 전에 그 줄을 지나간다).
    registry.register<IndexArgs, null>({
        name: A.removeAdditionalAsset,
        parseArgs: parseIndexArgs,
        parseInput: parseNone,
        run({ session, args, notifyDatabaseChanged }) {
            const db = deps.getDatabase()
            const charId = session.stores.selectedCharID.get()
            const char = db.characters[charId]
            if (!char || char.type !== 'character') {
                return
            }
            const c = char as character
            if (!c.additionalAssets || args.index >= c.additionalAssets.length) {
                return
            }
            const chat = c.chats[c.chatPage]
            if (chat) {
                chat.fmIndex = -1
            }
            c.additionalAssets.splice(args.index, 1)
            notifyDatabaseChanged('characters')
        },
    })

    // 원본 664-672행
    registry.register<IndexArgs, null>({
        name: A.togglePrebuiltAssetExclude,
        parseArgs: parseIndexArgs,
        parseInput: parseNone,
        run({ session, args, notifyDatabaseChanged }) {
            const db = deps.getDatabase()
            const char = db.characters[session.stores.selectedCharID.get()]
            if (!char || char.type !== 'character') {
                return
            }
            const c = char as character
            const asset = c.additionalAssets?.[args.index]
            if (!asset) {
                return
            }
            c.prebuiltAssetExclude ??= []
            if (c.prebuiltAssetExclude.includes(asset[1])) {
                c.prebuiltAssetExclude = c.prebuiltAssetExclude.filter((e) => e !== asset[1])
            } else {
                c.prebuiltAssetExclude.push(asset[1])
            }
            notifyDatabaseChanged('characters')
        },
    })

    // 원본 473, 533, 561, 581, 583, 585, 596, 599, 649행의 bind: 자리
    registerCharFieldAction(registry, {
        name: A.setField,
        rules: FIELD_RULES,
        getDatabase: deps.getDatabase,
        logger: deps.logger,
    })
}
