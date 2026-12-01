// OpenRouter 공급자 고르기 단추(원본 reference/src/lib/UI/OpenrouterProviderList.svelte)의 이벤트 핸들러에 해당하는 동작과 지역 상태.
//
// 원본 핸들러 → 동작
//   바깥 배경 onclick (29-31행), 되돌아가기 단추 onclick (39-41행): openOptions = false      → close
//   안쪽 칸 onclick (32-35행: e.stopPropagation(); onclick?.(e))                            → innerClick (stopPropagation 은 요소의 data-stop 이 한다)
//   직접 입력 칸 bind:value={custom} (50행)                                                  → setCustom
//   직접 입력 칸 onchange (50행: changeModel(custom))                                        → changeCustom
//   공급자 단추 onclick (53행: changeModel(provider.slug))                                   → pick
//   changeModel (18-22행: value = name; openOptions = false; onChange(name))                → pick, changeCustom 안에서 같은 차례로 한다
//   모델 단추 onclick (60행: openOptions = true)                                            → open
// 원본의 value 는 $bindable 이다. 서버판은 부모의 동작 참조(bind)에 고른 값을 입력으로 주어 부른다. 설정(DB)을 고치는 것은 그 부모의 동작이다.
// innerClick, pick, changeCustom 은 부모의 동작을 부르므로 DB 를 고칠 수 있다(touchesDatabase 를 끄지 않는다).
import type { Logger } from '../../../../ports/logger'
import { ActionInputError } from '../../../session/actions'
import type { ActionRegistry } from '../../../session/actions'
import type { LocalStateAccess } from '../../../session/localState'
import type { Session } from '../../../session/session'
import { callActionRef } from '../../core/callRef'
import { isRecord, parseActionRef, parseText, parseNone } from '../../core/args'
import type { ActionRef } from '../../core/callRef'
import { parseInstance } from './modelArgs'

export const OPENROUTER_PROVIDER_LIST = 'lib/UI/OpenrouterProviderList.svelte'

export const OPENROUTER_PROVIDER_LIST_ACTION = {
    open: `${OPENROUTER_PROVIDER_LIST}#open`,
    close: `${OPENROUTER_PROVIDER_LIST}#close`,
    innerClick: `${OPENROUTER_PROVIDER_LIST}#innerClick`,
    setCustom: `${OPENROUTER_PROVIDER_LIST}#setCustom`,
    changeCustom: `${OPENROUTER_PROVIDER_LIST}#changeCustom`,
    pick: `${OPENROUTER_PROVIDER_LIST}#pick`,
} as const

// 원본 OpenrouterProviderList.svelte:16, 23 의 $state openOptions, custom
export function openrouterProviderListLocalState(local: LocalStateAccess, instance: string) {
    return {
        openOptions: local.store(OPENROUTER_PROVIDER_LIST, 'openOptions', () => false, instance),
        custom: local.store(OPENROUTER_PROVIDER_LIST, 'custom', () => '', instance),
    }
}

interface InstanceArgs {
    instance: string
}

interface ChangeArgs {
    instance: string
    bind: ActionRef | null
    onChange: ActionRef | null
}

interface PickArgs extends ChangeArgs {
    slug: string
}

interface InnerClickArgs {
    onclick: ActionRef | null
}

function parseChangeArgs(raw: unknown): ChangeArgs {
    if (!isRecord(raw)) {
        throw new ActionInputError('인자가 틀렸다')
    }
    return { instance: parseInstance(raw), bind: parseActionRef(raw.bind), onChange: parseActionRef(raw.onChange) }
}

export function registerOpenrouterProviderListActions(registry: ActionRegistry, deps: { logger: Logger }): void {
    // 원본 18-22행 changeModel
    const changeModel = async (session: Session, args: ChangeArgs, name: string): Promise<void> => {
        // value = name
        await callActionRef(registry, deps.logger, session, 'OpenrouterProviderList', args.bind, name)
        // openOptions = false
        openrouterProviderListLocalState(session.local, args.instance).openOptions.set(false)
        // onChange(name)
        await callActionRef(registry, deps.logger, session, 'OpenrouterProviderList', args.onChange, name)
    }

    // 원본 60행
    registry.register<InstanceArgs, null>({
        name: OPENROUTER_PROVIDER_LIST_ACTION.open,
        touchesDatabase: false,
        parseArgs: (raw) => ({ instance: parseInstance(raw) }),
        parseInput: parseNone,
        run({ session, args }) {
            openrouterProviderListLocalState(session.local, args.instance).openOptions.set(true)
        },
    })

    // 원본 29-31행, 39-41행
    registry.register<InstanceArgs, null>({
        name: OPENROUTER_PROVIDER_LIST_ACTION.close,
        touchesDatabase: false,
        parseArgs: (raw) => ({ instance: parseInstance(raw) }),
        parseInput: parseNone,
        run({ session, args }) {
            openrouterProviderListLocalState(session.local, args.instance).openOptions.set(false)
        },
    })

    // 원본 32-35행. onclick 콜백은 이벤트를 받지만 서버로는 보낼 수 없어 입력 없이 부른다.
    registry.register<InnerClickArgs, null>({
        name: OPENROUTER_PROVIDER_LIST_ACTION.innerClick,
        parseArgs(raw) {
            if (!isRecord(raw)) {
                throw new ActionInputError('인자가 틀렸다')
            }
            return { onclick: parseActionRef(raw.onclick) }
        },
        parseInput: parseNone,
        async run({ session, args }) {
            await callActionRef(registry, deps.logger, session, 'OpenrouterProviderList', args.onclick, null)
        },
    })

    // 원본 50행 bind:value={custom} (TextInput 의 bind:value 는 입력한 글 그대로이다)
    registry.register<InstanceArgs, string>({
        name: OPENROUTER_PROVIDER_LIST_ACTION.setCustom,
        touchesDatabase: false,
        parseArgs: (raw) => ({ instance: parseInstance(raw) }),
        parseInput: (raw) => parseText(raw),
        run({ session, args, input }) {
            openrouterProviderListLocalState(session.local, args.instance).custom.set(input)
        },
    })

    // 원본 50행 onchange={() => changeModel(custom)}. change 이벤트가 오는 때 칸의 글이 custom 이다(bind 가 input 마다 맞춰 둔다). 입력으로 받은 칸의 글을 custom 에 적고 쓴다.
    registry.register<ChangeArgs, string>({
        name: OPENROUTER_PROVIDER_LIST_ACTION.changeCustom,
        parseArgs: parseChangeArgs,
        parseInput: (raw) => parseText(raw),
        async run({ session, args, input }) {
            openrouterProviderListLocalState(session.local, args.instance).custom.set(input)
            await changeModel(session, args, input)
        },
    })

    // 원본 53행
    registry.register<PickArgs, null>({
        name: OPENROUTER_PROVIDER_LIST_ACTION.pick,
        parseArgs(raw) {
            const base = parseChangeArgs(raw)
            return { ...base, slug: parseText((raw as Record<string, unknown>).slug) }
        },
        parseInput: parseNone,
        async run({ session, args }) {
            await changeModel(session, args, args.slug)
        },
    })
}
