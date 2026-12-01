// 원본 reference/src/lib/UI 의 모델 고르기 화면(ModelList, ModelGrid, NanoGPTDashboard, NanoGPTProviderPicker, OpenrouterProviderList) 동작의 등록을 한 곳에 모은다.
// 최상위 연결(src/app/compose)이 이 함수 하나를 부른다.
import type { Database } from '../../../../domain/database'
import type { Logger } from '../../../../ports/logger'
import type { ActionRegistry } from '../../../session/actions'
import { registerModelGridActions } from './ModelGridActions'
import { registerModelListActions } from './ModelListActions'
import type { ModelRemoteServices } from './modelServices'
import { registerNanoGPTDashboardActions } from './NanoGPTDashboardActions'
import { registerNanoGPTProviderPickerActions } from './NanoGPTProviderPickerActions'
import { registerOpenrouterProviderListActions } from './OpenrouterProviderListActions'

export interface UiModelActionDeps {
    logger: Logger
    getDatabase: () => Database
    remote: ModelRemoteServices
}

export function registerUiModelActions(registry: ActionRegistry, deps: UiModelActionDeps): void {
    registerModelListActions(registry, { logger: deps.logger, remote: deps.remote })
    registerModelGridActions(registry, { logger: deps.logger })
    registerNanoGPTDashboardActions(registry, { getDatabase: deps.getDatabase, remote: deps.remote })
    registerNanoGPTProviderPickerActions(registry, { logger: deps.logger, remote: deps.remote })
    registerOpenrouterProviderListActions(registry, { logger: deps.logger })
}
