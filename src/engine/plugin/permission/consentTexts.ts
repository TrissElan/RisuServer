import type { LanguageTable } from '../../../shared/lang'
import type { PluginPermission } from './permissionCache'

// 권한을 물을 때 보여 주는 글. 원본은 묻는 순간에 읽어 그때 고른 언어를 쓴다.
// 여기서는 언어 표를 인자로 받는다(원본 `language` 전역 자리).
// 원본: reference/src/ts/plugins/apiV3/v3.svelte.ts:600-610
export const permissionConsentTexts: Record<PluginPermission, (language: LanguageTable) => string> = {
    fetchLogs: (language) => language.fetchLogConsent,
    db: (language) => language.getFullDatabaseConsent,
    dbWrite: (language) => language.dbWriteConsent,
    mainDom: (language) => language.mainDomAccessConsent,
    replacer: (language) => language.replacerPermissionConsent,
    provider: (language) => language.providerPermissionConsent,
    sendChat: (language) => language.sendChatConsent,
    inlay: (language) => language.inlayPermissionConsent,
}
