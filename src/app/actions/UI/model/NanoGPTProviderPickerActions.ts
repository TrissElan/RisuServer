// NanoGPT 공급자 고르기(원본 reference/src/lib/UI/NanoGPTProviderPicker.svelte)의 이벤트 핸들러와 화면이 열릴 때 하던 일에 해당하는 동작과 지역 상태.
//
// 원본 핸들러 → 동작
//   Auto 단추 onclick (52행: value = '')                    → pick (provider 가 빈 글)
//   공급자 단추 onclick (79행: value = p.provider)           → pick
//   providersPromise = $derived(apiKey && modelId ? getNanoGPTModelProviders(apiKey, modelId) : Promise.resolve(null)) (14-18행)  → load
// 원본의 value 는 $bindable 이다. 서버판은 부모의 동작 참조(bind)에 고른 공급자를 입력으로 주어 부른다. pick 은 부모의 동작을 부르므로 DB 를 고칠 수 있다.
// load 는 view 에서 네트워크를 부르지 않으려고 둔 동작이다. 받아 온 것을 지역 상태 providers 에 두고, view 는 그 상태를 그린다.
// 받는 중이거나 그 apiKey·modelId 로 받은 것이 아직 없으면 view 는 원본의 {#await} 대기 모습(아무것도 그리지 않음)을 그린다.
// 누가 부르나: 이 칸을 그리는 부모가 칸이 나타날 때와 apiKey 나 modelId 가 바뀔 때 부른다(원본에서 $derived 가 다시 계산되던 자리).
import type { NanoGPTModelProviders } from '../../../../engine/llm/catalog/remote/nanogpt'
import type { Logger } from '../../../../ports/logger'
import { ActionInputError } from '../../../session/actions'
import type { ActionRegistry } from '../../../session/actions'
import type { LocalStateAccess } from '../../../session/localState'
import { callActionRef } from '../../core/callRef'
import { isRecord, parseActionRef, parseText, parseNone } from '../../core/args'
import type { ActionRef } from '../../core/callRef'
import { parseInstance } from './modelArgs'
import type { ModelRemoteServices } from './modelServices'

export const NANOGPT_PROVIDER_PICKER = 'lib/UI/NanoGPTProviderPicker.svelte'

export const NANOGPT_PROVIDER_PICKER_ACTION = {
    load: `${NANOGPT_PROVIDER_PICKER}#load`,
    pick: `${NANOGPT_PROVIDER_PICKER}#pick`,
} as const

export interface NanoGPTProvidersState {
    status: 'loading' | 'done'
    // 이 상태가 어느 apiKey·modelId 로 받은 것인지. 그릴 때 지금 값과 다르면 받는 중으로 본다.
    apiKey: string
    modelId: string
    // 받기를 시작할 때마다 늘어난다. 늦게 끝난 옛 받기가 새 받기의 결과를 덮지 못하게 한다.
    token: number
    data: NanoGPTModelProviders | null
}

export function nanoGPTProviderPickerLocalState(local: LocalStateAccess, instance: string) {
    return {
        providers: local.store<NanoGPTProvidersState | null>(NANOGPT_PROVIDER_PICKER, 'providers', () => null, instance),
    }
}

export interface NanoGPTProviderPickerActionDeps {
    logger: Logger
    remote: Pick<ModelRemoteServices, 'nanoGPT'>
}

interface LoadArgs {
    instance: string
    apiKey: string
    modelId: string
}

interface PickArgs {
    bind: ActionRef | null
    provider: string
}

export function registerNanoGPTProviderPickerActions(registry: ActionRegistry, deps: NanoGPTProviderPickerActionDeps): void {
    registry.register<LoadArgs, null>({
        name: NANOGPT_PROVIDER_PICKER_ACTION.load,
        touchesDatabase: false,
        parseArgs(raw) {
            if (!isRecord(raw)) {
                throw new ActionInputError('인자가 틀렸다')
            }
            return { instance: parseInstance(raw), apiKey: parseText(raw.apiKey), modelId: parseText(raw.modelId) }
        },
        parseInput: parseNone,
        async run({ session, args }) {
            const store = nanoGPTProviderPickerLocalState(session.local, args.instance).providers
            const token = (store.get()?.token ?? 0) + 1
            const { apiKey, modelId } = args
            if (!apiKey || !modelId) {
                // 원본 15-17행: 둘 중 하나가 없으면 받지 않고 null 이다.
                store.set({ status: 'done', apiKey, modelId, token, data: null })
                return
            }
            store.set({ status: 'loading', apiKey, modelId, token, data: null })
            const data = await deps.remote.nanoGPT.getNanoGPTModelProviders(apiKey, modelId)
            if (store.get()?.token === token) {
                store.set({ status: 'done', apiKey, modelId, token, data })
            }
        },
    })

    // 원본 52행, 79행
    registry.register<PickArgs, null>({
        name: NANOGPT_PROVIDER_PICKER_ACTION.pick,
        parseArgs(raw) {
            if (!isRecord(raw)) {
                throw new ActionInputError('인자가 틀렸다')
            }
            return { bind: parseActionRef(raw.bind), provider: parseText(raw.provider) }
        },
        parseInput: parseNone,
        async run({ session, args }) {
            await callActionRef(registry, deps.logger, session, 'NanoGPTProviderPicker', args.bind, args.provider)
        },
    })
}
