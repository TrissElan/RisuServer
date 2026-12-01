// HTTP 어댑터 교차 확인: 원본 reference/src/ts/globalApi.svelte.ts 의 globalFetch·fetchNative 를 그대로 실행해
// 이 프로젝트의 createNodeHttpClient(src/adapters/http)와 결과, 바깥 서버가 받는 요청을 비교한다.
// 두 쪽 다 같은 가짜 네트워크(parity/helpers/llmCoreNet.ts 의 installNet) 아래에서 돈다.
// 원본 쪽은 /proxy2 로 보내고, installNet 이 원본 서버(reference/server/node/server.cjs)의 프록시 함수를 잘라 와 실행한다.
// 가짜로 바꾸는 것은 바깥 세계뿐이다: 전역 fetch(바깥 서버 응답), 서버 로그인 확인(getProxyAuth), 콘솔 출력.
import { describe, expect, it, vi } from 'vitest'
import { createNodeHttpClient } from '../src/adapters/http/nodeHttpClient'
import type { FetchNativeArgs, GlobalFetchArgs } from '../src/ports/http'
import { installNet, networkErrorRes, PARITY_CLIENT_IP } from './helpers/llmCoreNet'
import type { OuterRequest, Responder } from './helpers/llmCoreNet'
import { prepareOriginalDb } from './helpers/originalDb'

const BROWSER_GET_BODY_ERROR = "TypeError: Failed to execute 'fetch' on 'Window': Request with GET/HEAD method cannot have body."

const jsonOk: Responder = () => new Response('{"ok":1}', { status: 200, headers: { 'content-type': 'application/json' } })
const textOk: Responder = () => new Response('hello', { status: 200, headers: { 'content-type': 'text/plain' } })

interface Run<T> { result: T, requests: OuterRequest[] }

async function quiet<T>(fn: () => Promise<T>): Promise<T> {
  const spies = [
    vi.spyOn(console, 'log').mockImplementation(() => undefined),
    vi.spyOn(console, 'error').mockImplementation(() => undefined),
    vi.spyOn(console, 'warn').mockImplementation(() => undefined),
    vi.spyOn(console, 'info').mockImplementation(() => undefined),
  ]
  try {
    return await fn()
  } finally {
    for (const s of spies) s.mockRestore()
  }
}

// 원본 NodeStorage.getProxyAuth(reference/src/ts/storage/nodeStorage.ts:122-129)는 서버 로그인 확인이다. 바깥 세계의 인증이라 정해 둔 값을 돌려주게 한다.
async function withOriginal<T>(usePlainFetch: boolean, responders: Responder[], fn: (api: any) => Promise<T>): Promise<Run<T>> {
  const api: any = await import('src/ts/globalApi.svelte')
  const nodeStorageMod: any = await import('src/ts/storage/nodeStorage')
  await prepareOriginalDb({ usePlainFetch })
  const proto = nodeStorageMod.NodeStorage.prototype
  const saved = proto.getProxyAuth
  proto.getProxyAuth = async () => 'parity-proxy-auth'
  const net = installNet(responders)
  try {
    const result = await quiet(() => fn(api))
    return { result, requests: net.requests }
  } finally {
    net.restore()
    proto.getProxyAuth = saved
  }
}

async function withProject<T>(usePlainFetch: boolean, responders: Responder[], fn: (client: ReturnType<typeof createNodeHttpClient>) => Promise<T>): Promise<Run<T>> {
  const net = installNet(responders)
  try {
    const client = createNodeHttpClient({
      getSettings: () => ({ usePlainFetch }),
      forwardedFor: PARITY_CLIENT_IP,
      logger: { debug() {}, info() {}, warn() {}, error() {} } as any,
    })
    const result = await quiet(() => fn(client))
    return { result, requests: net.requests }
  } finally {
    net.restore()
  }
}

// globalFetch 를 양쪽에 부른다. 원본은 인자를 제자리에서 고치므로 사례마다 새 인자를 만든다.
async function bothGlobalFetch(url: string, mk: () => GlobalFetchArgs, responders: Responder[], usePlainFetch = false) {
  const original = await withOriginal(usePlainFetch, responders, (api) => api.globalFetch(url, mk()))
  const project = await withProject(usePlainFetch, responders, (c) => c.globalFetch(url, mk()))
  expect(project.result).toEqual(original.result)
  expect(project.requests).toEqual(original.requests)
  return original
}

async function describeResponse(res: Response) {
  const text = await res.text()
  return { status: res.status, contentType: res.headers.get('content-type'), text }
}

async function settle<T>(fn: () => Promise<T>): Promise<{ value: T } | { thrown: { text: string, name: string } }> {
  try {
    return { value: await fn() }
  } catch (e) {
    return { thrown: { text: String(e), name: (e as any)?.name } }
  }
}

