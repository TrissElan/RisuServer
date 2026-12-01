// 번역 프리셋 설정(원본 reference/src/lib/Setting/Pages/Language/TranslatorPresetSettings.svelte)의 이벤트 핸들러에 해당하는 동작.
//
// 원본 핸들러 → 동작
//   프리셋 select 의 bind:value 세터 (translatorPresetId = Number(값), 동기화. 28-31행)        → selectPreset (입력 글)
//   '+' 단추 onclick (프리셋을 더하고 그것을 고른다. 42-52행)                                  → add
//   연필 단추 onclick (이름을 묻고 바꾼다. 55-72행)                                            → rename
//   휴지통 단추 onclick (확인을 받고 지운다. 75-95행)                                          → remove
//   내려받기 단추 onclick (프리셋 파일을 내려받는다. 105-122행)                                 → exportPreset
//   가져오기 단추 onclick (프리셋 파일을 골라 더한다. 125-146행)                                → importPreset
//   NumberInput 의 bind:value 세터 (preset.maxResponse = 값, 동기화. 154-158행)                 → setMaxResponse (입력 숫자 또는 null)
//   TextAreaInput 의 bind:value 세터 (preset.prompt = 값, 동기화. 164-167행)                    → setPrompt (입력 글)
// 파일 고르기·내려받기는 브라우저의 일이라 SettingEnv(deps.getEnv)가 한다. 내려받는 파일의 압축 머리 시각은 Clock 의 현재 시각이다.
import type { Database } from '../../../../../domain/database'
import { createTranslatorPreset, normalizeTranslatorPresetState, syncCurrentTranslatorPresetToLegacyFields } from '../../../../../domain/translator'
import { decodeTranslatorPresetFile, encodeTranslatorPresetFile, getTranslatorPresetDownloadName, translatorPresetImportExtensions } from '../../../../../formats/translatorPreset/translatorPresetFile'
import type { Clock } from '../../../../../ports/clock'
import type { Logger } from '../../../../../ports/logger'
import { ActionInputError } from '../../../../session/actions'
import type { ActionRegistry } from '../../../../session/actions'
import type { Session } from '../../../../session/session'
import type { SettingEnv } from '../../../../setting/env'
import type { LanguageTable } from '../../../../../shared/lang'
import { parseNone, parseText } from '../../../core/args'

export const TRANSLATOR_PRESET_SETTINGS = 'lib/Setting/Pages/Language/TranslatorPresetSettings.svelte'

export const TRANSLATOR_PRESET_SETTINGS_ACTION = {
    selectPreset: `${TRANSLATOR_PRESET_SETTINGS}#selectPreset`,
    add: `${TRANSLATOR_PRESET_SETTINGS}#add`,
    rename: `${TRANSLATOR_PRESET_SETTINGS}#rename`,
    remove: `${TRANSLATOR_PRESET_SETTINGS}#remove`,
    exportPreset: `${TRANSLATOR_PRESET_SETTINGS}#exportPreset`,
    importPreset: `${TRANSLATOR_PRESET_SETTINGS}#importPreset`,
    setMaxResponse: `${TRANSLATOR_PRESET_SETTINGS}#setMaxResponse`,
    setPrompt: `${TRANSLATOR_PRESET_SETTINGS}#setPrompt`,
} as const

export interface TranslatorPresetActionDeps {
    logger: Logger
    getDatabase: () => Database
    getLanguage: () => LanguageTable
    clock: Clock
    getEnv: (session: Session) => Pick<SettingEnv, 'downloadFile' | 'pickFiles'>
}

const AT_LEAST_ONE = 'There must be at least one preset.'

