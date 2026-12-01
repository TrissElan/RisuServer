// 트리거 교차 확인의 공통 부분: 사례 정의, 결과 모양, 바깥 호출 기록, 비교.
// 원본 쪽은 triggerOriginal.ts, 이 프로젝트 쪽은 triggerProject.ts.
import { toPlain } from './compare'

export type Json = any

// 사례 하나. 양쪽에 같은 값을 넣는다.
export interface TriggerScenario {
  // 캐릭터 덮어쓰기(createBlankChar 위에). triggerscript 를 주면 기본 트리거 두 개를 대체한다.
  char?: Record<string, any>
  // chats[0] 덮어쓰기
  chat?: Record<string, any>
  // DB 덮어쓰기(templateDefaultVariables, personas, personaPrompt, globalChatVariables, modules 등)
  db?: Record<string, any>
  // 켜 둘 모듈(id 는 사례마다 고유 접미사가 붙는다. 원본 getModules 가 id 목록으로 캐시를 하기 때문이다)
  enabledModules?: string[]
  mode?: string
  // runTrigger 의 arg 중 chat 을 뺀 것. displayMode 가 참이어도 chat 은 DB 의 chats[0] 이다.
  arg?: Record<string, any>
  // 있으면 runTrigger 대신 processMultiCommand 를 부른다.
  command?: string
  // 사례 시작 전 트리거 id
  triggerIdBefore?: string | null
  // 입력창('input') 답, 선택창('select') 답(번호 문자열)
  inputs?: string[]
  selects?: string[]
  // Math.random / RandomSource 수열(돌려 가며 쓴다)
  random?: number[]
  // 바깥 함수 가짜
  llm?: (call: { formated: any[]; useStreaming: boolean; model: string }, n: number) => LlmFake
  imageSrc?: string | false
  similar?: (candidates: string[], query: string) => string[]
  // Lua(wasmoon)를 돌리는 사례. 실행하는 동안만 document, location, window, self 를 없앤다(아래 withoutBrowserGlobals).
  lua?: boolean
}

export type LlmFake =
  | { type: 'success' | 'fail'; result: string }
  | { type: 'streaming'; chunks: Record<string, string>[] }
  | { type: 'multiline'; result: [string, string][] }

// 한쪽 실행의 결과
export interface Outcome {
  returnKind: 'null' | 'undefined' | 'value' | 'throw'
  value: Json
  error?: string
  state: Json
  alerts: { type: string; msg: string }[]
  calls: [string, ...Json[]][]
  screen: string[]
  triggerId: string | null
  console: Json[]
  leftover: { inputs: number; selects: number }
  selectUnanswered: string[]
}

export function plainJson(v: any): any {
  if (v === undefined) return undefined
  return JSON.parse(JSON.stringify(toPlain(v)))
}

// 사례 id 접미사(모듈 id 를 사례마다 다르게)
let moduleSerial = 0
export function nextModuleSerial(): number {
  moduleSerial += 1
  return moduleSerial
}

// 정해진 수열을 돌려 쓰는 난수
export function makeSequence(values: number[] | undefined): () => number {
  let i = 0
  return () => {
    const v = values && values.length > 0 ? values[i % values.length] : 0.5
    i += 1
    return v
  }
}

export function makeStream(chunks: Record<string, string>[]): ReadableStream<Record<string, string>> {
  let i = 0
  return new ReadableStream<Record<string, string>>({
    pull(controller) {
      if (i < chunks.length) controller.enqueue(chunks[i++])
      else controller.close()
    },
  })
}

// 호출 기록은 값을 복사해 둔다(나중에 바뀌어도 기록은 그대로).
export function rec(calls: Outcome['calls'], name: string, ...args: any[]): void {
  calls.push([name, ...args.map((a) => plainJson(a) ?? null)])
}

// 캐릭터·DB 스냅샷에서 비교할 것
export function stateOf(db: any): Json {
  return plainJson({
    char0: db.characters[0],
    personas: db.personas,
    personaPrompt: db.personaPrompt,
    globalChatVariables: db.globalChatVariables,
  })
}

// 양쪽을 실행한다. 원본을 먼저 준비하고, 실행 직전 DB 를 복사해 이 프로젝트 쪽이 같은 상태로 시작한다.
export async function runBoth(s: TriggerScenario): Promise<{ orig: Outcome; proj: Outcome }> {
  const o = await import('./triggerOriginal')
  const p = await import('./triggerProject')
  const prep = await o.prepareOriginal(s)
  const tokenize = await o.originalTokenize()
  const run = async () => {
    const orig = await o.executeOriginal(s)
    const proj = await p.executeProject(s, prep.startDb, tokenize)
    return { orig, proj }
  }
  return s.lua ? withoutBrowserGlobals(run) : run()
}

// sanity 가 o.value 를 읽는 순간, 원본 쪽 returnKind 가 'value' 인지 먼저 확인한다.
// 원본이 예외로 끝났으면 value 가 undefined 라 'Cannot read properties of undefined' 만 보이므로, 원본 오류 문구가 보이게 한다.
// processMultiCommand 로 도는 사례(s.command)는 값 없이(undefined) 끝나는 것이 정상이므로 예외로 끝나지 않았는지만 본다.
function guardValue(expect: typeof import('vitest').expect, o: Outcome, isCommand: boolean): Outcome {
  return new Proxy(o, {
    get(target, key, receiver) {
      if (key === 'value') {
        if (isCommand) expect(target.returnKind, target.error).not.toBe('throw')
        else expect(target.returnKind, target.error).toBe('value')
      }
      return Reflect.get(target, key, receiver)
    },
  })
}

// 양쪽을 돌려 같은지 비교한다. sanity 는 원본 결과가 사례가 노린 일을 실제로 했는지(비교가 빈 껍데기가 아닌지) 확인한다.
// opts.unanswered: 답이 준비되지 않은 선택창이 있는 사례가 원본에서 기대하는 '답 없음' 목록(기본은 없음)
export async function expectParity(s: TriggerScenario, sanity?: (o: Outcome) => void, opts: { unanswered?: string[] } = {}): Promise<Outcome> {
  const { expect } = await import('vitest')
  const { orig, proj } = await runBoth(s)
  expect(orig.selectUnanswered, '원본 선택창 답 없음').toEqual(opts.unanswered ?? [])
  expect(proj).toEqual(orig)
  if (sanity) sanity(guardValue(expect, orig, s.command !== undefined))
  return orig
}

// wasmoon 은 happy-dom 의 document, window 가 있으면 브라우저로 보고 glue.wasm 을 unpkg 주소에서 찾고 document.baseURI 로 createRequire 를 불러 터진다(확인함).
// Lua 를 돌리는 동안만 그 전역을 없애 Node 로 보게 한다. 원본과 이 프로젝트가 같은 wasmoon 을 받고, Lua 실행은 진짜다.
export async function withoutBrowserGlobals<T>(fn: () => Promise<T>): Promise<T> {
  const names = ['document', 'location', 'window', 'self']
  const g = globalThis as any
  const saved = names.map((n) => [n, Object.getOwnPropertyDescriptor(g, n)] as const)
  for (const n of names) Object.defineProperty(g, n, { value: undefined, configurable: true, writable: true })
  try {
    return await fn()
  } finally {
    for (const [n, d] of saved) {
      if (d) Object.defineProperty(g, n, d)
      else delete g[n]
    }
  }
}
