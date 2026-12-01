// 실행 중인 플러그인들이 함께 쓰는 상태. 원본은 모듈 전역이었다. 만드는 함수가 돌려주는 객체 안에 둔다.
// 원본: reference/src/ts/plugins/apiV3/v3.svelte.ts:63-69 (TrackedEventListener, pluginEventListeners), 524-531 (pluginUnloadCallbacks, addPluginUnloadCallback)

// 원본: v3.svelte.ts:63-68 (TrackedEventListener). 서버에서는 브라우저가 가진 등록을 가리키는 id 만 들고 있다.
export interface TrackedEventListener {
    listenerId: string
}

export interface PluginApiRuntime {
    // 원본: pluginUnloadCallbacks (플러그인 이름 -> 내려갈 때 부를 함수들)
    unloadCallbacks: Map<string, Function[]>
    // 플러그인 프로세스가 스스로 끝났을 때만 부르는 함수들(공급자·정규식 처리기 걷기). 평소 내릴 때는 부르지 않고 지운다.
    exitCallbacks: Map<string, Function[]>
    // 원본: pluginEventListeners (플러그인들이 붙인 이벤트 등록 전부)
    eventListeners: TrackedEventListener[]
}

// 원본: v3.svelte.ts:69, 524
export function createPluginApiRuntime(): PluginApiRuntime {
    return {
        unloadCallbacks: new Map(),
        exitCallbacks: new Map(),
        eventListeners: [],
    }
}

// 원본: 없음 — AGENTS.md 플러그인 절(플러그인 프로세스가 스스로 끝나면 공급자까지 걷는다). 원본 unloadV3Plugin 은 공급자를 걷지 않는다(v3.svelte.ts:557-586, 732-767)
export function addPluginExitCallback(runtime: PluginApiRuntime, pluginName: string, callback: Function): void {
    if (!runtime.exitCallbacks.has(pluginName)) {
        runtime.exitCallbacks.set(pluginName, [])
    }
    runtime.exitCallbacks.get(pluginName)?.push(callback)
}

// 원본: reference/src/ts/plugins/apiV3/v3.svelte.ts:526-531
export function addPluginUnloadCallback(runtime: PluginApiRuntime, pluginName: string, callback: Function): void {
    if (!runtime.unloadCallbacks.has(pluginName)) {
        runtime.unloadCallbacks.set(pluginName, [])
    }
    runtime.unloadCallbacks.get(pluginName)?.push(callback)
}
