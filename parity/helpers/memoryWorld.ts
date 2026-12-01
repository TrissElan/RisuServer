// 메모리(hypaMemoryV3, 임베딩) 교차 확인용 가짜 바깥 세계.
// 원본과 이 프로젝트가 같은 규칙으로 답을 받도록 한다. 바꾸는 것은 바깥 세계뿐이다:
//   네트워크(임베딩 서버), AI 요청(requestChatData), 글자 수 세기(tokenize), 난수.
// 원본 메모리 함수는 바꾸지 않는다.
import localforage from 'localforage'
import { fakeEmbeddingServer, memoryBlobStore, steppingClock } from '../../src/engine/memory/embedding/embedding.testkit'
import type { EmbeddingEnvironment, EmbeddingSettings } from '../../src/engine/memory/embedding'
import type { OpenAIChat } from '../../src/domain/chat'
import type { GlobalFetchArgs, GlobalFetchResult, HttpClient } from '../../src/ports/http'
import type { ChatTokenizer } from '../../src/engine/contracts/tokenizer'
import type { RequestChatData } from '../../src/engine/contracts/llmRequest'

// 요약 요청에 대한 정해진 규칙의 답. 같은 입력이면 같은 글이 나온다. 두 문단이라 조각 나누기도 함께 시험된다.
export function hashText(text: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return h.toString(16).padStart(8, '0').slice(0, 6)
}
export function summaryRule(text: string): string {
  const h = hashText(text)
  return `Sum#${h} alpha.\n\nBeta#${h} beta.`
}

export interface WorldControl {
  // 요약 요청(requestChatData. 1부터)이 이 번호일 때 실패
  failSummaryAt: number[]
  // 이 번호일 때 빈 답
  emptySummaryAt: number[]
  // 이 번호일 때 <Thoughts> 가 섞인 답(requestChatData 갈래)
  thoughtsSummaryAt: number[]
  // 임베딩 요청(1부터)이 이 번호일 때 실패
  failEmbedAt: number[]
}

export type WorldEvent =
  | { kind: 'embed'; url: string; authorization?: string; body: unknown }
  | { kind: 'chat'; mode: string; arg: unknown }
  | { kind: 'tokenizeChat'; role: string; memo: string; content: string }
  | { kind: 'notice'; type: string; msg: string }
  | { kind: 'progress'; value: unknown }

// 한쪽(원본 또는 이 프로젝트)이 보는 바깥 세계. 나간 요청과 부른 순서를 events 에 쌓는다.
export class World {
  events: WorldEvent[] = []
  control: WorldControl = { failSummaryAt: [], emptySummaryAt: [], thoughtsSummaryAt: [], failEmbedAt: [] }
  summaryCalls = 0
  embedCalls = 0
  private embedServer = fakeEmbeddingServer()

  // 주소와 인증 머리, 본문을 받아 응답(상태와 데이터)을 만든다.
  route(url: string, authorization: string | undefined, body: any): { status: number; data: any } {
    this.events.push({ kind: 'embed', url, authorization, body })
    this.embedCalls += 1
    if (this.control.failEmbedAt.includes(this.embedCalls)) return { status: 500, data: { error: { message: `embed down#${this.embedCalls}` } } }
    const r = this.embedServer.respond(url, authorization, JSON.parse(JSON.stringify(body)))
    return { status: r.status, data: r.data }
  }

  // requestChatData 갈래의 응답. 원본과 이 프로젝트가 같은 함수를 쓴다.
  chat(arg: any, mode: string): any {
    this.events.push({ kind: 'chat', mode, arg: pickChatArg(arg) })
    this.summaryCalls += 1
    const n = this.summaryCalls
    if (this.control.failSummaryAt.includes(n)) return { type: 'fail', result: `boom#${n}` }
    if (this.control.emptySummaryAt.includes(n)) return { type: 'success', result: '  ' }
    const text = (arg.formated as OpenAIChat[]).map((m) => `${m.role}:${m.content}`).join('\n')
    if (this.control.thoughtsSummaryAt.includes(n)) return { type: 'success', result: `<Thoughts>think ${n}</Thoughts> ${summaryRule(text)} ` }
    return { type: 'success', result: summaryRule(text) }
  }

}

// requestChatData 의 인자 중 비교할 것. 원본이 넘기는 키 전부.
function pickChatArg(arg: any): unknown {
  return JSON.parse(JSON.stringify(arg))
}

// 원본 쪽 전역 fetch 대신 넣는 함수. 원본 globalFetch(usePlainFetch)는 fetch 를 이 모양으로 부른다.
export function originalFetch(world: World) {
  return async (url: any, init: any) => {
    const body = JSON.parse(init.body)
    const r = world.route(String(url), init.headers?.Authorization, body)
    return new Response(JSON.stringify(r.data), { status: r.status })
  }
}

