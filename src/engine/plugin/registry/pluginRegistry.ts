// 플러그인이 등록하는 것들의 보관소.
// 원본: reference/src/ts/plugins/plugins.svelte.ts:15 (customProviderStore), 455-467 (pluginV2),
//       reference/src/ts/plugins/apiV3/v3.svelte.ts:62 (pluginChannel), 598 (customV3ProviderMetaStore)
// 원본은 모두 모듈 전역이었다. 여기서는 createPluginRegistry() 가 돌려주는 객체 안에 둔다.
import type { Store } from '../../../ports/store'
import type {
    ChatOutputListener,
    EditFunction,
    PluginProviderFunction,
    PluginV2ProviderOptions,
    ReplacerAfterRequestFunction,
    ReplacerBeforeRequestFunction,
} from '../../contracts/plugin'

// 원본: reference/src/ts/plugins/plugins.svelte.ts:455-467 (pluginV2)
export interface PluginV2Registry {
    providers: Map<string, PluginProviderFunction>
    providerOptions: Map<string, PluginV2ProviderOptions>
    editdisplay: Set<EditFunction>
    editoutput: Set<EditFunction>
    editprocess: Set<EditFunction>
    editinput: Set<EditFunction>
    replacerbeforeRequest: Set<ReplacerBeforeRequestFunction>
    replacerafterRequest: Set<ReplacerAfterRequestFunction>
    chatOutput: Set<ChatOutputListener>
    unload: Set<() => void | Promise<void>>
    loaded: boolean
}

// TModel 은 플러그인이 등록하는 모델 한 개의 모양이다(src/engine/llm 의 LLMModel). 이 폴더는 llm 을 가져다 쓸 수 없어 만드는 쪽이 정한다.
export interface PluginRegistry<TModel extends { id: string }> {
    // 원본: pluginV2
    pluginV2: PluginV2Registry
    // 원본: customProviderStore (writable<string[]>). 설정 화면의 "플러그인 공급자" 목록이다.
    customProviderStore: Store<string[]>
    // 원본: customV3ProviderMetaStore (LLMModel[]). 모델 목록과 모델 정보 조회가 읽는다.
    customV3ProviderMetaStore: TModel[]
    // 원본: pluginChannel (키는 플러그인 이름 + 채널 이름)
    pluginChannel: Map<string, Function>
}

// 원본: reference/src/ts/plugins/plugins.svelte.ts:15, 455-467 와 v3.svelte.ts:62, 598
export function createPluginRegistry<TModel extends { id: string } = { id: string }>(): PluginRegistry<TModel> {
    // 원본: writable([] as string[]). 읽는 쪽이 get() 으로 읽고 set() 으로 바꾼다.
    let customProviders: string[] = []
    const customProviderStore: Store<string[]> = {
        get: () => customProviders,
        set: (value) => { customProviders = value },
    }

    return {
        pluginV2: {
            providers: new Map(),
            providerOptions: new Map(),
            editdisplay: new Set(),
            editoutput: new Set(),
            editprocess: new Set(),
            editinput: new Set(),
            replacerbeforeRequest: new Set(),
            replacerafterRequest: new Set(),
            chatOutput: new Set(),
            unload: new Set(),
            loaded: false,
        },
        customProviderStore,
        customV3ProviderMetaStore: [],
        pluginChannel: new Map<string, Function>(),
    }
}
