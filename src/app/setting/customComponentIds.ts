// 원본: reference/src/ts/setting/customComponents.ts:18-35 (customComponents 의 키)
// 설정 항목(type: 'custom')의 componentId 로 쓰이는 이름 전부. 원본은 이 이름을 svelte 컴포넌트에 묶는 표였다.
// 서버판은 이름만 여기(데이터 쪽)에 두고, 이름 → 화면 함수 표는 src/view/Setting/customComponents.ts 에 있다.
export const CUSTOM_COMPONENT_IDS = [
    'SeparateParametersSection',
    'TranslatorPresetSettings',
    'BanCharacterSetSettings',
    'CustomModelsSettings',
    'SettingsExportButtons',
    'CustomSidebarConfig',
    'ColorSchemeSelect',
    'CustomColorSchemeEditor',
    'CustomTextThemeEditor',
    'CustomBackgroundToggle',
    'NullableTextColorToggle',
    'NotificationToggle',
] as const
