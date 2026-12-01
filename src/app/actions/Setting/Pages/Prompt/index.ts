// 설정의 프롬프트 쪽(원본 reference/src/lib/Setting/Pages/PromptSettings.svelte)의 동작 등록. 최상위 연결(src/app/compose)이 이 함수 하나를 부른다.
// deps: PromptSettingsActionDeps (./PromptSettingsActions.ts)  { logger, getDatabase }
// 항목 하나를 고치는 동작(PromptDataItem)은 src/app/actions/UI 의 registerUiMainActions 가 등록한다.
export { registerPromptSettingsActions, promptSettingsLocalState, PROMPT_SETTINGS, PROMPT_SETTINGS_ACTION } from './PromptSettingsActions'
export type { PromptSettingsActionDeps } from './PromptSettingsActions'
export { PROMPT_FIELDS, FALLBACK_KINDS, promptFieldAction, getReorderedTemplate } from './promptSettingsModel'
export type { PromptFieldKey, FallbackKind } from './promptSettingsModel'
