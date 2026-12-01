// 원본: reference/src/lib/ChatScreens/CreatorQuote.svelte 와 DefaultChatScreen.svelte:899-905
import type { ActionRegistry } from '../../session/actions'
import type { ChatScreensActionDeps } from './deps'

export const CREATOR_QUOTE_ACTION = 'lib/ChatScreens/CreatorQuote.svelte#onRemove'

export function registerCreatorQuoteActions(registry: ActionRegistry, deps: ChatScreensActionDeps): void {
    registry.register<null, null>({
        name: CREATOR_QUOTE_ACTION,
        parseArgs: () => null,
        parseInput: () => null,
        run({ session }) { deps.chat(session).removeCreatorQuote() },
    })
}
