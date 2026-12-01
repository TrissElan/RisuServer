// AI 도구 교차 확인의 공통 부분: 사례 정의, 결과 모양, 비교.
// 원본 쪽은 toolsOriginal.ts(reference/src/ts/process/mcp/mcp.ts 를 그대로 실행), 이 프로젝트 쪽은 toolsProject.ts(src/engine/tools 의 createMcpManager).
import { expect } from 'vitest'
import { toPlain } from './compare'
import type { Responder } from './llmProvidersNet'

export type Json = any

export function resolveResponders(r: ToolsScenario['responders']): Responder[] {
  return typeof r === 'function' ? r() : [...(r ?? [])]
}

export type ToolStep =
  // 원본: reference/src/ts/process/mcp/mcp.ts:235-249 (getMCPTools)
  | { kind: 'list'; extra?: string[] }
  // 원본: reference/src/ts/process/mcp/mcp.ts:251-258 (getMCPMeta)
  | { kind: 'meta'; extra?: string[] }
  // 원본: reference/src/ts/process/mcp/mcp.ts:260-274 (callMCPTool)
  | { kind: 'call'; name: string; args: any }
  // 원본: reference/src/ts/process/mcp/mcp.ts:286-344 (importMCPModule)
  | { kind: 'import' }
  // 원본: reference/src/ts/process/mcp/mcp.ts:360-364, 366-383 (encodeToolCall, decodeToolCall)
  | { kind: 'encode'; call: any }
  | { kind: 'decode'; text: string }
  // 연결을 모두 버린다(원본은 MCPs, callOnlyMCPs 를 비우고, 이 프로젝트는 관리자를 새로 만든다. 저장소·DB 는 그대로)
  | { kind: 'reconnect' }

// AI 요청 가짜의 응답(원본 requestChatData 가 돌려주는 값 중 이 도구가 읽는 것)
export type LlmReply = { type: 'success' | 'fail'; result: string }

export interface ToolsScenario {
  // DB 덮어쓰기(characters, modules, enabledModules 등). 없으면 기본 fixtures(toolsDb)
  db?: Record<string, any>
  steps: ToolStep[]
  // 묻는 창('ask' 는 'yes'/'no', 'input' 은 입력한 글)에 줄 답을 뜨는 순서대로
  answers?: string[]
  // Math.random / RandomSource 수열
  random?: number[]
  // AI 요청 가짜(aiaccess). 부른 차례(0부터)를 받는다.
  llm?: (call: { formated: any[]; bias: any; model: string }, n: number) => LlmReply
  // 그래프 기억의 유사도 검색 가짜(원본 HypaProcesser.similaritySearch 자리)
  similar?: (query: string) => string[]
  // 참이면 양쪽 모두 진짜 HypaProcesser 를 쓰고 임베딩 요청이 바깥 요청 기록에 들어간다(similar 는 쓰이지 않는다)
  realEmbedder?: boolean
  // 바깥 서버 응답. 요청마다 하나씩 차례로 쓴다. 모자라면 두 쪽 모두 같은 오류로 끝난다.
  // 함수로 주면 두 쪽 실행마다 새로 불러 상태를 따로 갖는다(SSE 서버 가짜처럼 상태가 있는 것).
  responders?: Responder[] | (() => Responder[])
  // 플러그인이 등록하는 도구 묶음(원본 registerMCPModule, pluginmcp.ts:36-54). 도구를 부르면 reply 를 글로 돌려준다.
  plugins?: { identifier: string; name: string; version: string; description: string; tools: { name: string; description: string; inputSchema: any }[]; reply: string }[]
}

// 한 단계의 결과
export type StepResult = { ok: Json } | { thrown: string }

export interface ToolsOutcome {
  results: StepResult[]
  alerts: { type: string; msg: string; answer?: string }[]
  // 'input' 창이 받은 선택 목록(차례대로)
  inputLists: Json[]
  // 바깥 서버가 받은 요청
  requests: { url: string; method: string; headers: Record<string, string>; body: string | null }[]
  // AI 요청 가짜가 받은 호출
  llmCalls: Json[]
  // 유사도 검색 가짜가 받은 호출
  embedCalls: Json[]
  // 주소 열기(openURL) 호출
  opened: string[]
  // 끝난 뒤 DB 중 이 폴더가 읽고 고치는 것
  db: Json
  // 쓰지 않은 답 수
  leftoverAnswers: number
}

export function plain(v: any): any {
  if (v === undefined) return undefined
  return JSON.parse(JSON.stringify(toPlain(v)))
}

// 원본 getModules 는 id 목록이 같으면 앞 결과를 캐시로 돌려준다(modules.ts:402-421). 사례마다 캐시를 비우려고 쓰는 일련번호.
let serial = 0
export function nextToolsSerial(): number {
  serial += 1
  return serial
}

export function dbPick(db: any): Json {
  return plain({
    characters: db.characters,
    modules: db.modules,
    enabledModules: db.enabledModules,
    authRefreshes: db.authRefreshes,
  })
}

// 두 쪽을 실행해 같은지 비교한다. check 는 원본 결과에 대한 추가 확인(비교가 둘 다 같은 오류로 헛되이 통과하는 것을 막는다).
export async function expectToolsParity(s: ToolsScenario, check?: (o: ToolsOutcome, startDb: Json) => void): Promise<ToolsOutcome> {
  const { runOriginalTools } = await import('./toolsOriginal')
  const { runProjectTools } = await import('./toolsProject')
  const original = await runOriginalTools(s)
  const project = await runProjectTools(s, original.startDb)
  expect(project).toEqual(original.outcome)
  check?.(original.outcome, dbPick(original.startDb))
  return original.outcome
}
