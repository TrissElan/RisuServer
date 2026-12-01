// 사용자 지정 사이드바 설정 창(원본 reference/src/lib/Others/CustomSidebarConfig.svelte)의 이벤트 핸들러에 해당하는 동작과, 이 창이 드는 지역 상태.
//
// 원본 핸들러 → 동작
//   배경 div onclick, 닫기 단추 onclick (customSideBarConfigDialogStore.open = false. 16-18행, 63-65행)  → close
//   안쪽 상자 div onclick (e.stopPropagation(). 21행)                                                  → 동작 없음(화면 파일이 data-stop 으로 옮긴다)
//   Add Item 단추 (configPage = 'add'. 55-57행)                                                        → setPage (인자 page: 'add')
//   Back to List 단추 (configPage = 'list'. 138-140행)                                                 → setPage (인자 page: 'list')
//   Back 단추 (configPage = 'add'. 150-152행)                                                          → setPage (인자 page: 'add')
//   설정 단추 (search = '', configPage = 'addSettingsSubmenu'. 129-132행)                               → setPage (인자 page: 'addSettingsSubmenu')
//                                                                                                       search = '' 은 설정 쪽으로 들어갈 때 이 동작이 한다.
//   항목 Delete 단추 onclick (목록에서 id 가 같은 것을 거른다. 41-46행)                                  → deleteItem (인자 id)
//   모델·프리셋·루트아웃·페르소나 단추 onclick (push 후 configPage = 'list'. 75-124행)                   → addItem (인자 type)
//   검색 TextInput bind:value (148행)                                                                    → setSearch (입력 글)
//   설정 항목 단추 onclick (type 'setting' 으로 push 후 configPage = 'list'. 158-167행)                 → addSettingItem (인자 subType)
//
// 서버판 메모
// - 원본은 DBState.db.customSidebarItems 를 직접 고쳤다. 서버판은 동작이 deps.getDatabase() 의 DB 를 고치고 notifyDatabaseChanged('customSidebarItems') 로 알린다.
// - 원본 addSettingsSubmenu 목록의 항목 글(language[labelKey] || id)은 customSidebarSettingLabel 이 만든다(화면과 동작이 같이 쓴다).
// - 설정 항목 더하기는 브라우저가 보낸 subType 이 getFullSettingsData('') 의 id 가운데 있을 때만 받고, label 은 서버에서 다시 구한다.
// - 지우기의 id 는 글이기만 하면 받는다. 없는 id 면 목록이 그대로 남는다(원본의 filter 와 같다).
//
// 잇는 방법(조립 쪽이 할 일. 이 파일은 조립 파일을 고치지 않는다)
//   - 등록: registerCustomSidebarConfigActions(registry, deps). registry 는 세션 동작 틀(createActionRegistry)이다.
//   - deps.getDatabase: 세션이 쓰는 DB(서버에 하나)를 돌려주는 함수. 빈 DB 가 아니라 정규화된 DB 를 준다.
//   - deps.getLanguage: 지금 고른 언어의 언어 표를 돌려주는 함수(원본 language).
//   - deps.ids: IdGenerator 의 uuid 를 쓴다(원본 crypto.randomUUID).
//   - deps.catalogs: createSettingCatalogs() 로 한 번 만든 객체(src/app/setting/catalog.ts). 설정 항목 목록을 언어 표마다 캐시한다.
//   - 화면: src/view/Others/CustomSidebarConfig.ts 의 CustomSidebarConfig({}, ctx) 를 App 의 customSideBarConfigDialogStore 갈래에서 부른다(현재 App.ts 에는 notMoved 로 남아 있다).
//   - 닫기 동작은 세션의 customSideBarConfigDialogStore.open 을 끈다. 여는 쪽은 CustomSidebarConfigButtonActions 가 맡는다.
//   - 지역 상태(configPage, search)는 세션의 지역 상태 저장소에 있다. 창을 닫으면 화면 영역이 그려지지 않아 상태가 지워진다.
import type { Database } from '../../../domain/database'
import type { IdGenerator } from '../../../ports/id'
import type { LanguageTable } from '../../../shared/lang'
import { ActionInputError } from '../../session/actions'
import type { ActionRegistry } from '../../session/actions'
import type { LocalStateAccess } from '../../session/localState'
import type { SettingCatalogs } from '../../setting/catalog'
import { isRecord } from '../core/args'

export const CUSTOM_SIDEBAR_CONFIG = 'lib/Others/CustomSidebarConfig.svelte'

