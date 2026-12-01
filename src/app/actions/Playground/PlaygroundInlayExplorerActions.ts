// 원본: reference/src/lib/Playground/PlaygroundInlayExplorer.svelte
//
// 원본 핸들러 → 동작: 초기 loadAssets → load, IntersectionObserver 의 loadMore → loadMore.
// 항목 체크 → toggleSelect, Select All/Deselect All → selectAll/deselectAll, Delete/Delete Selected → deleteAsset/deleteSelected.
// 미리보기 주소는 브라우저 blob: 대신 getInlayPreviewUrl 이 만든 서버 주소를 지역 상태에 넣는다.
import type { InlayAsset } from '../../../engine/contracts/inlay'
import type { LanguageTable } from '../../../shared/lang'
import { ActionInputError } from '../../session/actions'
import type { ActionRegistry } from '../../session/actions'
import type { LocalStateAccess } from '../../session/localState'
import { isRecord, parseNone, parseText } from '../core/args'

export const PLAYGROUND_INLAY_EXPLORER = 'lib/Playground/PlaygroundInlayExplorer.svelte'
export const PLAYGROUND_INLAY_EXPLORER_ACTION = {
    load: `${PLAYGROUND_INLAY_EXPLORER}#load`,
    loadMore: `${PLAYGROUND_INLAY_EXPLORER}#loadMore`,
    toggleSelect: `${PLAYGROUND_INLAY_EXPLORER}#toggleSelect`,
    selectAll: `${PLAYGROUND_INLAY_EXPLORER}#selectAll`,
    deselectAll: `${PLAYGROUND_INLAY_EXPLORER}#deselectAll`,
    deleteAsset: `${PLAYGROUND_INLAY_EXPLORER}#deleteAsset`,
    deleteSelected: `${PLAYGROUND_INLAY_EXPLORER}#deleteSelected`,
} as const

export const PLAYGROUND_INLAY_PAGE_SIZE = 36

export function playgroundInlayExplorerLocalState(local: LocalStateAccess) {
    return {
        allAssets: local.store<[string, InlayAsset][]>(PLAYGROUND_INLAY_EXPLORER, 'allAssets', () => []),
        displayCount: local.store(PLAYGROUND_INLAY_EXPLORER, 'displayCount', () => PLAYGROUND_INLAY_PAGE_SIZE),
        loading: local.store(PLAYGROUND_INLAY_EXPLORER, 'loading', () => true),
        previewURLs: local.store<Record<string, string>>(PLAYGROUND_INLAY_EXPLORER, 'previewURLs', () => ({})),
        selection: local.store<string[]>(PLAYGROUND_INLAY_EXPLORER, 'selection', () => []),
    }
}

type InlayState = ReturnType<typeof playgroundInlayExplorerLocalState>

export interface PlaygroundInlayExplorerActionDeps {
    getLanguage(): LanguageTable
    listInlayAssets(): Promise<[string, InlayAsset][]>
    removeInlayAsset(id: string): Promise<void>
    getInlayPreviewUrl(id: string): string
}

interface IdArgs { id: string }

function parseId(raw: unknown): IdArgs {
    if (!isRecord(raw)) {
        throw new ActionInputError('인레이 인자가 틀렸다')
    }
    return { id: parseText(raw.id) }
}

function withPreviewURLs(state: InlayState, deps: PlaygroundInlayExplorerActionDeps): void {
    const urls = { ...state.previewURLs.get() }
    for (const [id] of state.allAssets.get().slice(0, state.displayCount.get())) {
        if (!Object.hasOwn(urls, id)) {
            urls[id] = deps.getInlayPreviewUrl(id)
        }
    }
    state.previewURLs.set(urls)
}

function toggle(values: string[], id: string): string[] {
    return values.includes(id) ? values.filter((value) => value !== id) : [...values, id]
}

