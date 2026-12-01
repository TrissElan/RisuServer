// 네트워크 쪽 API: risuFetch, nativeFetch, getFetchLogs.
import type { FetchNativeArgs, GlobalFetchArgs } from '../../../ports/http'
import type { PluginApiContext } from './context'

const urlBlacklist = [
    'risuai.xyz',
    'risuai.net',
    'sionyw.com',
]

const authorizationHeaders = [
    'x-api-key',
    'authorization',
    'proxy-authorization',
]

// 원본: reference/src/ts/plugins/apiV3/v3.svelte.ts:662-680
export const assertPluginUrlAllowed = (url: string, pageUrl: string) => {
    if(typeof url !== 'string'){
        throw new Error('Invalid URL');
    }
    const hostnames: string[] = [];
    for(const base of [undefined, pageUrl]){
        try {
            hostnames.push(new URL(url, base).hostname.toLowerCase().replace(/\.+$/, ''));
        } catch {}
    }
    if(hostnames.length === 0){
        throw new Error('Invalid URL');
    }
    for(const blocked of urlBlacklist){
        if(hostnames.some((hostname) => hostname === blocked || hostname.endsWith('.' + blocked))){
            throw new Error(`Requests to ${blocked} are blocked for security reasons.`);
        }
    }
}

// 원본: v3.svelte.ts:710-714, 722-726 (민감한 머리글이 있으면 경고만 남긴다)
function warnSensitiveHeaders(ctx: PluginApiContext, headersArg: unknown, tail: string) {
    const headers = (headersArg as { [key: string]: string } | undefined) || {};
    for(const headerName in headers){
        if(authorizationHeaders.includes(headerName.toLowerCase())){
            ctx.deps.logger.warn(`Request contains potentially sensitive header '${headerName}'. ${tail}`);
        }
    }
}

// 원본: reference/src/ts/plugins/apiV3/v3.svelte.ts:705-729, 1290-1306
export function createNetworkApi(ctx: PluginApiContext) {
    const { deps } = ctx
    return {
        // 원본: reference/src/ts/plugins/apiV3/v3.svelte.ts:705-717 (oldApis.risuFetch = globalFetch)
        risuFetch: (url: string, options?: GlobalFetchArgs) => {
            deps.logger.error(`[DEPRECATION WARNING] risuFetch is deprecated and will be removed in future versions. Please use nativeFetch instead.`)
            assertPluginUrlAllowed(url, deps.getPageUrl());

            //scan headers
            warnSensitiveHeaders(ctx, options?.headers, `handling of such headers may be changed to only work with nativeFetch.`)
            return deps.http.globalFetch(url, options);
        },
        // 원본: reference/src/ts/plugins/apiV3/v3.svelte.ts:718-729 (oldApis.nativeFetch = fetchNative)
        nativeFetch: (url: string, options: FetchNativeArgs) => {
            assertPluginUrlAllowed(url, deps.getPageUrl());

            //scan headers
            warnSensitiveHeaders(ctx, options?.headers, `handling of such headers may be changed to use server-side approch with write-only api access in the future for better security.`)
            return deps.http.fetchNative(url, options);
        },
        // 원본: reference/src/ts/plugins/apiV3/v3.svelte.ts:1290-1306
        getFetchLogs: async () => {
            const unsafeFetchLog = deps.getFetchLogs()
            const conf = await ctx.getPermission('fetchLogs');
            if(!conf){
                return null;
            }
            return unsafeFetchLog.map(log => {

                const url = new URL(log.url);
                return {
                    url: url.origin + url.pathname,
                    body: log.body,
                    status: log.status,
                    response: log.response,
                }
            })
        },
    }
}
