// 원본 reference/src/lib/Setting/Pages/Language/TranslatorPresetSettings.svelte 동작의 등록. 최상위 연결(src/app/compose)이 이 함수 하나를 부른다.
//
// 연결하는 쪽이 할 일
//   registerLanguagePageActions(registry, deps)  deps: TranslatorPresetActionDeps (./TranslatorPresetSettingsActions.ts)
//     logger, getDatabase, getLanguage, clock, getEnv(session)(SettingEnv 의 downloadFile, pickFiles)
//   공용 위젯의 동작(NumberInput, TextAreaInput)은 따로 등록돼 있어야 한다.
import type { ActionRegistry } from '../../../../session/actions'
import { registerTranslatorPresetSettingsActions } from './TranslatorPresetSettingsActions'
import type { TranslatorPresetActionDeps } from './TranslatorPresetSettingsActions'

export { TRANSLATOR_PRESET_SETTINGS, TRANSLATOR_PRESET_SETTINGS_ACTION } from './TranslatorPresetSettingsActions'
export type { TranslatorPresetActionDeps } from './TranslatorPresetSettingsActions'

export function registerLanguagePageActions(registry: ActionRegistry, deps: TranslatorPresetActionDeps): void {
    registerTranslatorPresetSettingsActions(registry, deps)
}
