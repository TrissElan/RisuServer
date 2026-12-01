// 원본: reference/src/lib/ChatScreens/ResizeBox.svelte
// handleStart·handleMove·handleEnd 를 같은 이름의 동작으로 옮긴다. 이동은 문서 이벤트의 필드와 window 크기로 계산한다.
import { ActionInputError } from '../../session/actions'
import type { ActionRegistry } from '../../session/actions'
import type { LocalStateAccess } from '../../session/localState'
import { isRecord, parseInputMeasures, requireWindowMeasure } from '../core/args'

export const RESIZE_BOX = 'lib/ChatScreens/ResizeBox.svelte'
export const RESIZE_BOX_ACTION = {
    handleStart: `${RESIZE_BOX}#handleStart`,
    handleMove: `${RESIZE_BOX}#handleMove`,
    handleEnd: `${RESIZE_BOX}#handleEnd`,
} as const

export function resizeBoxState(local: LocalStateAccess) {
    return {
        isResizing: local.store(RESIZE_BOX, 'isResizing', () => false),
        initial: local.reactive(RESIZE_BOX, 'initial', () => ({ width: 0, height: 0, x: 0, y: 0 })),
    }
}

interface PointerInput { x: number, y: number }
interface MoveInput extends PointerInput { maxWidth: number, maxHeight: number }

function numberField(fields: Record<string, unknown>, name: string): number | null {
    const value = fields[name]
    if (value === null || value === undefined) return null
    if (typeof value !== 'number' || !Number.isFinite(value)) throw new ActionInputError(`${name} 이 숫자가 아니다`)
    return value
}

function parsePointer(raw: unknown): PointerInput {
    if (!isRecord(raw) || !isRecord(raw.fields)) throw new ActionInputError('포인터 필드가 없다')
    const clientX = numberField(raw.fields, 'clientX')
    const clientY = numberField(raw.fields, 'clientY')
    const touchX = numberField(raw.fields, 'touchX')
    const touchY = numberField(raw.fields, 'touchY')
    const x = clientX || touchX
    const y = clientY || touchY
    if (x === null || y === null) throw new ActionInputError('포인터 좌표가 없다')
    return { x, y }
}

function parseMove(raw: unknown): MoveInput {
    const pointer = parsePointer(raw)
    const win = requireWindowMeasure(parseInputMeasures(raw))
    return { ...pointer, maxWidth: win.innerWidth * 0.8, maxHeight: win.innerHeight * 0.8 }
}

export function registerResizeBoxActions(registry: ActionRegistry): void {
    registry.register<null, PointerInput>({
        name: RESIZE_BOX_ACTION.handleStart,
        touchesDatabase: false,
        parseArgs: () => null,
        parseInput: parsePointer,
        run({ session, input }) {
            const state = resizeBoxState(session.local)
            const box = session.stores.ViewBoxsize.get()
            state.isResizing.set(true)
            Object.assign(state.initial, { width: box.width, height: box.height, x: input.x, y: input.y })
        },
    })
    registry.register<null, MoveInput>({
        name: RESIZE_BOX_ACTION.handleMove,
        touchesDatabase: false,
        parseArgs: () => null,
        parseInput: parseMove,
        run({ session, input }) {
            const state = resizeBoxState(session.local)
            if (!state.isResizing.get()) return
            const initial = state.initial
            session.stores.ViewBoxsize.set({
                width: Math.min(initial.width + initial.x - input.x, input.maxWidth),
                height: Math.min(initial.height + input.y - initial.y, input.maxHeight),
            })
        },
    })
    registry.register<null, null>({
        name: RESIZE_BOX_ACTION.handleEnd,
        touchesDatabase: false,
        parseArgs: () => null,
        parseInput: () => null,
        run({ session }) {
            resizeBoxState(session.local).isResizing.set(false)
        },
    })
}
