// DB 쪽 API: getDatabase, setDatabase, setDatabaseLite, getArg, setArg, getArgument, setArgument, installPlugin, loadPlugins, readImage, saveAsset, checkCharOrder.
import { checkCharOrder } from '../../../domain/characterFormat'
import type { RisuPlugin } from '../../../domain/plugin'
import { safeStructuredClone } from '../../../shared/clone'
import { runWithPluginPermission } from '../permission/permissionCache'
import type { PluginApiContext } from './context'

// 원본: reference/src/ts/plugins/plugins.svelte.ts:469-494
export const allowedDbKeys = [
    'characters',
    'modules',
    'enabledModules',
    'moduleIntergration',
    'pluginV2',
    'personas',
    'plugins',
    'pluginCustomStorage',
    'temperature',
    'askRemoval',
    'maxContext',
    'maxResponse',
    'frequencyPenalty',
    'PresensePenalty',
    'theme',
    'textTheme',
    'lineHeight',
    'seperateModelsForAxModels',
    'seperateModels',
    'customCSS',
    'guiHTML',
    'colorSchemeName',
    'selectedPersona',
    'characterOrder'
]

/**
 * Plugin storage internals (index pointer, legacy per-key map) are managed by the plugin storage store.
 * Keep them when a plugin writes back a (possibly stale) pluginCustomStorage object.
 */
// 원본: reference/src/ts/plugins/plugins.svelte.ts:837-848
export function keepPluginStorageInternals(current: {[key:string]:any} | undefined, incoming: any) {
    const next = (incoming && typeof incoming === 'object') ? { ...incoming } : {}
    for (const key of ['_coldpluginIndex', '_coldplugin']) {
        if (current && Object.prototype.hasOwnProperty.call(current, key)) {
            next[key] = current[key]
        }
        else {
            delete next[key]
        }
    }
    return next
}

// 원본: reference/src/ts/plugins/apiV3/v3.svelte.ts:695-701 (withDbWrite). 쓰기 권한이 없으면 아무것도 하지 않고 undefined 를 돌려준다.
export function createWithDbWrite(ctx: PluginApiContext) {
    return <A extends any[]>(write: (...args: A) => unknown) => {
        return (...args: A) => runWithPluginPermission(
            () => ctx.getPermission('dbWrite', 'periodically'),
            async () => { await write(...args) },
            undefined
        )
    }
}

// 원본: reference/src/ts/plugins/plugins.svelte.ts:751-766 (getV2PluginAPIs 의 setDatabaseLite)
function legacySetDatabaseLite(ctx: PluginApiContext, newDb: any) {
    const db = ctx.deps.getDatabase();
    db.pluginCustomStorage ??= {}
    for (const key of Object.keys(newDb)) {
        if (key === 'pluginCustomStorage') {
            db.pluginCustomStorage = keepPluginStorageInternals(db.pluginCustomStorage, newDb[key]);
        }
        else if (allowedDbKeys.includes(key)) {
            (db as any)[key] = newDb[key];
        }
        else{
            db.pluginCustomStorage[key] = newDb[key];
        }
    }
    ctx.deps.setDBState(db);
}

// 원본: reference/src/ts/plugins/plugins.svelte.ts:767-798 (getV2PluginAPIs 의 setDatabase)
async function legacySetDatabase(ctx: PluginApiContext, newDb: any) {
    const db = ctx.deps.getDatabase();
    db.pluginCustomStorage ??= {}
    for (const key of Object.keys(newDb)) {
        if (key === 'plugins') {
            ctx.deps.logger.warn('[WARN] Plugin attempted to access plugin directly. this would be blocked in future versions. Instead, use the provided APIs to manage plugins. Attempting to handle plugin installation via plugin for new plugins in the provided database object.')
            const approvedPlugins = await ctx.deps.installPlugin(newDb.plugins)
            const mergedPlugins = [...(db.plugins ?? [])]
            for (const approved of approvedPlugins) {
                const index = mergedPlugins.findIndex((plugin) => plugin.name === approved.name)
                if (index !== -1) {
                    mergedPlugins[index] = approved
                }
                else {
                    mergedPlugins.push(approved)
                }
            }
            newDb[key] = mergedPlugins
        }

        if (key === 'pluginCustomStorage') {
            db.pluginCustomStorage = keepPluginStorageInternals(db.pluginCustomStorage, newDb[key]);
        }
        else if (allowedDbKeys.includes(key)) {
            (db as any)[key] = newDb[key];
        }
        else{
            db.pluginCustomStorage[key] = newDb[key];
        }
    }
    ctx.deps.setDatabase(db);
}

