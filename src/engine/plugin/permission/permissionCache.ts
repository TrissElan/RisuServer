// 원본: reference/src/ts/plugins/apiV3/pluginPermissionCache.ts (그대로)
export type PluginPermission = 'fetchLogs' | 'db' | 'dbWrite' | 'mainDom' | 'replacer' | 'provider' | 'sendChat' | 'inlay'

type PluginScriptHasher = (data: Uint8Array) => Promise<string>

// 원본: reference/src/ts/plugins/apiV3/pluginPermissionCache.ts:5-15
export async function runWithPluginPermission<T>(
    requestPermission: () => Promise<boolean>,
    onAllowed: () => Promise<T>,
    deniedResult: T,
): Promise<T> {
    if (!(await requestPermission())) {
        return deniedResult
    }

    return onAllowed()
}

// 원본: reference/src/ts/plugins/apiV3/pluginPermissionCache.ts:17-24
export function createPluginScriptHashGetter(script: string, hasher: PluginScriptHasher): () => Promise<string> {
    let scriptHash: Promise<string> | undefined

    return () => {
        scriptHash ??= hasher(new TextEncoder().encode(script))
        return scriptHash
    }
}

// 원본: reference/src/ts/plugins/apiV3/pluginPermissionCache.ts:26-28
export function getPluginPermissionKey(scriptHash: string, permission: PluginPermission): string {
    return `${scriptHash}_${permission}`
}

// 원본: reference/src/ts/plugins/apiV3/pluginPermissionCache.ts:30-40
export class PluginPermissionSessionCache {
    private decisions = new Map<string, boolean>()

    get(scriptHash: string, permission: PluginPermission): boolean | undefined {
        return this.decisions.get(getPluginPermissionKey(scriptHash, permission))
    }

    set(scriptHash: string, permission: PluginPermission, granted: boolean): void {
        this.decisions.set(getPluginPermissionKey(scriptHash, permission), granted)
    }
}
