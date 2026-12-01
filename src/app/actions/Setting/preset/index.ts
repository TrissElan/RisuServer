// 원본 reference/src/lib/Setting 바로 아래의 목록 창 셋(botpreset, lorepreset, listedPersona)의 동작 등록. 최상위 연결(src/app/compose)이 이 함수 하나를 부른다.
// deps (PresetListActionDeps)
//   logger, getDatabase, getLanguage, clock, presetTemplate(프리셋 틀. 프리셋 가져오기에 넘기는 같은 객체),
//   pickFiles(session, accept)(브라우저에서 파일 고르기), download(session, file)(브라우저로 내려받기)
import type { ActionRegistry } from '../../../session/actions'
import { registerBotpresetActions } from './BotpresetActions'
import type { BotpresetActionDeps } from './BotpresetActions'
import { registerListedPersonaActions } from './ListedPersonaActions'
import { registerLorepresetActions } from './LorepresetActions'

export type PresetListActionDeps = BotpresetActionDeps

export { BOTPRESET, BOTPRESET_ACTION, botpresetLocalState, movePreset } from './BotpresetActions'
export { LOREPRESET, LOREPRESET_ACTION, lorepresetLocalState } from './LorepresetActions'
export { LISTED_PERSONA, LISTED_PERSONA_ACTION } from './ListedPersonaActions'

export function registerPresetListActions(registry: ActionRegistry, deps: PresetListActionDeps): void {
    registerBotpresetActions(registry, deps)
    registerLorepresetActions(registry, { logger: deps.logger, getDatabase: deps.getDatabase, getLanguage: deps.getLanguage })
    registerListedPersonaActions(registry, { logger: deps.logger, getDatabase: deps.getDatabase })
}
