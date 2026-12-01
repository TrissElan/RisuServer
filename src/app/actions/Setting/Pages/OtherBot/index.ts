// 원본 reference/src/lib/Setting/Pages/OtherBotSettings.svelte 동작의 등록. 최상위 연결(src/app/compose)이 이 함수 하나를 부른다.
//
// 연결하는 쪽이 할 일
//   const other = registerOtherBotSettingsActions(registry, { logger, getDatabase, getLanguage, getFiles, assets, getHttp, getTokenCounters })
//     getFiles(session)         그 동작을 일으킨 세션을 위한 { downloadFile, pickFiles } (SettingEnv 의 같은 이름)
//     assets                    { saveAsset } (CardAssetStore)
//     getHttp(session)          그 세션의 브라우저 주소를 실은 HttpClient 의 { globalFetch }
//     getTokenCounters(session) { tokenize, tokenizeAccurate } (원본 tokenizer.ts 의 같은 이름. 그 세션이 고른 캐릭터·모델 기준)
//   세션을 만들 때 attachOtherBotSettingsEffects(session, other, logger) 를 부른다(설정 창에서 이 쪽이 열릴 때 open 을 부른다).
//   공용 위젯(registerUiGuiActions), Accordion(registerAccordionActions), Help 의 동작은 따로 등록돼 있어야 한다.
export { registerOtherBotSettingsActions, attachOtherBotSettingsEffects } from './OtherBotSettingsActions'
export type { OtherBotSettingsActionDeps, OtherBotSettingsHandle } from './OtherBotSettingsActions'
export { OTHER_BOT_SETTINGS, OTHER_BOT_SETTINGS_ACTION } from './otherBotSettingsModel'
