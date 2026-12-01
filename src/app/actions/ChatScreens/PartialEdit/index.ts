// 원본: reference/src/lib/ChatScreens/PartialEditController.svelte
import { partialEditState } from '../../../chat'
import type { PartialEditSource } from '../../../chat'
import { ActionInputError } from '../../../session/actions'
import type { ActionDef, ActionRegistry } from '../../../session/actions'
import type { Session } from '../../../session/session'
import { messageIndexInRange } from '../../../chat/messages'
import { isRecord, parseInputMeasures, parseNone, requireMeasure } from '../../core/args'
import type { ChatScreensActionDeps } from '../deps'
import { canShowDragSelection, editTextHeight } from './geometry'
import type { PartialEditRect } from './geometry'
import { hideBlockButton, hideDragButton, partialEditViewState } from './state'

export { blockButtonStyle, canShowDragSelection, dragButtonStyle, editTextHeight, hasTextContent, isMouseInButtonZone, isMouseOnBlockButton } from './geometry'
export type { PartialEditRect } from './geometry'
export { hideBlockButton, hideDragButton, partialEditViewState } from './state'
export type { PartialEditBlockControl, PartialEditDragControl, PartialEditViewState } from './state'

export const PARTIAL_EDIT_ACTION = {
    showBlockButton: 'lib/ChatScreens/PartialEditController.svelte#showBlockButton',
    hideBlockButton: 'lib/ChatScreens/PartialEditController.svelte#hideBlockButton',
    showDragButton: 'lib/ChatScreens/PartialEditController.svelte#showDragButton',
    hideDragButton: 'lib/ChatScreens/PartialEditController.svelte#hideDragButton',
    setViewport: 'lib/ChatScreens/PartialEditController.svelte#setViewport',
    startBlockEdit: 'lib/ChatScreens/PartialEditController.svelte#startBlockEdit',
    startBlockDelete: 'lib/ChatScreens/PartialEditController.svelte#startBlockDelete',
    startDragEdit: 'lib/ChatScreens/PartialEditController.svelte#startDragEdit',
    startDragDelete: 'lib/ChatScreens/PartialEditController.svelte#startDragDelete',
    selectMatchAtIndex: 'lib/ChatScreens/PartialEditController.svelte#selectMatchAtIndex',
    cancelMatchSelection: 'lib/ChatScreens/PartialEditController.svelte#cancelMatchSelection',
    handleSave: 'lib/ChatScreens/PartialEditController.svelte#handleSave',
    handleCancel: 'lib/ChatScreens/PartialEditController.svelte#handleCancel',
    handleConfirmDelete: 'lib/ChatScreens/PartialEditController.svelte#handleConfirmDelete',
    handleCancelDelete: 'lib/ChatScreens/PartialEditController.svelte#handleCancelDelete',
    closeMatchFailedModal: 'lib/ChatScreens/PartialEditController.svelte#closeMatchFailedModal',
    handleKeydown: 'lib/ChatScreens/PartialEditController.svelte#handleKeydown',
    adjustHeight: 'lib/ChatScreens/PartialEditController.svelte#adjustHeight',
    release: 'lib/ChatScreens/PartialEditController.svelte#release',
} as const

interface ItemArgs {
    idx: number
}

interface StartArgs extends ItemArgs {
    translatedView: boolean
    firstMessage: boolean
}

function idxOf(raw: unknown): number {
    if (!isRecord(raw) || typeof raw.idx !== 'number' || !Number.isInteger(raw.idx)) {
        throw new ActionInputError('메시지 번호(idx)가 없다')
    }
    return raw.idx
}

function itemArgs(raw: unknown): ItemArgs {
    return { idx: idxOf(raw) }
}

function startArgs(raw: unknown): StartArgs {
    if (!isRecord(raw)) throw new ActionInputError('부분 수정 인자가 객체가 아니다')
    return {
        idx: idxOf(raw),
        translatedView: raw.translatedView === true,
        firstMessage: raw.firstMessage === true,
    }
}

function finite(raw: unknown, name: string): number {
    if (typeof raw !== 'number' || !Number.isFinite(raw)) {
        throw new ActionInputError(`${name} 가 숫자가 아니다`)
    }
    return raw
}

function rectOf(raw: unknown): PartialEditRect {
    if (!isRecord(raw)) throw new ActionInputError('화면 위치(rect)가 객체가 아니다')
    return {
        left: finite(raw.left, 'rect.left'),
        top: finite(raw.top, 'rect.top'),
        right: finite(raw.right, 'rect.right'),
        bottom: finite(raw.bottom, 'rect.bottom'),
        width: finite(raw.width, 'rect.width'),
        height: finite(raw.height, 'rect.height'),
    }
}

