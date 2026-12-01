// 원본: reference/src/lib/ChatScreens/ChatScreen.svelte
// openChatList·openModuleList 의 bind 와 두 창의 close 핸들러.
import { ActionInputError } from '../../session/actions'
import type { ActionRegistry } from '../../session/actions'
import type { LocalStateAccess } from '../../session/localState'

export const CHAT_SCREEN = 'lib/ChatScreens/ChatScreen.svelte'
export const CHAT_SCREEN_ACTION = {
    setOpenChatList: `${CHAT_SCREEN}#setOpenChatList`,
    setOpenModuleList: `${CHAT_SCREEN}#setOpenModuleList`,
    closeChatList: `${CHAT_SCREEN}#closeChatList`,
    closeModuleList: `${CHAT_SCREEN}#closeModuleList`,
} as const

export function chatScreenState(local: LocalStateAccess) {
    return {
        openChatList: local.store(CHAT_SCREEN, 'openChatList', () => false),
        openModuleList: local.store(CHAT_SCREEN, 'openModuleList', () => false),
    }
}

function parseBoolean(raw: unknown): boolean {
    if (typeof raw !== 'boolean') throw new ActionInputError('창 상태가 불리언이 아니다')
    return raw
}

export function registerChatScreenActions(registry: ActionRegistry): void {
    registry.register<null, boolean>({
        name: CHAT_SCREEN_ACTION.setOpenChatList,
        touchesDatabase: false,
        parseArgs: () => null,
        parseInput: parseBoolean,
        run({ session, input }) { chatScreenState(session.local).openChatList.set(input) },
    })
    registry.register<null, boolean>({
        name: CHAT_SCREEN_ACTION.setOpenModuleList,
        touchesDatabase: false,
        parseArgs: () => null,
        parseInput: parseBoolean,
        run({ session, input }) { chatScreenState(session.local).openModuleList.set(input) },
    })
    registry.register<null, null>({
        name: CHAT_SCREEN_ACTION.closeChatList,
        touchesDatabase: false,
        parseArgs: () => null,
        parseInput: () => null,
        run({ session }) { chatScreenState(session.local).openChatList.set(false) },
    })
    registry.register({
        name: CHAT_SCREEN_ACTION.closeModuleList,
        touchesDatabase: false,
        parseArgs: () => null,
        run({ session }) { chatScreenState(session.local).openModuleList.set(false) },
    })
}
