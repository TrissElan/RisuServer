// 원본: reference/src/ts/platform.ts:19-20 (isTauri, isNodeServer)
// 설정 항목의 조건(예: 요청 위치 항목은 웹판에서만 보인다)이 읽는 실행 환경 값이다.
// AGENTS.md 구조 > 규칙: 실행 환경에 따라 갈리는 동작은 Node 서버판(isNodeServer 참, isTauri 거짓)을 따른다.
export const isNodeServer = true
export const isTauri = false