describe('HTTP 어댑터 교차 확인: globalFetch 프록시 길', () => {
  const url = 'https://api.example/x'
  const okBodies: [string, () => any][] = [
    ['객체 {a:1}', () => ({ a: 1 })],
    ['배열 [1,2]', () => [1, 2]],
    ['undefined(본문 없음 → {})', () => undefined],
    ['URLSearchParams(읽는 처리가 없어 {})', () => new URLSearchParams('a=1')],
  ]
  for (const [name, body] of okBodies) {
    it(`본문 ${name}`, async () => {
      const run = await bothGlobalFetch(url, () => ({ body: body(), method: 'POST' }), [jsonOk])
      expect(run.requests.length).toBe(1)
      expect(run.requests[0].headers['x-forwarded-for']).toBe(PARITY_CLIENT_IP)
      expect(run.result).toMatchObject({ ok: true, data: { ok: 1 }, status: 200 })
    })
  }

  // 객체가 아닌 JSON 은 express.json 의 strict 모드에서 400 이다. 프록시 함수는 불리지 않고 바깥 요청도 나가지 않는다.
  const badBodies: [string, () => any][] = [
    ["글 'str'", () => 'str'],
    ['숫자 5', () => 5],
    ['null', () => null],
  ]
  for (const [name, body] of badBodies) {
    it(`본문 ${name} → 400`, async () => {
      const run = await bothGlobalFetch(url, () => ({ body: body(), method: 'POST' }), [jsonOk])
      expect(run.requests).toEqual([])
      expect(run.result).toMatchObject({ ok: false, status: 400, data: 'Responded HTML. Is your URL, API key, and password correct?' })
    })
  }
})

describe('HTTP 어댑터 교차 확인: globalFetch GET 에 본문', () => {
  const url = 'https://api.example/x'
  it('프록시 길', async () => {
    const run = await bothGlobalFetch(url, () => ({ body: { a: 1 }, method: 'GET' }), [jsonOk])
    expect(run.result).toEqual({ ok: false, data: BROWSER_GET_BODY_ERROR, headers: {}, status: 400 })
    expect(run.requests).toEqual([])
  })
  it('plain 길(usePlainFetch)', async () => {
    const run = await bothGlobalFetch(url, () => ({ body: { a: 1 }, method: 'GET', plainFetchForce: true }), [jsonOk], true)
    expect(run.result).toEqual({ ok: false, data: BROWSER_GET_BODY_ERROR, headers: {}, status: 400 })
    expect(run.requests).toEqual([])
  })
})

describe('HTTP 어댑터 교차 확인: fetchNative 사설망 비스트리밍 길', () => {
  const url = 'http://192.168.0.5:8000/v1'
  const mk = (body: string): FetchNativeArgs => ({ body, method: 'POST', networkRoute: 'local_network', headers: { 'content-type': 'application/json' } })

  async function both(body: string, responders: Responder[]) {
    const original = await withOriginal(false, responders, async (api) => describeResponse(await api.fetchNative(url, mk(body))))
    const project = await withProject(false, responders, async (c) => describeResponse(await c.fetchNative(url, mk(body))))
    return { original, project }
  }

  const okBodies: [string, string][] = [
    ['{"a":1}', '{"a":1}'],
    ['앞에 공백이 있는 배열', '  [1]'],
    ['빈 본문(→ {})', ''],
  ]
  for (const [name, body] of okBodies) {
    it(`본문 ${name}`, async () => {
      const { original, project } = await both(body, [textOk])
      expect(project.result).toEqual(original.result)
      expect(project.requests).toEqual(original.requests)
      expect(original.requests.length).toBe(1)
      expect(original.requests[0].headers['x-forwarded-for']).toBe(PARITY_CLIENT_IP)
      expect(original.result).toEqual({ status: 200, contentType: 'text/plain', text: 'hello' })
    })
  }

  // 400 인 경우는 상태, content-type, 글이 '<!DOCTYPE html>' 로 시작하는지까지만 비교한다.
  // Express 기본 오류 처리기는 운영 환경이 아니면 본문에 서버의 오류 stack 을 넣어 실행 환경마다 글이 다르기 때문이다.
  const badBodies: [string, string][] = [
    ["글 '\"str\"'(객체가 아닌 JSON)", '"str"'],
    ['공백만(strict 모드의 첫 글자 검사)', '   '],
    ['깨진 JSON', 'not json'],
  ]
  for (const [name, body] of badBodies) {
    it(`본문 ${name} → 400`, async () => {
      const { original, project } = await both(body, [textOk])
      const summary = (r: { status: number, contentType: string | null, text: string }) => ({ status: r.status, contentType: r.contentType, html: r.text.startsWith('<!DOCTYPE html>') })
      expect(summary(project.result)).toEqual(summary(original.result))
      expect(summary(original.result)).toEqual({ status: 400, contentType: 'text/html; charset=utf-8', html: true })
      expect(project.requests).toEqual(original.requests)
      expect(original.requests).toEqual([])
    })
  }
})

