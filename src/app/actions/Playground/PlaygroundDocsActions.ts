// 원본: reference/src/lib/Playground/PlaygroundDocs.svelte
//
// 원본 핸들러 → 동작: searchTerm 의 bind:value → setSearchTerm.
// 원본이 컴포넌트를 만들 때 registerCBS 로 모은 문서는, 메뉴에서 이 화면을 열 때 load 가 모은다.
import { createDefaultCBSRegisterArg, registerCBS } from '../../../engine/cbs/registerCbs'
import type { ActionRegistry } from '../../session/actions'
import type { LocalStateAccess } from '../../session/localState'
import { parseNone, parseText } from '../core/args'

export const PLAYGROUND_DOCS = 'lib/Playground/PlaygroundDocs.svelte'
export const PLAYGROUND_DOCS_ACTION = {
    load: `${PLAYGROUND_DOCS}#load`,
    setSearchTerm: `${PLAYGROUND_DOCS}#setSearchTerm`,
} as const

export interface PlaygroundDocEntry {
    name: string
    // 원본의 parseMarkdownSafe(description, { forbidTags: ['mark'] }) 를 지난 HTML.
    description: string
    alias: string[]
}

export function playgroundDocsLocalState(local: LocalStateAccess) {
    return {
        doc: local.store<PlaygroundDocEntry[]>(PLAYGROUND_DOCS, 'doc', () => []),
        searchTerm: local.store(PLAYGROUND_DOCS, 'searchTerm', () => ''),
    }
}

export interface PlaygroundDocsActionDeps {
    parseMarkdownSafe(data: string, arg?: { forbidTags?: readonly string[] }): string
}

export function registerPlaygroundDocsActions(registry: ActionRegistry, deps: PlaygroundDocsActionDeps): void {
    registry.register<null, null>({
        name: PLAYGROUND_DOCS_ACTION.load,
        touchesDatabase: false,
        parseArgs: parseNone,
        parseInput: parseNone,
        run({ session }) {
            const doc: PlaygroundDocEntry[] = []
            // createDefaultCBSRegisterArg 의 주석대로 문서 목록만 모을 때는 시각·난수 자리 채움 값을 쓴다.
            const arg = createDefaultCBSRegisterArg(() => 0, () => 0)
            arg.registerFunction = (entry) => {
                if (entry.internalOnly) {
                    return
                }
                doc.push({
                    name: entry.name,
                    description: deps.parseMarkdownSafe(entry.description, { forbidTags: ['mark'] }),
                    alias: entry.alias || [],
                })
            }
            registerCBS(arg)
            playgroundDocsLocalState(session.local).doc.set(doc)
        },
    })

    registry.register<null, string>({
        name: PLAYGROUND_DOCS_ACTION.setSearchTerm,
        touchesDatabase: false,
        parseArgs: parseNone,
        parseInput: parseText,
        run({ session, input }) {
            playgroundDocsLocalState(session.local).searchTerm.set(input)
        },
    })
}
