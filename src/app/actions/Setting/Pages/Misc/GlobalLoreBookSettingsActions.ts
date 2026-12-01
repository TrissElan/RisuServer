// 전역 로어북 설정(원본 reference/src/lib/Setting/Pages/GlobalLoreBookSettings.svelte)의 이벤트 핸들러에 해당하는 동작.
//
// 원본 핸들러 → 동작
//   로어북 이름 button 의 onclick (openLoreList = true. 11행)  → openList (인자 bind: 부모의 bind:openLoreList 동작 참조)
// openLoreList 는 부모(Settings)의 $state 이고 이 컴포넌트가 bind 로 받는다. 서버판은 부모의 bind 동작에 새 값(true)을 입력으로 주어 부른다.
import type { Logger } from '../../../../../ports/logger'
import { ActionInputError } from '../../../../session/actions'
import type { ActionRegistry } from '../../../../session/actions'
import { isRecord, parseActionRef, parseNone } from '../../../core/args'
import { callActionRef } from '../../../core/callRef'
import type { ActionRef } from '../../../core/callRef'

export const GLOBAL_LORE_BOOK_SETTINGS = 'lib/Setting/Pages/GlobalLoreBookSettings.svelte'

export const GLOBAL_LORE_BOOK_SETTINGS_ACTION = {
    openList: `${GLOBAL_LORE_BOOK_SETTINGS}#openList`,
} as const

export function registerGlobalLoreBookSettingsActions(registry: ActionRegistry, deps: { logger: Logger }): void {
    registry.register<{ bind: ActionRef | null }, null>({
        name: GLOBAL_LORE_BOOK_SETTINGS_ACTION.openList,
        parseArgs(raw) {
            if (!isRecord(raw)) {
                throw new ActionInputError('인자가 틀렸다')
            }
            return { bind: parseActionRef(raw.bind) }
        },
        parseInput: parseNone,
        touchesDatabase: false,
        async run({ session, args }) {
            await callActionRef(registry, deps.logger, session, 'GlobalLoreBookSettings', args.bind, true)
        },
    })
}
