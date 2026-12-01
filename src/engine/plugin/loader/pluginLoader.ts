// 플러그인 불러오기·내리기·실행 중 목록.
// 원본: reference/src/ts/plugins/plugins.svelte.ts:419-430 (loadPlugins), 850-944 (loadV2Plugin),
//       reference/src/ts/plugins/apiV3/v3.svelte.ts:513-593 (unloadV3Plugin), 1513-1557 (V3PluginInstance, v3PluginInstances, loadV3Plugins, executePluginV3, getV3PluginInstance)
// 원본의 모듈 전역(v3PluginInstances)은 만드는 함수가 돌려주는 객체 안에 둔다.
// 원본의 globalThis.__debugV3Plugin (v3.svelte.ts:1559-1571)은 개발자 콘솔용이라 옮기지 않는다.
import type { RisuPlugin } from '../../../domain/plugin'
import type { IdGenerator } from '../../../ports/id'
import type { Logger } from '../../../ports/logger'
import type { PluginSandboxLauncher } from '../../../ports/pluginSandbox'
import type { PluginUi } from '../../../ports/pluginUi'
import { sleep } from '../../../shared/async'
import { safeStructuredClone } from '../../../shared/clone'
import type { PluginApiRuntime } from '../api/runtime'
import type { PluginRegistry } from '../registry/pluginRegistry'
import { SandboxHost } from '../rpc/sandboxHost'

// 원본: reference/src/ts/plugins/apiV3/v3.svelte.ts:1513-1516
export type V3PluginInstance = {
    name: string;
    host: SandboxHost;
}

export interface PluginLoaderDeps {
    // 원본: getDatabase(). plugins 만 읽는다.
    getDatabase(): { plugins: RisuPlugin[] }
    // 원본: pluginV2 (loadV2Plugin 이 비우고 loaded 를 켠다)
    registry: PluginRegistry<{ id: string }>
    // 샌드박스를 띄우는 곳(원본 iframe 을 만들던 자리)
    launcher: PluginSandboxLauncher
    ids: IdGenerator
    logger: Logger
    // 원본: 플러그인 iframe 을 지우는 일(terminate 안의 iframe.remove())
    ui: Pick<PluginUi, 'removeContainer'>
    // 원본의 전역 pluginUnloadCallbacks, pluginEventListeners
    runtime: PluginApiRuntime
    // 원본: makeRisuaiAPIV3(iframe, plugin). 플러그인 하나의 API 표를 만든다.
    makeApi(plugin: RisuPlugin): object
    // 원본의 이벤트 등록 하나를 브라우저에서 빼는 일(tracked.eventTarget.removeEventListener)
    removeEventListener(listenerId: string): Promise<void>
}

export interface PluginLoader {
    // 원본: plugins.svelte.ts:419-430
    loadPlugins(): Promise<void>
    // 원본: plugins.svelte.ts:850-944 (플러그인 API 2.0, 2.1 은 제외 기능이라 실행하지 않는다)
    loadV2Plugin(plugins: RisuPlugin[]): Promise<void>
    // 원본: v3.svelte.ts:1520-1533
    loadV3Plugins(plugins: RisuPlugin[]): Promise<void>
    // 원본: v3.svelte.ts:1535-1553
    executePluginV3(plugin: RisuPlugin): Promise<void>
    // 원본: v3.svelte.ts:557-586
    unloadV3Plugin(pluginName: string): Promise<void>
    // 원본: v3.svelte.ts:1555-1557
    getV3PluginInstance(name: string): V3PluginInstance | undefined
}

