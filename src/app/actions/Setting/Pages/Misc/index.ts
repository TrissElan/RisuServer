// 원본 reference/src/lib/Setting/Pages 의 HotkeySettings, GlobalLoreBookSettings, GlobalRegex 동작의 등록. 최상위 연결(src/app/compose)이 이 함수 하나를 부른다.
// FilesSettings, Communities, AccessibilitySettings, LanguageSettings, ChatFormatSettings, AdvancedSettings 는 자기 동작이 없다
// (FilesSettings 는 Google Drive 백업 단추뿐이라 제외한 기능이고, Communities 는 브라우저의 open-url 만 쓴다. ThanksPage 는 후원자 목록이라 제외한 기능이다. 나머지는 SettingRenderer 가 그린다).
//
// 연결하는 쪽이 할 일
//   registerMiscPageActions(registry, deps)  deps: MiscActionDeps
//     logger, getDatabase, getLanguage, getEnv(session)(SettingEnv 의 downloadFile, pickFiles)
import type { Database } from '../../../../../domain/database'
import type { Logger } from '../../../../../ports/logger'
import type { LanguageTable } from '../../../../../shared/lang'
import type { ActionRegistry } from '../../../../session/actions'
import type { Session } from '../../../../session/session'
import type { SettingEnv } from '../../../../setting/env'
import { registerGlobalLoreBookSettingsActions } from './GlobalLoreBookSettingsActions'
import { registerGlobalRegexActions } from './GlobalRegexActions'
import { registerHotkeySettingsActions } from './HotkeySettingsActions'

export { GLOBAL_LORE_BOOK_SETTINGS_ACTION } from './GlobalLoreBookSettingsActions'
export { GLOBAL_REGEX_ACTION } from './GlobalRegexActions'
export { HOTKEY_SETTINGS_ACTION } from './HotkeySettingsActions'

export interface MiscActionDeps {
    logger: Logger
    getDatabase: () => Database
    getLanguage: () => LanguageTable
    getEnv: (session: Session) => Pick<SettingEnv, 'downloadFile' | 'pickFiles'>
}

export function registerMiscPageActions(registry: ActionRegistry, deps: MiscActionDeps): void {
    registerHotkeySettingsActions(registry, deps)
    registerGlobalLoreBookSettingsActions(registry, deps)
    registerGlobalRegexActions(registry, deps)
}
