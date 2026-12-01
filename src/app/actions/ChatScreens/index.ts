// ChatScreens(C1)의 동작 등록 입구. 조립은 deps.chat(session)에 세션마다 하나인 C0 ChatUseCases 를 넘긴다.
import type { ActionRegistry } from '../../session/actions'
import { registerAssetInputActions } from './AssetInputActions'
import { registerChatActions } from './ChatActions'
import { registerChatScreenActions } from './ChatScreenActions'
import { registerChatsActions } from './ChatsActions'
import { registerCreatorQuoteActions } from './CreatorQuoteActions'
import { registerDefaultChatScreenActions } from './DefaultChatScreenActions'
import type { ChatScreensActionDeps } from './deps'
import { registerPartialEditActions } from './PartialEdit'
import { registerResizeBoxActions } from './ResizeBoxActions'
import { registerSuggestionActions } from './SuggestionActions'
import { registerTransitionImageActions } from './TransitionImageActions'

export type { ChatScreensActionDeps } from './deps'

export function registerChatScreensActions(registry: ActionRegistry, deps: ChatScreensActionDeps): void {
    registerChatScreenActions(registry)
    registerDefaultChatScreenActions(registry, deps)
    registerChatsActions(registry, deps)
    registerChatActions(registry, deps)
    registerPartialEditActions(registry, deps)
    registerResizeBoxActions(registry)
    registerTransitionImageActions(registry)
    registerAssetInputActions(registry, deps)
    registerSuggestionActions(registry, deps)
    registerCreatorQuoteActions(registry, deps)
}
