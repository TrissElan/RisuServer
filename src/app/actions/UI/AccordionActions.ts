// 접이식 칸(원본 reference/src/lib/UI/Accordion.svelte)의 이벤트 핸들러에 해당하는 동작과 지역 상태.
//
// 원본 핸들러 → 동작
//   머리 단추 onclick={() => { open = !open }} (31-33행, 47-49행)   → toggle
// 원본에 없는 서버만 쓰는 인자 onOpen(동작 참조): 칸이 펼쳐질 때 부른다. 원본이 칸 안의 내용이 그려질 때(펼칠 때) 하던 일(예: ModelList 의 {#await getHordeModels()})을 부모의 동작으로 옮기는 자리이다.
// 원본의 open 은 컴포넌트마다 따로인 $state 이다. 서버판은 칸마다 다른 instance(글)를 지역 상태의 항목 식별자로 쓴다.
import type { Logger } from '../../../ports/logger'
import { ActionInputError } from '../../session/actions'
import type { ActionRegistry } from '../../session/actions'
import type { LocalStateAccess } from '../../session/localState'
import { isRecord, parseActionRef, parseNone } from '../core/args'
import { callActionRef } from '../core/callRef'
import type { ActionRef } from '../core/callRef'

export const ACCORDION = 'lib/UI/Accordion.svelte'

export const ACCORDION_ACTION = {
    toggle: `${ACCORDION}#toggle`,
} as const

// 원본 Accordion.svelte:5 의 $state open
export function accordionLocalState(local: LocalStateAccess, instance: string) {
    return {
        open: local.store(ACCORDION, 'open', () => false, instance),
    }
}

export interface AccordionActionDeps {
    logger: Logger
}

interface ToggleArgs {
    instance: string
    onOpen: ActionRef | null
}

export function registerAccordionActions(registry: ActionRegistry, deps: AccordionActionDeps): void {
    registry.register<ToggleArgs, null>({
        name: ACCORDION_ACTION.toggle,
        parseArgs(raw) {
            if (!isRecord(raw) || typeof raw.instance !== 'string') {
                throw new ActionInputError('인자가 틀렸다')
            }
            return { instance: raw.instance, onOpen: parseActionRef(raw.onOpen) }
        },
        parseInput: parseNone,
        async run({ session, args }) {
            const open = accordionLocalState(session.local, args.instance).open
            open.set(!open.get())
            // 펼쳐졌을 때만 부른다(칸 안의 내용이 새로 그려지는 때).
            if (open.get()) {
                await callActionRef(registry, deps.logger, session, 'Accordion', args.onOpen, null)
            }
        },
    })
}