export function registerTranslatorPresetSettingsActions(registry: ActionRegistry, deps: TranslatorPresetActionDeps): void {
    const A = TRANSLATOR_PRESET_SETTINGS_ACTION

    // 원본 17-19, 21-23행
    const normalize = (db: Database) => normalizeTranslatorPresetState(db)
    const sync = (db: Database) => syncCurrentTranslatorPresetToLegacyFields(db)

    registry.register<null, string>({
        name: A.selectPreset,
        parseArgs: parseNone,
        parseInput: parseText,
        run({ input, notifyDatabaseChanged }) {
            const db = deps.getDatabase()
            db.translatorPresetId = Number(input)
            sync(db)
            notifyDatabaseChanged()
        },
    })

    registry.register<null, null>({
        name: A.add,
        parseArgs: parseNone,
        parseInput: parseNone,
        run({ notifyDatabaseChanged }) {
            const db = deps.getDatabase()
            const newPreset = createTranslatorPreset()
            const presets = db.translatorPresets
            presets.push(newPreset)
            db.translatorPresets = presets
            db.translatorPresetId = db.translatorPresets.length - 1
            normalize(db)
            notifyDatabaseChanged()
        },
    })

    registry.register<null, null>({
        name: A.rename,
        parseArgs: parseNone,
        parseInput: parseNone,
        async run({ session, notifyDatabaseChanged }) {
            const db = deps.getDatabase()
            const presets = db.translatorPresets
            if (presets.length === 0) {
                session.dialog.alertError(AT_LEAST_ONE)
                return
            }
            const id = db.translatorPresetId
            const preset = presets[id]
            const newName = await session.dialog.alertInput(`Enter new name for ${preset.name}`, [], preset.name)
            if (!newName || newName.trim().length === 0) {
                return
            }
            preset.name = newName
            db.translatorPresets = presets
            sync(db)
            notifyDatabaseChanged()
        },
    })

    registry.register<null, null>({
        name: A.remove,
        parseArgs: parseNone,
        parseInput: parseNone,
        async run({ session, notifyDatabaseChanged }) {
            const db = deps.getDatabase()
            const presets = db.translatorPresets
            if (presets.length <= 1) {
                session.dialog.alertError(AT_LEAST_ONE)
                return
            }
            const id = db.translatorPresetId
            const preset = presets[id]
            const confirmed = await session.dialog.alertConfirm(`${deps.getLanguage().removeConfirm}${preset.name}`)
            if (!confirmed) {
                return
            }
            db.translatorPresetId = 0
            presets.splice(id, 1)
            db.translatorPresets = presets
            normalize(db)
            notifyDatabaseChanged()
        },
    })

    registry.register<null, null>({
        name: A.exportPreset,
        parseArgs: parseNone,
        parseInput: parseNone,
        touchesDatabase: false,
        async run({ session }) {
            try {
                const db = deps.getDatabase()
                const presets = db.translatorPresets
                if (presets.length === 0) {
                    session.dialog.alertError(AT_LEAST_ONE)
                    return
                }
                const preset = presets[db.translatorPresetId]
                await deps.getEnv(session).downloadFile({
                    name: getTranslatorPresetDownloadName(preset.name),
                    data: await encodeTranslatorPresetFile(preset, deps.clock.now()),
                })
                session.dialog.alertNormal(deps.getLanguage().successExport)
            } catch (error) {
                session.dialog.alertError(`${error}`)
            }
        },
    })

    registry.register<null, null>({
        name: A.importPreset,
        parseArgs: parseNone,
        parseInput: parseNone,
        async run({ session, notifyDatabaseChanged }) {
            try {
                const selectedFile = (await deps.getEnv(session).pickFiles(translatorPresetImportExtensions))[0]
                if (!selectedFile) {
                    return
                }
                const newPreset = await decodeTranslatorPresetFile(selectedFile.data)
                const db = deps.getDatabase()
                const presets = db.translatorPresets
                presets.push(newPreset)
                db.translatorPresets = presets
                db.translatorPresetId = db.translatorPresets.length - 1
                normalize(db)
                notifyDatabaseChanged()
                session.dialog.alertNormal(deps.getLanguage().successImport)
            } catch (error) {
                session.dialog.alertError(`${error}`)
            }
        },
    })

    registry.register<null, number | null>({
        name: A.setMaxResponse,
        parseArgs: parseNone,
        parseInput(raw) {
            if (raw === null) {
                return null
            }
            if (typeof raw !== 'number' || !Number.isFinite(raw)) {
                throw new ActionInputError('숫자가 아니다')
            }
            return raw
        },
        run({ input, notifyDatabaseChanged }) {
            const db = deps.getDatabase()
            const preset = db.translatorPresets?.[db.translatorPresetId]
            if (!preset) {
                return
            }
            preset.maxResponse = input as number
            sync(db)
            notifyDatabaseChanged()
        },
    })

    registry.register<null, string>({
        name: A.setPrompt,
        parseArgs: parseNone,
        parseInput: parseText,
        run({ input, notifyDatabaseChanged }) {
            const db = deps.getDatabase()
            const preset = db.translatorPresets?.[db.translatorPresetId]
            if (!preset) {
                return
            }
            preset.prompt = input
            sync(db)
            notifyDatabaseChanged()
        },
    })
}
