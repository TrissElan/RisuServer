// 원본: reference/src/lib/Playground/PlaygroundSyntax.svelte
//
// 원본 핸들러 → 동작: input 의 bind:value → setInput, TextAreaInput 의 onInput → onInput.
// 원본의 sleep(1)은 Svelte 의 bind 갱신을 기다리는 양보다. 서버는 TextAreaInput 이 bind 동작을 끝낸 뒤 onInput 을 부륯으로 같은 값을 읽는다.
import type { RisuChatParser } from '../../../engine/contracts/cbs'
import type { ActionRegistry } from '../../session/actions'
import type { LocalStateAccess } from '../../session/localState'
import { parseNone, parseText } from '../core/args'

export const PLAYGROUND_SYNTAX = 'lib/Playground/PlaygroundSyntax.svelte'
export const PLAYGROUND_SYNTAX_ACTION = {
    setInput: `${PLAYGROUND_SYNTAX}#setInput`,
    onInput: `${PLAYGROUND_SYNTAX}#onInput`,
} as const

export function playgroundSyntaxLocalState(local: LocalStateAccess) {
    return {
        input: local.store(PLAYGROUND_SYNTAX, 'input', () => ''),
        output: local.store(PLAYGROUND_SYNTAX, 'output', () => ''),
    }
}

export interface PlaygroundSyntaxActionDeps {
    risuChatParser: RisuChatParser
}

export function registerPlaygroundSyntaxActions(registry: ActionRegistry, deps: PlaygroundSyntaxActionDeps): void {
    registry.register<null, string>({
        name: PLAYGROUND_SYNTAX_ACTION.setInput,
        touchesDatabase: false,
        parseArgs: parseNone,
        parseInput: parseText,
        run({ session, input }) {
            playgroundSyntaxLocalState(session.local).input.set(input)
        },
    })

    registry.register<null, null>({
        name: PLAYGROUND_SYNTAX_ACTION.onInput,
        touchesDatabase: false,
        parseArgs: parseNone,
        parseInput: parseNone,
        run({ session }) {
            const state = playgroundSyntaxLocalState(session.local)
            try {
                state.output.set(deps.risuChatParser(state.input.get(), { consistantChar: true }))
            } catch (error) {
                state.output.set(`Error: ${String(error)}`)
            }
        },
    })
}
