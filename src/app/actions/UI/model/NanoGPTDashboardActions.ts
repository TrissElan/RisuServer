// NanoGPT 계정 정보 칸(원본 reference/src/lib/UI/NanoGPTDashboard.svelte)에서 화면이 열릴 때 하던 일에 해당하는 동작과 지역 상태.
//
// 원본: dashboardPromise = $derived(apiKey ? fetchDashboard(apiKey) : Promise.resolve({ balance: null, subscription: null })) (18-31행)
//   칸이 만들어질 때와 apiKey 가 바뀔 때마다 잔액과 구독 사용량을 받아 오고, 구독 상태를 DB 의 nanogptSubscriptionState 에 적는다(채팅 요청이 알맞은 주소를 고르게 하려는 것).
// view 에서는 네트워크를 부르지 않는다. 이 동작이 받아 와 지역 상태 dashboard 에 두고, view 는 그 상태를 그린다.
// 받는 중이거나 그 apiKey 로 받은 것이 아직 없으면 view 는 원본의 {#await} 대기 모습(받는 중)을 그린다.
// 누가 부르나: 이 칸을 그리는 부모가 칸이 나타날 때와 apiKey 가 바뀔 때 부른다(원본에서 $derived 가 다시 계산되던 자리).
import type { Database } from '../../../../domain/database'
import type { NanoGPTBalance, NanoGPTSubscriptionUsage } from '../../../../engine/llm/catalog/remote/nanogpt'
import { ActionInputError } from '../../../session/actions'
import type { ActionRegistry } from '../../../session/actions'
import type { LocalStateAccess } from '../../../session/localState'
import { isRecord, parseText, parseNone } from '../../core/args'
import { parseInstance } from './modelArgs'
import type { ModelRemoteServices } from './modelServices'

export const NANOGPT_DASHBOARD = 'lib/UI/NanoGPTDashboard.svelte'

export const NANOGPT_DASHBOARD_ACTION = {
    load: `${NANOGPT_DASHBOARD}#load`,
} as const

// status: loading 받는 중, done 받음(balance·subscription 은 원본처럼 못 받으면 null), failed 받기가 예외로 끝남(원본의 {:catch})
export interface NanoGPTDashboardState {
    status: 'loading' | 'done' | 'failed'
    // 이 상태가 어느 apiKey 로 받은 것인지. 그릴 때 지금의 apiKey 와 다르면 받는 중으로 본다.
    apiKey: string
    // 받기를 시작할 때마다 늘어난다. 늦게 끝난 옛 받기가 새 받기의 결과를 덮지 못하게 한다(원본의 $derived 는 옛 Promise 를 버린다).
    token: number
    balance: NanoGPTBalance | null
    subscription: NanoGPTSubscriptionUsage | null
}

export function nanoGPTDashboardLocalState(local: LocalStateAccess, instance: string) {
    return {
        dashboard: local.store<NanoGPTDashboardState | null>(NANOGPT_DASHBOARD, 'dashboard', () => null, instance),
    }
}

export interface NanoGPTDashboardActionDeps {
    getDatabase: () => Database
    remote: Pick<ModelRemoteServices, 'nanoGPT'>
}

interface LoadArgs {
    instance: string
    apiKey: string
}

export function registerNanoGPTDashboardActions(registry: ActionRegistry, deps: NanoGPTDashboardActionDeps): void {
    registry.register<LoadArgs, null>({
        name: NANOGPT_DASHBOARD_ACTION.load,
        parseArgs(raw) {
            if (!isRecord(raw)) {
                throw new ActionInputError('인자가 틀렸다')
            }
            return { instance: parseInstance(raw), apiKey: parseText(raw.apiKey) }
        },
        parseInput: parseNone,
        async run({ session, args, notifyDatabaseChanged }) {
            const store = nanoGPTDashboardLocalState(session.local, args.instance).dashboard
            const token = (store.get()?.token ?? 0) + 1
            const { apiKey } = args
            if (!apiKey) {
                // 원본 19행: apiKey 가 없으면 받지 않고 빈 결과이다(칸도 그리지 않는다).
                store.set({ status: 'done', apiKey, token, balance: null, subscription: null })
                return
            }
            store.set({ status: 'loading', apiKey, token, balance: null, subscription: null })
            try {
                // 원본 23-26행
                const [balance, subscription] = await Promise.all([
                    deps.remote.nanoGPT.getNanoGPTBalance(apiKey),
                    deps.remote.nanoGPT.getNanoGPTSubscription(apiKey),
                ])
                // 원본 27-29행: 구독 상태를 DB 에 적는다(늦게 끝난 옛 받기도 적는다. 원본의 fetchDashboard 가 그렇다).
                const db = deps.getDatabase()
                const state = subscription?.state ?? ''
                if (db.nanogptSubscriptionState !== state) {
                    db.nanogptSubscriptionState = state
                    notifyDatabaseChanged('nanogptSubscriptionState')
                }
                if (store.get()?.token === token) {
                    store.set({ status: 'done', apiKey, token, balance, subscription })
                }
            } catch {
                if (store.get()?.token === token) {
                    store.set({ status: 'failed', apiKey, token, balance: null, subscription: null })
                }
            }
        },
    })
}