// 원본: reference/src/ts/plugins/apiV3/v3.svelte.ts:802-843, 915-930, 1333; reference/src/ts/plugins/plugins.svelte.ts:500-508, 576-584, 815-828
export function createDatabaseApi(ctx: PluginApiContext) {
    const { deps, plugin } = ctx
    const withDbWrite = createWithDbWrite(ctx)
    return {
        // 원본: reference/src/ts/plugins/apiV3/v3.svelte.ts:802-814 (개발 빌드에서만 나오는 경고는 옮기지 않았다. plugins 를 빼는 동작은 같다)
        setDatabaseLite: withDbWrite((newDb: any) => {
            if(newDb && Object.hasOwn(newDb, 'plugins')){
                const safeDb = {...newDb};
                delete safeDb.plugins;
                return legacySetDatabaseLite(ctx, safeDb);
            }

            return legacySetDatabaseLite(ctx, newDb);
        }),
        // 원본: v3.svelte.ts:815
        setDatabase: withDbWrite((newDb: any) => legacySetDatabase(ctx, newDb)),
        // 원본: v3.svelte.ts:816 (oldApis.loadPlugins = loadPlugins)
        loadPlugins: () => deps.loadPlugins(),
        // 원본: reference/src/ts/plugins/plugins.svelte.ts:815-825 (oldApis.readImage)
        readImage: (path: string) => {
            if(path.startsWith('assets/')){
                //trim assets/ prefix temporarily
                path = path.slice(7);
            }
            if(path.includes('/') || path.includes('\\')){
                throw new Error("readImage path cannot contain '/' or '\\' for security reasons, except assets/ prefix.");
            }
            //re-add assets/ prefix
            return deps.readImage('assets/' + path);
        },
        // 원본: plugins.svelte.ts:826-828 (oldApis.saveAsset)
        saveAsset: (data: Uint8Array) => {
            return deps.saveAsset(data);
        },
        // 원본: v3.svelte.ts:827-841 (getDatabase)
        getDatabase: async (includeOnly:string[]|'all' = 'all') => {
            const conf = await ctx.getPermission('db', 'periodically');
            if(!conf){
                return null;
            }
            const db = deps.getDatabase()
            let liteDB = {}
            for(const key of allowedDbKeys){
                if(includeOnly !== 'all' && !includeOnly.includes(key)){
                    continue;
                }
                (liteDB as any)[key] = safeStructuredClone((db as any)[key]);
            }
            return liteDB;
        },
        // 원본: v3.svelte.ts:843 (handlePluginInstallViaPlugin)
        installPlugin: (plugins: RisuPlugin[]) => deps.installPlugin(plugins),

        // 원본: plugins.svelte.ts:500-508 (oldApis.getArg)
        getArg: (arg: string) => {
            const db = deps.getDatabase()
            const [name, realArg] = arg.split('::')
            for (const plugin of db.plugins) {
                if (plugin.name === name) {
                    return plugin.realArg[realArg]
                }
            }
        },
        // 원본: plugins.svelte.ts:576-584 (oldApis.setArg)
        setArg: (arg: string, value: string | number) => {
            const db = deps.getDatabase();
            const [name, realArg] = arg.split("::");
            for (const plugin of db.plugins) {
                if (plugin.name === name) {
                    plugin.realArg[realArg] = value;
                }
            }
        },
        // 원본: v3.svelte.ts:915-922
        getArgument: async (key:string) => {
            const db = deps.getDatabase()
            for (const p of db.plugins) {
                if (p.name === plugin.name) {
                    return p.realArg[key];
                }
            }
        },
        // 원본: v3.svelte.ts:923-930
        setArgument: async (key:string, value:string) => {
            const db = deps.getDatabase();
            for (const p of db.plugins) {
                if (p.name === plugin.name) {
                    p.realArg[key] = value;
                }
            }
        },
        // 원본: v3.svelte.ts:1333 (checkCharOrder) + reference/src/ts/globalApi.svelte.ts:1236-
        checkCharOrder: () => checkCharOrder(deps.getDatabase()),
    }
}
