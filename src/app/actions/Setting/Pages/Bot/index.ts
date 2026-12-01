// 원본 reference/src/lib/Setting/Pages 의 BotSettings, OpenrouterSettings, OobaSettings, ClaudeThinkingSeparateParams, SeparateParametersSection, Model/AuxModelSelectors 동작의 등록을 한 곳에 모은다.
// 최상위 연결(src/app/compose)이 이 함수 하나를 부른다.
//
// 연결하는 쪽이 할 일
//   const bot = registerBotPageActions(registry, { logger, getDatabase, getModelInfo, remote, getFiles, image, clock })
//     remote  { openrouter(getOpenRouterModels, getOpenRouterProviders), nanoGPT(getNanoGPTModels, getNanoGPTSubscriptionModels), ollama(getOllamaModels) }  — src/engine/llm/catalog/remote 의 것
//     getFiles(session)  그 동작을 일으킨 세션을 위한 { downloadFile, pickFiles } (SettingEnv 의 같은 이름)
//     image  { encodeJpeg } (ImageProcessor)
//   세션을 만들 때 attachBotSettingsEffects(session, bot, logger) 를 부른다(설정 창에서 봇 설정 쪽이 열릴 때 open 을 부른다).
//   BotSettings 를 설정 창 밖에서 그리는 쪽(QuickSettingsGUI)은 그릴 때 BOT_SETTINGS_ACTION.open 동작을 부르거나 bot.open(session) 을 부른다.
//   모델 고르기 위젯의 동작(registerUiModelActions), Accordion, NanoGPT 위젯, 공용 위젯의 동작(registerUiGuiActions)은 따로 등록돼 있어야 한다.
import type { Database } from '../../../../../domain/database'
import type { LLMModel } from '../../../../../engine/llm/catalog/types'
import type { Clock } from '../../../../../ports/clock'
import type { Logger } from '../../../../../ports/logger'
import type { ActionRegistry } from '../../../../session/actions'
import { registerAllSeparateParametersActions } from '../../../Others/AllSeperateParametersActions'
import { registerAuxModelSelectorsActions } from './AuxModelSelectorsActions'
import { registerBotSettingsActions } from './BotSettingsActions'
import type { BotSettingsActionDeps, BotSettingsHandle } from './BotSettingsActions'
import { registerClaudeThinkingSeparateParamsActions } from './ClaudeThinkingSeparateParamsActions'
import { registerOobaSettingsActions } from './OobaSettingsActions'
import { registerOpenrouterSettingsActions } from './OpenrouterSettingsActions'
import { registerSeparateParametersSectionActions } from './SeparateParametersSectionActions'

export { attachBotSettingsEffects } from './BotSettingsActions'
export type { BotSettingsActionDeps, BotSettingsHandle, BotSettingsRemote } from './BotSettingsActions'

// 원본: reference/src/lib/Setting/Pages 의 BotSettings, OpenrouterSettings, OobaSettings, ClaudeThinkingSeparateParams, SeparateParametersSection, Model/AuxModelSelectors
// clock: AllSeperateParameters 의 내보내기 파일 이름(원본 Date.now())에 쓴다.
export function registerBotPageActions(registry: ActionRegistry, deps: BotSettingsActionDeps & { clock: Clock }): BotSettingsHandle {
    const common: { logger: Logger, getDatabase: () => Database, getModelInfo: (id?: string | null) => LLMModel } = {
        logger: deps.logger,
        getDatabase: deps.getDatabase,
        getModelInfo: deps.getModelInfo,
    }
    const handle = registerBotSettingsActions(registry, deps)
    registerOpenrouterSettingsActions(registry, common)
    registerOobaSettingsActions(registry, common)
    registerClaudeThinkingSeparateParamsActions(registry, common)
    registerSeparateParametersSectionActions(registry, common)
    registerAuxModelSelectorsActions(registry, common)
    registerAllSeparateParametersActions(registry, {
        logger: deps.logger,
        getDatabase: deps.getDatabase,
        getModelInfo: deps.getModelInfo,
        getFiles: deps.getFiles,
        clock: deps.clock,
    })
    return handle
}
