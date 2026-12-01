// 원본: reference/src/ts/setting/customComponents.ts (customComponents)
//
// 설정 항목(type: 'custom')의 componentId → 그 화면 함수. 원본은 이름을 svelte 컴포넌트에 묶는 표였다. 이름만 데이터 쪽(src/app/setting/customComponentIds.ts)에 있다.
// 이름 열두 개가 모두 옮겨진 화면 함수에 이어져 있다(아직 옮겨지지 않은 것은 없다).
//   'SeparateParametersSection'  → reference/src/lib/Setting/Pages/SeparateParametersSection.svelte
//   'TranslatorPresetSettings'   → reference/src/lib/Setting/Pages/Language/TranslatorPresetSettings.svelte
//   'BanCharacterSetSettings'    → reference/src/lib/Setting/Pages/Advanced/BanCharacterSetSettings.svelte
//   'CustomModelsSettings'       → reference/src/lib/Setting/Pages/Advanced/CustomModelsSettings.svelte
//   'SettingsExportButtons'      → reference/src/lib/Setting/Pages/Advanced/SettingsExportButtons.svelte
//   'CustomSidebarConfig'        → reference/src/lib/Setting/Pages/Advanced/CustomSidebarConfigButton.svelte (이름이 다르다)
//   'ColorSchemeSelect'          → reference/src/lib/Setting/Pages/Display/ColorSchemeSelect.svelte
//   'CustomColorSchemeEditor'    → reference/src/lib/Setting/Pages/Display/CustomColorSchemeEditor.svelte
//   'CustomTextThemeEditor'      → reference/src/lib/Setting/Pages/Display/CustomTextThemeEditor.svelte
//   'CustomBackgroundToggle'     → reference/src/lib/Setting/Pages/Display/CustomBackgroundToggle.svelte
//   'NullableTextColorToggle'    → reference/src/lib/Setting/Pages/Display/NullableTextColorToggle.svelte
//   'NotificationToggle'         → reference/src/lib/Setting/Pages/Display/NotificationToggle.svelte
// 표가 이름을 모두 가지고 있는지는 customComponents.test.ts 가 CUSTOM_COMPONENT_IDS 와 대조한다.
// 주의: 위 컴포넌트 가운데 SettingRenderer 를 가져오는 것이 있으면 이 파일 → 그 컴포넌트 → SettingRenderer → settingRegistry → SettingCustom → 이 파일의 순환이 생긴다.
// 원본의 컴포넌트는 SettingRenderer 를 가져오지 않는다(grep). 생기면 `npm run deps` 가 잡는다.
import type { Component } from '../core'
import { BanCharacterSetSettings } from './Pages/Advanced/BanCharacterSetSettings'
import { CustomModelsSettings } from './Pages/Advanced/CustomModelsSettings'
import { CustomSidebarConfigButton } from './Pages/Advanced/CustomSidebarConfigButton'
import { SettingsExportButtons } from './Pages/Advanced/SettingsExportButtons'
import { ColorSchemeSelect } from './Pages/Display/ColorSchemeSelect'
import { CustomBackgroundToggle } from './Pages/Display/CustomBackgroundToggle'
import { CustomColorSchemeEditor } from './Pages/Display/CustomColorSchemeEditor'
import { CustomTextThemeEditor } from './Pages/Display/CustomTextThemeEditor'
import { NotificationToggle } from './Pages/Display/NotificationToggle'
import { NullableTextColorToggle } from './Pages/Display/NullableTextColorToggle'
import { TranslatorPresetSettings } from './Pages/Language/TranslatorPresetSettings'
import { SeparateParametersSection } from './Pages/SeparateParametersSection'

export const customComponents: Readonly<Record<string, Component<any>>> = {
    SeparateParametersSection,
    TranslatorPresetSettings,
    BanCharacterSetSettings,
    CustomModelsSettings,
    SettingsExportButtons,
    CustomSidebarConfig: CustomSidebarConfigButton,
    ColorSchemeSelect,
    CustomColorSchemeEditor,
    CustomTextThemeEditor,
    CustomBackgroundToggle,
    NullableTextColorToggle,
    NotificationToggle,
}
