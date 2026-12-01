import { describe, expect, it } from 'vitest'
import { createApiTestEnv } from './api.testkit'

// 원본 reference/src/ts/plugins/apiV3/v3.svelte.ts:702-1510 (makeRisuaiAPIV3 가 돌려주는 객체)에서 뽑은 메서드 이름 88개.
// 뽑은 방법: 그 줄 범위에서 들여쓰기 8칸으로 시작하는 `이름:` 또는 `이름(` 을 모았다.
const ORIGINAL_API_NAMES = [
    'risuFetch', 'nativeFetch', 'getChar', 'setChar', 'addProvider', 'addTTSPreprocessor', 'addTTSPostprocessor',
    'addRisuScriptHandler', 'removeRisuScriptHandler', 'addRisuReplacer', 'removeRisuReplacer', 'addRisuChatListener',
    'removeRisuChatListener', 'setDatabaseLite', 'setDatabase', 'loadPlugins', 'readImage', 'readInlay', 'saveAsset',
    'getDatabase', 'installPlugin', 'changeColorScheme', 'setColorScheme', 'getColorScheme', 'changeTextTheme',
    'setCustomTextTheme', 'getTextTheme', 'getArg', 'setArg', 'getArgument', 'setArgument', 'createInlay',
    'getCharacterFromIndex', 'setCharacterToIndex', 'getChatFromIndex', 'parseRisuChat', 'setChatToIndex',
    'getCurrentCharacterIndex', 'getCurrentChatIndex', 'getCurrentLorebookEntries', 'getCharacter', 'setCharacter',
    'showContainer', 'hideContainer', 'getRootDocument', 'registerSetting', 'registerBodyIntercepter',
    'unregisterBodyIntercepter', 'registerButton', 'setChatPanel', 'registerMCP', 'unregisterMCP', 'unregisterUIPart',
    'log', 'createMutationObserver', 'onUnload', 'getFetchLogs', 'alert', 'alertConfirm', 'alertError', 'getRuntimeInfo',
    'getLocalPluginStorage', 'checkCharOrder', 'requestPluginPermission', '_getOldKeys', '_getPropertiesForInitialization',
    '_getPluginStorage', '_setPluginStorage', '_removePluginStorage', '_clearPluginStorage', '_keyPluginStorage',
    '_keysPluginStorage', '_lengthPluginStorage', '_getSafeLocalStorage', '_setSafeLocalStorage', '_removeSafeLocalStorage',
    '_clearSafeLocalStorage', '_keySafeLocalStorage', '_keysSafeLocalStorage', '_lengthSafeLocalStorage',
    'searchTranslationCache', 'getTranslationCache', '_getAliases', 'runLLMModel', 'sendChat', 'addPluginChannelListener',
    'postPluginChannelMessage', 'saveSecretHeader',
]

describe('v3 API 표의 메서드 이름', () => {
    it('원본 88개와 하나도 빠지거나 더해지지 않고 같다', () => {
        const { api } = createApiTestEnv()
        expect(ORIGINAL_API_NAMES).toHaveLength(88)
        expect(Object.keys(api).sort()).toEqual([...ORIGINAL_API_NAMES].sort())
    })

    it('모든 항목이 함수이다(원본: APIs must be a functions)', () => {
        const { api } = createApiTestEnv()
        for (const [name, value] of Object.entries(api)) {
            expect(typeof value, name).toBe('function')
        }
    })

    it('_getPropertiesForInitialization 은 원본 v3.svelte.ts:1341-1350 의 값과 같다', () => {
        const { api } = createApiTestEnv()
        expect(api._getPropertiesForInitialization()).toEqual({
            apiVersion: '3.0',
            apiVersionCompatibleWith: ['3.0'],
            list: ['apiVersion', 'apiVersionCompatibleWith'],
        })
    })

    it('_getAliases 는 원본 v3.svelte.ts:1379-1400 의 별칭표와 같다', () => {
        const { api } = createApiTestEnv()
        expect(api._getAliases()).toEqual({
            pluginStorage: {
                getItem: '_getPluginStorage', setItem: '_setPluginStorage', removeItem: '_removePluginStorage',
                clear: '_clearPluginStorage', key: '_keyPluginStorage', keys: '_keysPluginStorage', length: '_lengthPluginStorage',
            },
            safeLocalStorage: {
                getItem: '_getSafeLocalStorage', setItem: '_setSafeLocalStorage', removeItem: '_removeSafeLocalStorage',
                clear: '_clearSafeLocalStorage', key: '_keySafeLocalStorage', keys: '_keysSafeLocalStorage', length: '_lengthSafeLocalStorage',
            },
        })
    })

    it('별칭이 가리키는 메서드는 모두 표에 있다', () => {
        const { api } = createApiTestEnv()
        const aliases = api._getAliases() as Record<string, Record<string, string>>
        for (const group of Object.values(aliases)) {
            for (const target of Object.values(group)) {
                expect(typeof (api as any)[target], target).toBe('function')
            }
        }
    })

    it('_getOldKeys 는 원본 getV2PluginAPIs 객체의 키 30개를 같은 순서로 돌려준다(plugins.svelte.ts:496-830)', () => {
        const { api } = createApiTestEnv()
        expect(api._getOldKeys()).toEqual([
            'risuFetch', 'nativeFetch', 'getArg', 'getChar', 'setChar', 'addProvider', 'addRisuScriptHandler',
            'removeRisuScriptHandler', 'addRisuReplacer', 'removeRisuReplacer', 'addRisuChatListener', 'removeRisuChatListener',
            'onUnload', 'setArg', 'safeGlobalThis', 'getSafeGlobalThis', 'safeLocalStorage', 'safeIdbFactory', 'safeDocument',
            'alertStore', 'apiVersion', 'apiVersionCompatibleWith', 'getDatabase', 'pluginStorage', 'setDatabaseLite',
            'setDatabase', 'SafeFunction', 'loadPlugins', 'readImage', 'saveAsset',
        ])
    })
})
