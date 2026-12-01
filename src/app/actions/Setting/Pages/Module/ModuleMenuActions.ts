// 모듈 만들기·고치기 화면(원본 reference/src/lib/Setting/Pages/Module/ModuleMenu.svelte)의 이벤트 핸들러에 해당하는 동작과 지역 상태.
//
// 원본 핸들러 → 동작 (모두 인자 id: 고치는 모듈의 id. 원본의 currentModule 이 가리키던 모듈이다)
//   윗줄 단추 다섯 onclick (submenu 를 바꾸고 로어북·정규식·트리거·에셋 목록을 처음 열 때 만든다. 152-194행) → selectTab (인자 tab)
//   이름 칸 bind:value (199행), 설명 칸 (201행), 이름공간 칸 (203행)                                       → setName, setDescription, setNamespace
//   아이콘 숨기기 체크 bind:check (205행)                                                                  → setHideIcon
//   사용자 정의 토글 글칸 bind:value (208행)                                                               → setCustomModuleToggle
//   로어북 '+' 단추 (addLorebook. 47-62행, 213행), 폴더 단추 (addLorebookFolder. 64-80행, 219-223행)         → addLorebook, addLorebookFolder
//   로어북 내려받기 단추 (exportLoreBook. 82-97행, 216행), 올리기 단추 (importLoreBook. 99-122행, 224행)       → exportLoreBook, importLoreBook
//   배경 HTML 글칸 bind:value (231행)                                                                       → setBackgroundEmbedding
//   정규식 '+' 단추 (addRegex. 124-135행, 234-236행), 내려받기 (237-239행), 올리기 (240-242행)               → addRegex, exportRegex, importRegex
//   에셋 '+' 단추 (selectMultipleFile 뒤 saveAsset. 253-267행)                                              → addAsset
//   에셋 이름 칸 bind:value (290행)                                                                         → setAssetName (인자 index)
//   에셋 지우기 단추 (294-298행)                                                                            → removeAsset (인자 index)
//   트리거 '+' 단추는 원본에서 이 화면이 아니라 TriggerList 안에 있다(addTrigger 함수는 원본에서도 부르는 곳이 없다)  → 옮기지 않았다
//   낮은 수준 접근 체크 bind:check (314행)                                                                  → setLowLevelAccess
//
// 원본의 submenu 는 화면을 만들 때마다 0 에서 시작하는 $state 라서 모듈 목록 쪽의 mode 가 바뀌어 이 화면이 사라지면 같이 사라진다(지역 상태의 그리기 구간 규칙이 같게 지운다).
// 원본의 assetFileExtensions, assetFilePath 는 미리보기 주소를 받아 두는 $effect.pre 의 결과라 view 가 그릴 때 계산한다(src/view/Setting/Pages/Module/ModuleMenu.ts).
import type { Database } from '../../../../../domain/database'
import type { loreBook } from '../../../../../domain/lorebook'
import type { RisuModule } from '../../../../../domain/module'
import { buildRegexExportFile, importRegexFile, REGEX_EXPORT_FILE_NAME } from '../../../../../engine/regex/regexFile'
import { importLorebookFile, LOREBOOK_EXPORT_FILE_NAME } from '../../../../../engine/lorebook/importExport'
import type { IdGenerator } from '../../../../../ports/id'
import { BrowserBuffer } from '../../../../../shared/browserBuffer'
import type { LanguageTable } from '../../../../../shared/lang'
import { ActionInputError } from '../../../../session/actions'
import type { ActionRegistry } from '../../../../session/actions'
import type { LocalStateAccess } from '../../../../session/localState'
import type { Session } from '../../../../session/session'
import type { SettingEnv } from '../../../../setting/env'
import { parseBoolean, parseNone, parseText } from '../../../core/args'
import { parseIdArgs } from './moduleArgs'

export const MODULE_MENU = 'lib/Setting/Pages/Module/ModuleMenu.svelte'

