// 원본: reference/src/lib/ChatScreens/TransitionImage.svelte
// processSrc·handleTransitionEnd 를 지역 상태 갱신 동작으로 옮긴다. 그리기 중에는 상태를 쓰지 않고,
// elresize·animationstart 가 processSrc 를, animationend 가 handleTransitionEnd 를 부른다.
import { ActionInputError } from '../../session/actions'
import type { ActionRegistry } from '../../session/actions'
import type { LocalStateAccess } from '../../session/localState'
import { isRecord } from '../core/args'

export const TRANSITION_IMAGE = 'lib/ChatScreens/TransitionImage.svelte'
export const TRANSITION_IMAGE_ACTION = {
    processSrc: `${TRANSITION_IMAGE}#processSrc`,
    handleTransitionEnd: `${TRANSITION_IMAGE}#handleTransitionEnd`,
} as const

export type TransitionStyle = 'normal' | 'emp' | string
export interface TransitionSource { src: string[], style: TransitionStyle }

export function transitionImageState(local: LocalStateAccess, instance: string, initial: TransitionSource) {
    return {
        currentSrc: local.store<string[]>(TRANSITION_IMAGE, 'currentSrc', () => [...initial.src], instance),
        oldSrc: local.store<string[]>(TRANSITION_IMAGE, 'oldSrc', () => [], instance),
        showOldImage: local.store(TRANSITION_IMAGE, 'showOldImage', () => false, instance),
        styleType: local.store<TransitionStyle>(TRANSITION_IMAGE, 'styleType', () => initial.style, instance),
        oldStyleType: local.store<TransitionStyle>(TRANSITION_IMAGE, 'oldStyleType', () => 'normal', instance),
    }
}

export function splitTransitionSource(input: readonly string[]): TransitionSource {
    const result = [...input]
    let style: TransitionStyle = 'normal'
    if (result.length > 1) {
        style = result[0]
        result.splice(0, 1)
    }
    return { src: result, style }
}

interface ProcessArgs extends TransitionSource { instance: string }
function parseProcess(raw: unknown): ProcessArgs {
    if (!isRecord(raw) || typeof raw.instance !== 'string' || !Array.isArray(raw.src) || raw.src.some((v) => typeof v !== 'string') || typeof raw.style !== 'string') {
        throw new ActionInputError('그림 인자가 틀렸다')
    }
    return { instance: raw.instance, src: [...raw.src], style: raw.style }
}

function same(a: readonly string[], b: readonly string[]): boolean {
    return JSON.stringify(a) === JSON.stringify(b)
}

export function registerTransitionImageActions(registry: ActionRegistry): void {
    registry.register<ProcessArgs, null>({
        name: TRANSITION_IMAGE_ACTION.processSrc,
        touchesDatabase: false,
        parseArgs: parseProcess,
        parseInput: () => null,
        run({ session, args }) {
            const next = { src: args.src, style: args.style }
            const state = transitionImageState(session.local, args.instance, next)
            const current = state.currentSrc.get()
            if (same(next.src, current) && next.style === state.styleType.get()) return
            state.showOldImage.set(false)
            if (current.length === 0) {
                state.currentSrc.set([...next.src])
                state.styleType.set(next.style)
                return
            }
            state.oldSrc.set([...current])
            state.oldStyleType.set(state.styleType.get())
            state.currentSrc.set([...next.src])
            state.styleType.set(next.style)
            state.showOldImage.set(true)
        },
    })
    registry.register<{ instance: string }, null>({
        name: TRANSITION_IMAGE_ACTION.handleTransitionEnd,
        touchesDatabase: false,
        parseArgs(raw) {
            if (!isRecord(raw) || typeof raw.instance !== 'string') throw new ActionInputError('인스턴스가 틀렸다')
            return { instance: raw.instance }
        },
        parseInput: () => null,
        run({ session, args }) {
            transitionImageState(session.local, args.instance, { src: [], style: 'normal' }).showOldImage.set(false)
        },
    })
}
