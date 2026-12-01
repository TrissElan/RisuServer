// 설정 보고용 단추들(원본 reference/src/lib/Setting/Pages/Advanced/SettingsExportButtons.svelte)의 이벤트 핸들러에 해당하는 동작.
//
// 원본 핸들러 → 동작
//   '요청 기록 보기' Button 의 onclick (alertMd(getRequestLog()). 18-23행)           → showLog
//   'Show Statistics' Button 의 onclick (statics 를 표로 alertMd. 25-37행)           → showStatistics
//   'Export Settings for Bug Report' Button 의 onclick (39-76행)                      → exportSettings
//
// exportSettings 는 원본처럼 파일을 내려받은 뒤 navigator.clipboard.writeText(json) 자리인 env.copyText(json)으로 같은 글을 클립보드에 넣는다(67-69행).
// 원본이 location.protocol 로 적는 meta.protocol 은 그 브라우저가 접속한 주소의 protocol 이다. deps.protocolOf(session)이 준다.
import type { Database } from '../../../../../domain/database'
import type { FetchLogEntry } from '../../../../../ports/http'
import type { LanguageTable } from '../../../../../shared/lang'
import { safeStructuredClone } from '../../../../../shared/clone'
import type { ActionRegistry } from '../../../../session/actions'
import type { Session } from '../../../../session/session'
import type { SettingEnv } from '../../../../setting/env'
import { parseNone } from '../../../core/args'
import { getRequestLog } from './requestLog'

export const SETTINGS_EXPORT_BUTTONS = 'lib/Setting/Pages/Advanced/SettingsExportButtons.svelte'

export const SETTINGS_EXPORT_BUTTONS_ACTION = {
    showLog: `${SETTINGS_EXPORT_BUTTONS}#showLog`,
    showStatistics: `${SETTINGS_EXPORT_BUTTONS}#showStatistics`,
    exportSettings: `${SETTINGS_EXPORT_BUTTONS}#exportSettings`,
} as const

export interface SettingsExportActionDeps {
    getDatabase: () => Database
    getLanguage: () => LanguageTable
    getEnv: (session: Session) => Pick<SettingEnv, 'downloadFile' | 'copyText'>
    // 원본의 모듈 전역 요청 기록(fetchLog). 새 것이 앞이다.
    getFetchLogs: () => readonly FetchLogEntry[]
    // 원본의 location.protocol('http:' 이나 'https:'). 이 세션의 브라우저가 접속한 주소의 것이다.
    protocolOf: (session: Session) => string
}

// 원본 SettingsExportButtons.svelte:46-52
const keyToRemove = [
    'characters', 'loreBook', 'plugins', 'account', 'personas', 'username', 'userIcon', 'userNote',
    'modules', 'enabledModules', 'botPresets', 'characterOrder', 'webUiUrl', 'characterOrder',
    'hordeConfig', 'novelai', 'koboldURL', 'ooba', 'ainconfig', 'personaPrompt', 'promptTemplate',
    'deeplOptions', 'google', 'customPromptTemplateToggle', 'globalChatVariables', 'comfyConfig',
    'comfyUiUrl', 'translatorPrompt', 'translatorPresets', 'translatorPresetId', 'customModels', 'mcpURLs', 'authRefreshes',
]

export function registerSettingsExportButtonsActions(registry: ActionRegistry, deps: SettingsExportActionDeps): void {
    const A = SETTINGS_EXPORT_BUTTONS_ACTION

    registry.register<null, null>({
        name: A.showLog,
        parseArgs: parseNone,
        parseInput: parseNone,
        touchesDatabase: false,
        run({ session }) {
            session.dialog.alertMd(getRequestLog(deps.getFetchLogs()))
        },
    })

    registry.register<null, null>({
        name: A.showStatistics,
        parseArgs: parseNone,
        parseInput: parseNone,
        touchesDatabase: false,
        run({ session }) {
            let mdTable = '| Type | Value |\n| --- | --- |\n'
            const s = deps.getDatabase().statics as Record<string, unknown>
            for (const key in s) {
                mdTable += `| ${key} | ${s[key]} |\n`
            }
            mdTable += `\n\n<small>${deps.getLanguage().staticsDisclaimer}</small>`
            session.dialog.alertMd(mdTable)
        },
    })

    registry.register<null, null>({
        name: A.exportSettings,
        parseArgs: parseNone,
        parseInput: parseNone,
        touchesDatabase: false,
        async run({ session }) {
            const db = safeStructuredClone(deps.getDatabase()) as unknown as Record<string, unknown>
            for (const key in db) {
                if (
                    keyToRemove.includes(key) ||
                    key.toLowerCase().includes('key') || key.toLowerCase().includes('proxy')
                    || key.toLowerCase().includes('hypa')
                ) {
                    delete db[key]
                }
            }
            db.meta = {
                isTauri: false,
                isNodeServer: true,
                protocol: deps.protocolOf(session),
            }
            const json = JSON.stringify(db, null, 2)
            const env = deps.getEnv(session)
            await env.downloadFile({ name: 'risuai-settings-report.json', data: new TextEncoder().encode(json) })
            await env.copyText?.(json)
            session.dialog.alertNormal(deps.getLanguage().settingsExported)
        },
    })
}
