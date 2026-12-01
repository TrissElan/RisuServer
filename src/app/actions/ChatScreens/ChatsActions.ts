// 원본: reference/src/lib/ChatScreens/Chats.svelte
// 메시지 목록의 동작: 더 불러오기(loadPages), 자동 스크롤, 새 메시지 알림.
import type { ActionRegistry } from '../../session/actions'
import type { ChatScreensActionDeps } from './deps'

export const CHATS_ACTION = {
    afterChatsChanged: 'lib/ChatScreens/Chats.svelte#afterChatsChanged',
    scrollToLatestMessage: 'lib/ChatScreens/Chats.svelte#scrollToLatestMessage',
} as const

export function registerChatsActions(registry: ActionRegistry, deps: ChatScreensActionDeps): void {
    // 원본: Chats.svelte:200-227 ($effect: 메시지가 바뀐 뒤 새 메시지 알림과 자동 스크롤)
    registry.register({
        name: CHATS_ACTION.afterChatsChanged,
        touchesDatabase: false,
        run: async ({ session, args }) => {
            const chat = deps.chat(session)
            const wasAtBottom = typeof args === 'object' && args !== null && 'wasAtBottom' in args ? Boolean((args as Record<string, unknown>).wasAtBottom) : true
            const result = chat.afterMessagesChanged(wasAtBottom)
            if (result === 'scroll') {
                deps.scrollToLatestMessage(session)
            }
        },
    })

    // 원본: Chats.svelte:188-195 (scrollToLatestMessage)
    registry.register({
        name: CHATS_ACTION.scrollToLatestMessage,
        touchesDatabase: false,
        run: async ({ session }) => {
            const chat = deps.chat(session)
            chat.clearNewMessageButton()
            deps.scrollToLatestMessage(session)
        },
    })
}