export function registerPlaygroundInlayExplorerActions(registry: ActionRegistry, deps: PlaygroundInlayExplorerActionDeps): void {
    registry.register<null, null>({
        name: PLAYGROUND_INLAY_EXPLORER_ACTION.load,
        touchesDatabase: false,
        parseArgs: parseNone,
        parseInput: parseNone,
        async run({ session }) {
            const state = playgroundInlayExplorerLocalState(session.local)
            state.loading.set(true)
            state.displayCount.set(PLAYGROUND_INLAY_PAGE_SIZE)
            state.selection.set([])
            state.previewURLs.set({})
            state.allAssets.set(await deps.listInlayAssets())
            withPreviewURLs(state, deps)
            state.loading.set(false)
        },
    })

    registry.register<null, null>({
        name: PLAYGROUND_INLAY_EXPLORER_ACTION.loadMore,
        touchesDatabase: false,
        parseArgs: parseNone,
        parseInput: parseNone,
        run({ session }) {
            const state = playgroundInlayExplorerLocalState(session.local)
            if (state.displayCount.get() >= state.allAssets.get().length || state.loading.get()) {
                return
            }
            state.loading.set(true)
            state.displayCount.set(state.displayCount.get() + PLAYGROUND_INLAY_PAGE_SIZE)
            withPreviewURLs(state, deps)
            state.loading.set(false)
        },
    })

    registry.register<IdArgs, null>({
        name: PLAYGROUND_INLAY_EXPLORER_ACTION.toggleSelect,
        touchesDatabase: false,
        parseArgs: parseId,
        parseInput: parseNone,
        run({ session, args }) {
            const state = playgroundInlayExplorerLocalState(session.local)
            if (!state.allAssets.get().some(([id]) => id === args.id)) {
                return
            }
            state.selection.set(toggle(state.selection.get(), args.id))
        },
    })

    registry.register<null, null>({
        name: PLAYGROUND_INLAY_EXPLORER_ACTION.selectAll,
        touchesDatabase: false,
        parseArgs: parseNone,
        parseInput: parseNone,
        run({ session }) {
            const state = playgroundInlayExplorerLocalState(session.local)
            let selection = state.selection.get()
            for (const [id] of state.allAssets.get().slice(0, state.displayCount.get())) {
                if (!selection.includes(id)) {
                    selection = [...selection, id]
                }
            }
            state.selection.set(selection)
        },
    })

    registry.register<null, null>({
        name: PLAYGROUND_INLAY_EXPLORER_ACTION.deselectAll,
        touchesDatabase: false,
        parseArgs: parseNone,
        parseInput: parseNone,
        run({ session }) {
            playgroundInlayExplorerLocalState(session.local).selection.set([])
        },
    })

    registry.register<IdArgs, null>({
        name: PLAYGROUND_INLAY_EXPLORER_ACTION.deleteAsset,
        touchesDatabase: false,
        parseArgs: parseId,
        parseInput: parseNone,
        async run({ session, args }) {
            const state = playgroundInlayExplorerLocalState(session.local)
            const asset = state.allAssets.get().find(([id]) => id === args.id)
            if (!asset) {
                return
            }
            const message = deps.getLanguage().playground.inlayDeleteConfirm.replace('{name}', asset[1].name)
            if (!(await session.dialog.alertConfirm(message))) {
                return
            }
            await deps.removeInlayAsset(args.id)
            const urls = { ...state.previewURLs.get() }
            delete urls[args.id]
            state.previewURLs.set(urls)
            state.selection.set(state.selection.get().filter((id) => id !== args.id))
            state.allAssets.set(state.allAssets.get().filter(([id]) => id !== args.id))
        },
    })

    registry.register<null, null>({
        name: PLAYGROUND_INLAY_EXPLORER_ACTION.deleteSelected,
        touchesDatabase: false,
        parseArgs: parseNone,
        parseInput: parseNone,
        async run({ session }) {
            const state = playgroundInlayExplorerLocalState(session.local)
            const selected = state.selection.get()
            if (selected.length === 0) {
                return
            }
            const message = deps.getLanguage().playground.inlayDeleteMultipleConfirm.replace('{count}', selected.length.toString())
            if (!(await session.dialog.alertConfirm(message))) {
                return
            }
            for (const id of selected) {
                await deps.removeInlayAsset(id)
            }
            const urls = { ...state.previewURLs.get() }
            for (const id of selected) {
                delete urls[id]
            }
            state.previewURLs.set(urls)
            state.allAssets.set(state.allAssets.get().filter(([id]) => !selected.includes(id)))
            state.selection.set([])
        },
    })
}
