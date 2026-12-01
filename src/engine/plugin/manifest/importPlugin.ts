// 플러그인 가져오기 흐름(확인창, DB 에 넣기). 원본: reference/src/ts/plugins/plugins.svelte.ts:38-49 (createBlankPlugin), 129-415 (importPlugin)
// 머리말 해석은 parseHeader.ts 가 한다. 여기서는 그 결과로 오류 알림, 타입스크립트 변환, 중복 확인, DB 저장을 이어 간다.
import type { Logger } from '../../../ports/logger'
import type { Store } from '../../../ports/store'
import type { UserDialog } from '../../../ports/userDialog'
import { BrowserBuffer } from '../../../shared/browserBuffer'
import type { LanguageTable } from '../../../shared/lang'
import type { RisuPlugin } from '../../../domain/plugin'
import { pluginCodeTranspiler } from '../safety/transpiler'
import { checkPluginApiVersion, parsePluginHeader } from './parseHeader'

// 원본: reference/src/ts/plugins/plugins.svelte.ts:38-49 가 넘기는 새 플러그인 코드
export const BLANK_PLUGIN_SOURCE = `
//@name New Plugin
//@display-name New Plugin Display Name
//@api 3.0
//@arg example_arg string

Risuai.log("Hello from New Plugin!");
`.trim()

// 원본: reference/src/ts/plugins/plugins.svelte.ts:129-134 (importPlugin 의 두 번째 인자)
export type ImportPluginOptions = {
    isUpdate?: boolean
    originalPluginName?: string
    isHotReload?: boolean
    isTypescript?: boolean
}

export interface PluginImportDeps<TDb extends { plugins: RisuPlugin[] }> {
    // 원본: getDatabase(). 이 객체의 plugins 를 직접 고친다(원본과 같다).
    getDatabase(): TDb
    // 원본: setDatabaseLite(db)
    setDatabaseLite(db: TDb): void
    dialog: UserDialog
    // 묻는 순간에 읽는다(원본 `language` 전역 자리)
    getLanguage(): LanguageTable
    logger: Logger
    // 원본: stores.svelte.ts 의 hotReloading (핫리로드 중인 플러그인 이름 목록)
    hotReloading: Store<string[]>
    // 원본: loadPlugins(). 원본은 기다리지 않고 부른다.
    loadPlugins(): Promise<void>
}

export interface PluginImporter {
    // 원본: importPlugin(code, argu). code 는 이미 읽은 글이다. 파일을 고르는 일(원본의 selectSingleFile)은 부르는 쪽이 한다.
    importPlugin(code: string, argu?: ImportPluginOptions): Promise<void>
    // 원본: importPlugin(null, argu) 에서 파일을 받은 뒤의 흐름(plugins.svelte.ts:147-151)
    importPluginFile(file: { name: string, data: Uint8Array }, argu?: ImportPluginOptions): Promise<void>
    // 원본: createBlankPlugin()
    createBlankPlugin(): Promise<void>
}

// 원본: reference/src/ts/plugins/plugins.svelte.ts:147-151
// 파일 이름이 .ts 로 끝나면 타입스크립트다. UTF-8 BOM 은 줄 맨 앞에서 지운다.
export function decodePluginFile(file: { name: string, data: Uint8Array }): { code: string, isTypescript: boolean } {
    return {
        isTypescript: file.name.endsWith('.ts'),
        //support utf-8 with BOM or without BOM
        code: BrowserBuffer.from(file.data).toString('utf-8').replace(/^\uFEFF/gm, ""),
    }
}

// 원본: reference/src/ts/plugins/plugins.svelte.ts:129-415 (importPlugin)
export function createPluginImporter<TDb extends { plugins: RisuPlugin[] }>(deps: PluginImportDeps<TDb>): PluginImporter {
    const { dialog, logger } = deps

    async function importPlugin(code: string, argu: ImportPluginOptions = {}): Promise<void> {
        try {
            let jsFile = code
            let db = deps.getDatabase()
            let isUpdate = argu.isUpdate || false
            let originalPluginName = argu.originalPluginName || ''
            let isTypescript = argu.isTypescript || false

            const parsed = parsePluginHeader(jsFile)
            for (const warning of parsed.warnings) {
                logger.warn(warning)
            }

            // 원본 showError(plugins.svelte.ts:166-173)
            const showError = (msg: string, name: string) => {
                if(argu.isHotReload){
                    logger.error(`Hot-reload plugin "${name}" error: ${msg}`)
                }
                else{
                    dialog.alertError(msg)
                }
            }

            if (!parsed.ok) {
                showError(parsed.message, parsed.name)
                return
            }
            const header = parsed.header

            if(isTypescript){
                try {
                    jsFile = await pluginCodeTranspiler(jsFile)
                } catch (error) {
                    showError('Failed to transpile TypeScript code: ' + (error as Error).message, header.name)
                }
            }

            const apiVersionError = checkPluginApiVersion(header.apiVersion)
            if (apiVersionError !== null) {
                showError(apiVersionError, header.name)
                return
            }
            const apiInternalVersion = '3.0'

            let pluginData: RisuPlugin = {
                name: header.name,
                script: jsFile,
                realArg: header.realArg,
                arguments: header.arguments,
                displayName: header.displayName,
                version: apiInternalVersion,
                customLink: header.customLink,
                argMeta: header.argMeta,
                versionOfPlugin: header.versionOfPlugin,
                updateURL: header.updateURL,
                allowedIPC: header.allowedIPC,
                enabled: true
            }

            db.plugins ??= []

            const oldPluginIndex = db.plugins.findIndex((p: RisuPlugin) => p.name === pluginData.name);

            if(originalPluginName && originalPluginName !== pluginData.name){
                showError(`When updating plugin "${originalPluginName}", the plugin name cannot be changed to "${pluginData.name}". Please keep the original name to update.`, header.name)
                return
            }


            if(!isUpdate && oldPluginIndex !== -1){
                const c = await dialog.alertConfirm(deps.getLanguage().duplicatePluginFoundUpdateIt)
                if(!c){
                    return
                }
            }

            if(oldPluginIndex !== -1){
                db.plugins[oldPluginIndex] = pluginData;
            }
            else if(!isUpdate || argu.isHotReload){
                db.plugins.push(pluginData)
            }

            if(argu.isHotReload){
                const hot = deps.hotReloading.get()
                if (!hot.includes(pluginData.name)) {
                    deps.hotReloading.set([...hot, pluginData.name])
                }
            }

            logger.info(`Imported plugin: ${pluginData.name} (API v${header.apiVersion})`)
            deps.setDatabaseLite(db)

            // 원본은 기다리지 않고 부른다. 실패는 로그로 남긴다.
            deps.loadPlugins().catch((error) => {
                logger.error(error)
            })

        } catch (error) {
            logger.error(error)
            dialog.alertError(deps.getLanguage().errors.noData)
        }
    }

    return {
        importPlugin,
        importPluginFile(file, argu = {}) {
            const decoded = decodePluginFile(file)
            return importPlugin(decoded.code, { ...argu, isTypescript: argu.isTypescript || decoded.isTypescript })
        },
        createBlankPlugin() {
            return importPlugin(BLANK_PLUGIN_SOURCE)
        },
    }
}