describe('HTTP 어댑터 교차 확인: fetchNative 미리 끊긴 신호', () => {
  it('사설망 스트리밍 길: 둘 다 reject 하고 오류 글과 이름이 같다', async () => {
    const mk = (): FetchNativeArgs => {
      const controller = new AbortController()
      controller.abort()
      return { body: '{}', method: 'POST', networkRoute: 'local_network', interceptor: 'openai_streaming', signal: controller.signal }
    }
    const url = 'http://127.0.0.1:9/v1'
    // 원본은 /proxy-stream-jobs 요청이 신호의 reason 으로 reject 하고 /proxy2 로 물러났다가 또 reject 한다.
    const original = await withOriginal(false, [textOk], async (api) => settle(() => api.fetchNative(url, mk())))
    const project = await withProject(false, [textOk], async (c) => settle(() => c.fetchNative(url, mk())))
    expect('thrown' in original.result).toBe(true)
    expect(project.result).toEqual(original.result)
    expect(project.requests).toEqual(original.requests)
    expect(original.requests).toEqual([])
  })
})

// 브라우저가 만들던 오류 글(잘못된 주소, 연결 실패)은 원본이 돌던 브라우저(Chromium)의 문구로 낸다(AGENTS.md '순수 서버 기반이라서 생기는 차이').
// 이 시험에서 원본은 Node 위에서 도므로 원본의 글은 Node 의 것이다. 글 말고는 결과와 바깥 요청이 같아야 한다.
describe('HTTP 어댑터 교차 확인: 브라우저가 만들던 오류 글', () => {
  const failed = { ok: false, headers: {}, status: 400 }

  it('잘못된 주소: 원본은 Node 글, 이 프로젝트는 Chromium 글. 나머지는 같다', async () => {
    for (const usePlainFetch of [false, true]) {
      const original = await withOriginal(usePlainFetch, [jsonOk], (api) => api.globalFetch('nope', { body: { a: 1 } }))
      const project = await withProject(usePlainFetch, [jsonOk], (c) => c.globalFetch('nope', { body: { a: 1 } }))
      expect(original.result).toEqual({ ...failed, data: 'TypeError: Invalid URL' })
      expect(project.result).toEqual({ ...failed, data: "TypeError: Failed to construct 'URL': Invalid URL" })
      expect(project.requests).toEqual(original.requests)
      expect(original.requests).toEqual([])
    }
  })

  it('plain 길 연결 실패: 원본은 Node 글, 이 프로젝트는 Chromium 글', async () => {
    const url = 'https://api.example/x'
    const mk = (): GlobalFetchArgs => ({ body: { a: 1 }, plainFetchForce: true })
    const original = await withOriginal(false, [networkErrorRes()], (api) => api.globalFetch(url, mk()))
    const project = await withProject(false, [networkErrorRes()], (c) => c.globalFetch(url, mk()))
    expect(original.result).toEqual({ ...failed, data: 'TypeError: fetch failed' })
    expect(project.result).toEqual({ ...failed, data: 'TypeError: Failed to fetch' })
    expect(project.requests).toEqual(original.requests)
  })

  it('프록시 길 연결 실패: 서버(Node)가 돌려주는 글이라 원본과 같다', async () => {
    const run = await bothGlobalFetch('https://api.example/x', () => ({ body: { a: 1 } }), [networkErrorRes()])
    expect(run.result).toMatchObject({ ok: false, status: 500, data: 'Responded HTML. Is your URL, API key, and password correct?' })
    // 서버(Node)의 글은 fetchNative 사설망 길의 응답 본문에 나온다.
    const url = 'http://127.0.0.1:9/v1'
    const mk = (): FetchNativeArgs => ({ body: '{}', method: 'POST', networkRoute: 'local_network' })
    const original = await withOriginal(false, [networkErrorRes()], async (api) => describeResponse(await api.fetchNative(url, mk())))
    const project = await withProject(false, [networkErrorRes()], async (c) => describeResponse(await c.fetchNative(url, mk())))
    // 원본 쪽 가짜 서버 오류 처리기(parity/helpers/llmCoreNet.ts:266)는 본문을 'Internal Server Error' 로 가려 낸다. 그래서 본문 글은 비교하지 못하고 상태와 형식만 비교한다.
    expect(project.result.status).toBe(original.result.status)
    expect(project.result.contentType).toBe(original.result.contentType)
    expect(original.result.status).toBe(500)
    expect(project.result.text).toContain('TypeError: fetch failed')
  })

  it('fetchNative 직접 길 연결 실패: 원본은 Node 글, 이 프로젝트는 Chromium 글을 던진다', async () => {
    const url = 'https://api.example/x'
    const mk = (): FetchNativeArgs => ({ body: '{}', method: 'POST' })
    const original = await withOriginal(false, [networkErrorRes()], async (api) => settle(() => api.fetchNative(url, mk())))
    const project = await withProject(false, [networkErrorRes()], async (c) => settle(() => c.fetchNative(url, mk())))
    expect(original.result).toEqual({ thrown: { text: 'TypeError: fetch failed', name: 'TypeError' } })
    expect(project.result).toEqual({ thrown: { text: 'TypeError: Failed to fetch', name: 'TypeError' } })
    expect(project.requests).toEqual(original.requests)
  })
})
