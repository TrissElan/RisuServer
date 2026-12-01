// 확장 등록 API: addTTSPreprocessor, addTTSPostprocessor, registerBodyIntercepter, unregisterBodyIntercepter, registerMCP, unregisterMCP.
import type {
    AfterTTSContext,
    AfterTTSResult,
    BeforeTTSContext,
    BeforeTTSResult,
    TTSHookFn,
} from '../../contracts/tts'
import type { PluginApiContext } from './context'

// 원본: reference/src/ts/plugins/apiV3/v3.svelte.ts:768-779, 1123-1148, 1261-1262
export function createExtensionsApi(ctx: PluginApiContext) {
    const { deps } = ctx
    const bodyIntercepterStore = deps.stores.bodyIntercepterStore
    return {
        // 원본: reference/src/ts/plugins/apiV3/v3.svelte.ts:768-773
        addTTSPreprocessor: async (
            func: TTSHookFn<BeforeTTSContext, BeforeTTSResult>,
        ) => {
            deps.tts.registerTTSPreprocessor(func);
            ctx.addUnloadCallback(() => deps.tts.unregisterTTSPreprocessor(func));
        },
        // 원본: v3.svelte.ts:774-779
        addTTSPostprocessor: async (
            func: TTSHookFn<AfterTTSContext, AfterTTSResult>,
        ) => {
            deps.tts.registerTTSPostprocessor(func);
            ctx.addUnloadCallback(() => deps.tts.unregisterTTSPostprocessor(func));
        },
        // 원본: v3.svelte.ts:1123-1141
        registerBodyIntercepter: async (callback: (body: any, type: string) => any) => {

            if(await ctx.getPermission('replacer') === false){
                return null;
            }

            const id = deps.ids.uuid();
            bodyIntercepterStore.push({
                id,
                callback
            })
            ctx.addUnloadCallback(() => {
                const index = bodyIntercepterStore.findIndex(item => item.id === id);
                if(index !== -1){
                    bodyIntercepterStore.splice(index, 1);
                }
            })
            return {id:id};
        },
        // 원본: v3.svelte.ts:1143-1148
        unregisterBodyIntercepter: (id: string) => {
            const index = bodyIntercepterStore.findIndex(item => item.id === id);
            if(index !== -1){
                bodyIntercepterStore.splice(index, 1);
            }
        },
        // 원본: v3.svelte.ts:1261 (registerMCPModule 을 그대로 넘긴다)
        // 원본은 unload 콜백을 걸지 않는다. 플러그인 프로세스가 스스로 끝났을 때만 등록을 걷는다(원본: 없음 — AGENTS.md 플러그인 절).
        registerMCP: async (...args: Parameters<typeof deps.mcp.registerMCPModule>) => {
            await deps.mcp.registerMCPModule(...args)
            const identifier = args[0].identifier
            const mine = deps.mcp.get?.(identifier)
            // get 이 없는 등록기는 남의 등록인지 가릴 수단이 없으므로 이름으로 지운다(한계).
            ctx.addExitCallback(() => {
                if (deps.mcp.get) {
                    if (mine !== undefined && deps.mcp.get(identifier) === mine) return deps.mcp.unregisterMCPModule(identifier)
                    return
                }
                return deps.mcp.unregisterMCPModule(identifier)
            })
        },
        // 원본: v3.svelte.ts:1262
        unregisterMCP: (...args: Parameters<typeof deps.mcp.unregisterMCPModule>) => deps.mcp.unregisterMCPModule(...args),
    }
}
