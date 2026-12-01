// 인레이 API: readInlay, createInlay.
import type { PluginApiContext } from './context'

// 원본: reference/src/ts/plugins/apiV3/v3.svelte.ts:818-824, 931-940
export function createInlayApi(ctx: PluginApiContext) {
    const { deps } = ctx
    return {
        // 원본: reference/src/ts/plugins/apiV3/v3.svelte.ts:818-824
        readInlay: async (id: string) => {
            const conf = await ctx.getPermission('inlay', 'periodically');
            if(!conf){
                return null;
            }
            return await deps.getInlayAsset(id);
        },
        // 원본: v3.svelte.ts:931-940
        createInlay: async (data: Uint8Array | string, options?: { name?: string }) => {
            if(typeof data !== 'string' && !(data instanceof Uint8Array)){
                throw new Error('data must be a Uint8Array or an image data URI string')
            }
            const conf = await ctx.getPermission('inlay', 'periodically');
            if(!conf){
                return null;
            }
            return await deps.createInlayFromData(data, options?.name)
        },
    }
}
