// 플러그인 영역의 입구. createPluginHost(deps) 가 안전 검사, 권한, 저장소, 가져오기, 등록 보관소, API 표, 샌드박스 실행을 묶어 돌려준다.
// 원본: reference/src/ts/plugins/plugins.svelte.ts, reference/src/ts/plugins/apiV3/v3.svelte.ts, developMode.ts 의 내보내기 전부를 하나의 객체로 모았다.
import type { PluginHooks } from '../contracts/plugin'
import type { PluginSandboxLauncher } from '../../ports/pluginSandbox'
import type { Store } from '../../ports/store'
import { makeRisuaiAPIV3, createPluginApiRuntime, type PluginApiDeps, type PluginApiRuntime } from './api'
import { hotReloadPluginFiles } from './loader/developMode'
import { createPluginLoader, type PluginLoader } from './loader/pluginLoader'
import { createPluginImporter, type PluginImporter } from './manifest/importPlugin'
import { handlePluginInstallViaPlugin } from './manifest/installViaPlugin'
import { createPluginUpdater, type PluginUpdater } from './manifest/updatePlugin'
import { createPluginPermissionAsker, type PluginPermissionAsker } from './permission/pluginPermission'
import { createPluginHooks } from './registry/pluginHooks'

export interface PluginHostDeps extends Omit<PluginApiDeps, 'permissions' | 'loadPlugins' | 'installPlugin'> {
    // 샌드박스를 띄우는 곳(구현: src/adapters/plugin 의 createNodePluginSandboxLauncher)
    launcher: PluginSandboxLauncher
    // 원본: stores.svelte.ts 의 hotReloading (핫 리로드 중인 플러그인 이름 목록)
    hotReloading: Store<string[]>
}

export interface PluginHost extends PluginLoader, PluginImporter, PluginUpdater {
    // 다른 engine 폴더가 받아 쓰는 훅(AI 요청, 정규식, 토크나이저, 모델 목록, 채팅 보내기, 번역). pluginProcess, translatorPlugin 도 여기에 있다.
    hooks: PluginHooks<{ id: string }>
    // 권한 묻기(원본 getPluginPermission)
    permissions: PluginPermissionAsker
    // 원본: handlePluginInstallViaPlugin(plugins)
    installPlugin: PluginApiDeps['installPlugin']
    // 실행 중인 플러그인들이 함께 쓰는 상태(내릴 때 부를 함수, 붙어 있는 이벤트 등록). 원본의 pluginUnloadCallbacks, pluginEventListeners
    runtime: PluginApiRuntime
    // 원본: hotReloadPluginFiles(). signal 로 반복을 멈춘다.
    hotReloadPluginFiles(signal?: AbortSignal): Promise<void>
}

// 원본: reference/src/ts/plugins/plugins.svelte.ts, apiV3/v3.svelte.ts, apiV3/developMode.ts
export function createPluginHost(deps: PluginHostDeps): PluginHost {
    const permissions = createPluginPermissionAsker({
        store: deps.blobStore,
        clock: deps.clock,
        dialog: deps.dialog,
        getLanguage: deps.getLanguage,
    })
    // 원본: handlePluginInstallViaPlugin 이 전역 DBState.db, alert, language 를 읽던 자리
    const installPlugin: PluginApiDeps['installPlugin'] = (plugins) => handlePluginInstallViaPlugin({
        getDatabase: deps.getDatabase,
        dialog: deps.dialog,
        getLanguage: deps.getLanguage,
        logger: deps.logger,
    }, plugins)

    const runtime = createPluginApiRuntime()

    // loadPlugins 는 API 표(loadPlugins API)와 가져오기(importPlugin 이 끝에서 부른다)가 함께 쓰므로 로더를 만든 뒤에 연결한다.
    let loader: PluginLoader
    const loadPlugins = () => loader.loadPlugins()

    const apiDeps: PluginApiDeps = {
        ...deps,
        permissions,
        loadPlugins,
        installPlugin,
    }

    loader = createPluginLoader({
        getDatabase: deps.getDatabase,
        registry: deps.registry,
        launcher: deps.launcher,
        ids: deps.ids,
        logger: deps.logger,
        ui: deps.ui,
        runtime,
        makeApi: (plugin) => makeRisuaiAPIV3(plugin, apiDeps, runtime),
        removeEventListener: (listenerId) => deps.ui.removeEventListener(listenerId),
    })

    const importer = createPluginImporter({
        getDatabase: deps.getDatabase,
        setDatabaseLite: deps.setDatabaseLite,
        dialog: deps.dialog,
        getLanguage: deps.getLanguage,
        logger: deps.logger,
        hotReloading: deps.hotReloading,
        loadPlugins,
    })

    const updater = createPluginUpdater({
        http: deps.http,
        logger: deps.logger,
        importPlugin: importer.importPlugin,
    })

    return {
        ...loader,
        ...importer,
        ...updater,
        hooks: createPluginHooks(deps.registry, { getLanguage: deps.getLanguage }),
        permissions,
        installPlugin,
        runtime,
        hotReloadPluginFiles: (signal) => hotReloadPluginFiles({
            ui: deps.ui,
            dialog: deps.dialog,
            logger: deps.logger,
            importPlugin: importer.importPlugin,
        }, signal),
    }
}