// 원본: reference/src/ts/plugins/apiV3/v3.svelte.ts:557-586, 1513-1557; reference/src/ts/plugins/plugins.svelte.ts:419-430, 850-944
export function createPluginLoader(deps: PluginLoaderDeps): PluginLoader {
    // 원본: v3.svelte.ts:1518 (v3PluginInstances)
    const v3PluginInstances: V3PluginInstance[] = [];
    const { logger, runtime } = deps

    // 원본: 없음 — AGENTS.md 플러그인 절. 내리는 절차는 원본 unloadV3Plugin(v3.svelte.ts:557-586)
    // 샌드박스가 스스로 끝난 플러그인의 등록(공급자·정규식 처리기 포함)을 걷고 내린다. 그 사이 다시 불러 새 인스턴스가 생겼으면 건드리지 않는다.
    const handleSandboxExit = async (pluginName: string, host: SandboxHost) => {
        try {
            const instance = v3PluginInstances.find(p => p.name === pluginName)
            if (!instance || instance.host !== host) return
            const exitCallbacks = runtime.exitCallbacks.get(pluginName)
            runtime.exitCallbacks.delete(pluginName)
            for (const callback of exitCallbacks ?? []) {
                try {
                    await callback()
                } catch (error) {
                    logger.error(`[RisuAI Plugin: ${pluginName}] exit callback failed:`, error)
                }
            }
            await unloadV3Plugin(pluginName)
        } catch (error) {
            logger.error(`[RisuAI Plugin: ${pluginName}] Failed to unload exited plugin:`, error)
        }
    }

    // 원본: reference/src/ts/plugins/apiV3/v3.svelte.ts:557-586
    const unloadV3Plugin = async (pluginName: string) => {
        // 평소 내릴 때는 exit 콜백을 부르지 않고 지운다(쌓이지 않게)
        runtime.exitCallbacks.delete(pluginName);
        const callbacks = runtime.unloadCallbacks.get(pluginName);
        const instance = v3PluginInstances.find(p => p.name === pluginName);
        if(instance){
            const index = v3PluginInstances.findIndex(p => p.name === pluginName);
            if(index !== -1){
                v3PluginInstances.splice(index, 1);
            }
        }
        if(callbacks){
            runtime.unloadCallbacks.delete(pluginName);
            let promises: Promise<void>[] = [];
            for(const callback of callbacks){
                const result = callback();
                if(result instanceof Promise){
                    promises.push(result);
                }
            }

            await Promise.any([
                Promise.all(promises),
                sleep(1000) //timeout after 1 second
            ])
        }
        try {
            instance?.host?.terminate();
        } catch (error) {
            logger.error(`Error terminating plugin ${pluginName}:`, error);
        }
        if(instance){
            // 원본은 terminate 안에서 iframe 을 지운다. 브라우저가 없으면 지울 것도 없으므로 오류는 무시한다.
            try {
                await deps.ui.removeContainer(pluginName);
            } catch (error) {
                logger.debug(`[RisuAI Plugin: ${pluginName}] container was not removed:`, error);
            }
        }
    }

    // 원본: reference/src/ts/plugins/apiV3/v3.svelte.ts:1535-1553
    const executePluginV3 = async (plugin: RisuPlugin) => {

        const alreadyRunning = v3PluginInstances.find(p => p.name === plugin.name);
        if(alreadyRunning){
            logger.info(`[RisuAI Plugin: ${plugin.name}] Plugin is already running. Skipping load.`);
            return;
        }

        const host = new SandboxHost(deps.makeApi(plugin), {
            launcher: deps.launcher,
            ids: deps.ids,
            logger,
            onExit: (reason) => {
                logger.error(`[RisuAI Plugin: ${plugin.name}] Sandbox exited: ${reason}`)
                void handleSandboxExit(plugin.name, host)
            },
        });
        v3PluginInstances.push({
            name: plugin.name,
            host
        });
        host.run(plugin.script);
        logger.info(`[RisuAI Plugin: ${plugin.name}] Loaded API V3 plugin.`);
    }

    // 원본: reference/src/ts/plugins/apiV3/v3.svelte.ts:1520-1533
    const loadV3Plugins = async (plugins: RisuPlugin[]) => {
        // iterate over a copy: unloadV3Plugin removes the instance from v3PluginInstances
        await Promise.all([...v3PluginInstances].map(async (instance) => {
            await unloadV3Plugin(instance.name);
        }));

        for(const entry of runtime.eventListeners){
            try {
                await deps.removeEventListener(entry.listenerId);
            } catch (error) {
                // 브라우저가 없으면 이벤트 등록도 이미 없다
                logger.debug('Failed to remove plugin event listener:', error);
            }
        }
        runtime.eventListeners.length = 0;

        const loadPromises = plugins.map(plugin => executePluginV3(plugin));
        await Promise.all(loadPromises);
    }

    // 원본: reference/src/ts/plugins/plugins.svelte.ts:850-944
    const loadV2Plugin = async (plugins: RisuPlugin[]) => {
        const pluginV2 = deps.registry.pluginV2

        if (pluginV2.loaded) {
            for (const unload of pluginV2.unload) {
                await unload()
            }

            pluginV2.providers.clear()
            pluginV2.editdisplay.clear()
            pluginV2.editoutput.clear()
            pluginV2.editprocess.clear()
            pluginV2.editinput.clear()
            pluginV2.chatOutput.clear()
        }

        pluginV2.loaded = true

        for (const plugin of plugins) {
            let version = plugin.version || 2

            if(version === '2.1'){
                // 원본은 안전 검사를 거쳐 실행한다. 플러그인 API 2.1 은 이 프로젝트에서 제외한 기능이라 실행하지 않는다.
                logger.warn(`Plugin API 2.1 is not supported. Please update plugin "${plugin.name}" to API version 3.0`)
            }
            else{
                logger.warn(`Plugin 2.0 is removed and no longer supported. Please update plugin "${plugin.name}" to API version 3.0`)
            }
        }
    }

    // 원본: reference/src/ts/plugins/plugins.svelte.ts:419-430
    const loadPlugins = async () => {
        logger.info('Loading plugins...')
        let db = deps.getDatabase()

        const enabledPlugins = safeStructuredClone(db.plugins).filter((p: RisuPlugin) => p.enabled)
        const pluginV2 = enabledPlugins.filter((a: RisuPlugin) => a.version === 2 || a.version === '2.1')
        const pluginV3 = enabledPlugins.filter((a: RisuPlugin) => a.version === '3.0')

        await loadV2Plugin(pluginV2)
        await loadV3Plugins(pluginV3)
    }

    return {
        loadPlugins,
        loadV2Plugin,
        loadV3Plugins,
        executePluginV3,
        unloadV3Plugin,
        // 원본: v3.svelte.ts:1555-1557
        getV3PluginInstance: (name: string) => v3PluginInstances.find(p => p.name === name),
    }
}
