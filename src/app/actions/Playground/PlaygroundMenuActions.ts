// 원본: reference/src/lib/Playground/PlaygroundMenu.svelte
//
// 원본 핸들러 → 동작
//   각 메뉴 단추의 PlaygroundStore.set(n)과 되돌아가기의 $PlaygroundStore = 1 → setPage (페이지 번호는 인자)
//   Chat 단추의 playgroundChat → playgroundChat, 이스터에그 단추 → easterEgg
// 다중 사용자 방은 제외 기능이므로 joinMultiuserRoom 단추와 동작은 두지 않는다.
import type { character } from '../../../domain/character'
import { characterFormatUpdate } from '../../../domain/characterFormat'
import { createBlankChar, findCharacterIndexbyId } from '../../../domain/characterLookup'
import type { Database } from '../../../domain/database'
import type { Clock } from '../../../ports/clock'
import type { IdGenerator } from '../../../ports/id'
import type { Logger } from '../../../ports/logger'
import { ActionInputError } from '../../session/actions'
import type { ActionRegistry } from '../../session/actions'
import type { LocalStateAccess } from '../../session/localState'
import { callActionRef } from '../core/callRef'
import { isRecord, parseNone } from '../core/args'
import { PLAYGROUND_DOCS_ACTION } from './PlaygroundDocsActions'
import { PLAYGROUND_INLAY_EXPLORER_ACTION } from './PlaygroundInlayExplorerActions'

export const PLAYGROUND_MENU = 'lib/Playground/PlaygroundMenu.svelte'
export const PLAYGROUND_MENU_ACTION = {
    setPage: `${PLAYGROUND_MENU}#setPage`,
    playgroundChat: `${PLAYGROUND_MENU}#playgroundChat`,
    easterEgg: `${PLAYGROUND_MENU}#easterEgg`,
} as const

const PAGES = new Set([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 101])

export function playgroundMenuLocalState(local: LocalStateAccess) {
    return {
        easterEggTouch: local.store(PLAYGROUND_MENU, 'easterEggTouch', () => 0),
    }
}

export interface PlaygroundMenuActionDeps {
    logger: Logger
    getDatabase: () => Database
    clock: Clock
    ids: IdGenerator
}

interface PageArgs { page: number }

function parsePage(raw: unknown): PageArgs {
    if (!isRecord(raw) || typeof raw.page !== 'number' || !Number.isInteger(raw.page) || !PAGES.has(raw.page)) {
        throw new ActionInputError('페이지가 틀렸다')
    }
    return { page: raw.page }
}

export function registerPlaygroundMenuActions(registry: ActionRegistry, deps: PlaygroundMenuActionDeps): void {
    registry.register<PageArgs, null>({
        name: PLAYGROUND_MENU_ACTION.setPage,
        touchesDatabase: false,
        parseArgs: parsePage,
        parseInput: parseNone,
        async run({ session, args }) {
            session.stores.PlaygroundStore.set(args.page)
            if (args.page === 13) {
                await callActionRef(registry, deps.logger, session, 'PlaygroundMenu', { name: PLAYGROUND_DOCS_ACTION.load }, null)
            }
            if (args.page === 14) {
                await callActionRef(registry, deps.logger, session, 'PlaygroundMenu', { name: PLAYGROUND_INLAY_EXPLORER_ACTION.load }, null)
            }
        },
    })

    registry.register<null, null>({
        name: PLAYGROUND_MENU_ACTION.playgroundChat,
        parseArgs: parseNone,
        parseInput: parseNone,
        run({ session, notifyDatabaseChanged }) {
            const db = deps.getDatabase()
            const open = () => {
                const charIndex = findCharacterIndexbyId(db, '§playground')
                session.stores.PlaygroundStore.set(2)
                if (charIndex !== -1) {
                    const char = db.characters[charIndex] as character
                    char.utilityBot = true
                    char.name = 'assistant'
                    char.firstMessage = '{{none}}'
                    db.characters[charIndex] = char
                    characterFormatUpdate(db, charIndex, {
                        newId: () => deps.ids.uuid(),
                        now: () => deps.clock.now(),
                    })
                    session.stores.selectedCharID.set(charIndex)
                    return
                }
                const blank = createBlankChar(() => deps.ids.uuid())
                blank.chaId = '§playground'
                db.characters.push(blank)
                open()
            }
            open()
            notifyDatabaseChanged('characters')
        },
    })

    registry.register<null, null>({
        name: PLAYGROUND_MENU_ACTION.easterEgg,
        touchesDatabase: false,
        parseArgs: parseNone,
        parseInput: parseNone,
        run({ session }) {
            const state = playgroundMenuLocalState(session.local)
            state.easterEggTouch.set(state.easterEggTouch.get() + 1)
        },
    })
}
