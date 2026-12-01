// 설정의 모듈 쪽(원본 reference/src/lib/Setting/Pages/Module/ModuleSettings, ModuleMenu, ModuleChatMenu)의 동작 등록. 최상위 연결(src/app/compose)이 이 함수 하나를 부른다.
//
// 연결하는 쪽이 할 일
//   registerModulePageActions(registry, deps)  deps: ModulePageActionDeps
//     logger, getDatabase, getLanguage, ids(IdGenerator)
//     getEnv(session)           SettingEnv 의 downloadFile, pickFiles (브라우저로 파일을 받고 내려 주는 일)
//     saveAsset                 원본 saveAsset(data, customId, fileName)
//     cardImport(session)       .charx 와 .risum 을 읽는 데 필요한 것(CardFileImportDeps: 에셋 저장, 진행 표시, 확인, 식별자, 대기). 알림창은 그 세션의 것으로 잇는다.
//     cardExport(session)       .charx 로 내보내고 .risum 에 에셋을 싸는 데 필요한 것(ModuleCharxExportDeps: 에셋 읽기, 이미지 압축, 대체 이미지, 진행 표시, 시각, 시간대)
//     importMcpModule(session)  src/engine/tools/mcp/importModule.ts 의 createImportMcpModule 이 만든 함수를 그 세션의 알림창으로 이은 것
import type { Database } from '../../../../../domain/database'
import type { IdGenerator } from '../../../../../ports/id'
import type { Logger } from '../../../../../ports/logger'
import type { LanguageTable } from '../../../../../shared/lang'
import type { ActionRegistry } from '../../../../session/actions'
import type { Session } from '../../../../session/session'
import type { SettingEnv } from '../../../../setting/env'
import { registerModuleChatMenuActions } from './ModuleChatMenuActions'
import { registerModuleMenuActions } from './ModuleMenuActions'
import { registerModuleSettingsActions } from './ModuleSettingsActions'
import { createModuleTransfer } from './moduleTransfer'
import type { ModuleTransferDeps } from './moduleTransfer'

export { MODULE_CHAT_MENU, MODULE_CHAT_MENU_ACTION, moduleChatMenuLocalState } from './ModuleChatMenuActions'
export { MODULE_MENU, MODULE_MENU_ACTION, MODULE_MENU_TABS, moduleMenuLocalState } from './ModuleMenuActions'
export type { ModuleMenuTab } from './ModuleMenuActions'
export { MODULE_SETTINGS, MODULE_SETTINGS_ACTION, moduleSettingsLocalState } from './ModuleSettingsActions'
export { createModuleTransfer } from './moduleTransfer'
export type { ModuleTransfer, ModuleTransferDeps } from './moduleTransfer'

export interface ModulePageActionDeps extends Pick<ModuleTransferDeps, 'cardImport' | 'cardExport'> {
    logger: Logger
    getDatabase: () => Database
    getLanguage: () => LanguageTable
    ids: Pick<IdGenerator, 'uuid'>
    getEnv: (session: Session) => Pick<SettingEnv, 'downloadFile' | 'pickFiles'>
    saveAsset: (data: Uint8Array, customId?: string, fileName?: string) => Promise<string>
    importMcpModule: (session: Session) => Promise<void>
}

export function registerModulePageActions(registry: ActionRegistry, deps: ModulePageActionDeps): void {
    const transfer = createModuleTransfer({
        getDatabase: deps.getDatabase,
        getLanguage: deps.getLanguage,
        getEnv: deps.getEnv,
        cardImport: deps.cardImport,
        cardExport: deps.cardExport,
    })
    registerModuleSettingsActions(registry, {
        getDatabase: deps.getDatabase,
        getLanguage: deps.getLanguage,
        ids: deps.ids,
        transfer,
        importMcpModule: deps.importMcpModule,
    })
    registerModuleMenuActions(registry, deps)
    registerModuleChatMenuActions(registry, { logger: deps.logger, getDatabase: deps.getDatabase })
}