export const CUSTOM_SIDEBAR_CONFIG_ACTION = {
    close: `${CUSTOM_SIDEBAR_CONFIG}#close`,
    setPage: `${CUSTOM_SIDEBAR_CONFIG}#setPage`,
    setSearch: `${CUSTOM_SIDEBAR_CONFIG}#setSearch`,
    deleteItem: `${CUSTOM_SIDEBAR_CONFIG}#deleteItem`,
    addItem: `${CUSTOM_SIDEBAR_CONFIG}#addItem`,
    addSettingItem: `${CUSTOM_SIDEBAR_CONFIG}#addSettingItem`,
} as const

// 원본 configPage 의 값 셋
export type CustomSidebarConfigPage = 'list' | 'add' | 'addSettingsSubmenu'

const PAGES: readonly CustomSidebarConfigPage[] = ['list', 'add', 'addSettingsSubmenu']

// 원본 reference/src/lib/Others/CustomSidebarConfig.svelte:9-10 의 $state configPage('list'), search(''). 컴포넌트 하나에 하나이다.
export function customSidebarConfigLocalState(local: LocalStateAccess) {
    return {
        configPage: local.store<CustomSidebarConfigPage>(CUSTOM_SIDEBAR_CONFIG, 'configPage', () => 'list'),
        search: local.store<string>(CUSTOM_SIDEBAR_CONFIG, 'search', () => ''),
    }
}

// 원본 reference/src/lib/Others/CustomSidebarConfig.svelte:72-135 (추가 단추의 type 과 글)
const ADD_ITEM_TYPES = ['model', 'preset', 'loadout', 'persona'] as const
export type CustomSidebarAddItemType = (typeof ADD_ITEM_TYPES)[number]

function addItemLabel(language: LanguageTable, type: CustomSidebarAddItemType): string {
    switch (type) {
        case 'model': return language.model
        case 'preset': return language.presets
        case 'loadout': return language.loadouts
        case 'persona': return language.persona
    }
}

// 원본 reference/src/lib/Others/CustomSidebarConfig.svelte:162-164, 169 (설정 항목의 글: language[labelKey] || id)
export function customSidebarSettingLabel(language: LanguageTable, item: { id: string, labelKey?: string }): string {
    const fromTable = item.labelKey ? (language as unknown as Record<string, string | undefined>)[item.labelKey] : undefined
    return fromTable || item.id
}

export interface CustomSidebarConfigActionDeps {
    getDatabase: () => Database
    getLanguage: () => LanguageTable
    ids: Pick<IdGenerator, 'uuid'>
    // 설정 항목 목록의 언어 표별 캐시(src/app/setting/catalog.ts). 연결하는 쪽이 createSettingCatalogs() 로 하나 만들어 넘긴다.
    catalogs: SettingCatalogs
}

interface PageArgs {
    page: CustomSidebarConfigPage
}

function parsePageArgs(raw: unknown): PageArgs {
    if (!isRecord(raw) || !PAGES.includes(raw.page as CustomSidebarConfigPage)) {
        throw new ActionInputError('쪽 이름이 list, add, addSettingsSubmenu 가 아니다')
    }
    return { page: raw.page as CustomSidebarConfigPage }
}

interface IdArgs {
    id: string
}

function parseIdArgs(raw: unknown): IdArgs {
    if (!isRecord(raw) || typeof raw.id !== 'string') {
        throw new ActionInputError('id 가 글이 아니다')
    }
    return { id: raw.id }
}

interface AddItemArgs {
    type: CustomSidebarAddItemType
}

function parseAddItemArgs(raw: unknown): AddItemArgs {
    if (!isRecord(raw) || !ADD_ITEM_TYPES.includes(raw.type as CustomSidebarAddItemType)) {
        throw new ActionInputError('추가할 항목 종류가 틀렸다')
    }
    return { type: raw.type as CustomSidebarAddItemType }
}

interface AddSettingItemArgs {
    subType: string
}

// 브라우저가 보낸 subType 이 설정 항목 목록(getFullSettingsData(''))의 id 가운데 있는지 본다.
function parseAddSettingItemArgs(raw: unknown, deps: CustomSidebarConfigActionDeps): AddSettingItemArgs {
    if (!isRecord(raw) || typeof raw.subType !== 'string') {
        throw new ActionInputError('subType 이 글이 아니다')
    }
    const known = deps.catalogs.for(deps.getLanguage()).getFullSettingsData('')
    if (!known.some((item) => item.id === raw.subType)) {
        throw new ActionInputError('설정 항목 번호가 목록에 없다')
    }
    return { subType: raw.subType }
}

