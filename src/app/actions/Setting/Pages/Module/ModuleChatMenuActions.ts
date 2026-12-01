// 채팅의 모듈 켜기 창(원본 reference/src/lib/Setting/Pages/Module/ModuleChatMenu.svelte)의 이벤트 핸들러에 해당하는 동작과 지역 상태.
//
// 원본 핸들러 → 동작
//   닫기 단추 onclick (close('') . 40-42행)                                                       → close (인자 close: 부모의 동작 참조)
//   검색 칸 bind:value={moduleSearch} (50행)                                                       → setSearch
//   alertMode 의 고르기 단추 onclick (close(rmodule.id). 72-76행)                                   → pick (인자 id, close)
//   채팅에 켜기·끄기 단추 onclick (그 채팅의 modules 에 넣거나 뺀다. $ReloadGUIPointer += 1. 88-99행)  → toggleChat (인자 id)
//   같은 단추 oncontextmenu (그 캐릭터의 modules 에 넣거나 뺀다. $ReloadGUIPointer += 1. 100-113행)    → toggleCharacter (인자 id)
//   '고치기' 단추 onclick ($SettingsMenuIndex = 14, $settingsOpen = true, close(''). 124-128행)       → openSettings (인자 close)
//
// 부모가 준 close 콜백은 동작 참조이다(src/app/actions/core/callRef.ts). 원본이 close(값) 으로 부르던 자리는 그 동작에 값(글)을 입력으로 준다.
// 지금 고른 캐릭터($selectedCharID)는 이 세션의 selectedCharID 스토어이다.
import type { Database } from '../../../../../domain/database'
import type { RisuModule } from '../../../../../domain/module'
import type { Logger } from '../../../../../ports/logger'
import { ActionInputError } from '../../../../session/actions'
import type { ActionRegistry } from '../../../../session/actions'
import type { LocalStateAccess } from '../../../../session/localState'
import type { Session } from '../../../../session/session'
import { callActionRef } from '../../../core/callRef'
import type { ActionRef } from '../../../core/callRef'
import { isRecord, parseActionRef, parseNone, parseText } from '../../../core/args'
import { parseIdArgs } from './moduleArgs'

export const MODULE_CHAT_MENU = 'lib/Setting/Pages/Module/ModuleChatMenu.svelte'

export const MODULE_CHAT_MENU_ACTION = {
    close: `${MODULE_CHAT_MENU}#close`,
    setSearch: `${MODULE_CHAT_MENU}#setSearch`,
    pick: `${MODULE_CHAT_MENU}#pick`,
    toggleChat: `${MODULE_CHAT_MENU}#toggleChat`,
    toggleCharacter: `${MODULE_CHAT_MENU}#toggleCharacter`,
    openSettings: `${MODULE_CHAT_MENU}#openSettings`,
} as const

// 원본 ModuleChatMenu.svelte:18 의 $state moduleSearch
export function moduleChatMenuLocalState(local: LocalStateAccess) {
    return {
        moduleSearch: local.store(MODULE_CHAT_MENU, 'moduleSearch', () => ''),
    }
}

export interface ModuleChatMenuActionDeps {
    logger: Logger
    getDatabase: () => Database
}

interface CloseArgs {
    close: ActionRef | null
}

interface PickArgs extends CloseArgs {
    id: string
}

function parseCloseArgs(raw: unknown): CloseArgs {
    if (raw === null || raw === undefined) {
        return { close: null }
    }
    if (!isRecord(raw)) {
        throw new ActionInputError('인자가 틀렸다')
    }
    return { close: parseActionRef(raw.close) }
}

function parsePickArgs(raw: unknown): PickArgs {
    const { id } = parseIdArgs(raw)
    return { id, close: parseActionRef((raw as Record<string, unknown>).close) }
}

// 원본: reference/src/lib/Setting/Pages/Module/ModuleChatMenu.svelte:35-131 (이벤트 핸들러 전부)
export function registerModuleChatMenuActions(registry: ActionRegistry, deps: ModuleChatMenuActionDeps): void {
    const A = MODULE_CHAT_MENU_ACTION
    const find = (id: string): RisuModule | undefined => deps.getDatabase().modules.find((v) => v.id === id)
    // 원본 $selectedCharID 가 가리키는 캐릭터와 그 채팅
    const target = (session: Session) => {
        const char = deps.getDatabase().characters[session.stores.selectedCharID.get()]
        return char ? { char, chat: char.chats[char.chatPage] } : null
    }
    const callClose = (session: Session, who: string, ref: ActionRef | null, value: string) =>
        callActionRef(registry, deps.logger, session, who, ref, value)

    registry.register<CloseArgs, null>({
        name: A.close,
        parseArgs: parseCloseArgs,
        parseInput: parseNone,
        touchesDatabase: false,
        async run({ session, args }) {
            await callClose(session, A.close, args.close, '')
        },
    })

    registry.register<null, string>({
        name: A.setSearch,
        parseArgs: parseNone,
        parseInput: parseText,
        touchesDatabase: false,
        run({ session, input }) {
            moduleChatMenuLocalState(session.local).moduleSearch.set(input)
        },
    })

    // 원본 72-76행
    registry.register<PickArgs, null>({
        name: A.pick,
        parseArgs: parsePickArgs,
        parseInput: parseNone,
        touchesDatabase: false,
        async run({ session, args }) {
            // 화면과 어긋난 채 눌린(그 사이 지워진 모듈) 단추는 무시한다.
            if (!find(args.id)) {
                return
            }
            await callClose(session, A.pick, args.close, args.id)
        },
    })

    // 원본 88-99행
    registry.register<{ id: string }, null>({
        name: A.toggleChat,
        parseArgs: parseIdArgs,
        parseInput: parseNone,
        run({ session, args, notifyDatabaseChanged }) {
            const t = target(session)
            if (!t || !find(args.id)) {
                return
            }
            const modules = t.chat.modules as string[]
            if (modules.includes(args.id)) {
                modules.splice(modules.indexOf(args.id), 1)
            } else {
                modules.push(args.id)
            }
            session.stores.ReloadGUIPointer.set(session.stores.ReloadGUIPointer.get() + 1)
            notifyDatabaseChanged('characters')
        },
    })

    // 원본 100-113행
    registry.register<{ id: string }, null>({
        name: A.toggleCharacter,
        parseArgs: parseIdArgs,
        parseInput: parseNone,
        run({ session, args, notifyDatabaseChanged }) {
            const t = target(session)
            if (!t || !find(args.id)) {
                return
            }
            if (!t.char.modules) {
                t.char.modules = []
            }
            if (t.char.modules.includes(args.id)) {
                t.char.modules.splice(t.char.modules.indexOf(args.id), 1)
            } else {
                t.char.modules.push(args.id)
            }
            session.stores.ReloadGUIPointer.set(session.stores.ReloadGUIPointer.get() + 1)
            notifyDatabaseChanged('characters')
        },
    })

    // 원본 124-128행
    registry.register<CloseArgs, null>({
        name: A.openSettings,
        parseArgs: parseCloseArgs,
        parseInput: parseNone,
        touchesDatabase: false,
        async run({ session, args }) {
            session.stores.SettingsMenuIndex.set(14)
            session.stores.settingsOpen.set(true)
            await callClose(session, A.openSettings, args.close, '')
        },
    })
}
