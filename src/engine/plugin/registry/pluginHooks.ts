// 보관소를 다른 engine 폴더가 받아 쓰는 모양(src/engine/contracts/plugin.ts)으로 내어 주는 곳.
// 원본에서 다른 파일들이 pluginV2 와 customV3ProviderMetaStore 를 직접 읽던 자리다.
//   AI 요청: reference/src/ts/process/request/request.ts:239-240, 285-286, 872
//   정규식: reference/src/ts/process/scripts.ts:124-131
//   토크나이저: reference/src/ts/tokenizer.ts:83, 164
//   모델 목록: reference/src/ts/model/modellist.ts:852, 887
//   채팅 보내기: reference/src/ts/process/index.svelte.ts:57-77
import type { LanguageTable } from '../../../shared/lang'
import type { PluginHooks } from '../../contracts/plugin'
import type { PluginRegistry } from './pluginRegistry'

export interface PluginHooksDeps {
    // 묻는 순간의 언어 표(원본 `language` 전역 자리)
    getLanguage(): LanguageTable
}

// 원본: reference/src/ts/process/request/request.ts:239-240, 285-286, 872; reference/src/ts/process/scripts.ts:124-131; reference/src/ts/tokenizer.ts:83, 164; reference/src/ts/model/modellist.ts:852, 887; reference/src/ts/process/index.svelte.ts:57-77; reference/src/ts/plugins/plugins.svelte.ts:946-962
export function createPluginHooks<TModel extends { id: string }>(
    registry: PluginRegistry<TModel>,
    deps: PluginHooksDeps,
): PluginHooks<TModel> {
    return {
        // 원본: pluginV2.replacerbeforeRequest (request.ts:239-240)
        replacersBeforeRequest: () => registry.pluginV2.replacerbeforeRequest,
        // 원본: pluginV2.replacerafterRequest (request.ts:285-286)
        replacersAfterRequest: () => registry.pluginV2.replacerafterRequest,
        // 원본: pluginV2.providers.get(model) (request.ts:872)
        getProvider: (name) => registry.pluginV2.providers.get(name),
        // 원본: reference/src/ts/plugins/plugins.svelte.ts:950-962 (플러그인 2.0 은 제거되어 항상 실패)
        pluginProcess: async () => ({
            success: false,
            content: deps.getLanguage().pluginProviderNotFound,
        }),
        // 원본: pluginV2[mode] (scripts.ts:124)
        getScriptHandlers: (mode) => registry.pluginV2[mode],
        // 원본: pluginV2.providerOptions.get(name) (tokenizer.ts:83, 164)
        getPluginProviderOptions: (name) => registry.pluginV2.providerOptions.get(name),
        // 원본: customV3ProviderMetaStore (modellist.ts:852, 887). 호출할 때마다 현재 목록을 돌려준다.
        getPluginModels: () => registry.customV3ProviderMetaStore,
        // 원본: pluginV2.chatOutput (index.svelte.ts:57-77)
        chatOutputListeners: () => registry.pluginV2.chatOutput,
        // 원본: reference/src/ts/plugins/plugins.svelte.ts:946-948
        translatorPlugin: async () => false as const,
    }
}
