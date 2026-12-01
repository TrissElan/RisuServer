// 원본: reference/src/lib/Playground/PlaygroundParser.svelte
// 원본 핸들러 → 동작: input 의 bind:value → setInput, TextAreaInput 의 onInput → onInput.
import type { ActionRegistry } from '../../session/actions'
import type { LocalStateAccess } from '../../session/localState'
import { parseNone, parseText } from '../core/args'

export const PLAYGROUND_PARSER = 'lib/Playground/PlaygroundParser.svelte'
export const PLAYGROUND_PARSER_ACTION = {
    setInput: `${PLAYGROUND_PARSER}#setInput`,
    onInput: `${PLAYGROUND_PARSER}#onInput`,
} as const

export function playgroundParserLocalState(local: LocalStateAccess) {
    return {
        input: local.store(PLAYGROUND_PARSER, 'input', () => ''),
        output: local.store(PLAYGROUND_PARSER, 'output', () => ''),
    }
}

export interface PlaygroundParserActionDeps {
    // 원본 ParseMarkdown. 세션의 현재 선택 상태로 묶인 함수를 넘긴다.
    parseMarkdown(data: string): Promise<string>
}

export function registerPlaygroundParserActions(registry: ActionRegistry, deps: PlaygroundParserActionDeps): void {
    registry.register<null, string>({
        name: PLAYGROUND_PARSER_ACTION.setInput,
        touchesDatabase: false,
        parseArgs: parseNone,
        parseInput: parseText,
        run({ session, input }) {
            playgroundParserLocalState(session.local).input.set(input)
        },
    })

    registry.register<null, null>({
        name: PLAYGROUND_PARSER_ACTION.onInput,
        touchesDatabase: false,
        parseArgs: parseNone,
        parseInput: parseNone,
        async run({ session }) {
            const state = playgroundParserLocalState(session.local)
            try {
                state.output.set(await deps.parseMarkdown(state.input.get()))
            } catch (error) {
                state.output.set(`Error: ${String(error)}`)
            }
        },
    })
}
