// 원본: reference/src/lib/Playground/PlaygroundImageGen.svelte
//
// 원본 핸들러 → 동작: prompt, negPrompt 의 bind:value → setPrompt, setNegPrompt, Generate 단추의 run → run.
// 그림 생성(AI 요청)은 run 을 눌렀을 때만 한다.
import { createBlankChar } from '../../../domain/characterLookup'
import type { ImageGenerator } from '../../../engine/contracts/imagegen'
import type { IdGenerator } from '../../../ports/id'
import type { ActionRegistry } from '../../session/actions'
import type { LocalStateAccess } from '../../session/localState'
import { parseNone, parseText } from '../core/args'

export const PLAYGROUND_IMAGE_GEN = 'lib/Playground/PlaygroundImageGen.svelte'
export const PLAYGROUND_IMAGE_GEN_ACTION = {
    setPrompt: `${PLAYGROUND_IMAGE_GEN}#setPrompt`,
    setNegPrompt: `${PLAYGROUND_IMAGE_GEN}#setNegPrompt`,
    run: `${PLAYGROUND_IMAGE_GEN}#run`,
} as const

export function playgroundImageGenLocalState(local: LocalStateAccess) {
    return {
        prompt: local.store(PLAYGROUND_IMAGE_GEN, 'prompt', () => ''),
        negPrompt: local.store(PLAYGROUND_IMAGE_GEN, 'negPrompt', () => ''),
        img: local.store(PLAYGROUND_IMAGE_GEN, 'img', () => ''),
        generating: local.store(PLAYGROUND_IMAGE_GEN, 'generating', () => false),
    }
}

export interface PlaygroundImageGenActionDeps {
    ids: IdGenerator
    generateAIImage: ImageGenerator
}

export function registerPlaygroundImageGenActions(registry: ActionRegistry, deps: PlaygroundImageGenActionDeps): void {
    registry.register<null, string>({
        name: PLAYGROUND_IMAGE_GEN_ACTION.setPrompt,
        touchesDatabase: false,
        parseArgs: parseNone,
        parseInput: parseText,
        run({ session, input }) {
            playgroundImageGenLocalState(session.local).prompt.set(input)
        },
    })

    registry.register<null, string>({
        name: PLAYGROUND_IMAGE_GEN_ACTION.setNegPrompt,
        touchesDatabase: false,
        parseArgs: parseNone,
        parseInput: parseText,
        run({ session, input }) {
            playgroundImageGenLocalState(session.local).negPrompt.set(input)
        },
    })

    registry.register<null, null>({
        name: PLAYGROUND_IMAGE_GEN_ACTION.run,
        parseArgs: parseNone,
        parseInput: parseNone,
        async run({ session }) {
            const state = playgroundImageGenLocalState(session.local)
            if (state.generating.get()) {
                return
            }
            state.generating.set(true)
            const generated = await deps.generateAIImage(
                state.prompt.get(),
                createBlankChar(() => deps.ids.uuid()),
                state.negPrompt.get(),
                'inlay',
            )
            state.generating.set(false)
            if (generated) {
                state.img.set(generated)
            }
        },
    })
}