export const MODULE_MENU_ACTION = {
    selectTab: `${MODULE_MENU}#selectTab`,
    setName: `${MODULE_MENU}#setName`,
    setDescription: `${MODULE_MENU}#setDescription`,
    setNamespace: `${MODULE_MENU}#setNamespace`,
    setHideIcon: `${MODULE_MENU}#setHideIcon`,
    setCustomModuleToggle: `${MODULE_MENU}#setCustomModuleToggle`,
    addLorebook: `${MODULE_MENU}#addLorebook`,
    addLorebookFolder: `${MODULE_MENU}#addLorebookFolder`,
    exportLoreBook: `${MODULE_MENU}#exportLoreBook`,
    importLoreBook: `${MODULE_MENU}#importLoreBook`,
    setBackgroundEmbedding: `${MODULE_MENU}#setBackgroundEmbedding`,
    addRegex: `${MODULE_MENU}#addRegex`,
    exportRegex: `${MODULE_MENU}#exportRegex`,
    importRegex: `${MODULE_MENU}#importRegex`,
    addAsset: `${MODULE_MENU}#addAsset`,
    setAssetName: `${MODULE_MENU}#setAssetName`,
    removeAsset: `${MODULE_MENU}#removeAsset`,
    setLowLevelAccess: `${MODULE_MENU}#setLowLevelAccess`,
} as const

// 원본 ModuleMenu.svelte:22 의 $state submenu. 0 기본 정보, 1 로어북, 2 정규식, 3 트리거, 5 에셋(원본의 번호 그대로)
export function moduleMenuLocalState(local: LocalStateAccess) {
    return {
        submenu: local.store(MODULE_MENU, 'submenu', () => 0),
    }
}

export const MODULE_MENU_TABS = [0, 1, 2, 3, 5] as const
export type ModuleMenuTab = typeof MODULE_MENU_TABS[number]

// 원본 CheckInput.svelte 의 check 는 $bindable(false) 라서, bind:check 로 묶인 모듈의 값이 없으면 칸이 만들어질 때 false 가 모듈에 쓰인다(svelte 가 바인딩의 처음 값을 부모에 올린다).
// 원본 ModuleMenu.svelte:205 (아이콘 숨기기 칸, 기본 정보 쪽)와 314 (낮은 수준 접근 칸, 트리거 쪽). 그 쪽이 열릴 때 부른다.
export function applyModuleMenuDefaults(module: RisuModule, tab: number): void {
    if (tab === 0) {
        module.hideIcon ??= false
    } else if (tab === 3) {
        module.lowLevelAccess ??= false
    }
}

// 원본 ModuleMenu.svelte:14 에서 에셋을 고를 때 받는 확장자
const ASSET_EXTENSIONS = ['png', 'webp', 'mp4', 'mp3', 'gif', 'jpeg', 'jpg', 'ttf', 'otf', 'css', 'webm', 'woff', 'woff2', 'svg', 'avif']

export interface ModuleMenuActionDeps {
    getDatabase: () => Database
    getLanguage: () => LanguageTable
    ids: Pick<IdGenerator, 'uuid'>
    getEnv: (session: Session) => Pick<SettingEnv, 'downloadFile' | 'pickFiles'>
    // 원본: reference/src/ts/globalApi.svelte.ts:234 (saveAsset)
    saveAsset: (data: Uint8Array, customId?: string, fileName?: string) => Promise<string>
}

interface TabArgs {
    id: string
    tab: ModuleMenuTab
}

interface IndexArgs {
    id: string
    index: number
}

function parseTabArgs(raw: unknown): TabArgs {
    const { id } = parseIdArgs(raw)
    const tab = (raw as Record<string, unknown>).tab
    if (typeof tab !== 'number' || !(MODULE_MENU_TABS as readonly number[]).includes(tab)) {
        throw new ActionInputError('tab 이 목록에 없다')
    }
    return { id, tab: tab as ModuleMenuTab }
}

function parseIndexArgs(raw: unknown): IndexArgs {
    const { id } = parseIdArgs(raw)
    const index = (raw as Record<string, unknown>).index
    if (typeof index !== 'number' || !Number.isInteger(index) || index < 0) {
        throw new ActionInputError('index 가 0 이상의 정수가 아니다')
    }
    return { id, index }
}

