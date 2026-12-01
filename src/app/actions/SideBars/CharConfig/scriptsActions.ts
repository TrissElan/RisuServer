// CharConfig 의 '스크립트' 서브메뉴(원본 reference/src/lib/SideBars/CharConfig.svelte 693-735행)의 이벤트 핸들러에 해당하는 동작.
//
// 원본 핸들러 → 동작
//   backgroundHTML 글칸 bind:value (700행)                                  → setField
//   정규식 '+' 단추 onclick (705-716행: 빈 스크립트를 customscript 에 더한다)  → addRegex
//   정규식 내려받기 단추 onclick (717-719행: exportRegex(customscript))       → exportRegex
//   정규식 올리기 단추 onclick (720-722행: importRegex(customscript))         → importRegex
//   virtualscript 글칸 bind:value (733행)                                   → setField
//
// RegexList·TriggerList·OnboardingEditor 는 자기 동작을 스스로 등록한다(이 파일은 그리기만 한다).
// 원본은 DBState.db.characters[$selectedCharID] 를 직접 읽고 고쳤다. 서버판은 동작이 그 세션의 선택된 캐릭터를 DB 에서 찾아 고친다.
// 정규식 파일 만들기·읽기는 이미 옮겨진 src/engine/regex/regexFile 의 함수를 쓴다.
import type { character } from '../../../../domain/character'
import type { Database } from '../../../../domain/database'
import { buildRegexExportFile, importRegexFile, REGEX_EXPORT_FILE_NAME } from '../../../../engine/regex/regexFile'
import type { Logger } from '../../../../ports/logger'
import type { LanguageTable } from '../../../../shared/lang'
import type { SettingEnv } from '../../../setting/env'
import type { ActionRegistry } from '../../../session/actions'
import type { Session } from '../../../session/session'
import { parseNone } from '../../core/args'
import { registerCharFieldAction } from './charFieldAction'
import type { CharFieldRule } from './charFieldAction'
import { CHAR_CONFIG } from './charConfigState'

export const CHAR_CONFIG_SCRIPTS_ACTION = {
    addRegex: `${CHAR_CONFIG}#addRegex`,
    exportRegex: `${CHAR_CONFIG}#exportRegex`,
    importRegex: `${CHAR_CONFIG}#importRegex`,
    setField: `${CHAR_CONFIG}#setScriptsField`,
} as const

// 원본 700, 733행의 bind: 자리
const FIELD_RULES: readonly CharFieldRule[] = [
    { path: 'backgroundHTML', kind: 'text', allow: (c) => c.type === 'character' },
    { path: 'virtualscript', kind: 'text', allow: (c) => c.type === 'character' },
]

export interface ScriptsActionDeps {
    getDatabase: () => Database
    getLanguage: () => LanguageTable
    logger: Logger
    getFiles: (session: Session) => Pick<SettingEnv, 'downloadFile' | 'pickFiles'>
}

export function registerScriptsActions(registry: ActionRegistry, deps: ScriptsActionDeps): void {
    const A = CHAR_CONFIG_SCRIPTS_ACTION

    // 원본 705-716행
    registry.register<null, null>({
        name: A.addRegex,
        parseArgs: parseNone,
        parseInput: parseNone,
        run({ session, notifyDatabaseChanged }) {
            const char = deps.getDatabase().characters[session.stores.selectedCharID.get()]
            if (!char || char.type !== 'character') {
                return
            }
            ;(char as character).customscript.push({
                comment: '',
                in: '',
                out: '',
                type: 'editinput',
            })
            notifyDatabaseChanged('characters')
        },
    })

    // 원본 717-719행 -> reference/src/ts/process/scripts.ts:30-39 (exportRegex)
    registry.register<null, null>({
        name: A.exportRegex,
        parseArgs: parseNone,
        parseInput: parseNone,
        touchesDatabase: false,
        async run({ session }) {
            const char = deps.getDatabase().characters[session.stores.selectedCharID.get()]
            if (!char || char.type !== 'character') {
                return
            }
            await deps.getFiles(session).downloadFile({ name: REGEX_EXPORT_FILE_NAME, data: buildRegexExportFile((char as character).customscript) })
            session.dialog.alertNormal(deps.getLanguage().successExport)
        },
    })

    // 원본 720-722행 -> reference/src/ts/process/scripts.ts:41-66 (importRegex)
    registry.register<null, null>({
        name: A.importRegex,
        parseArgs: parseNone,
        parseInput: parseNone,
        async run({ session, notifyDatabaseChanged }) {
            const char = deps.getDatabase().characters[session.stores.selectedCharID.get()]
            if (!char || char.type !== 'character') {
                return
            }
            const file = (await deps.getFiles(session).pickFiles(['json']))[0]
            if (!file) {
                return
            }
            const result = importRegexFile((char as character).customscript, file.data)
            if (result.error !== undefined) {
                session.dialog.alertError(result.error)
            }
            notifyDatabaseChanged('characters')
        },
    })

    // 원본 700, 733행의 bind: 자리
    registerCharFieldAction(registry, {
        name: A.setField,
        rules: FIELD_RULES,
        getDatabase: deps.getDatabase,
        logger: deps.logger,
    })
}