function text(raw: unknown, name: string): string {
    if (typeof raw !== 'string') throw new ActionInputError(`${name} 이 글이 아니다`)
    return raw
}

function boolean(raw: unknown, name: string): boolean {
    if (typeof raw !== 'boolean') throw new ActionInputError(`${name} 이 참/거짓이 아니다`)
    return raw
}

function noInput(): null {
    return parseNone(null)
}

// 찾기가 끝나 후보를 고르거나 수정·삭제 확인으로 넘어간 경우에만 두 단추를 숨긴다.
// 원본은 찾지 못해 실패 창을 띄운 경우에는 hide 함수까지 오지 않고 먼저 return 한다(269-271).
function hideAfterMatches(state: ReturnType<typeof partialEditState>, view: ReturnType<typeof partialEditViewState>): void {
    if (state.matchingState.get().foundMatches.length > 0) {
        hideBlockButton(view)
        hideDragButton(view)
    }
}

// 브라우저가 보낸 메시지 번호를 지금 고른 캐릭터의 지금 채팅에서 확인한다. 범위 밖이면 지역 상태를 만들기 전에 던진다.
// 범위는 원본 Chats.svelte 의 메시지 번호(0 이상 메시지 수 미만)와 DefaultChatScreen.svelte 의 인사말 번호(-1)다.
// 캐릭터를 고르지 않았으면 메시지 목록이 없으므로 -1 만 받는다.
function assertMessageIndex(deps: ChatScreensActionDeps, session: Session, idx: number): void {
    if (idx === -1) return
    const db = deps.getDatabase()
    const char = db.characters[session.stores.selectedCharID.get()]
    if (!messageIndexInRange(char?.chats?.[char.chatPage]?.message, idx)) {
        throw new ActionInputError('메시지 번호(idx)가 지금 채팅의 범위 밖이다')
    }
}

