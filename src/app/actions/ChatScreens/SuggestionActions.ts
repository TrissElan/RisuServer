// 원본: reference/src/lib/ChatScreens/Suggestion.svelte
// 번역·새로고침·제안 사용·입력 복사 동작. 화면이 스스로 AI 를 부르는 첫 요청은 두지 않는다(C0 정책).
import { ActionInputError } from '../../session/actions'
import type { ActionRegistry } from '../../session/actions'
import type { LocalStateAccess } from '../../session/localState'
import { cancelSuggestionRequest } from '../../chat/suggestion'
import { isRecord } from '../core/args'
import type { ChatScreensActionDeps } from './deps'

export const SUGGESTION_COMPONENT = 'lib/ChatScreens/Suggestion.svelte'

export function suggestionViewState(local: LocalStateAccess, key: string) {
    return { key: local.store(SUGGESTION_COMPONENT, 'syncKey', () => key) }
}

export const SUGGESTION_ACTION = {
    toggleTranslate: `${SUGGESTION_COMPONENT}#toggleTranslate`,
    refreshSuggestions: `${SUGGESTION_COMPONENT}#refreshSuggestions`,
    useSuggestion: `${SUGGESTION_COMPONENT}#useSuggestion`,
    copySuggestion: `${SUGGESTION_COMPONENT}#copySuggestion`,
    updateSuggestions: `${SUGGESTION_COMPONENT}#updateSuggestions`,
} as const

function parseSuggest(raw: unknown): string {
    if (typeof raw !== 'string') throw new ActionInputError('제안이 글이 아니다')
    return raw
}

export function registerSuggestionActions(registry: ActionRegistry, deps: ChatScreensActionDeps): void {
    registry.register<null, null>({
        name: SUGGESTION_ACTION.toggleTranslate,
        touchesDatabase: false,
        parseArgs: () => null,
        parseInput: () => null,
        async run({ session }) { await deps.chat(session).toggleSuggestTranslate() },
    })
    registry.register<null, null>({
        name: SUGGESTION_ACTION.refreshSuggestions,
        parseArgs: () => null,
        parseInput: () => null,
        async run({ session }) { await deps.chat(session).refreshSuggestions() },
    })
    registry.register<string, null>({
        name: SUGGESTION_ACTION.useSuggestion,
        parseArgs: parseSuggest,
        parseInput: () => null,
        async run({ session, args }) { await deps.chat(session).useSuggestion(args) },
    })
    registry.register<string, null>({
        name: SUGGESTION_ACTION.copySuggestion,
        touchesDatabase: false,
        parseArgs: parseSuggest,
        parseInput: () => null,
        run({ session, args }) { deps.chat(session).copySuggestionToInput(args) },
    })
    registry.register<{ key: string }, null>({
        name: SUGGESTION_ACTION.updateSuggestions,
        touchesDatabase: false,
        parseArgs(raw) {
            if (!isRecord(raw) || typeof raw.key !== 'string') throw new ActionInputError('제안 동기화 열쇠가 틀렸다')
            return { key: raw.key }
        },
        parseInput: () => null,
        run({ session, args }) {
            deps.chat(session).syncSuggestions()
            suggestionViewState(session.local, args.key).key.set(args.key)
        },
    })
}
