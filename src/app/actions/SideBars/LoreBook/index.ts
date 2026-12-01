// 원본 reference/src/lib/SideBars/LoreBook 아래 모든 동작의 등록을 한 곳에 모은다(목록, 항목, 설정). 이 폴더를 쓰는 부모(CharConfig, GlobalLoreBookSettings, ModuleMenu)가 이 함수 하나를 부른다.
//
// 연결하는 쪽이 할 일
//   registerLoreBookActions(registry, deps)   deps: LoreBookActionDeps (아래)
//   공용 위젯 동작(registerUiGuiActions)이 따로 등록돼 있어야 한다(CheckInput·NumberInput 의 bind·onChange 가 그 동작을 거친다).
import type { Database } from '../../../../domain/database'
import type { IdGenerator } from '../../../../ports/id'
import type { Logger } from '../../../../ports/logger'
import type { LanguageTable } from '../../../../shared/lang'
import type { SettingEnv } from '../../../setting/env'
import type { ActionRegistry } from '../../../session/actions'
import type { Session } from '../../../session/session'
import { registerLoreBookDataActions } from './LoreBookDataActions'
import { registerLoreBookListActions } from './LoreBookListActions'
import { registerLoreBookSettingActions } from './LoreBookSettingActions'

// 세 등록 함수가 요구하는 것의 합(같은 이름은 하나로 합쳤다).
export interface LoreBookActionDeps {
    logger: Logger
    getDatabase: () => Database
    getLanguage: () => LanguageTable
    ids: Pick<IdGenerator, 'uuid'>
    // 파일 고르기·내려받기(원본의 selectSingleFile, downloadFile). 그 동작을 일으킨 세션을 위한 것이다.
    getFiles: (session: Session) => Pick<SettingEnv, 'downloadFile' | 'pickFiles'>
}

export function registerLoreBookActions(registry: ActionRegistry, deps: LoreBookActionDeps): void {
    registerLoreBookListActions(registry, { logger: deps.logger, getDatabase: deps.getDatabase })
    registerLoreBookDataActions(registry, { logger: deps.logger, getDatabase: deps.getDatabase, getLanguage: deps.getLanguage, ids: deps.ids })
    registerLoreBookSettingActions(registry, deps)
}
