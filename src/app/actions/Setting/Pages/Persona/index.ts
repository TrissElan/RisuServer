// 설정의 페르소나 쪽(원본 reference/src/lib/Setting/Pages/PersonaSettings.svelte)의 동작 등록. 최상위 연결(src/app/compose)이 이 함수 하나를 부른다.
// deps: PersonaSettingsActionDeps (./PersonaSettingsActions.ts)
export { registerPersonaSettingsActions, PERSONA_SETTINGS, PERSONA_SETTINGS_ACTION, PERSONA_SORT_DRAG_TYPE, personaSettingsLocalState } from './PersonaSettingsActions'
export type { PersonaSettingsActionDeps } from './PersonaSettingsActions'
export { changeUserPersona, saveUserPersona } from './personaOps'
