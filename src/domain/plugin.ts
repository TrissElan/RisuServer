// 플러그인 기록의 저장 형식.

// 원본: reference/src/ts/plugins/plugins.svelte.ts:17-35
export interface ProviderPlugin {
    name: string
    displayName?: string
    script: string
    arguments: { [key: string]: 'int' | 'string' | string[] }
    realArg: { [key: string]: number | string }
    version?: 1 | 2 | '2.1' | '3.0'
    customLink: ProviderPluginCustomLink[]
    argMeta: { [key: string]: {[key:string]:string} }
    versionOfPlugin?: string
    updateURL?: string
    enabled?: boolean
    allowedIPC?: string[]
}
export interface ProviderPluginCustomLink {
    link: string
    hoverText?: string
}


// 원본: reference/src/ts/plugins/plugins.svelte.ts:36-36
export type RisuPlugin = ProviderPlugin
