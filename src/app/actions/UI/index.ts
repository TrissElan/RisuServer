// 원본 reference/src/lib/UI 바로 아래 컴포넌트 가운데 동작이 있는 것(PromptDataItem, Title, MainMenu, Accordion, PopupList, PopupButton)의 등록을 한 곳에 모은다.
// 최상위 연결(src/app/compose)이 이 함수 하나를 부른다. BaseRoundedButton, NewGUI/Button, 3DLoader 는 부모의 동작 참조를 요소에 바로 달거나 동작이 없어 등록할 것이 없다.
// UI/GUI 의 공용 위젯 동작은 registerUiGuiActions(./GUI)가 따로 맡는다(이 함수가 부르지 않는다).
import type { Database } from '../../../domain/database'
import type { Logger } from '../../../ports/logger'
import type { RandomSource } from '../../../ports/random'
import type { ActionRegistry } from '../../session/actions'
import { registerAccordionActions } from './AccordionActions'
import { registerMainMenuActions } from './MainMenuActions'
import type { MainMenuDeps } from './MainMenuActions'
import { registerPopupButtonActions } from './PopupButtonActions'
import { registerPopupListActions } from './PopupListActions'
import { registerPromptDataItemActions } from './PromptDataItemActions'
import { registerTitleActions } from './TitleActions'

export interface UiMainActionDeps {
    logger: Logger
    getDatabase: () => Database
    random: RandomSource
    sleep: (ms: number) => Promise<void>
    // 떠 있는 창(PopupList)에 그릴 수 있는 이름인지. 화면 쪽 표(src/view/UI/PopupList.ts 의 hasPopupContent)를 연결하는 쪽이 넘긴다.
    // 주지 않으면 어떤 이름도 받지 않는다(PopupButtonActions 의 hasContent 와 같다).
    hasPopupContent?: (name: string) => boolean
    // 첫 화면(캐릭터 목록·가져오기)과 RisuRealm 검색·다운로드·자동 가져오기 의존성.
    mainMenu?: MainMenuDeps
}

export function registerUiMainActions(registry: ActionRegistry, deps: UiMainActionDeps): void {
    registerPromptDataItemActions(registry, { logger: deps.logger, getDatabase: deps.getDatabase })
    registerTitleActions(registry, { random: deps.random, sleep: deps.sleep })
    registerMainMenuActions(registry, deps.mainMenu)
    registerAccordionActions(registry, { logger: deps.logger })
    registerPopupListActions(registry)
    registerPopupButtonActions(registry, { hasContent: deps.hasPopupContent })
}
