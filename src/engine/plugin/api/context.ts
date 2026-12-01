// 플러그인 하나에 묶인 API 표 재료. 원본 makeRisuaiAPIV3(iframe, plugin) 의 클로저 안에 있던 plugin, getPermission, addPluginUnloadCallback 자리이다.
import type { RisuPlugin } from '../../../domain/plugin'
import type { PluginPermission } from '../permission/permissionCache'
import type { PluginPermissionReconfirm } from '../permission/pluginPermission'
import type { PluginApiDeps } from './deps'
import { addPluginExitCallback, addPluginUnloadCallback, type PluginApiRuntime } from './runtime'

export interface PluginApiContext {
    plugin: RisuPlugin
    deps: PluginApiDeps
    runtime: PluginApiRuntime
    // 원본: v3.svelte.ts:692-694 (getPermission)
    getPermission(permissionDesc: PluginPermission, reconfirm?: PluginPermissionReconfirm): Promise<boolean>
    // 원본: addPluginUnloadCallback(plugin.name, callback)
    addUnloadCallback(callback: Function): void
    // 원본: 없음 — 플러그인 프로세스가 스스로 끝났을 때만 부른다(runtime.exitCallbacks)
    addExitCallback(callback: Function): void
}

// 원본: reference/src/ts/plugins/apiV3/v3.svelte.ts:688-694
export function createPluginApiContext(plugin: RisuPlugin, deps: PluginApiDeps, runtime: PluginApiRuntime): PluginApiContext {
    return {
        plugin,
        deps,
        runtime,
        getPermission: deps.permissions.forPlugin(plugin),
        addUnloadCallback: (callback) => addPluginUnloadCallback(runtime, plugin.name, callback),
        addExitCallback: (callback) => addPluginExitCallback(runtime, plugin.name, callback),
    }
}
