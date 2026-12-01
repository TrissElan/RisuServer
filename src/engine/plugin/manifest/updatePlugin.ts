// 플러그인 새 판 확인과 갱신. 원본: reference/src/ts/plugins/plugins.svelte.ts:64-127 (updateCache, checkPluginUpdate, updatePlugin)
// 원본은 브라우저 fetch 를 쓴다. 여기서는 인자로 받은 HttpClient 의 fetchNative 를 쓴다(응답은 같은 Response).
// 원본은 브라우저 fetch 라 요청 기록에 남지 않는다. 그래서 logFetch: false 를 준다.
// 본문 가로채기는 원본 fetchNative 에서 interceptor 인자가 있고 GET·DELETE 가 아닐 때만 돈다(reference/src/ts/globalApi.svelte.ts:1892-1917).
// 두 호출은 GET 이고 interceptor 를 주지 않으므로 가로채기를 거치지 않는다.
import type { HttpClient } from '../../../ports/http'
import type { Logger } from '../../../ports/logger'
import type { RisuPlugin } from '../../../domain/plugin'
import type { ImportPluginOptions } from './importPlugin'
import { compareVersions } from './versions'

export type PluginUpdateInfo = { version: string, updateURL: string }

export interface PluginUpdaterDeps {
    http: Pick<HttpClient, 'fetchNative'>
    logger: Logger
    // 원본: importPlugin. 갱신할 코드를 이 함수로 가져온다(createPluginImporter 가 만든 importPlugin).
    importPlugin(code: string, argu?: ImportPluginOptions): Promise<void>
}

export interface PluginUpdater {
    // 원본: checkPluginUpdate(plugin). 새 판이 있으면 그 정보, 없거나 실패하면 undefined
    checkPluginUpdate(plugin: RisuPlugin): Promise<PluginUpdateInfo | undefined>
    // 원본: updatePlugin(plugin). 갱신했으면 참
    updatePlugin(plugin: RisuPlugin): Promise<boolean>
}

// 원본: reference/src/ts/plugins/plugins.svelte.ts:64-127
export function createPluginUpdater(deps: PluginUpdaterDeps): PluginUpdater {
    // 원본: plugins.svelte.ts:64 (모듈 전역 updateCache)
    const updateCache = new Map<string, { version: string, updateURL: string } | undefined>();

    return {
        async checkPluginUpdate(plugin) {
            try {
                if(!plugin.updateURL){
                    return
                }

                if(updateCache.has(plugin.name)){
                    const cached = updateCache.get(plugin.name)!
                    if(compareVersions(cached.version, plugin.versionOfPlugin || '0.0.0') === 1){
                        return cached
                    }
                }

                const response = (await deps.http.fetchNative(plugin.updateURL, {
                    method: 'GET',
                    headers: {
                        'Range': 'bytes=0-512'
                    },
                    logFetch: false,
                }))

                if(response.status >= 200 && response.status < 300){
                    const text = await response.text()
                    const versioRegex = /\/\/@version\s+([^\s]+)/;
                    const match = text.match(versioRegex);
                    if(match && match[1]){
                        const latestVersion = match[1].trim()
                        if(compareVersions(latestVersion, plugin.versionOfPlugin || '0.0.0') === 1){
                            updateCache.set(plugin.name, {
                                version: latestVersion,
                                updateURL: plugin.updateURL
                            })
                            return {
                                version: latestVersion,
                                updateURL: plugin.updateURL
                            }
                        }
                    }
                }
            } catch (error) {
                deps.logger.warn('Failed to check plugin update:', error)
            }
        },

        async updatePlugin(plugin) {
            try {
                if(!plugin.updateURL){
                    return false
                }
                const response = await deps.http.fetchNative(plugin.updateURL, { method: 'GET', logFetch: false })
                if(response.status >= 200 && response.status < 300){
                    const jsFile = await response.text()
                    await deps.importPlugin(jsFile, {
                        isUpdate: true,
                        originalPluginName: plugin.name
                    })
                    return true
                }
            } catch (error) {
                deps.logger.error('Failed to update plugin:', error)
            }
            return false
        },
    }
}
