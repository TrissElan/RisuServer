// 원본 reference/src/lib/Setting/Pages 의 DisplaySettings, CustomGUISettingMenu 와 Display/ 아래 컴포넌트 여섯 개 동작의 등록을 한 곳에 모은다.
// 최상위 연결(src/app/compose)이 이 함수 하나를 부른다.
//
// 연결하는 쪽이 할 일
//   registerDisplayPageActions(registry, deps)  deps: DisplayActionDeps (./displayActionDeps.ts)
//     logger, getDatabase, getLanguage, getEnv(session)(SettingEnv. 파일 고르기·내려받기, 글자 테마 적용), assets({ saveAsset }),
//     applyColorScheme(session, colorScheme)(브라우저에 --risu-theme-* CSS 변수를 쓰는 일), notificationPermission({ query, request })(브라우저의 알림 권한 확인·요청)
//   공용 위젯의 동작(registerUiGuiActions: CheckInput, SelectInput, ColorInput 등)과 Accordion, SettingRenderer 가 쓰는 설정 Wrapper 동작은 따로 등록돼 있어야 한다.
import type { ActionRegistry } from '../../../../session/actions'
import { registerColorSchemeSelectActions } from './ColorSchemeSelectActions'
import { registerCustomBackgroundToggleActions } from './CustomBackgroundToggleActions'
import { registerCustomColorSchemeEditorActions } from './CustomColorSchemeEditorActions'
import { registerCustomGUISettingMenuActions } from './CustomGUISettingMenuActions'
import { registerCustomTextThemeEditorActions } from './CustomTextThemeEditorActions'
import type { DisplayActionDeps } from './displayActionDeps'
import { registerDisplaySettingsActions } from './DisplaySettingsActions'
import { registerNotificationToggleActions } from './NotificationToggleActions'
import { registerNullableTextColorToggleActions } from './NullableTextColorToggleActions'

export type { DisplayActionDeps } from './displayActionDeps'
export { DISPLAY_SETTINGS, DISPLAY_SETTINGS_ACTION, displaySettingsLocalState } from './DisplaySettingsActions'
export { COLOR_SCHEME_SELECT_ACTION } from './ColorSchemeSelectActions'
export { CUSTOM_COLOR_SCHEME_EDITOR_ACTION, CUSTOM_COLOR_KEYS } from './CustomColorSchemeEditorActions'
export { CUSTOM_TEXT_THEME_EDITOR_ACTION, CUSTOM_TEXT_THEME_COLORS } from './CustomTextThemeEditorActions'
export { CUSTOM_BACKGROUND_TOGGLE_ACTION } from './CustomBackgroundToggleActions'
export { NOTIFICATION_TOGGLE_ACTION } from './NotificationToggleActions'
export { NULLABLE_TEXT_COLOR_TOGGLE_ACTION } from './NullableTextColorToggleActions'
export {
    CUSTOM_GUI_SETTING_MENU, CUSTOM_GUI_SETTING_MENU_ACTION, builtComponentTrees, builtContainerTrees, customGuiSettingMenuLocalState,
} from './CustomGUISettingMenuActions'
export type { CustomTree } from './CustomGUISettingMenuActions'

export function registerDisplayPageActions(registry: ActionRegistry, deps: DisplayActionDeps): void {
    registerDisplaySettingsActions(registry, deps)
    registerColorSchemeSelectActions(registry, deps)
    registerCustomColorSchemeEditorActions(registry, deps)
    registerCustomTextThemeEditorActions(registry, deps)
    registerCustomBackgroundToggleActions(registry, deps)
    registerNotificationToggleActions(registry, deps)
    registerNullableTextColorToggleActions(registry, deps)
    registerCustomGUISettingMenuActions(registry)
}
