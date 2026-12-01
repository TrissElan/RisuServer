// v3 API 표. 플러그인이 window.risuai 로 부르는 메서드 전부(원본 88개).
// 원본: reference/src/ts/plugins/apiV3/v3.svelte.ts:688-1511 (makeRisuaiAPIV3)
// 원본은 한 함수 안에 전부 있었다. 책임별 파일로 나누고 여기서 하나의 표로 묶는다. 표에 넣는 순서는 원본과 상관없다(이름으로만 부른다).
import { createChannelApi } from './channel'
import { createChatApi } from './chat'
import { createPluginApiContext, type PluginApiContext } from './context'
import { createCharactersApi } from './characters'
import { createDatabaseApi } from './database'
import type { PluginApiDeps } from './deps'
import { createExtensionsApi } from './extensions'
import { createInlayApi } from './inlay'
import { createMiscApi } from './misc'
import { createNetworkApi } from './network'
import { createRegistrationApi } from './registration'
import { createScreenApi } from './screen'
import { createStorageApi } from './storage'
import { createThemeApi } from './theme'
import { createTranslationApi } from './translation'
import type { PluginApiRuntime } from './runtime'
import type { RisuPlugin } from '../../../domain/plugin'

export type { PluginApiDeps } from './deps'
export type { PluginApiContext } from './context'
export { createPluginApiRuntime, type PluginApiRuntime } from './runtime'

// 원본: reference/src/ts/plugins/apiV3/v3.svelte.ts:688 (makeRisuaiAPIV3(iframe, plugin)). iframe 자리는 PluginUi 포트가 맡는다(deps.ui).
export function makeRisuaiAPIV3(plugin: RisuPlugin, deps: PluginApiDeps, runtime: PluginApiRuntime) {
    const ctx: PluginApiContext = createPluginApiContext(plugin, deps, runtime)
    return {
        ...createNetworkApi(ctx),
        ...createCharactersApi(ctx),
        ...createRegistrationApi(ctx),
        ...createExtensionsApi(ctx),
        ...createDatabaseApi(ctx),
        ...createInlayApi(ctx),
        ...createThemeApi(ctx),
        ...createScreenApi(ctx),
        ...createChatApi(ctx),
        ...createChannelApi(ctx),
        ...createStorageApi(ctx),
        ...createTranslationApi(ctx),
        ...createMiscApi(ctx),
    }
}

export type RisuaiAPIV3 = ReturnType<typeof makeRisuaiAPIV3>
