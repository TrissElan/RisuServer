// 원본 reference/src/lib/Setting/Pages/Advanced/ 아래 컴포넌트 네 개 동작의 등록을 한 곳에 모은다. 최상위 연결(src/app/compose)이 이 함수 하나를 부른다.
//
// 연결하는 쪽이 할 일
//   registerAdvancedPageActions(registry, deps)  deps: AdvancedActionDeps
//     getDatabase, getLanguage, ids(IdGenerator. 새 사용자 지정 모델의 id), getEnv(session)(SettingEnv 의 downloadFile),
//     getFetchLogs()(요청 기록. createFetchLogStore 의 getFetchLogs), protocolOf(session)(그 세션의 브라우저가 접속한 주소의 protocol. 'http:' 나 'https:')
//   공용 위젯의 동작(Button, TextInput, TextAreaInput, SelectInput)과 Accordion 동작은 따로 등록돼 있어야 한다.
import type { Database } from '../../../../../domain/database'
import type { FetchLogEntry } from '../../../../../ports/http'
import type { IdGenerator } from '../../../../../ports/id'
import type { LanguageTable } from '../../../../../shared/lang'
import type { ActionRegistry } from '../../../../session/actions'
import type { Session } from '../../../../session/session'
import type { SettingEnv } from '../../../../setting/env'
import { registerBanCharacterSetSettingsActions } from './BanCharacterSetSettingsActions'
import { registerCustomModelsSettingsActions } from './CustomModelsSettingsActions'
import { registerCustomSidebarConfigButtonActions } from './CustomSidebarConfigButtonActions'
import { registerSettingsExportButtonsActions } from './SettingsExportButtonsActions'

export { BAN_CHARACTER_SET_SETTINGS_ACTION, characterSets, characterSetsPreview } from './BanCharacterSetSettingsActions'
export {
    CUSTOM_MODELS_SETTINGS_ACTION, CUSTOM_MODEL_FLAG_BUTTONS, CUSTOM_MODEL_FORMAT_OPTIONS, CUSTOM_MODEL_TOKENIZER_OPTIONS, customModelsLocalState,
} from './CustomModelsSettingsActions'
export { CUSTOM_SIDEBAR_CONFIG_BUTTON_ACTION } from './CustomSidebarConfigButtonActions'
export { SETTINGS_EXPORT_BUTTONS_ACTION } from './SettingsExportButtonsActions'
export { getRequestLog } from './requestLog'

export interface AdvancedActionDeps {
    getDatabase: () => Database
    getLanguage: () => LanguageTable
    ids: IdGenerator
    getEnv: (session: Session) => Pick<SettingEnv, 'downloadFile' | 'copyText'>
    getFetchLogs: () => readonly FetchLogEntry[]
    protocolOf: (session: Session) => string
}

export function registerAdvancedPageActions(registry: ActionRegistry, deps: AdvancedActionDeps): void {
    registerBanCharacterSetSettingsActions(registry, deps)
    registerCustomModelsSettingsActions(registry, deps)
    registerCustomSidebarConfigButtonActions(registry)
    registerSettingsExportButtonsActions(registry, deps)
}
