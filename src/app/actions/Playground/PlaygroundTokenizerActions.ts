// 원본: reference/src/lib/Playground/PlaygroundTokenizer.svelte
//
// 원본 핸들러 → 동작
//   input 의 bind:value → setInput, TextAreaInput 의 onInput → onInput
//   selectedTokenizer 의 bind:value + onTokenizerChange → onTokenizerChange (한 change 동작에서 값을 고친 뒤 필요하면 계산)
import type { Clock } from '../../../ports/clock'
import { tokenizerList } from '../../../engine/tokenizer/tokenizerList'
import { ActionInputError } from '../../session/actions'
import type { ActionRegistry } from '../../session/actions'
import type { LocalStateAccess } from '../../session/localState'
import type { Session } from '../../session/session'
import { parseNone, parseText } from '../core/args'

export const PLAYGROUND_TOKENIZER = 'lib/Playground/PlaygroundTokenizer.svelte'
export const PLAYGROUND_TOKENIZER_ACTION = {
    setInput: `${PLAYGROUND_TOKENIZER}#setInput`,
    onInput: `${PLAYGROUND_TOKENIZER}#onInput`,
    onTokenizerChange: `${PLAYGROUND_TOKENIZER}#onTokenizerChange`,
} as const

export function playgroundTokenizerLocalState(local: LocalStateAccess) {
    return {
        input: local.store(PLAYGROUND_TOKENIZER, 'input', () => ''),
        output: local.store(PLAYGROUND_TOKENIZER, 'output', () => ''),
        outputLength: local.store(PLAYGROUND_TOKENIZER, 'outputLength', () => 0),
        time: local.store(PLAYGROUND_TOKENIZER, 'time', () => 0),
        selectedTokenizer: local.store(PLAYGROUND_TOKENIZER, 'selectedTokenizer', () => 'tik'),
    }
}

export interface PlaygroundTokenizerActionDeps {
    clock: Clock
    encodeWithTokenizer(data: string, tokenizerType: string): Promise<Iterable<number>>
}

async function calculate(session: Session, deps: PlaygroundTokenizerActionDeps): Promise<void> {
    const state = playgroundTokenizerLocalState(session.local)
    try {
        const start = deps.clock.now()
        const tokenized = await deps.encodeWithTokenizer(state.input.get(), state.selectedTokenizer.get())
        state.time.set(deps.clock.now() - start)
        const tokenizedNumArray = Array.from(tokenized)
        state.outputLength.set(tokenizedNumArray.length)
        state.output.set(JSON.stringify(tokenizedNumArray))
    } catch (error) {
        state.output.set(`Error: ${String(error)}`)
    }
}

export function registerPlaygroundTokenizerActions(registry: ActionRegistry, deps: PlaygroundTokenizerActionDeps): void {
    registry.register<null, string>({
        name: PLAYGROUND_TOKENIZER_ACTION.setInput,
        touchesDatabase: false,
        parseArgs: parseNone,
        parseInput: parseText,
        run({ session, input }) {
            playgroundTokenizerLocalState(session.local).input.set(input)
        },
    })

    registry.register<null, null>({
        name: PLAYGROUND_TOKENIZER_ACTION.onInput,
        touchesDatabase: false,
        parseArgs: parseNone,
        parseInput: parseNone,
        async run({ session }) {
            await calculate(session, deps)
        },
    })

    registry.register<null, string>({
        name: PLAYGROUND_TOKENIZER_ACTION.onTokenizerChange,
        touchesDatabase: false,
        parseArgs: parseNone,
        parseInput(raw) {
            const value = parseText(raw)
            if (!tokenizerList.some(([name]) => name === value)) {
                throw new ActionInputError('알 수 없는 토크나이저다')
            }
            return value
        },
        async run({ session, input }) {
            const state = playgroundTokenizerLocalState(session.local)
            state.selectedTokenizer.set(input)
            if (state.input.get()) {
                await calculate(session, deps)
            }
        },
    })
}
