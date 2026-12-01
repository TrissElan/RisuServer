// OpenRouter 설정 칸(원본 reference/src/lib/Setting/Pages/OpenrouterSettings.svelte)의 이벤트 핸들러에 해당하는 동작.
//
// 원본 핸들러 → 동작
//   체크 칸 3개의 bind:check (openrouterFallback, openrouterMiddleOut, useInstructPrompt. 20, 23, 26행)          → setField
//   공급자 고르기 OpenrouterProviderList 의 bind:value (order, only, ignore 의 한 칸. 40, 56, 72행)               → setField
//   공급자 목록 더하기 단추의 onclick (42-45, 60-63, 76-79행: 목록 끝에 '' 를 더한다)                           → addProvider (인자 list)
//   공급자 목록 지우기 단추의 onclick (46-49, 64-67, 80-83행: 목록의 마지막을 뺀다)                              → removeProvider (인자 list)
// 순서(order), 만(only), 뺄 것(ignore)이 같은 모양의 핸들러라 동작 하나에 인자(list)로 가른다.
//
// 원본이 그리며 보낸 요청 getOpenRouterProviders() ({#await}, 14-16행)는 loadOpenrouterProviders 가 한다(botSettingsModel.ts 머리 주석).
import type { Database } from '../../../../../domain/database'
import type { OpenRouterRemote } from '../../../../../engine/llm/catalog/remote/openrouter'
import type { Logger } from '../../../../../ports/logger'
import { ActionInputError } from '../../../../session/actions'
import type { ActionRegistry } from '../../../../session/actions'
import type { LocalStateAccess } from '../../../../session/localState'
import { isRecord, parseNone } from '../../../core/args'
import { loadRemoteSlot } from './botSettingsModel'
import type { RemoteSlot } from './botSettingsModel'
import { registerFieldAction } from './fieldAction'
import type { FieldRule } from './fieldAction'

// 원본: reference/src/lib/Setting/Pages/OpenrouterSettings.svelte
export const OPENROUTER_SETTINGS = 'lib/Setting/Pages/OpenrouterSettings.svelte'

// 원본: reference/src/lib/Setting/Pages/OpenrouterSettings.svelte
export const OPENROUTER_SETTINGS_ACTION = {
    setField: `${OPENROUTER_SETTINGS}#setField`,
    addProvider: `${OPENROUTER_SETTINGS}#addProvider`,
    removeProvider: `${OPENROUTER_SETTINGS}#removeProvider`,
} as const

// 원본: reference/src/lib/Setting/Pages/OpenrouterSettings.svelte:25-83 (order, only, ignore)
export const OPENROUTER_PROVIDER_LISTS = ['order', 'only', 'ignore'] as const
export type OpenrouterProviderListName = typeof OPENROUTER_PROVIDER_LISTS[number]

export type OpenrouterProviderSlot = RemoteSlot<{ name: string, slug: string }[]>

// 원본 14행의 {#await getOpenRouterProviders()} 가 낸 결과
export function openrouterSettingsLocalState(local: LocalStateAccess) {
    return {
        providers: local.store<OpenrouterProviderSlot | null>(OPENROUTER_SETTINGS, 'providers', () => null),
    }
}

// 원본: reference/src/lib/Setting/Pages/OpenrouterSettings.svelte:14-16
export const OPENROUTER_PROVIDERS_KEY = 'providers'

// 원본: reference/src/lib/Setting/Pages/OpenrouterSettings.svelte:14-16 (getOpenRouterProviders)
export async function loadOpenrouterProviders(local: LocalStateAccess, remote: Pick<OpenRouterRemote, 'getOpenRouterProviders'>): Promise<void> {
    await loadRemoteSlot(openrouterSettingsLocalState(local).providers, OPENROUTER_PROVIDERS_KEY, [], () => remote.getOpenRouterProviders())
}

// 원본의 bind 가 묶던 DB 칸
const openrouterRules: FieldRule[] = [
    { path: 'openrouterFallback', kind: 'boolean' },
    { path: 'openrouterMiddleOut', kind: 'boolean' },
    { path: 'useInstructPrompt', kind: 'boolean' },
    { path: 'openrouterProvider.order.#', kind: 'text' },
    { path: 'openrouterProvider.only.#', kind: 'text' },
    { path: 'openrouterProvider.ignore.#', kind: 'text' },
]

export interface OpenrouterSettingsActionDeps {
    logger: Logger
    getDatabase: () => Database
}

function parseListArgs(raw: unknown): { list: OpenrouterProviderListName } {
    if (!isRecord(raw) || !(OPENROUTER_PROVIDER_LISTS as readonly unknown[]).includes(raw.list)) {
        throw new ActionInputError('목록 이름이 틀렸다')
    }
    return { list: raw.list as OpenrouterProviderListName }
}

// 원본: reference/src/lib/Setting/Pages/OpenrouterSettings.svelte:20-83
export function registerOpenrouterSettingsActions(registry: ActionRegistry, deps: OpenrouterSettingsActionDeps): void {
    registerFieldAction(registry, { name: OPENROUTER_SETTINGS_ACTION.setField, rules: openrouterRules, getDatabase: deps.getDatabase, logger: deps.logger })

    registry.register<{ list: OpenrouterProviderListName }, null>({
        name: OPENROUTER_SETTINGS_ACTION.addProvider,
        parseArgs: parseListArgs,
        parseInput: parseNone,
        run({ args, notifyDatabaseChanged }) {
            const db = deps.getDatabase()
            const value = db.openrouterProvider[args.list] ?? []
            value.push('')
            db.openrouterProvider[args.list] = value
            notifyDatabaseChanged('openrouterProvider')
        },
    })

    registry.register<{ list: OpenrouterProviderListName }, null>({
        name: OPENROUTER_SETTINGS_ACTION.removeProvider,
        parseArgs: parseListArgs,
        parseInput: parseNone,
        run({ args, notifyDatabaseChanged }) {
            const db = deps.getDatabase()
            const value = db.openrouterProvider[args.list] ?? []
            value.pop()
            db.openrouterProvider[args.list] = value
            notifyDatabaseChanged('openrouterProvider')
        },
    })
}
