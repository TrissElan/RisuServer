// 원본 reference/src/lib/SideBars/Scripts 아래 동작의 등록을 한 곳에 모은다(트리거 목록, 트리거 V1 목록과 편집 줄). 이 폴더를 쓰는 부모(ModuleMenu, CharConfig)가 이 함수 하나를 부른다.
//
// 연결하는 쪽이 할 일
//   registerScriptActions(registry, deps)   deps: ScriptActionDeps (아래)
//   공용 위젯 동작(registerUiGuiActions)과 Help 의 동작(registerAccordionActions)이 따로 등록돼 있어야 한다
//   (TriggerV1Data 의 입력 칸과 도움말이 그 동작을 거친다).
import type { Database } from '../../../../domain/database'
import type { Logger } from '../../../../ports/logger'
import type { LanguageTable } from '../../../../shared/lang'
import type { SettingEnv } from '../../../setting/env'
import type { ActionRegistry } from '../../../session/actions'
import type { Session } from '../../../session/session'
import { registerRegexDataActions } from './RegexDataActions'
import { registerRegexListActions } from './RegexListActions'
import { registerTriggerListActions } from './TriggerListActions'
import { registerTriggerV1DataActions } from './TriggerV1DataActions'
import { registerTriggerV1ListActions } from './TriggerV1ListActions'
import { registerTriggerV2ListActions } from './TriggerV2ListActions'

// 등록 함수들이 요구하는 것의 합(같은 이름은 하나로 합쳤다).
export interface ScriptActionDeps {
    logger: Logger
    getDatabase: () => Database
    getLanguage: () => LanguageTable
    // 파일 고르기·내려받기(원본의 selectSingleFile, downloadFile). RegexList 의 내려받기·가져오기가 쓴다.
    getEnv: (session: Session) => Pick<SettingEnv, 'downloadFile' | 'pickFiles'>
}

export function registerScriptActions(registry: ActionRegistry, deps: ScriptActionDeps): void {
    registerTriggerListActions(registry, { logger: deps.logger, getDatabase: deps.getDatabase, getLanguage: deps.getLanguage })
    registerTriggerV1ListActions(registry, { logger: deps.logger, getDatabase: deps.getDatabase })
    registerTriggerV1DataActions(registry, { logger: deps.logger, getDatabase: deps.getDatabase, getLanguage: deps.getLanguage })
    registerTriggerV2ListActions(registry, { logger: deps.logger, getDatabase: deps.getDatabase, getLanguage: deps.getLanguage, getEnv: deps.getEnv })
    registerRegexListActions(registry, { logger: deps.logger, getDatabase: deps.getDatabase, getLanguage: deps.getLanguage, getEnv: deps.getEnv })
    registerRegexDataActions(registry, { logger: deps.logger, getDatabase: deps.getDatabase, getLanguage: deps.getLanguage })
}
