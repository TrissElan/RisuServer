// 원본: reference/src/lib/Playground/PlaygroundJinja.svelte
//
// 원본 핸들러 → 동작
//   input, json 의 bind:value → setInput, setJson
//   두 TextAreaInput 의 같은 onInput → onInput (어느 칸에서 왔는지와 상관없이 현재 두 값을 쓴다)
import type { ActionRegistry } from '../../session/actions'
import type { LocalStateAccess } from '../../session/localState'
import { parseNone, parseText } from '../core/args'

export const PLAYGROUND_JINJA = 'lib/Playground/PlaygroundJinja.svelte'
export const PLAYGROUND_JINJA_ACTION = {
    setInput: `${PLAYGROUND_JINJA}#setInput`,
    setJson: `${PLAYGROUND_JINJA}#setJson`,
    onInput: `${PLAYGROUND_JINJA}#onInput`,
} as const

const initialJson = () => JSON.stringify({
    messages: [{
        role: 'user',
        content: "Hello, I'm a user!",
    }, {
        role: 'assistant',
        content: "Hello, I'm a bot!",
    }],
    eos_token: '',
    bos_token: '',
}, null, 4)

export function playgroundJinjaLocalState(local: LocalStateAccess) {
    return {
        input: local.store(PLAYGROUND_JINJA, 'input', () => ''),
        json: local.store(PLAYGROUND_JINJA, 'json', initialJson),
        output: local.store(PLAYGROUND_JINJA, 'output', () => ''),
    }
}

export interface PlaygroundJinjaTemplate {
    render(values: Record<string, unknown>): string
}

export interface PlaygroundJinjaActionDeps {
    // 원본의 new Template(input) 와 template.render(values). @huggingface/jinja 의 같은 판을 연결하는 쪽이 넘긴다.
    createJinjaTemplate(template: string): PlaygroundJinjaTemplate
    renderJinja(template: PlaygroundJinjaTemplate, values: Record<string, unknown>): string
}

export function registerPlaygroundJinjaActions(registry: ActionRegistry, deps: PlaygroundJinjaActionDeps): void {
    registry.register<null, string>({
        name: PLAYGROUND_JINJA_ACTION.setInput,
        touchesDatabase: false,
        parseArgs: parseNone,
        parseInput: parseText,
        run({ session, input }) {
            playgroundJinjaLocalState(session.local).input.set(input)
        },
    })

    registry.register<null, string>({
        name: PLAYGROUND_JINJA_ACTION.setJson,
        touchesDatabase: false,
        parseArgs: parseNone,
        parseInput: parseText,
        run({ session, input }) {
            playgroundJinjaLocalState(session.local).json.set(input)
        },
    })

    registry.register<null, null>({
        name: PLAYGROUND_JINJA_ACTION.onInput,
        touchesDatabase: false,
        parseArgs: parseNone,
        parseInput: parseNone,
        run({ session }) {
            const state = playgroundJinjaLocalState(session.local)
            try {
                const template = deps.createJinjaTemplate(state.input.get())
                const values = JSON.parse(state.json.get())
                state.output.set(deps.renderJinja(template, values))
            } catch (error) {
                state.output.set(`Error: ${String(error)}`)
            }
        },
    })
}
