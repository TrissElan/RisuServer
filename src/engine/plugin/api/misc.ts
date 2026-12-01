// 기타 API: log, onUnload, alert, alertConfirm, alertError, getRuntimeInfo, requestPluginPermission, saveSecretHeader,
// 내부용 _getOldKeys, _getPropertiesForInitialization, _getAliases.
import type { PluginPermission } from '../permission/permissionCache'
import type { PluginApiContext } from './context'

// 원본: reference/src/ts/plugins/plugins.svelte.ts:496-830 (getV2PluginAPIs 가 돌려주는 객체의 키 순서).
// v3 의 _getOldKeys 는 이 객체의 Object.keys 를 그대로 돌려준다(v3.svelte.ts:1338-1340). 플러그인 쪽 initOldApiGlobal 이 이 이름들을 전역에 붙인다.
// 2.0·2.1 전용 이름(safeGlobalThis 등)도 원본이 돌려주던 그대로 둔다.
const OLD_API_KEYS = [
    'risuFetch',
    'nativeFetch',
    'getArg',
    'getChar',
    'setChar',
    'addProvider',
    'addRisuScriptHandler',
    'removeRisuScriptHandler',
    'addRisuReplacer',
    'removeRisuReplacer',
    'addRisuChatListener',
    'removeRisuChatListener',
    'onUnload',
    'setArg',
    'safeGlobalThis',
    'getSafeGlobalThis',
    'safeLocalStorage',
    'safeIdbFactory',
    'safeDocument',
    'alertStore',
    'apiVersion',
    'apiVersionCompatibleWith',
    'getDatabase',
    'pluginStorage',
    'setDatabaseLite',
    'setDatabase',
    'SafeFunction',
    'loadPlugins',
    'readImage',
    'saveAsset',
]

// 원본: reference/src/ts/plugins/apiV3/v3.svelte.ts:1277-1279, 1287-1289, 1308-1329, 1334-1350, 1379-1400, 1505-1509
export function createMiscApi(ctx: PluginApiContext) {
    const { deps, plugin } = ctx
    return {
        // 원본: reference/src/ts/plugins/apiV3/v3.svelte.ts:1277-1279
        log: (message:string) => {
            deps.logger.info(`[RisuAI Plugin: ${plugin.name}] ${message}`);
        },
        // 원본: v3.svelte.ts:1287-1289
        onUnload: (callback: () => void) => {
            ctx.addUnloadCallback(callback);
        },
        // 원본: v3.svelte.ts:1308-1316
        alert: (msg:string) => {
            return deps.dialog.alertNormal(msg)
        },
        alertConfirm: (msg:string) => {
            return deps.dialog.alertConfirm(msg)
        },
        alertError: (msg:string) => {
            return deps.dialog.alertError(msg)
        },
        // 원본: v3.svelte.ts:1317-1329 (원본에서 isNodeServer 참, isTauri 거짓. 계정 저장은 제외 기능이라 saveMethod 는 'local')
        getRuntimeInfo: () => {
            return {
                apiVersion: "3.0",
                platform: 'node',
                saveMethod: 'local',
            }
        },
        // 원본: v3.svelte.ts:1334-1336
        requestPluginPermission: (permission:string) => {
            return ctx.getPermission(permission as PluginPermission);
        },
        // 원본: v3.svelte.ts:1505-1509
        saveSecretHeader: async (key: string, value: string|string[]) => {
            //TODO: Implement server-side secret storage with write-only access for plugins, to enhance security when handling sensitive information like API keys.
            //This will have rate-limit, to prevent saving it publicly and writing as secret every time before using it.
            deps.logger.warn(`[RisuAI Plugin: ${plugin.name}] saveServerSecret is not implemented yet. This API is intended for securely storing sensitive information like API keys with write-only access for plugins. Please avoid using this API until it is implemented.`);
        },
        //Internal use APIs
        // 원본: v3.svelte.ts:1338-1340
        _getOldKeys: () => {
            return [...OLD_API_KEYS]
        },
        // 원본: v3.svelte.ts:1341-1350
        _getPropertiesForInitialization: () => {
            const v = {
                apiVersion: "3.0",
                apiVersionCompatibleWith: ["3.0"],
            } as any;

            v.list = Object.keys(v);

            return v;
        },
        // 원본: v3.svelte.ts:1379-1400
        _getAliases: () => {
            return {
                'pluginStorage':{
                    'getItem': '_getPluginStorage',
                    'setItem': '_setPluginStorage',
                    'removeItem': '_removePluginStorage',
                    'clear': '_clearPluginStorage',
                    'key': '_keyPluginStorage',
                    'keys': '_keysPluginStorage',
                    'length': '_lengthPluginStorage',
                },
                'safeLocalStorage':{
                    'getItem': '_getSafeLocalStorage',
                    'setItem': '_setSafeLocalStorage',
                    'removeItem': '_removeSafeLocalStorage',
                    'clear': '_clearSafeLocalStorage',
                    'key': '_keySafeLocalStorage',
                    'keys': '_keysSafeLocalStorage',
                    'length': '_lengthSafeLocalStorage',
                }
            }
        },
    }
}
