// 설정 창의 틀(원본 reference/src/lib/Setting/Settings.svelte)의 이벤트 핸들러에 해당하는 동작과 효과.
//
// 원본 핸들러 → 동작
//   왼쪽 메뉴 단추의 onclick ($SettingsMenuIndex = 번호. 40-150행)                     → selectMenu (인자 index)
//   플러그인 메뉴 단추의 onclick (menu.callback(). 156-162행)                          → pluginMenu (인자 index, id)
//   easyPanel 단추의 onclick (easyPanelStore.open = true. 168-172행)                    → openEasyPanel
//   메뉴 목록 오른쪽 위 ✖ 의 onclick (window.innerWidth < 700 일 때. settingsOpen.set(false). 186-190행) → closeSettings
//   쪽 오른쪽 위 ✖ 의 onclick (238-247행: 너비 >= 700 이면 settingsOpen.set(false), 아니면 $SettingsMenuIndex = -1) → closePane
//   BotSettings 의 goPromptTemplate 콜백 ($SettingsMenuIndex = 13. 199-201행)             → goPromptTemplate
//   PromptSettings 의 onGoBack 콜백 ($SettingsMenuIndex = 1. 227-229행)                  → goBack
//   GlobalLoreBookSettings 의 bind:openLoreList (215행)                                  → setOpenLoreList (입력 불리언)
//   Lorepreset 의 close 콜백 (openLoreList = false. 253행)                               → closeLoreList
// 너비를 읽는 핸들러(closePane)는 원본이 누를 때의 window.innerWidth 를 읽으므로 서버도 누를 때의 ClientInfo 너비를 읽는다.
// selectMenu 는 원본의 메뉴 단추가 쓰는 번호(SETTINGS_MENU_INDEXES)만 받는다.
// 이 동작들은 세션의 화면 상태만 바꾸므로(DB 는 건드리지 않는다) touchesDatabase 는 false 이다. pluginMenu 는 플러그인 콜백이 무엇을 하는지 모르므로 기본(DB 를 고칠 수 있다)이다.
//
// 효과(원본 28-30행의 script 최상위 코드) → attachSettingsEffects
//   if (window.innerWidth >= 900 && $SettingsMenuIndex === -1 && !$MobileGUI) $SettingsMenuIndex = 1
//   이 컴포넌트가 만들어질 때(설정 창이 열릴 때) 한 번 돈다. 서버판은 settingsOpen 이 참이 될 때 한 번 한다(그 값이 바뀌는 즉시, 화면이 그려지기 전에).
import type { Logger } from '../../../ports/logger'
import { ActionInputError } from '../../session/actions'
import type { ActionRegistry } from '../../session/actions'
import type { LocalStateAccess } from '../../session/localState'
import type { Session } from '../../session/session'
import { isRecord, parseBoolean, parseNone } from '../core/args'

export const SETTINGS = 'lib/Setting/Settings.svelte'

export const SETTINGS_ACTION = {
    selectMenu: `${SETTINGS}#selectMenu`,
    pluginMenu: `${SETTINGS}#pluginMenu`,
    openEasyPanel: `${SETTINGS}#openEasyPanel`,
    closeSettings: `${SETTINGS}#closeSettings`,
    closePane: `${SETTINGS}#closePane`,
    goPromptTemplate: `${SETTINGS}#goPromptTemplate`,
    goBack: `${SETTINGS}#goBack`,
    setOpenLoreList: `${SETTINGS}#setOpenLoreList`,
    closeLoreList: `${SETTINGS}#closeLoreList`,
} as const

// 원본 Settings.svelte 의 왼쪽 메뉴 단추가 $SettingsMenuIndex 에 넣는 번호 전부(1, 12, 2, 3, 10, 11, 14, 4, 0, 15, 6). 원본 146-154행의 후원자 메뉴(77)는 제외하는 기능이라 단추가 없으므로 그 번호의 입력은 거절한다(AGENTS.md 제외하는 기능 > 후원자 목록).
// 13 은 BotSettings 의 goPromptTemplate 콜백이, 1 은 PromptSettings 의 onGoBack 콜백이 넣는다(각자 동작이 있다). 쪽 번호표는 src/view/Setting/settingsPages.ts 에 있다.
export const SETTINGS_MENU_INDEXES: readonly number[] = [0, 1, 2, 3, 4, 6, 10, 11, 12, 14, 15]

// 원본 Settings.svelte 의 $state openLoreList (27행)
export function settingsLocalState(local: LocalStateAccess) {
    return {
        openLoreList: local.store(SETTINGS, 'openLoreList', () => false),
    }
}

interface MenuArgs {
    index: number
}

