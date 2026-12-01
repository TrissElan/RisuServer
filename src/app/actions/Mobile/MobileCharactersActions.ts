// 모바일 캐릭터 목록(원본 reference/src/lib/Mobile/MobileCharacters.svelte)의 이벤트 핸들러에 해당하는 동작.
//
// 원본 핸들러 → 동작
//   캐릭터 단추 onclick={() => { changeChar(char.i); endGrid() }} (86-89행) → changeChar (인자 index: 캐릭터 번호, endGrid: 부모의 동작 참조 또는 null)
//     원본은 changeChar 를 기다리지 않고 바로 endGrid 를 부른다. 같은 순서로 하고, 끝날 때 changeChar 가 끝나기를 기다린다(DB 바뀜 알림이 맞게 가도록).
//   더하기 단추 onclick={() => { addCharacter() }} (104-106행)                → addCharacter
// changeChar 와 addCharacter 의 처리(src/app/characters)는 연결하는 쪽이 세션에 맞춰 만들어 넘긴다.
import type { Logger } from '../../../ports/logger'
import { ActionInputError } from '../../session/actions'
import type { ActionRegistry } from '../../session/actions'
import type { Session } from '../../session/session'
import { callActionRef } from '../core/callRef'
import { isRecord, parseActionRef, parseNone } from '../core/args'
import type { ActionRef } from '../core/callRef'

export const MOBILE_CHARACTERS = 'lib/Mobile/MobileCharacters.svelte'

export const MOBILE_CHARACTERS_ACTION = {
    changeChar: `${MOBILE_CHARACTERS}#changeChar`,
    addCharacter: `${MOBILE_CHARACTERS}#addCharacter`,
} as const

export interface MobileCharactersActionDeps {
    logger: Logger
    // 원본: reference/src/ts/characters.ts:876-898 (changeChar). src/app/characters/changeChar.ts 를 이 세션의 값으로 부른다.
    changeChar(session: Session, index: number): Promise<void>
    // 원본: reference/src/ts/characters.ts:842-874 (addCharacter). src/app/characters/addCharacter.ts 를 이 세션의 값으로 부른다.
    addCharacter(session: Session): Promise<void>
}

interface ChangeCharArgs {
    index: number
    endGrid: ActionRef | null
}

function parseChangeCharArgs(raw: unknown): ChangeCharArgs {
    if (!isRecord(raw) || typeof raw.index !== 'number' || !Number.isInteger(raw.index) || raw.index < 0) {
        throw new ActionInputError('index 가 0 이상의 정수가 아니다')
    }
    return { index: raw.index, endGrid: parseActionRef(raw.endGrid) }
}

export function registerMobileCharactersActions(registry: ActionRegistry, deps: MobileCharactersActionDeps): void {
    registry.register<ChangeCharArgs, null>({
        name: MOBILE_CHARACTERS_ACTION.changeChar, parseArgs: parseChangeCharArgs, parseInput: parseNone,
        async run({ session, args }) {
            const changing = deps.changeChar(session, args.index)
            // 원본은 changeChar 를 기다리지 않고 endGrid 를 부른다. changeChar 가 던져도 endGrid 는 부른다.
            changing.catch(() => {})
            await callActionRef(registry, deps.logger, session, 'MobileCharacters', args.endGrid, null)
            await changing
        },
    })
    registry.register<null, null>({
        name: MOBILE_CHARACTERS_ACTION.addCharacter, parseArgs: parseNone, parseInput: parseNone,
        async run({ session }) {
            await deps.addCharacter(session)
        },
    })
}
