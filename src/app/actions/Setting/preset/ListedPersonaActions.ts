// 페르소나 목록 창(원본 reference/src/lib/Setting/listedPersona.svelte)의 이벤트 핸들러에 해당하는 동작.
//
// 원본 핸들러 → 동작
//   ✖ 단추 onclick={close} (22행)                                                  → 부모가 준 close 동작 참조를 요소에 바로 단다(동작 없음)
//   페르소나 줄 onclick (changeUserPersona(i); close(). 28-31행)                     → select (인자 index, close)
import type { Database } from '../../../../domain/database'
import type { Logger } from '../../../../ports/logger'
import { ActionInputError } from '../../../session/actions'
import type { ActionRegistry } from '../../../session/actions'
import { isRecord, parseActionRef, parseNone } from '../../core/args'
import { callActionRef } from '../../core/callRef'
import type { ActionRef } from '../../core/callRef'
import { changeUserPersona } from '../Pages/Persona/personaOps'

export const LISTED_PERSONA = 'lib/Setting/listedPersona.svelte'

export const LISTED_PERSONA_ACTION = {
    select: `${LISTED_PERSONA}#select`,
} as const

export interface ListedPersonaActionDeps {
    logger: Logger
    getDatabase: () => Database
}

interface SelectArgs {
    index: number
    close: ActionRef | null
}

function parseSelectArgs(raw: unknown): SelectArgs {
    if (!isRecord(raw) || typeof raw.index !== 'number' || !Number.isInteger(raw.index) || raw.index < 0) {
        throw new ActionInputError('index 가 0 이상의 정수가 아니다')
    }
    return { index: raw.index, close: parseActionRef(raw.close) }
}

export function registerListedPersonaActions(registry: ActionRegistry, deps: ListedPersonaActionDeps): void {
    registry.register<SelectArgs, null>({
        name: LISTED_PERSONA_ACTION.select,
        parseArgs: parseSelectArgs,
        parseInput: parseNone,
        async run({ session, args, notifyDatabaseChanged }) {
            const db = deps.getDatabase()
            // 화면과 어긋난 채 눌린(목록이 줄어든) 줄은 무시한다.
            if (args.index >= db.personas.length) {
                return
            }
            changeUserPersona(db, args.index)
            notifyDatabaseChanged()
            await callActionRef(registry, deps.logger, session, 'ListedPersona', args.close, null)
        },
    })
}