function parseMenuArgs(raw: unknown): MenuArgs {
    if (!isRecord(raw) || typeof raw.index !== 'number' || !SETTINGS_MENU_INDEXES.includes(raw.index)) {
        throw new ActionInputError('메뉴 번호가 틀렸다')
    }
    return { index: raw.index }
}

interface PluginMenuArgs {
    index: number
    id: string
}

function parsePluginMenuArgs(raw: unknown): PluginMenuArgs {
    if (!isRecord(raw) || typeof raw.index !== 'number' || !Number.isInteger(raw.index) || raw.index < 0 || typeof raw.id !== 'string') {
        throw new ActionInputError('플러그인 메뉴 인자가 틀렸다')
    }
    return { index: raw.index, id: raw.id }
}

// 원본: reference/src/lib/Setting/Settings.svelte (창 너비 700 을 가르는 곳)
export const SETTINGS_PANE_WIDTH = 700

export function registerSettingsActions(registry: ActionRegistry, deps: { logger: Logger }): void {
    registry.register<MenuArgs, null>({
        name: SETTINGS_ACTION.selectMenu,
        parseArgs: parseMenuArgs,
        parseInput: parseNone,
        touchesDatabase: false,
        run({ session, args }) {
            session.stores.SettingsMenuIndex.set(args.index)
        },
    })

    registry.register<PluginMenuArgs, null>({
        name: SETTINGS_ACTION.pluginMenu,
        parseArgs: parsePluginMenuArgs,
        parseInput: parseNone,
        async run({ session, args }) {
            // 화면과 서버가 어긋난 채 눌린(목록이 바뀐) 메뉴는 무시한다.
            const menu = session.stores.additionalSettingsMenu[args.index]
            if (!menu || menu.id !== args.id) {
                return
            }
            try {
                await menu.callback()
            } catch (error) {
                // 원본에서 onclick 안의 예외는 콘솔에만 남았다.
                deps.logger.error(`플러그인 설정 메뉴 ${menu.name} 의 콜백에서 오류`, error)
            }
        },
    })

    registry.register<null, null>({
        name: SETTINGS_ACTION.openEasyPanel,
        parseArgs: parseNone,
        parseInput: parseNone,
        touchesDatabase: false,
        run({ session }) {
            session.stores.easyPanelStore.open = true
        },
    })

    registry.register<null, null>({
        name: SETTINGS_ACTION.closeSettings,
        parseArgs: parseNone,
        parseInput: parseNone,
        touchesDatabase: false,
        run({ session }) {
            session.stores.settingsOpen.set(false)
        },
    })

    registry.register<null, null>({
        name: SETTINGS_ACTION.closePane,
        parseArgs: parseNone,
        parseInput: parseNone,
        touchesDatabase: false,
        run({ session }) {
            if (session.clientInfo().screenWidth >= SETTINGS_PANE_WIDTH) {
                session.stores.settingsOpen.set(false)
            } else {
                session.stores.SettingsMenuIndex.set(-1)
            }
        },
    })

    registry.register<null, null>({
        name: SETTINGS_ACTION.goPromptTemplate,
        parseArgs: parseNone,
        parseInput: parseNone,
        touchesDatabase: false,
        run({ session }) {
            session.stores.SettingsMenuIndex.set(13)
        },
    })

    registry.register<null, null>({
        name: SETTINGS_ACTION.goBack,
        parseArgs: parseNone,
        parseInput: parseNone,
        touchesDatabase: false,
        run({ session }) {
            session.stores.SettingsMenuIndex.set(1)
        },
    })

    registry.register<null, boolean>({
        name: SETTINGS_ACTION.setOpenLoreList,
        parseArgs: parseNone,
        parseInput: parseBoolean,
        touchesDatabase: false,
        run({ session, input }) {
            settingsLocalState(session.local).openLoreList.set(input)
        },
    })

    registry.register<null, null>({
        name: SETTINGS_ACTION.closeLoreList,
        parseArgs: parseNone,
        parseInput: parseNone,
        touchesDatabase: false,
        run({ session }) {
            settingsLocalState(session.local).openLoreList.set(false)
        },
    })
}

// 세션을 만들 때 한 번 붙인다. 돌려받은 함수를 부르면 뗀다.
// 원본: reference/src/lib/Setting/Settings.svelte:28-30
export function attachSettingsEffects(session: Session): () => void {
    return session.stores.settingsOpen.onChange((open) => {
        if (open && session.clientInfo().screenWidth >= 900 && session.stores.SettingsMenuIndex.get() === -1 && !session.stores.MobileGUI.get()) {
            session.stores.SettingsMenuIndex.set(1)
        }
    })
}
