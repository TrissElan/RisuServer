// 플러그인 권한 묻기. 원본: reference/src/ts/plugins/apiV3/v3.svelte.ts:588-654 (permissionSessionCache, permissionForage, getPluginPermission)
// 와 688-694 (makeRisuaiAPIV3 안의 getPluginScriptHash, getPermission).
//
// 원본이 브라우저 localforage('plugin_permissions' 저장소)에 두던 허락 기록은 BlobStore 에 둔다.
// 값은 JSON 글자(허락은 true, 마지막 허락 시각은 숫자)로 적는다. 키는 원본의 저장 키 그대로다.
import type { BlobStore } from '../../../ports/blobStore'
import type { Clock } from '../../../ports/clock'
import type { UserDialog } from '../../../ports/userDialog'
import { hasher } from '../../../shared/crypto'
import type { LanguageTable } from '../../../shared/lang'
import { permissionConsentTexts } from './consentTexts'
import {
    createPluginScriptHashGetter,
    getPluginPermissionKey,
    PluginPermissionSessionCache,
    type PluginPermission,
} from './permissionCache'

// 허락 기록을 BlobStore 에 둘 때의 키 앞머리(원본 localforage storeName: 'plugin_permissions')
export const PLUGIN_PERMISSION_PREFIX = 'plugin_permissions/'

// 원본: v3.svelte.ts:612 의 reconfirm 인자. false 는 저장된 허락을 믿고, true 는 매번 묻고, 'periodically' 는 3일마다 다시 묻는다.
export type PluginPermissionReconfirm = boolean | 'periodically'

// 원본: v3.svelte.ts:625 의 3일(밀리초)
export const PLUGIN_PERMISSION_RECONFIRM_MS = 3 * 24 * 60 * 60 * 1000

export interface PluginPermissionDeps {
    store: BlobStore
    clock: Clock
    dialog: UserDialog
    // 묻는 순간에 읽는다(원본: "Read at prompt time so the current UI language is used", v3.svelte.ts:600)
    getLanguage(): LanguageTable
}

export interface PluginPermissionAsker {
    // 원본: v3.svelte.ts:612-654
    getPluginPermission(pluginName: string, scriptHash: string, permissionDesc: PluginPermission, reconfirm?: PluginPermissionReconfirm): Promise<boolean>
    // 원본: v3.svelte.ts:688-694 (makeRisuaiAPIV3 의 getPluginScriptHash 와 getPermission). 플러그인 하나에 묶은 getPermission 을 돌려준다.
    // 스크립트 해시는 처음 필요할 때 한 번만 구한다.
    forPlugin(plugin: { name: string, script: string }): (permissionDesc: PluginPermission, reconfirm?: PluginPermissionReconfirm) => Promise<boolean>
}

// 원본: v3.svelte.ts:588 의 permissionSessionCache 는 모듈 전역이었다. 여기서는 만든 객체 안에 둔다.
export function createPluginPermissionAsker(deps: PluginPermissionDeps): PluginPermissionAsker {
    const permissionSessionCache = new PluginPermissionSessionCache()

    // 원본 permissionForage.getItem: 없으면 null
    async function readItem(key: string): Promise<any> {
        const data = await deps.store.get(PLUGIN_PERMISSION_PREFIX + key)
        if (!data) {
            return null
        }
        try {
            return JSON.parse(new TextDecoder().decode(data))
        } catch {
            // 읽을 수 없는 기록은 없는 것과 같이 본다(다시 묻는다)
            return null
        }
    }

    // 원본 permissionForage.setItem
    async function writeItem(key: string, value: boolean | number): Promise<void> {
        await deps.store.set(PLUGIN_PERMISSION_PREFIX + key, new TextEncoder().encode(JSON.stringify(value)))
    }

    const getPluginPermission = async (pluginName: string, scriptHash: string, permissionDesc: PluginPermission, reconfirm: PluginPermissionReconfirm = false): Promise<boolean> => {
        const cachedPermission = permissionSessionCache.get(scriptHash, permissionDesc)
        if (cachedPermission !== undefined) {
            return cachedPermission;
        }

        const permissionKey = getPluginPermissionKey(scriptHash, permissionDesc)

        let requiresReconfirm = false;

        if (reconfirm === 'periodically') {
            const lastGrantTime: number = await readItem(pluginName + '_' + permissionDesc + '_lastGrantTime');
            const now = deps.clock.now();
            if (!lastGrantTime || now - lastGrantTime > PLUGIN_PERMISSION_RECONFIRM_MS) { //3 days
                requiresReconfirm = true;
            }
        }
        else if (reconfirm === true) {
            requiresReconfirm = true;
        }

        if (!requiresReconfirm && await readItem(permissionKey)) {
            permissionSessionCache.set(scriptHash, permissionDesc, true)
            return true;
        }

        if (!Object.hasOwn(permissionConsentTexts, permissionDesc)) {
            return false;
        }
        const consentText = permissionConsentTexts[permissionDesc]
        const conf = await deps.dialog.alertConfirm(consentText(deps.getLanguage()).replace("{}", pluginName))
        if (conf && permissionKey) {
            permissionSessionCache.set(scriptHash, permissionDesc, true)
            await writeItem(permissionKey, true);
            if (reconfirm === 'periodically') {
                await writeItem(pluginName + '_' + permissionDesc + '_lastGrantTime', deps.clock.now());
            }
            return true;
        }
        permissionSessionCache.set(scriptHash, permissionDesc, false)
        return false;
    }

    return {
        getPluginPermission,
        forPlugin(plugin) {
            const getPluginScriptHash = createPluginScriptHashGetter(plugin.script, hasher)
            return async (permissionDesc, reconfirm = false) => {
                return getPluginPermission(plugin.name, await getPluginScriptHash(), permissionDesc, reconfirm)
            }
        },
    }
}
