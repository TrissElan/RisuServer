// 원본 reference/src/lib/UI/GUI 의 공용 위젯 가운데 동작이 있는 것의 등록을 한 곳에 모은다.
// 최상위 연결(src/app/compose)이 이 함수 하나를 부른다. Button, IconButton, Portal, PortalConsumer, TextInput, SelectInput 은 부모의 동작 참조를 요소에 바로 달거나 동작이 없어 등록할 것이 없다.
// TextAreaInput 의 동작은 src/app/session/textAreaInputActions.ts 에서 따로 등록한다(이 함수가 하지 않는다).
import type { Logger } from '../../../../ports/logger'
import type { ActionRegistry } from '../../../session/actions'
import { registerCheckInputActions } from './CheckInputActions'
import { registerColorInputActions } from './ColorInputActions'
import { registerLazyPortalActions } from './LazyPortalActions'
import { registerMultiLangDisplayActions } from './MultiLangDisplayActions'
import { registerMultiLangInputActions } from './MultiLangInputActions'
import { registerNumberInputActions } from './NumberInputActions'
import { registerOptionalInputActions } from './OptionalInputActions'
import { registerSegmentedControlActions } from './SegmentedControlActions'
import { registerSideBarArrowActions } from './SideBarArrowActions'
import { registerSliderInputActions } from './SliderInputActions'

export function registerUiGuiActions(registry: ActionRegistry, deps: { logger: Logger }): void {
    registerCheckInputActions(registry, deps)
    registerColorInputActions(registry, deps)
    registerLazyPortalActions(registry)
    registerMultiLangDisplayActions(registry)
    registerMultiLangInputActions(registry, deps)
    registerNumberInputActions(registry, deps)
    registerOptionalInputActions(registry, deps)
    registerSegmentedControlActions(registry, deps)
    registerSideBarArrowActions(registry)
    registerSliderInputActions(registry, deps)
}