// 원본 fetchWithPlainFetch(reference/src/ts/globalApi.svelte.ts:945-956)가 돌려주는 모양과 같게 만든 HttpClient.
// 머리(headers)도 같은 Response 에서 꺼내 원본과 같은 값이 되게 한다.
export function projectHttp(world: World): HttpClient {
  return {
    async globalFetch(url: string, arg: GlobalFetchArgs = {}): Promise<GlobalFetchResult> {
      const r = world.route(url, arg.headers?.Authorization, JSON.parse(JSON.stringify(arg.body)))
      const response = new Response(JSON.stringify(r.data), { status: r.status })
      const data = await response.json()
      const ok = response.ok && response.status >= 200 && response.status < 300
      return { ok, data, headers: Object.fromEntries(response.headers), status: response.status }
    },
    async fetchNative(): Promise<Response> {
      throw new Error('fetchNative 는 메모리에서 쓰지 않는다')
    },
  }
}

// 이 프로젝트 쪽 임베딩 환경
export function projectEmbeddingEnv(world: World, settings: EmbeddingSettings): EmbeddingEnvironment & { blobStore: ReturnType<typeof memoryBlobStore> } {
  return {
    http: projectHttp(world),
    blobStore: memoryBlobStore(),
    clock: steppingClock(),
    getSettings: () => settings,
  }
}

// 이 프로젝트 쪽 requestChatData
export function projectRequestChatData(world: World): RequestChatData {
  return async (arg, mode) => world.chat(JSON.parse(JSON.stringify(arg)), mode)
}

// 토큰 수 = 내용의 글자 수. 부른 순서를 events 에 남긴다. 양쪽이 같은 모양으로 쓴다.
export function recordingTokenizer(world: World): ChatTokenizer {
  return {
    async tokenizeChat(data: OpenAIChat) {
      world.events.push({ kind: 'tokenizeChat', role: data.role, memo: data.memo ?? '', content: data.content })
      return data.content.length
    },
    async tokenizeChats(data: OpenAIChat[]) {
      let n = 0
      for (const d of data) n += await this.tokenizeChat(d)
      return n
    },
    tokenizeMultiModal() {
      return 0
    },
  }
}

// 정해진 순서로 같은 값을 내는 난수(0 이상 1 미만). 양쪽이 각자 하나씩 만들어 같은 순서를 받는다.
export function makeRandomSequence(seed = 12345): () => number {
  let s = seed >>> 0
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0
    return s / 4294967296
  }
}

// 원본 쪽 저장소(localforage hypaVector)를 비운다. 이 프로젝트 쪽은 새 BlobStore 로 시작한다.
export async function clearOriginalVectorStore(): Promise<void> {
  await localforage.createInstance({ name: 'hypaVector' }).clear()
}

// 결과를 JSON 으로 바꿨다 되돌려 undefined, Set 등의 차이를 없앤다.
export function plain<T>(v: T): T {
  return JSON.parse(JSON.stringify(v, (_k, x) => (x instanceof Set ? [...x] : x)))
}

export async function settle<T>(fn: () => Promise<T>): Promise<{ ok: T } | { err: string }> {
  try {
    return { ok: await fn() }
  } catch (e) {
    return { err: (typeof e === 'string' ? 'string:' : 'error:') + (e instanceof Error ? e.message : String(e)) }
  }
}

// 이 프로젝트의 parseChatML(ChatML 나누기)에 넣는 CBS 해석기는 원본의 risuChatParser 를 쓴다.
// CBS 해석 자체의 비교는 다른 교차 확인이 하므로, 여기서는 ChatML 을 나누는 부분만 비교한다.
export async function makeProjectParseChatML(): Promise<(data: string) => OpenAIChat[] | null> {
  const origParser = await import('src/ts/parser/parser.svelte')
  const { parseChatML } = await import('../../src/engine/prompt/chatML')
  return (data) => parseChatML({ chatParser: (t: string, a?: any) => origParser.risuChatParser(t, a) } as any, data)
}

// 길이 n 인 채팅. memo 는 prefix+번호, 역할은 번갈아(user 부터), 내용은 번호와 len 글자 안팎의 글.
export function makeChatList(n: number, len = 50, prefix = 'm'): OpenAIChat[] {
  return Array.from({ length: n }, (_, i) => {
    const head = `Msg${i} `
    const body = 'abcdefghijklmnopqrstuvwxyz '.repeat(Math.ceil(len / 27)).slice(0, Math.max(0, len - head.length))
    return { role: i % 2 === 0 ? 'user' : 'assistant', content: head + body, memo: prefix + i } as OpenAIChat
  })
}

export function sumLength(chats: OpenAIChat[]): number {
  return chats.reduce((s, c) => s + c.content.length, 0)
}