// 원본: reference/src/lib/Setting/Pages/Module/ModuleMenu.svelte:47-317 (이벤트 핸들러 전부)
export function registerModuleMenuActions(registry: ActionRegistry, deps: ModuleMenuActionDeps): void {
    const A = MODULE_MENU_ACTION
    const find = (id: string): RisuModule | undefined => deps.getDatabase().modules.find((v) => v.id === id)

    // 이름·설명 같은 글 칸 하나를 고치는 동작
    const registerTextField = (name: string, field: 'name' | 'description' | 'namespace' | 'customModuleToggle' | 'backgroundEmbedding') => {
        registry.register<{ id: string }, string>({
            name,
            parseArgs: parseIdArgs,
            parseInput: parseText,
            run({ args, input, notifyDatabaseChanged }) {
                const module = find(args.id)
                if (!module) {
                    return
                }
                module[field] = input
                notifyDatabaseChanged('modules')
            },
        })
    }
    registerTextField(A.setName, 'name')
    registerTextField(A.setDescription, 'description')
    registerTextField(A.setNamespace, 'namespace')
    registerTextField(A.setCustomModuleToggle, 'customModuleToggle')
    registerTextField(A.setBackgroundEmbedding, 'backgroundEmbedding')

    const registerCheckField = (name: string, field: 'hideIcon' | 'lowLevelAccess') => {
        registry.register<{ id: string }, boolean>({
            name,
            parseArgs: parseIdArgs,
            parseInput: parseBoolean,
            run({ args, input, notifyDatabaseChanged }) {
                const module = find(args.id)
                if (!module) {
                    return
                }
                module[field] = input
                notifyDatabaseChanged('modules')
            },
        })
    }
    registerCheckField(A.setHideIcon, 'hideIcon')
    registerCheckField(A.setLowLevelAccess, 'lowLevelAccess')

    // 원본 152-194행. 쪽을 열 때 그 목록이 없으면 처음 만든다(??=).
    registry.register<TabArgs, null>({
        name: A.selectTab,
        parseArgs: parseTabArgs,
        parseInput: parseNone,
        run({ session, args, notifyDatabaseChanged }) {
            const module = find(args.id)
            if (!module) {
                return
            }
            if (args.tab === 1) {
                module.lorebook ??= []
            } else if (args.tab === 2) {
                module.regex ??= []
            } else if (args.tab === 3) {
                module.trigger ??= [{
                    comment: '',
                    type: 'manual',
                    conditions: [],
                    effect: [{
                        type: 'v2Header',
                        code: '',
                        indent: 0,
                    }],
                }, {
                    comment: 'New Event',
                    type: 'manual',
                    conditions: [],
                    effect: [],
                }]
            } else if (args.tab === 5) {
                module.assets ??= []
            }
            applyModuleMenuDefaults(module, args.tab)
            moduleMenuLocalState(session.local).submenu.set(args.tab)
            notifyDatabaseChanged('modules')
        },
    })

    // 원본 47-62행
    registry.register<{ id: string }, null>({
        name: A.addLorebook,
        parseArgs: parseIdArgs,
        parseInput: parseNone,
        run({ args, notifyDatabaseChanged }) {
            const module = find(args.id)
            if (!module || !Array.isArray(module.lorebook)) {
                return
            }
            module.lorebook.push({
                key: '',
                comment: `New Lore`,
                content: '',
                mode: 'normal',
                insertorder: 100,
                alwaysActive: false,
                secondkey: '',
                selective: false,
            })
            notifyDatabaseChanged('modules')
        },
    })

    // 원본 64-80행
    registry.register<{ id: string }, null>({
        name: A.addLorebookFolder,
        parseArgs: parseIdArgs,
        parseInput: parseNone,
        run({ args, notifyDatabaseChanged }) {
            const module = find(args.id)
            if (!module || !Array.isArray(module.lorebook)) {
                return
            }
            const id = deps.ids.uuid()
            module.lorebook.push({
                key: '\uf000folder:' + id,
                comment: `New Folder`,
                content: '',
                mode: 'folder',
                insertorder: 100,
                alwaysActive: false,
                secondkey: '',
                selective: false,
            })
            notifyDatabaseChanged('modules')
        },
    })

    // 원본 82-97행
    registry.register<{ id: string }, null>({
        name: A.exportLoreBook,
        parseArgs: parseIdArgs,
        parseInput: parseNone,
        touchesDatabase: false,
        async run({ session, args }) {
            const module = find(args.id)
            if (!module) {
                return
            }
            try {
                const lore = module.lorebook
                const stringl = BrowserBuffer.from(JSON.stringify({
                    type: 'risu',
                    ver: 1,
                    data: lore,
                }), 'utf-8')
                await deps.getEnv(session).downloadFile({ name: LOREBOOK_EXPORT_FILE_NAME, data: stringl })
                session.dialog.alertNormal(deps.getLanguage().successExport)
            } catch (error) {
                session.dialog.alertError(`${error}`)
            }
        },
    })

    // 원본 99-122행. 고른 파일을 차례로 읽다가 오류가 나면 거기서 멈추고 알린다.
    registry.register<{ id: string }, null>({
        name: A.importLoreBook,
        parseArgs: parseIdArgs,
        parseInput: parseNone,
        async run({ session, args, notifyDatabaseChanged }) {
            const module = find(args.id)
            if (!module) {
                return
            }
            const lore = module.lorebook
            const files = await deps.getEnv(session).pickFiles(['json', 'lorebook'], 'multiple')
            if (files.length === 0) {
                return
            }
            for (const f of files) {
                // 원본처럼 lorebook 이 없으면 lore.push 에서 나는 TypeError 를 그대로 알린다.
                // AGENTS.md 순수 서버 기반이라서 생기는 차이 > 브라우저 오류 글: V8 글이 Chromium 과 같다.
                const result = importLorebookFile(lore as loreBook[], f.data)
                if (result.error !== undefined) {
                    session.dialog.alertError(`${result.error}`)
                    break
                }
            }
            notifyDatabaseChanged('modules')
        },
    })

    // 원본 124-135행
    registry.register<{ id: string }, null>({
        name: A.addRegex,
        parseArgs: parseIdArgs,
        parseInput: parseNone,
        run({ args, notifyDatabaseChanged }) {
            const module = find(args.id)
            if (!module || !Array.isArray(module.regex)) {
                return
            }
            module.regex.push({
                comment: '',
                in: '',
                out: '',
                type: 'editinput',
            })
            notifyDatabaseChanged('modules')
        },
    })

    // 원본 237-239행 -> reference/src/ts/process/scripts.ts:30-39 (exportRegex)
    registry.register<{ id: string }, null>({
        name: A.exportRegex,
        parseArgs: parseIdArgs,
        parseInput: parseNone,
        touchesDatabase: false,
        async run({ session, args }) {
            const module = find(args.id)
            if (!module) {
                return
            }
            await deps.getEnv(session).downloadFile({ name: REGEX_EXPORT_FILE_NAME, data: buildRegexExportFile(module.regex ?? deps.getDatabase().globalscript) })
            session.dialog.alertNormal(deps.getLanguage().successExport)
        },
    })

    // 원본 240-242행 -> reference/src/ts/process/scripts.ts:41-66 (importRegex). 읽은 스크립트를 이 모듈의 정규식 목록 뒤에 덧붙인다.
    registry.register<{ id: string }, null>({
        name: A.importRegex,
        parseArgs: parseIdArgs,
        parseInput: parseNone,
        async run({ session, args, notifyDatabaseChanged }) {
            const module = find(args.id)
            if (!module) {
                return
            }
            const file = (await deps.getEnv(session).pickFiles(['json']))[0]
            if (!file) {
                return
            }
            const result = importRegexFile(module.regex, file.data)
            module.regex = result.scripts
            if (result.error !== undefined) {
                session.dialog.alertError(result.error)
            }
            notifyDatabaseChanged('modules')
        },
    })

    // 원본 253-267행
    registry.register<{ id: string }, null>({
        name: A.addAsset,
        parseArgs: parseIdArgs,
        parseInput: parseNone,
        async run({ session, args, notifyDatabaseChanged }) {
            const module = find(args.id)
            if (!module) {
                return
            }
            const da = await deps.getEnv(session).pickFiles(ASSET_EXTENSIONS, 'multiple')
            module.assets = module.assets ?? []
            if (da.length === 0) {
                notifyDatabaseChanged('modules')
                return
            }
            for (const f of da) {
                const img = f.data
                const name = f.name
                const extension = (name.split('.').pop() as string).toLowerCase()
                const imgp = await deps.saveAsset(img, '', extension)
                module.assets.push([name, imgp, extension])
                notifyDatabaseChanged('modules')
            }
        },
    })

    // 원본 290행
    registry.register<IndexArgs, string>({
        name: A.setAssetName,
        parseArgs: parseIndexArgs,
        parseInput: parseText,
        run({ args, input, notifyDatabaseChanged }) {
            const asset = find(args.id)?.assets?.[args.index]
            // 화면과 어긋난 채 보낸 입력(목록이 줄어든 뒤)은 무시한다.
            if (!asset) {
                return
            }
            asset[0] = input
            notifyDatabaseChanged('modules')
        },
    })

    // 원본 294-298행
    registry.register<IndexArgs, null>({
        name: A.removeAsset,
        parseArgs: parseIndexArgs,
        parseInput: parseNone,
        run({ args, notifyDatabaseChanged }) {
            const module = find(args.id)
            if (!module?.assets || args.index >= module.assets.length) {
                return
            }
            module.assets.splice(args.index, 1)
            notifyDatabaseChanged('modules')
        },
    })
}
