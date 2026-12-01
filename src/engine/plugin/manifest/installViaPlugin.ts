// 다른 플러그인이 플러그인 설치를 요청할 때 사용자에게 확인하는 흐름.
// 원본: reference/src/ts/plugins/plugins.svelte.ts:964-987 (handlePluginInstallViaPlugin)
import type { Logger } from '../../../ports/logger'
import type { UserDialog } from '../../../ports/userDialog'
import type { LanguageTable } from '../../../shared/lang'
import type { RisuPlugin } from '../../../domain/plugin'

export interface PluginInstallViaPluginDeps {
    // 원본: DBState.db. 이 객체의 plugins 를 읽는다.
    getDatabase(): { plugins: RisuPlugin[] }
    dialog: UserDialog
    getLanguage(): LanguageTable
    logger: Logger
}

// 원본: plugins.svelte.ts:964-987
export async function handlePluginInstallViaPlugin(deps: PluginInstallViaPluginDeps, plugins: RisuPlugin[]): Promise<RisuPlugin[]> {
    const trimmedPlugins: RisuPlugin[] = []
    for(const plugin of plugins){
        // 원본은 DBState.db 를 돌 때마다 읽는다
        const db = deps.getDatabase()
        if(!db.plugins.find((p: RisuPlugin) => p.name === plugin.name && p.script === plugin.script)){

            if(plugin.version !== '3.0'){
                deps.logger.warn(`Plugin "${plugin.name}" has version "${plugin.version}", which is not supported for installation via plugin. Only API version 3.0 plugins can be installed via plugin. Skipping installation of this plugin.`)
                continue
            }
            const replacing = db.plugins.some((p: RisuPlugin) => p.name === plugin.name)
            const language = deps.getLanguage()
            const message = replacing ? language.confirmReplacePluginViaPlugin : language.confirmInstallPluginViaPlugin
            const confirmation = await deps.dialog.alertConfirm(message.replace('{plugin}', plugin.name))
            if(confirmation){
                trimmedPlugins.push(plugin)
            }
        }
        else{
            deps.logger.warn(`Plugin "${plugin.name}" already exists, skipping installation via plugin.`)
        }
    }

    return trimmedPlugins
}
