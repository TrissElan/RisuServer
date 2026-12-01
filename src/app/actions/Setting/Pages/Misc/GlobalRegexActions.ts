// 전역 정규식 스크립트 설정(원본 reference/src/lib/Setting/Pages/GlobalRegex.svelte)의 이벤트 핸들러에 해당하는 동작.
//
// 원본 핸들러 → 동작
//   '+' 단추 onclick (빈 스크립트를 globalscript 에 더한다. 14-24행)  → add
//   내려받기 단추 onclick (exportRegex(). 25-29행)                     → exportRegexScripts
//   가져오기 단추 onclick (importRegex(). 30-34행)                     → importRegexScripts
// importRegexScripts 는 원본과 같이 가져온 스크립트를 전역 목록에 더하지 않는다: 원본은 importRegex() 를 인자 없이 불러 새 빈 목록에 더하고 그 결과를 버린다
// (reference/src/ts/process/scripts.ts:41-66 은 인자로 받은 목록에 더하는데 GlobalRegex.svelte:33 이 목록을 넘기지 않는다). 파일을 고르고 읽다 생긴 오류는 알린다.
// 파일 고르기·내려받기는 브라우저의 일이라 SettingEnv(deps.getEnv)가 한다.
import type { Database } from '../../../../../domain/database'
import { buildRegexExportFile, importRegexFile, REGEX_EXPORT_FILE_NAME } from '../../../../../engine/regex/regexFile'
import type { LanguageTable } from '../../../../../shared/lang'
import type { ActionRegistry } from '../../../../session/actions'
import type { Session } from '../../../../session/session'
import type { SettingEnv } from '../../../../setting/env'
import { parseNone } from '../../../core/args'

export const GLOBAL_REGEX = 'lib/Setting/Pages/GlobalRegex.svelte'

export const GLOBAL_REGEX_ACTION = {
    add: `${GLOBAL_REGEX}#add`,
    exportRegexScripts: `${GLOBAL_REGEX}#exportRegexScripts`,
    importRegexScripts: `${GLOBAL_REGEX}#importRegexScripts`,
} as const

export interface GlobalRegexActionDeps {
    getDatabase: () => Database
    getLanguage: () => LanguageTable
    getEnv: (session: Session) => Pick<SettingEnv, 'downloadFile' | 'pickFiles'>
}

export function registerGlobalRegexActions(registry: ActionRegistry, deps: GlobalRegexActionDeps): void {
    const A = GLOBAL_REGEX_ACTION

    registry.register<null, null>({
        name: A.add,
        parseArgs: parseNone,
        parseInput: parseNone,
        run({ notifyDatabaseChanged }) {
            const db = deps.getDatabase()
            const script = db.globalscript
            script.push({
                comment: '',
                in: '',
                out: '',
                type: 'editinput',
            })
            db.globalscript = script
            notifyDatabaseChanged('globalscript')
        },
    })

    // 원본: reference/src/ts/process/scripts.ts:30-39 (exportRegex)
    registry.register<null, null>({
        name: A.exportRegexScripts,
        parseArgs: parseNone,
        parseInput: parseNone,
        touchesDatabase: false,
        async run({ session }) {
            await deps.getEnv(session).downloadFile({ name: REGEX_EXPORT_FILE_NAME, data: buildRegexExportFile(deps.getDatabase().globalscript) })
            session.dialog.alertNormal(deps.getLanguage().successExport)
        },
    })

    // 원본: reference/src/ts/process/scripts.ts:41-66 (importRegex)
    registry.register<null, null>({
        name: A.importRegexScripts,
        parseArgs: parseNone,
        parseInput: parseNone,
        touchesDatabase: false,
        async run({ session }) {
            const file = (await deps.getEnv(session).pickFiles(['json']))[0]
            if (!file) {
                return
            }
            const result = importRegexFile(undefined, file.data)
            if (result.error !== undefined) {
                session.dialog.alertError(result.error)
            }
        },
    })
}