// 원본 reference/src/lib/Others/CustomSidebarConfig.svelte (이벤트 핸들러 전부)
export function registerCustomSidebarConfigActions(registry: ActionRegistry, deps: CustomSidebarConfigActionDeps): void {
    const A = CUSTOM_SIDEBAR_CONFIG_ACTION

    // 원본 16-18행, 63-65행. 창을 닫는다.
    registry.register<null, null>({
        name: A.close,
        parseArgs: (raw) => {
            if (raw !== null && raw !== undefined) {
                throw new ActionInputError('인자가 없어야 한다')
            }
            return null
        },
        parseInput: (raw) => {
            if (raw !== null && raw !== undefined) {
                throw new ActionInputError('입력이 없어야 한다')
            }
            return null
        },
        touchesDatabase: false,
        run({ session }) {
            session.stores.customSideBarConfigDialogStore.open = false
        },
    })

    // 원본 55-57, 129-132, 138-140, 150-152행. 창의 쪽을 바꾼다. 설정 쪽으로 들어갈 때는 검색 글을 지운다.
    registry.register<PageArgs, null>({
        name: A.setPage,
        parseArgs: parsePageArgs,
        parseInput: (raw) => {
            if (raw !== null && raw !== undefined) {
                throw new ActionInputError('입력이 없어야 한다')
            }
            return null
        },
        touchesDatabase: false,
        run({ session, args }) {
            const state = customSidebarConfigLocalState(session.local)
            if (args.page === 'addSettingsSubmenu') {
                state.search.set('')
            }
            state.configPage.set(args.page)
        },
    })

    // 원본 148행 (bind:value). 검색 글을 바꾼다.
    registry.register<null, string>({
        name: A.setSearch,
        parseArgs: (raw) => {
            if (raw !== null && raw !== undefined) {
                throw new ActionInputError('인자가 없어야 한다')
            }
            return null
        },
        parseInput: (raw) => {
            if (typeof raw !== 'string') {
                throw new ActionInputError('글이 아니다')
            }
            return raw
        },
        touchesDatabase: false,
        run({ session, input }) {
            customSidebarConfigLocalState(session.local).search.set(input)
        },
    })

    // 원본 41-46행. id 가 같은 항목을 목록에서 거른다. 없는 id 면 목록은 그대로다.
    registry.register<IdArgs, null>({
        name: A.deleteItem,
        parseArgs: parseIdArgs,
        parseInput: (raw) => {
            if (raw !== null && raw !== undefined) {
                throw new ActionInputError('입력이 없어야 한다')
            }
            return null
        },
        run({ args, notifyDatabaseChanged }) {
            const db = deps.getDatabase()
            db.customSidebarItems = db.customSidebarItems.filter((item) => item.id !== args.id)
            notifyDatabaseChanged('customSidebarItems')
        },
    })

    // 원본 75-124행. 모델·프리셋·루트아웃·페르소나 항목을 더하고 목록으로 돌아간다.
    registry.register<AddItemArgs, null>({
        name: A.addItem,
        parseArgs: parseAddItemArgs,
        parseInput: (raw) => {
            if (raw !== null && raw !== undefined) {
                throw new ActionInputError('입력이 없어야 한다')
            }
            return null
        },
        run({ session, args, notifyDatabaseChanged }) {
            const db = deps.getDatabase()
            db.customSidebarItems.push({
                id: deps.ids.uuid(),
                type: args.type,
                subType: 'none',
                label: addItemLabel(deps.getLanguage(), args.type),
            })
            customSidebarConfigLocalState(session.local).configPage.set('list')
            notifyDatabaseChanged('customSidebarItems')
        },
    })

    // 원본 158-167행. 설정 항목 하나를 더하고 목록으로 돌아간다. label 은 서버에서 다시 구한다.
    registry.register<AddSettingItemArgs, null>({
        name: A.addSettingItem,
        parseArgs: (raw) => parseAddSettingItemArgs(raw, deps),
        parseInput: (raw) => {
            if (raw !== null && raw !== undefined) {
                throw new ActionInputError('입력이 없어야 한다')
            }
            return null
        },
        run({ session, args, notifyDatabaseChanged }) {
            const language = deps.getLanguage()
            const item = deps.catalogs.for(language).getFullSettingsData('').find((i) => i.id === args.subType)
            if (!item) {
                return
            }
            const db = deps.getDatabase()
            db.customSidebarItems.push({
                id: deps.ids.uuid(),
                type: 'setting',
                subType: item.id,
                label: customSidebarSettingLabel(language, item),
            })
            customSidebarConfigLocalState(session.local).configPage.set('list')
            notifyDatabaseChanged('customSidebarItems')
        },
    })
}
