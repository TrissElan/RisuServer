// 플러그인 파일 핫 리로드. 원본: reference/src/ts/plugins/apiV3/developMode.ts:5-57 (hotReloadPluginFiles)
// 원본은 브라우저의 File System Access API 로 사용자가 고른 파일을 0.5초마다 읽는다. 데스크톱 앱 전용이 아니라 웹·Node 서버판 브라우저에서도 돈다.
// 서버는 파일을 직접 읽을 수 없으므로(파일은 사용자의 기기에 있다) 고르기와 읽기는 PluginUi 포트로 브라우저에 맡기고, 반복과 가져오기는 서버가 한다.
import type { Logger } from '../../../ports/logger'
import type { PluginUi } from '../../../ports/pluginUi'
import type { UserDialog } from '../../../ports/userDialog'
import { sleep } from '../../../shared/async'
import type { ImportPluginOptions } from '../manifest/importPlugin'

export interface HotReloadDeps {
    ui: Pick<PluginUi, 'isFilePickerSupported' | 'pickPluginFile' | 'readPickedFile'>
    dialog: Pick<UserDialog, 'alertError'>
    logger: Logger
    // 원본: importPlugin(content, options) (manifest/importPlugin.ts 의 importPlugin)
    importPlugin(code: string, argu?: ImportPluginOptions): Promise<void>
}

// 원본: reference/src/ts/plugins/apiV3/developMode.ts:5-57
// 원본은 끝나지 않는 반복이다. 서버에서는 signal 이 중단되면 반복을 멈춘다(원본에서는 화면을 닫으면 멈췄다).
export async function hotReloadPluginFiles(deps: HotReloadDeps, signal?: AbortSignal): Promise<void> {

    if(!(await deps.ui.isFilePickerSupported())){
        deps.dialog.alertError("Your browser does not support the File System Access API, which is required for hot-reloading plugin files.")
        return
    }

    let fileHandle
    try {
        fileHandle = await deps.ui.pickPluginFile()
    } catch (error) {
        return
    }
    if(!fileHandle){
        return
    }

    let lastModified = 0
    const callback = async () => {
        try {
            const file = await deps.ui.readPickedFile(fileHandle)
            if(file.lastModified === lastModified){
                return
            }
            deps.logger.info("Detected change in plugin file, reloading...")
            lastModified = file.lastModified
            const content = file.text
            await deps.importPlugin(content, {
                isHotReload: true,
                isUpdate: true,
                isTypescript: file.name.endsWith(".ts")
            })
        }
        catch (e){
            deps.logger.error("Error reading file:", e)
        }
    }

    while(!signal?.aborted){
        await callback()
        await sleep(500)
    }
}