export function registerPartialEditActions(target: ActionRegistry, deps: ChatScreensActionDeps): void {
    // 모든 동작은 등록할 때 메시지 번호 검사를 거친다. 검사에서 던지면 동작은 지역 상태를 만들지 않고 끝난다.
    const registry: ActionRegistry = {
        register<A, I>(def: ActionDef<A, I>) {
            target.register<A, I>({
                ...def,
                run(ctx) {
                    assertMessageIndex(deps, ctx.session, (ctx.args as ItemArgs).idx)
                    return def.run(ctx)
                },
            })
        },
        has: (name) => target.has(name),
        names: () => target.names(),
        start: (session, name, rawArgs, rawInput) => target.start(session, name, rawArgs, rawInput),
    }
    registry.register<ReturnType<typeof itemArgs> & { html: string, innerHTML: string, rect: PartialEditRect }, null>({
        name: PARTIAL_EDIT_ACTION.showBlockButton,
        touchesDatabase: false,
        parseArgs(raw) {
            if (!isRecord(raw)) throw new ActionInputError('블록 단추 인자가 객체가 아니다')
            return { idx: idxOf(raw), html: text(raw.html, 'html'), innerHTML: text(raw.innerHTML, 'innerHTML'), rect: rectOf(raw.rect) }
        },
        parseInput: noInput,
        run({ session, args }) {
            partialEditViewState(session.local, args.idx).blockButton.set({
                html: args.html, innerHTML: args.innerHTML, rect: args.rect, visible: true, active: true,
            })
        },
    })
    registry.register<ItemArgs, null>({
        name: PARTIAL_EDIT_ACTION.hideBlockButton,
        touchesDatabase: false,
        parseArgs: itemArgs,
        parseInput: noInput,
        run({ session, args }) { hideBlockButton(partialEditViewState(session.local, args.idx)) },
    })
    registry.register<ReturnType<typeof itemArgs> & { text: string, rect: PartialEditRect }, null>({
        name: PARTIAL_EDIT_ACTION.showDragButton,
        touchesDatabase: false,
        parseArgs(raw) {
            if (!isRecord(raw)) throw new ActionInputError('드래그 단추 인자가 객체가 아니다')
            return { idx: idxOf(raw), text: text(raw.text, 'text'), rect: rectOf(raw.rect) }
        },
        parseInput: noInput,
        run({ session, args }) {
            const state = partialEditViewState(session.local, args.idx)
            if (!canShowDragSelection(args.text, args.rect)) {
                hideDragButton(state)
                return
            }
            state.dragButton.set({ text: args.text, rect: args.rect, visible: true })
        },
    })
    registry.register<ItemArgs, null>({
        name: PARTIAL_EDIT_ACTION.hideDragButton,
        touchesDatabase: false,
        parseArgs: itemArgs,
        parseInput: noInput,
        run({ session, args }) { hideDragButton(partialEditViewState(session.local, args.idx)) },
    })
    registry.register<ItemArgs & { visible: boolean }, null>({
        name: PARTIAL_EDIT_ACTION.setViewport,
        touchesDatabase: false,
        parseArgs(raw) {
            if (!isRecord(raw)) throw new ActionInputError('보임 인자가 객체가 아니다')
            return { idx: idxOf(raw), visible: boolean(raw.visible, 'visible') }
        },
        parseInput: noInput,
        run({ session, args }) {
            const state = partialEditViewState(session.local, args.idx)
            state.isInViewport.set(args.visible)
            if (!args.visible) {
                hideBlockButton(state)
                hideDragButton(state)
            }
        },
    })

    const startBlock = (mode: 'edit' | 'delete') => async ({ session, args }: { session: Parameters<ChatScreensActionDeps['chat']>[0], args: StartArgs }) => {
        const view = partialEditViewState(session.local, args.idx)
        const block = view.blockButton.get()
        if (!block?.active) return
        const use = deps.chat(session)
        const source: PartialEditSource = { kind: 'html', html: block.html, innerHTML: block.innerHTML }
        await use.startPartialEdit(args.idx, mode, source, args.translatedView, args.firstMessage)
        hideAfterMatches(partialEditState(session.local, args.idx), view)
        if (partialEditState(session.local, args.idx).isEditing.get()) view.editHeight.set('60px')
    }
    registry.register<StartArgs, null>({
        name: PARTIAL_EDIT_ACTION.startBlockEdit,
        touchesDatabase: false,
        parseArgs: startArgs,
        parseInput: noInput,
        run: startBlock('edit'),
    })
    registry.register<StartArgs, null>({
        name: PARTIAL_EDIT_ACTION.startBlockDelete,
        touchesDatabase: false,
        parseArgs: startArgs,
        parseInput: noInput,
        run: startBlock('delete'),
    })

    const startDrag = (mode: 'edit' | 'delete') => async ({ session, args }: { session: Parameters<ChatScreensActionDeps['chat']>[0], args: StartArgs }) => {
        const view = partialEditViewState(session.local, args.idx)
        const selected = view.dragButton.get()?.text ?? ''
        if (!selected) return
        const use = deps.chat(session)
        await use.startPartialEdit(args.idx, mode, { kind: 'text', text: selected }, args.translatedView, args.firstMessage)
        hideAfterMatches(partialEditState(session.local, args.idx), view)
        if (partialEditState(session.local, args.idx).isEditing.get()) view.editHeight.set('60px')
    }
    registry.register<StartArgs, null>({
        name: PARTIAL_EDIT_ACTION.startDragEdit,
        touchesDatabase: false,
        parseArgs: startArgs,
        parseInput: noInput,
        run: startDrag('edit'),
    })
    registry.register<StartArgs, null>({
        name: PARTIAL_EDIT_ACTION.startDragDelete,
        touchesDatabase: false,
        parseArgs: startArgs,
        parseInput: noInput,
        run: startDrag('delete'),
    })

    registry.register<ItemArgs & { index: number }, null>({
        name: PARTIAL_EDIT_ACTION.selectMatchAtIndex,
        touchesDatabase: false,
        parseArgs(raw) {
            if (!isRecord(raw) || typeof raw.index !== 'number' || !Number.isInteger(raw.index)) {
                throw new ActionInputError('후보 번호(index)가 없다')
            }
            return { idx: idxOf(raw), index: raw.index }
        },
        parseInput: noInput,
        run({ session, args }) {
            deps.chat(session).selectPartialEditMatch(args.idx, args.index)
            if (partialEditState(session.local, args.idx).isEditing.get()) {
                partialEditViewState(session.local, args.idx).editHeight.set('60px')
            }
        },
    })
    registry.register<ItemArgs, null>({
        name: PARTIAL_EDIT_ACTION.cancelMatchSelection,
        touchesDatabase: false,
        parseArgs: itemArgs,
        parseInput: noInput,
        run({ session, args }) { deps.chat(session).cancelPartialEditMatchSelection(args.idx) },
    })
    registry.register<ItemArgs, null>({
        name: PARTIAL_EDIT_ACTION.handleSave,
        touchesDatabase: true,
        parseArgs: itemArgs,
        parseInput: noInput,
        async run({ session, args }) {
            await deps.chat(session).savePartialEditText(args.idx)
            partialEditViewState(session.local, args.idx).editHeight.set('60px')
        },
    })
    registry.register<ItemArgs, null>({
        name: PARTIAL_EDIT_ACTION.handleCancel,
        touchesDatabase: false,
        parseArgs: itemArgs,
        parseInput: noInput,
        run({ session, args }) {
            deps.chat(session).cancelPartialEdit(args.idx)
            partialEditViewState(session.local, args.idx).editHeight.set('60px')
        },
    })
    registry.register<ItemArgs, null>({
        name: PARTIAL_EDIT_ACTION.handleConfirmDelete,
        touchesDatabase: true,
        parseArgs: itemArgs,
        parseInput: noInput,
        async run({ session, args }) { await deps.chat(session).confirmPartialDelete(args.idx) },
    })
    registry.register<ItemArgs, null>({
        name: PARTIAL_EDIT_ACTION.handleCancelDelete,
        touchesDatabase: false,
        parseArgs: itemArgs,
        parseInput: noInput,
        run({ session, args }) { deps.chat(session).cancelPartialDelete(args.idx) },
    })
    registry.register<ItemArgs, null>({
        name: PARTIAL_EDIT_ACTION.closeMatchFailedModal,
        touchesDatabase: false,
        parseArgs: itemArgs,
        parseInput: noInput,
        run({ session, args }) { deps.chat(session).closeMatchFailedModal(args.idx) },
    })
    registry.register<ItemArgs, { key: string, ctrlKey: boolean, metaKey: boolean }>({
        name: PARTIAL_EDIT_ACTION.handleKeydown,
        touchesDatabase: true,
        parseArgs: itemArgs,
        parseInput(raw) {
            const fields = isRecord(raw) && isRecord(raw.fields) ? raw.fields : {}
            return { key: typeof fields.key === 'string' ? fields.key : '', ctrlKey: fields.ctrlKey === true, metaKey: fields.metaKey === true }
        },
        async run({ session, args, input }) {
            if (input.key === 'Escape') {
                deps.chat(session).cancelPartialEdit(args.idx)
                partialEditViewState(session.local, args.idx).editHeight.set('60px')
            }
            else if (input.key === 'Enter' && (input.ctrlKey || input.metaKey)) {
                await deps.chat(session).savePartialEditText(args.idx)
                partialEditViewState(session.local, args.idx).editHeight.set('60px')
            }
        },
    })
    registry.register<ItemArgs, { text: string | null, scrollHeight: number | null }>({
        name: PARTIAL_EDIT_ACTION.adjustHeight,
        touchesDatabase: false,
        parseArgs: itemArgs,
        parseInput(raw) {
            if (typeof raw === 'string') return { text: raw, scrollHeight: null }
            if (!isRecord(raw)) throw new ActionInputError('수정 입력값이 객체가 아니다')
            const value = raw.value
            if (value !== null && value !== undefined && typeof value !== 'string') {
                throw new ActionInputError('수정할 글이 글이 아니다')
            }
            const measures = parseInputMeasures(raw)
            const measured = Object.hasOwn(measures, 'self') ? requireMeasure(measures, 'self') : null
            return { text: value ?? null, scrollHeight: measured?.scrollHeight ?? null }
        },
        run({ session, args, input }) {
            const state = partialEditState(session.local, args.idx)
            if (input.text !== null) state.editText.set(input.text)
            if (input.scrollHeight !== null) {
                partialEditViewState(session.local, args.idx).editHeight.set(editTextHeight(input.scrollHeight))
            }
        },
    })
    // 원본 PartialEditController.svelte:631-641 (onDestroy). 범위 검사를 건너뛴다: 메시지가 지워져 번호가 범위를 벗어난 뒤의 release 도 오류로 끝나지 않아야 한다.
    // 그 번호의 진행 중 찾기 번호가 이미 있을 때만 올리고, 없는 번호는 새로 만들지 않는다.
    target.register<ItemArgs, null>({
        name: PARTIAL_EDIT_ACTION.release,
        touchesDatabase: false,
        parseArgs: itemArgs,
        parseInput: noInput,
        run({ session, args }) {
            const chat = deps.chat(session)
            if (!chat.ctx.rt.matchingRequestIds.has(args.idx)) return
            chat.releasePartialEdit(args.idx)
        },
    })
}
