// 저장소 API(별칭 pluginStorage, safeLocalStorage 의 뒷면 메서드와 getLocalPluginStorage):
// _getPluginStorage 등 7개, _getSafeLocalStorage 등 7개, getLocalPluginStorage.
import { SafeLocalPluginStorage, SafeLocalStorage } from '../storage/safeLocalStorage'
import type { PluginApiContext } from './context'

// 원본: reference/src/ts/plugins/apiV3/v3.svelte.ts:1330-1332, 1352-1372; reference/src/ts/plugins/plugins.svelte.ts:663
export function createStorageApi(ctx: PluginApiContext) {
    const { deps } = ctx
    // 원본: reference/src/ts/plugins/plugins.svelte.ts:663 (oldApis.safeLocalStorage = new SafeLocalStorage())
    const safeLocalStorage = new SafeLocalStorage(deps.blobStore)
    const pluginStorage = deps.pluginStorage
    return {
        // 원본: reference/src/ts/plugins/apiV3/v3.svelte.ts:1330-1332
        getLocalPluginStorage: () => {
            return new SafeLocalPluginStorage(deps.blobStore)
        },
        //pluginStorage is coldstorage-backed (see process/pluginStorageStore.ts)
        // 원본: v3.svelte.ts:1352-1362
        _getPluginStorage: (key: string) => pluginStorage.getItem(key),
        _setPluginStorage: (key: string, value: any) => pluginStorage.setItem(key, value),
        _removePluginStorage: (key: string) => pluginStorage.removeItem(key),
        _clearPluginStorage: () => pluginStorage.clear(),
        _keyPluginStorage: async (index: number) => {
            return (await pluginStorage.keys())[index] ?? null
        },
        _keysPluginStorage: () => pluginStorage.keys(),
        _lengthPluginStorage: async () => {
            return (await pluginStorage.keys()).length
        },
        // 원본: v3.svelte.ts:1363-1372 (메서드를 떼어 넘긴 것. 서버의 저장소는 this 를 쓰므로 묶어서 넘긴다)
        _getSafeLocalStorage: (key: string) => safeLocalStorage.getItem(key),
        _setSafeLocalStorage: (key: string, value: string) => safeLocalStorage.setItem(key, value),
        _removeSafeLocalStorage: (key: string) => safeLocalStorage.removeItem(key),
        //bound calls: SafeLocalStorage.key/clear use `this`
        _clearSafeLocalStorage: () => safeLocalStorage.clear(),
        _keySafeLocalStorage: (index: number) => safeLocalStorage.key(index),
        _keysSafeLocalStorage: () => safeLocalStorage.keys(),
        _lengthSafeLocalStorage: () => {
            return safeLocalStorage.length()
        },
    }
}
