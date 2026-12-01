// 설정의 계정·파일 쪽(원본 reference/src/lib/Setting/Pages/UserSettings.svelte)의 동작 등록. 최상위 연결(src/app/compose)이 이 함수 하나를 부른다.
// deps: UserSettingsActionDeps (./UserSettingsActions.ts)
//   logger, getLanguage, localBackupDeps(조립이 내놓은 App.localBackupDeps), openBackupSink, pickBackupSource, loadInternalBackup(session), cleanColdStorage(session)
export { registerUserSettingsActions, USER_SETTINGS, USER_SETTINGS_ACTION } from './UserSettingsActions'
export type { UserSettingsActionDeps } from './UserSettingsActions'
