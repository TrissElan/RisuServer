// 설정의 플러그인 쪽(원본 reference/src/lib/Setting/Pages/PluginSettings.svelte)의 동작 등록. 최상위 연결(src/app/compose)이 이 함수 하나를 부른다.
//
// 연결하는 쪽이 할 일
//   const plugin = registerPluginSettingsActions(registry, deps)  deps: PluginSettingsActionDeps
//     logger, getDatabase, getLanguage
//     getEnv(session)   SettingEnv 의 pickFiles (플러그인 파일 고르기)
//     plugins           조립이 가진 플러그인 관리(createPluginWiring 의 host)에서 importPluginFile, checkPluginUpdate, updatePlugin, loadPlugins, hotReloadPluginFiles
//     hotReloadSignal   (선택) 핫 리로드 반복을 멈출 신호
//   plugin.attachEffects(session) 을 세션을 만들 때 부른다(설정 창이 열려 플러그인 쪽이 골라지면 업데이트를 확인한다).
export { PLUGIN_SETTINGS, PLUGIN_SETTINGS_ACTION, pluginSettingsLocalState, radioOptions, registerPluginSettingsActions } from './PluginSettingsActions'
export type { PluginSettingsActionDeps, PluginSettingsActions, PluginUpdateEntry } from './PluginSettingsActions'
