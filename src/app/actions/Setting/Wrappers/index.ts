// 원본 reference/src/lib/Setting/Wrappers 의 Wrapper 가운데 동작이 있는 것의 등록을 한 곳에 모은다. 최상위 연결(src/app/compose)이 이 함수 하나를 부른다.
// 동작이 있는 Wrapper: Check, Text, Textarea, Number, Slider, Select, Segmented, Color, Button.
// 동작이 없는 Wrapper: Header(그리기만 한다), Custom(고른 자식 컴포넌트가 제 동작을 가진다), Accordion(Accordion 위젯의 동작을 쓴다 — registerAccordionActions).
//
// deps (SettingActionDeps, ./settingWrapperModel.ts)
//   logger, getDatabase(원본 DBState.db), getLanguage(지금 고른 언어 표), getModelInfo(ModelCatalog 의 getModelInfo), getEnv(session)(SettingEnv: src/app/setting/env.ts)
import type { ActionRegistry } from '../../../session/actions'
import { registerSettingButtonActions } from './SettingButtonActions'
import { registerSettingCheckActions } from './SettingCheckActions'
import { registerSettingColorActions } from './SettingColorActions'
import { registerSettingNumberActions } from './SettingNumberActions'
import { registerSettingSegmentedActions } from './SettingSegmentedActions'
import { registerSettingSelectActions } from './SettingSelectActions'
import { registerSettingSliderActions } from './SettingSliderActions'
import { registerSettingTextActions } from './SettingTextActions'
import { registerSettingTextareaActions } from './SettingTextareaActions'
import type { SettingActionDeps } from './settingWrapperModel'

export type { SettingActionDeps } from './settingWrapperModel'

export function registerSettingWrapperActions(registry: ActionRegistry, deps: SettingActionDeps): void {
    registerSettingCheckActions(registry, deps)
    registerSettingTextActions(registry, deps)
    registerSettingTextareaActions(registry, deps)
    registerSettingNumberActions(registry, deps)
    registerSettingSliderActions(registry, deps)
    registerSettingSelectActions(registry, deps)
    registerSettingSegmentedActions(registry, deps)
    registerSettingColorActions(registry, deps)
    registerSettingButtonActions(registry, deps)
}
