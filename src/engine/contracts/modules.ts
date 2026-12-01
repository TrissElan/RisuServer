// 켜져 있는 모듈에서 값을 읽는 함수 타입. 원본은 getModules()(지금 선택된 캐릭터·채팅의 모듈)를 읽는다.

// 원본: reference/src/ts/process/modules.ts:495-507 (모듈마다 '\n' + customModuleToggle + '\n' 을 이어 붙인다)
// 실제 구현: src/domain/moduleCollect.ts 의 collectModuleToggles(modules). modules 는 src/domain/moduleSelection.ts 의 createModuleSelector().getModules(source) 결과이고 연결하는 쪽이 묶는다.
export type GetModuleToggles = () => string

// 원본: reference/src/ts/process/modules.ts:449-461 (모듈의 assets 를 이어 붙인다)
// 실제 구현: src/domain/moduleCollect.ts 의 collectModuleAssets(modules). modules 는 위와 같다.
export type GetModuleAssets = () => [string, string, string][]
