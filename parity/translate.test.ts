// 번역 교차 확인: 원본(reference/src/ts/translator/translator.ts)을 실제로 실행해 이 프로젝트(src/engine/translate)와 비교한다.
// 같은 설정·같은 호출 순서에 대해 (1) 바깥 서버가 받는 요청(주소, 메서드, 머리, 본문)과 횟수·순서, (2) 돌려준 값 또는 던진 오류, (3) 뜬 알림과 순서,
// (4) AI 번역 요청의 인자, (5) 후처리·마크다운 적용 호출, (6) LLM 번역 캐시의 내용, (7) 번역 끝 소리 횟수, (8) 기다린 길이가 같은지 본다.
// 가짜로 바꾸는 것은 바깥 세계뿐이다: 네트워크(helpers/mediaOutside.ts), 서버 인증, 시계·기다림(helpers/mediaTime.ts), 알림, 소리(Audio).
// 다른 영역의 함수(AI 요청 requestChatData, 정규식 후처리 processScriptFull, 마크다운 적용 applyMarkdownToNode)는 양쪽에 같은 가짜(받은 인자를 기록하고 정해 둔 값을 돌려줌)를 둔다.
// HTML 읽기·내보내기는 양쪽 모두 시험 환경의 happy-dom DOMParser, XMLSerializer 를 쓴다(브라우저가 아니라서 둘 중 무엇이 정확한지는 비교하지 않는다).
// Bergamot(브라우저 안 모델 실행)는 AGENTS.md 가 제외한 기능이라 비교하지 않는다(서버판은 지원하지 않는다는 오류를 낸다).
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createOutside, installProxyAuthFake, type OutsideRequest, type OutsideResponse, type Responder } from './helpers/mediaOutside'
import { installVirtualTime } from './helpers/mediaTime'
import { makeProjectHttp, makeProjectNotices, originalNotices, settle } from './helpers/mediaCommon'
import { makeMemoryBlobStore, makeProjectTranslator } from './helpers/mediaTranslate'
import { prepareOriginalDb } from './helpers/originalDb'
import { alertHistory, installAlertFake } from './helpers/ui'

const origTr = await import('src/ts/translator/translator')
const origRequest = await import('src/ts/process/request/request')
const origScripts = await import('src/ts/process/scripts')
const origParser = await import('src/ts/parser/parser.svelte')
const origStores = await import('src/ts/stores.svelte')
const origIndex = await import('src/ts/process/index.svelte')
const origDbModule = await import('src/ts/storage/database.svelte')

const time = installVirtualTime()
const outside = createOutside(() => ({ status: 500, text: 'no responder' }))
const savedFetch = globalThis.fetch
let restoreAuth = () => {}
let sounds = 0
const g = globalThis as any
const savedAudio = g.Audio

beforeAll(async () => {
  await installAlertFake()
  restoreAuth = await installProxyAuthFake()
  g.Audio = class {
    constructor(_src?: string) {}
    play() {
      sounds += 1
      return Promise.resolve()
    }
  }
})
afterAll(() => {
  restoreAuth()
  time.restore()
  g.Audio = savedAudio
})
beforeEach(() => {
  vi.stubGlobal('fetch', outside.fetch)
})
afterEach(() => {
  vi.stubGlobal('fetch', savedFetch)
})

// ---- 응답 ----
function route(table: [RegExp | string | ((r: OutsideRequest) => boolean), OutsideResponse | OutsideResponse[] | ((r: OutsideRequest) => OutsideResponse)][]): Responder & { reset(): void } {
  const counters = new Map<number, number>()
  const responder = (req: OutsideRequest) => {
    for (let i = 0; i < table.length; i++) {
      const [m, res] = table[i]
      const hit = typeof m === 'string' ? req.url.startsWith(m) : m instanceof RegExp ? m.test(req.url) : m(req)
      if (!hit) continue
      if (typeof res === 'function') return res(req)
      if (Array.isArray(res)) {
        const n = counters.get(i) ?? 0
        counters.set(i, n + 1)
        return res[Math.min(n, res.length - 1)]
      }
      return res
    }
    return { status: 404, text: 'no route ' + req.url }
  }
  return Object.assign(responder, { reset: () => counters.clear() })
}
const j = (json: unknown, status = 200): OutsideResponse => ({ status, json })
const qOf = (r: OutsideRequest) => decodeURIComponent(new URL(r.url).searchParams.get('q') ?? '')
// 구글 API: 받은 글 q 를 T(q) 로 돌려준다
const google = (fn: (q: string) => string = (q) => `T(${q})`): [string, (r: OutsideRequest) => OutsideResponse] => ['https://translate.googleapis.com/translate_a/single', (r) => j([[[fn(qOf(r)), qOf(r)]], null, 'en'])]
const deeplX = (fn: (t: string) => string = (t) => `X(${t})`): [string, (r: OutsideRequest) => OutsideResponse] => ['http://localhost:1188/translate', (r) => j({ code: 200, data: fn((r.body as any).text) })]

// ---- 장면 ----
type Fn = 'translate' | 'runTranslator' | 'translateVox' | 'translateHTML' | 'isExpTranslator' | 'getLLMCache' | 'searchLLMCache' | 'setLLMCache' | 'exportLLMCacheAsJSON' | 'importLLMCacheFromJSON' | 'clearLLMCache'
interface Step {
  fn: Fn
  args?: any[]
}
interface Scenario {
  db: Record<string, any>
  characters?: Record<string, any>[]
  doingChat?: boolean
  steps: Step[]
  responder: Responder
  // AI 요청에 줄 결과. 함수이면 (인자, 부른 차례)
  chat?: ((arg: any, i: number) => { type: string; result: string }) | { type: string; result: string }
}

interface Outcome {
  results: unknown[]
  requests: OutsideRequest[]
  notices: { type: string; msg: string }[]
  chatCalls: unknown[]
  scriptCalls: unknown[]
  markdownCalls: unknown[]
  sounds: number
  sleeps: number[]
  cache: Record<string, string>
}

const clean = (v: unknown) => JSON.parse(JSON.stringify(v ?? null))
const chatArg = (a: any, mode: any) => clean({ formated: a.formated, bias: a.bias, useStreaming: a.useStreaming, noMultiGen: a.noMultiGen, maxTokens: a.maxTokens, mode, hasChar: !!a.currentChar })
const scriptArg = (char: any, data: string, mode: string, chatID?: number) => ({ chaId: char?.chaId, type: char?.type, data, mode, chatID })
// 원본이 마크다운을 적용하는 노드. 부른 때의 모양을 남긴다.
const nodeView = (n: any) => ({ name: n.nodeName, text: n.textContent })
const scriptResult = (data: string) => (data.includes('SCRIPT') ? `<b>${data}</b>` : data)

function chatResult(s: Scenario, arg: any, i: number) {
  const c = s.chat ?? { type: 'success', result: 'L-default' }
  return typeof c === 'function' ? c(arg, i) : c
}

async function runOriginal(s: Scenario): Promise<Outcome> {
  await prepareOriginalDb(structuredClone({ characters: structuredClone(s.characters ?? []), ...s.db }))
  origStores.selectedCharID.set(0)
  origIndex.doingChat.set(!!s.doingChat)
  await origTr.clearLLMCache()
  outside.reset()
  ;(s.responder as any).reset?.()
  outside.setResponder(s.responder)
  outside.setSide('original')
  time.reset()
  sounds = 0
  const mark = alertHistory.length
  const chatCalls: unknown[] = []
  const scriptCalls: unknown[] = []
  const markdownCalls: unknown[] = []
  const spies = [
    vi.spyOn(origRequest, 'requestChatData').mockImplementation((async (a: any, mode: any) => {
      chatCalls.push(chatArg(a, mode))
      return chatResult(s, a, chatCalls.length - 1)
    }) as any),
    vi.spyOn(origScripts, 'processScriptFull').mockImplementation((async (char: any, data: string, mode: string, chatID?: number) => {
      scriptCalls.push(scriptArg(char, data, mode, chatID))
      return { data: scriptResult(data) }
    }) as any),
    vi.spyOn(origParser, 'applyMarkdownToNode').mockImplementation(((n: any) => {
      markdownCalls.push(nodeView(n))
    }) as any),
  ]
  try {
    const results: unknown[] = []
    for (const st of s.steps) {
      results.push(await settle(async () => (origTr as any)[st.fn](...(st.args ?? []))))
    }
    return { results: clean(results), requests: [...outside.requests], notices: originalNotices(mark), chatCalls, scriptCalls, markdownCalls, sounds, sleeps: [...time.sleeps], cache: clean(await origTr.exportLLMCacheAsJSON()) }
  } finally {
    spies.forEach((sp) => sp.mockRestore())
  }
}

async function runProject(s: Scenario, db: any): Promise<Outcome> {
  outside.reset()
  ;(s.responder as any).reset?.()
  outside.setResponder(s.responder)
  outside.setSide('project')
  time.reset()
  sounds = 0
  const notices = makeProjectNotices()
  const chatCalls: unknown[] = []
  const scriptCalls: unknown[] = []
  const markdownCalls: unknown[] = []
  const tr = makeProjectTranslator({
    getDatabase: () => db,
    http: makeProjectHttp(() => !!db.usePlainFetch),
    notices,
    blobStore: makeMemoryBlobStore(),
    requestChat: (async (a: any, mode: any) => {
      chatCalls.push(chatArg(a, mode))
      return chatResult(s, a, chatCalls.length - 1)
    }) as any,
    getSelectedCharacter: () => db.characters[0],
    isDoingChat: () => !!s.doingChat,
    processScriptFull: async (char: any, data: string, mode: string, chatID?: number) => {
      scriptCalls.push(scriptArg(char, data, mode, chatID))
      return { data: scriptResult(data) }
    },
    applyMarkdownToNode: (n: any) => {
      markdownCalls.push(nodeView(n))
    },
    playSound: () => {
      sounds += 1
    },
  })
  const results: unknown[] = []
  for (const st of s.steps) {
    results.push(await settle(async () => (tr as any)[st.fn](...(st.args ?? []))))
  }
  return { results: clean(results), requests: [...outside.requests], notices: notices.list, chatCalls, scriptCalls, markdownCalls, sounds, sleeps: [...time.sleeps], cache: clean(await tr.exportLLMCacheAsJSON()) }
}

async function compare(s: Scenario, name = ''): Promise<{ o: Outcome; p: Outcome }> {
  const o = await runOriginal(s)
  const dbSnap = structuredClone(origDbModule.getDatabase({ snapshot: true })) as any
  const p = await runProject(s, dbSnap)
  expect(p.requests, `${name} 요청`).toEqual(o.requests)
  expect(p.results, `${name} 결과`).toEqual(o.results)
  expect(p.notices, `${name} 알림`).toEqual(o.notices)
  expect(p.chatCalls, `${name} AI 요청`).toEqual(o.chatCalls)
  expect(p.scriptCalls, `${name} 후처리 호출`).toEqual(o.scriptCalls)
  expect(p.markdownCalls, `${name} 마크다운 호출`).toEqual(o.markdownCalls)
  expect(p.sounds, `${name} 소리`).toEqual(o.sounds)
  expect(p.sleeps, `${name} 기다림`).toEqual(o.sleeps)
  expect(p.cache, `${name} LLM 캐시`).toEqual(o.cache)
  return { o, p }
}

const gdb = { translatorType: 'google', translator: 'ko', translatorInputLanguage: 'en' }
const run = (text: string, over: { reverse?: boolean; from?: string; target?: string; exarg?: any } = {}): Step => ({ fn: 'runTranslator', args: [text, over.reverse ?? false, over.from ?? 'ko', over.target ?? 'en', over.exarg] })

// ---- 글 번역: 구글 ----
describe('구글 번역', () => {
  it('한 줄: 요청 주소와 결과', async () => {
    const { o } = await compare({ db: gdb, steps: [run('google one line 01')], responder: route([google()]) })
    expect(o.requests.length).toBe(1)
  })
  it('방향(reverse)과 언어 설정이 요청에 반영된다', async () => {
    await compare({ db: { ...gdb, translatorInputLanguage: 'ja' }, steps: [run('dir test 02', { reverse: true, from: 'ko', target: 'fr' }), run('dir test 03', { reverse: false, from: 'ko', target: 'fr' })], responder: route([google()]) })
  })
  it('여러 줄: 그림·원문·영상·소리 줄과 빈 줄은 번역하지 않고 나눈다', async () => {
    const text = ['line one 04', '{{img::a.png}}', 'line two', '{{raw::x}}', '', 'line three', '{{video::v}}', '{{audio::a}}', '{{audio::b', 'tail'].join('\n')
    const { o } = await compare({ db: gdb, steps: [run(text)], responder: route([google()]) })
    expect(o.requests.length).toBeGreaterThan(2)
  })
  it('앞뒤 공백, 빈 덩어리', async () => {
    await compare({ db: gdb, steps: [run('   '), run('\n\n'), run('  padded 05  '), run('')], responder: route([google()]) })
  })
  it('번역문 다듬기: 별표 사이 공백, 빈 결과, 문자열 결과, 결과 없음', async () => {
    const res = (v: unknown) => route([['https://translate.googleapis.com', j(v)]])
    await compare({ db: gdb, steps: [run('star fix 06')], responder: res([[['* 안녕 * 그리고 *세계 *', 'x']]]) })
    await compare({ db: gdb, steps: [run('empty res 07')], responder: res([[]]) })
    await compare({ db: gdb, steps: [run('empty res 08')], responder: res([null]) })
    await compare({ db: gdb, steps: [run('string res 09')], responder: res('plain string') })
    await compare({ db: gdb, steps: [run('multi seg 10')], responder: res([[['앞', 'a'], [null, 'b'], ['뒤', 'c'], ['', 'd']]]) })
  })
  it('응답이 JSON 이 아니거나 네트워크 오류면 같은 오류', async () => {
    await compare({ db: gdb, steps: [run('not json 11')], responder: route([['https://', { status: 200, text: '<html>' }]]) })
    // 원본은 브라우저 기본 fetch(translator.ts:219)라 처음부터 Chromium 의 오류를 받는다.
    const { o } = await compare({ db: gdb, steps: [run('net err 12')], responder: () => ({ networkFailure: true }) })
    expect(o.results).toEqual([{ err: 'error:Failed to fetch' }])
  })
  it('translate(): 같은 글은 캐시에서 돌려주고, 거꾸로 찾기도 된다', async () => {
    const { o } = await compare({
      db: gdb,
      steps: [{ fn: 'translate', args: ['cache me 13', false] }, { fn: 'translate', args: ['cache me 13', false] }, { fn: 'translate', args: ['T(cache me 13)', true] }, { fn: 'translate', args: ['T(cache me 13)', false] }],
      responder: route([google()]),
    })
    expect(o.requests.length).toBe(2)
  })
  it('translate(): AI 모델이 novellist 이면 일본어로', async () => {
    await compare({ db: { ...gdb, aiModel: 'novellist_dgi' }, steps: [{ fn: 'translate', args: ['novel text 14', false] }], responder: route([google()]) })
  })
  it('translateVox: 영어에서 일본어로', async () => {
    await compare({ db: gdb, steps: [{ fn: 'translateVox', args: ['vox text 15'] }], responder: route([google()]) })
  })
  it('isExpTranslator', async () => {
    for (const t of ['google', 'deepl', 'deeplX', 'llm', 'none']) {
      await compare({ db: { ...gdb, translatorType: t }, steps: [{ fn: 'isExpTranslator' }], responder: route([]) }, t)
    }
  })
})

// ---- 구글 모바일 페이지 ----
describe('실험용 구글 번역기', () => {
  const page = (inner: string) => `<html><body><div class="result-container">${inner}</div></body></html>`
  const db = { ...gdb, useExperimentalGoogleTranslator: true }
  it('결과를 읽는다', async () => {
    const { o } = await compare({ db, steps: [run('exp text 16')], responder: route([['https://translate.google.com/m', { status: 200, text: page('  결과 글  ') }]]) })
    expect(o.requests[0].headers['user-agent']).toBeTruthy()
  })
  it('결과가 비었거나 페이지가 이상하면 API 로 넘어간다', async () => {
    await compare({ db, steps: [run('exp empty 17')], responder: route([['https://translate.google.com/m', { status: 200, text: page('   ') }], google()]) })
    await compare({ db, steps: [run('exp nopage 18')], responder: route([['https://translate.google.com/m', { status: 200, text: '<html></html>' }], google()]) })
    await compare({ db, steps: [run('exp fail 19')], responder: route([['https://translate.google.com/m', j({ e: 1 }, 500)], google()]) })
  })
})

// ---- DeepL / DeepLX ----
describe('DeepL', () => {
  const db = (free: boolean) => ({ ...gdb, translatorType: 'deepl', deeplOptions: { key: 'dkey', freeApi: free } })
  it('정상: 유료·무료 주소, 대상 언어는 대문자', async () => {
    const ok = (host: string) => route([[host, (r: OutsideRequest) => j({ translations: [{ text: `D(${(r.body as any).text[0]})` }] })]])
    await compare({ db: db(false), steps: [run('deepl 20', { target: 'en' })], responder: ok('https://api.deepl.com') })
    await compare({ db: db(true), steps: [run('deepl 21', { reverse: true, from: 'ko' })], responder: ok('https://api-free.deepl.com') })
  })
  it('오류 응답은 알리고 원문을 돌려준다', async () => {
    await compare({ db: db(false), steps: [run('deepl err 22')], responder: route([['https://', j({ message: 'Quota exceeded' }, 456)]]) })
    await compare({ db: db(false), steps: [run('deepl err 23')], responder: route([['https://', { status: 403, text: 'Forbidden' }]]) })
  })
})

describe('DeepLX', () => {
  const db = (over: Record<string, any> = {}) => ({ ...gdb, translatorType: 'deeplX', deeplXOptions: { url: 'http://localhost:1188', token: '' }, ...over })
  it('정상: 주소 다듬기와 토큰', async () => {
    for (const [url, token] of [['http://localhost:1188', ''], ['http://localhost:1188/', ''], ['http://localhost:1188/translate', ' tok '], ['https://dlx.example:8443/api/', 't']] as const) {
      const base = url.replace(/\/+$/, '').replace(/\/translate$/, '')
      await compare({ db: db({ deeplXOptions: { url, token } }), steps: [run(`dlx ${url} 24`)], responder: route([[base, (r) => j({ code: 200, data: `X(${(r.body as any).text})` })]]) }, url)
    }
  })
  it('주소를 정하지 않으면 기본 주소', async () => {
    await compare({ db: db({ deeplXOptions: { token: '' } }), steps: [run('dlx default 25')], responder: route([deeplX()]) })
  })
  it('오류 응답', async () => {
    await compare({ db: db(), steps: [run('dlx err 26')], responder: route([['http://localhost:1188', j({ code: 500, message: 'x' }, 500)]]) })
  })
  it('기다리지 않음 설정과 무관하게 기다림 기록이 같다', async () => {
    await compare({ db: db({ noWaitForTranslate: true }), steps: [run('dlx nowait 27'), run('dlx nowait 28')], responder: route([deeplX()]) })
    await compare({ db: db({ noWaitForTranslate: false }), steps: [run('dlx wait 29'), run('dlx wait 30')], responder: route([deeplX()]) })
  })
})

// ---- LLM 번역 ----
describe('LLM 번역', () => {
  const db = (over: Record<string, any> = {}) => ({ ...gdb, translatorType: 'llm', translator: 'ko', ...over })
  const ok = (r: string) => ({ type: 'success', result: r })
  it('정상: 요청 인자와 캐시에 저장', async () => {
    const { o } = await compare({ db: db(), steps: [run('llm text 31')], responder: route([]), chat: ok('번역됨') })
    expect(o.chatCalls.length).toBe(1)
    expect(Object.keys(o.cache)).toEqual(['llm text 31'])
  })
  it('캐시에 있으면 다시 요청하지 않고, regenerate 이면 다시 요청한다', async () => {
    const { o } = await compare({ db: db(), steps: [{ fn: 'translateHTML', args: ['llm cache 32', false] }, { fn: 'translateHTML', args: ['llm cache 32', false] }, { fn: 'translateHTML', args: ['llm cache 32', false, '', -1, true] }], responder: route([]), chat: (_a, i) => ok(`번역 ${i}`) })
    expect(o.chatCalls.length).toBe(2)
  })
  it('<risu-style> 는 빼 두었다가 되돌린다', async () => {
    await compare({ db: db(), steps: [run('before <risu-style>.a{color:red}</risu-style> after 33')], responder: route([]), chat: (a) => ok(String(a.formated[1].content).replace('<style-data style-index="0"></style-data>', '<style-data style-index="0" />') + '</style-data>') })
  })
  it('번역 메모: 인자가 우선, 없으면 선택된 캐릭터의 것', async () => {
    const characters = [{ type: 'character', chaId: 'c1', translatorNote: '존댓말로', customscript: [] }]
    await compare({ db: db(), characters, steps: [run('note char 34'), run('note arg 35', { exarg: { translatorNote: '반말로' } })], responder: route([]), chat: ok('x') })
    await compare({ db: db(), characters: [{ type: 'group', chaId: 'g1', translatorNote: 'ignored' }], steps: [run('note group 36')], responder: route([]), chat: ok('x') })
  })
  it('프리셋 프롬프트: ChatML 이거나 아님, 자리표시자', async () => {
    const preset = (prompt: string) => ({ translatorPresets: [{ name: 'p', prompt, maxResponse: 777, from: '', to: '' }], translatorPresetId: 0, translatorPrompt: '', translatorMaxResponse: 123 })
    await compare({ db: db(preset('<|im_start|>system\nTranslate {{slot::from}} to {{slot}} {{slot::tnote}}<|im_end|>\n<|im_start|>user\n{{slot::content}}<|im_end|>')), steps: [run('preset chatml 37', { from: 'ko', target: 'en' })], responder: route([]), chat: ok('x') })
    await compare({ db: db(preset('Plain prompt to {{slot}} from {{slot::from}} note {{slot::tnote}}')), steps: [run('preset plain 38', { from: 'ko', target: 'en' })], responder: route([]), chat: ok('x') })
    await compare({ db: db(preset('')), steps: [run('preset empty 39')], responder: route([]), chat: ok('x') })
  })
  it('프롬프트의 CBS({{char}}, {{user}}, {{lower::}}, {{upper::}})를 풀어서 보낸다', async () => {
    const characters = [{ type: 'character', chaId: 'c1', name: 'Alice', translatorNote: '', customscript: [] }]
    const prompt = '<|im_start|>system\nYou are {{char}} with {{user}}. {{lower::ABC}} to {{slot}}<|im_end|>\n<|im_start|>user\n{{slot::content}}<|im_end|>'
    const dbx = db({ username: 'Bob', translatorPresets: [{ name: 'p', prompt, maxResponse: 777, from: '', to: '' }], translatorPresetId: 0, translatorPrompt: '', translatorMaxResponse: 123 })
    const { o } = await compare({ db: dbx, characters, steps: [run('cbs {{upper::abc}} 44', { from: 'ko', target: 'en' })], responder: route([]), chat: ok('x') })
    const sent = JSON.stringify((o.chatCalls[0] as any).formated)
    for (const w of ['Alice', 'Bob', 'abc', 'ABC']) expect(sent).toContain(w)
    expect(sent).not.toContain('{{')
  })
  it('받는 언어가 비면 en', async () => {
    await compare({ db: db(), steps: [run('empty target 40', { target: '', reverse: true })], responder: route([]), chat: ok('x') })
  })
  it('AI 요청 실패, 스트리밍·여러 줄 응답은 알리고 원문', async () => {
    await compare({ db: db(), steps: [run('llm fail 41')], responder: route([]), chat: { type: 'fail', result: 'model down' } })
    await compare({ db: db(), steps: [run('llm stream 42')], responder: route([]), chat: { type: 'streaming', result: '' } })
    await compare({ db: db(), steps: [run('llm multi 43')], responder: route([]), chat: { type: 'multiline', result: '' } })
  })
})

// ---- LLM 캐시 함수 ----
describe('LLM 캐시 함수', () => {
  it('넣고, 찾고, 내보내고, 가져오고, 지운다', async () => {
    await compare({
      db: gdb,
      steps: [
        { fn: 'setLLMCache', args: ['alpha', '알파'] },
        { fn: 'setLLMCache', args: ['beta key', '베타'] },
        { fn: 'getLLMCache', args: ['alpha'] },
        { fn: 'getLLMCache', args: ['missing'] },
        { fn: 'searchLLMCache', args: ['a'] },
        { fn: 'searchLLMCache', args: ['zzz'] },
        { fn: 'exportLLMCacheAsJSON' },
        { fn: 'importLLMCacheFromJSON', args: [{ gamma: '감마', delta: '델타' }] },
        { fn: 'exportLLMCacheAsJSON' },
        { fn: 'clearLLMCache' },
        { fn: 'exportLLMCacheAsJSON' },
      ],
      responder: route([]),
    })
  })
})

// ---- HTML 번역 ----
describe('translateHTML', () => {
  const html = (h: string, extra: Partial<Step> = {}): Step => ({ fn: 'translateHTML', args: [h, false, '', -1, false], ...extra })
  it('빈 글은 그대로', async () => {
    await compare({ db: gdb, steps: [{ fn: 'translateHTML', args: ['', false] }], responder: route([google()]) })
  })
  it('글 노드마다 번역하고 script, style, translate="no" 는 건너뛴다', async () => {
    const h = '<div>hello 50<p>para one 51</p><script>var a = 1</script><style>.a{}</style><span translate="no">keep 52</span><b>bold 53</b></div>'
    const { o } = await compare({ db: gdb, steps: [html(h)], responder: route([google()]) })
    expect(o.requests.length).toBe(3)
  })
  it('빈 줄 두 개 이상으로 덩어리를 나눠 번역한다', async () => {
    await compare({ db: gdb, steps: [html('<p>first 54\n\n\nsecond 55\n\nthird 56</p>')], responder: route([google()]) })
  })
  it('공백뿐인 노드는 건너뛴다', async () => {
    await compare({ db: gdb, steps: [html('<div>   <p>real 57</p>\n</div>')], responder: route([google()]) })
  })
  it('노드가 열 개를 넘을 때', async () => {
    const h = '<ul>' + Array.from({ length: 25 }, (_, i) => `<li>item ${i} 58</li>`).join('') + '</ul>'
    const { o } = await compare({ db: gdb, steps: [html(h)], responder: route([google()]) })
    expect(o.requests.length).toBe(25)
  })
  it('채팅 중: 글 번역기는 그대로 번역, 실험 번역기(deepl, deeplX, llm)는 원문을 돌려준다', async () => {
    await compare({ db: gdb, doingChat: true, steps: [html('<p>doing 59</p>')], responder: route([google()]) })
    await compare({ db: { ...gdb, translatorType: 'deepl', deeplOptions: { key: 'k', freeApi: false } }, doingChat: true, steps: [html('<p>doing 60</p>')], responder: route([]) })
    await compare({ db: { ...gdb, translatorType: 'deeplX', deeplXOptions: { url: 'http://localhost:1188', token: '' } }, doingChat: true, steps: [html('<p>doing 61</p>')], responder: route([deeplX()]) })
  })
  it('채팅 중 LLM: 캐시에 있을 때만 번역한다', async () => {
    const db = { ...gdb, translatorType: 'llm' }
    await compare({ db, doingChat: true, steps: [html('<p>doing llm 62</p>')], responder: route([]), chat: { type: 'success', result: 'x' } })
    await compare({ db, doingChat: true, steps: [{ fn: 'setLLMCache', args: ['<p>doing llm 63</p>', '<p>cached</p>'] }, html('<p>doing llm 63</p>')], responder: route([]), chat: { type: 'success', result: 'x' } })
  })
  it('LLM: HTML 통째로 번역하고 끝 소리와 정규식 후처리를 한다', async () => {
    const db = { ...gdb, translatorType: 'llm', playMessageOnTranslateEnd: true, presetRegex: [{ comment: '', in: 'ABC', out: 'DEF', type: 'edittrans' }] }
    const chat = { type: 'success', result: '<p>ABC translated</p>' }
    await compare({ db, steps: [html('<p>llm html 64</p>')], responder: route([]), chat })
    await compare({ db: { ...db, playMessageOnTranslateEnd: false }, characters: [{ type: 'character', chaId: 'c1', customscript: [{ comment: '', in: 'translated', out: 'DONE', type: 'edittrans' }] }], steps: [{ fn: 'translateHTML', args: ['<p>llm html 65</p>', false, 'sel', 3] }], responder: route([]), chat })
  })
  it('정규식 후처리: 문자 조각, 플래그, 순서, 위로·아래로 이동, cbs', async () => {
    const scripts = [
      { comment: '', in: 'T\\(([a-z]+)', out: 'U($1', type: 'edittrans', ableFlag: true, flag: 'gi' },
      { comment: '', in: 'hello', out: 'HELLO$nLINE', type: 'edittrans', ableFlag: true, flag: 'g<order 5>' },
      { comment: '', in: 'zzz', out: 'never', type: 'editinput' },
      { comment: '', in: '', out: 'empty-in', type: 'edittrans' },
      { comment: '', in: 'x(', out: 'broken', type: 'edittrans' },
      { comment: '', in: 'move', out: 'MOVED:$&', type: 'edittrans', ableFlag: true, flag: 'g<move_top>' },
      { comment: '', in: 'tail', out: 'TAIL:$&', type: 'edittrans', ableFlag: true, flag: 'g<move_bottom>' },
      { comment: '', in: 'plain', out: 'CBS', type: 'edittrans', ableFlag: true, flag: 'g<cbs>' },
      { comment: '', in: 'q', out: 'Q', type: 'edittrans', ableFlag: true, flag: 'xz' },
    ]
    const h = '<p>hello move tail plain q q q 66</p>'
    await compare({ db: { ...gdb, presetRegex: scripts }, steps: [{ fn: 'translateHTML', args: [h, false, 'x', 7] }], responder: route([google()]) })
    await compare({ db: { ...gdb, presetRegex: scripts }, steps: [{ fn: 'translateHTML', args: ['<p>hello move tail plain q q q 67</p>', false, { type: 'simple', customscript: [{ comment: '', in: 'move', out: 'ZZ', type: 'edittrans' }], virtualscript: null, emotionImages: [], chaId: 'simp' }, 2] }], responder: route([google()]) })
    await compare({ db: gdb, steps: [{ fn: 'translateHTML', args: ['<p>no regex without char 68</p>', false] }], responder: route([google()]) })
  })
  it('정규식 후처리의 cbs 동작: 찾을 글(in)을 CBS 로 풀어서 찾는다(원본 translator.ts:703-706). out 의 CBS 는 풀지 않는다', async () => {
    const scripts = [{ comment: '', in: '{{lower::XYZ}}', out: 'FOUND-{{lower::XYZ}}', type: 'edittrans', ableFlag: true, flag: 'g<cbs>' }]
    const h = '<p>hello xyz XYZ 99</p>'
    const { o } = await compare({ db: { ...gdb, presetRegex: scripts }, steps: [{ fn: 'translateHTML', args: [h, false, 'x', 7] }], responder: route([google()]) })
    expect(JSON.stringify(o.results)).toContain('FOUND-{{lower::XYZ}}')
  })
  it('combineTranslation: p 안의 문장을 합쳐 번역하고 후처리·마크다운을 적용한다', async () => {
    const db = { ...gdb, combineTranslation: true }
    await compare({ db, steps: [html('<p>one sentence 69</p>')], responder: route([google()]) })
    await compare({ db, steps: [html('<p>first 70<br>second 71<br>third SCRIPT 72</p>')], responder: route([google()]) })
    await compare({ db, steps: [html('<p>with img 73<img src="a.png">tail</p><p translate="no">no 74</p><p>blacklist <div>x 75</div></p><p>SCRIPT only 76</p>')], responder: route([google()]) })
    await compare({ db, characters: [{ type: 'character', chaId: 'c1', customscript: [] }], steps: [{ fn: 'translateHTML', args: ['<p>a 77<br>b 78</p>', false, 'sel', 9] }], responder: route([google()]) })
  })
  it('DeepLX: ■ 로 묶어 한 번에 번역한다', async () => {
    const db = { ...gdb, translatorType: 'deeplX', deeplXOptions: { url: 'http://localhost:1188', token: '' } }
    const h = '<div><p>alpha 80</p><p>beta 81</p><span>gamma 82</span></div>'
    const { o } = await compare({ db, steps: [html(h)], responder: route([deeplX()]) })
    expect(o.requests.length).toBe(1)
  })
  it('DeepLX: 5000 자가 넘으면 나눠 번역한다', async () => {
    const db = { ...gdb, translatorType: 'deeplX', deeplXOptions: { url: 'http://localhost:1188', token: '' } }
    const long = 'x'.repeat(2200)
    const h = '<div>' + Array.from({ length: 5 }, (_, i) => `<p>${long}${i}</p>`).join('') + '</div>'
    const { o } = await compare({ db, steps: [html(h)], responder: route([deeplX()]) })
    expect(o.requests.length).toBeGreaterThan(1)
  })
  it('DeepLX: 번역 결과의 ■ 개수가 달라지면 하나씩 다시 번역한다', async () => {
    const db = { ...gdb, translatorType: 'deeplX', deeplXOptions: { url: 'http://localhost:1188', token: '' } }
    const h = '<div><p>mis one 83</p><p>mis two 84</p><p>mis three 85</p></div>'
    await compare({ db, steps: [html(h)], responder: route([deeplX((t) => (t.includes('■') ? t.replace(/■/g, ' ') : `X(${t})`))]) })
  })
  it('DeepLX: 결과 조각이 더 많으면 원본과 같은 오류', async () => {
    const db = { ...gdb, translatorType: 'deeplX', deeplXOptions: { url: 'http://localhost:1188', token: '' } }
    const h = '<div><p>more one 86</p><p>more two 87</p></div>'
    await compare({ db, steps: [html(h)], responder: route([deeplX((t) => (t.includes('■') ? t + '■extra' : `X(${t})`))]) })
  })
  it('번역 오류(DeepL 실패)는 알리고 원문 노드는 그대로', async () => {
    const db = { ...gdb, translatorType: 'deepl', deeplOptions: { key: 'k', freeApi: false } }
    await compare({ db, steps: [html('<p>fail html 88</p>')], responder: route([['https://', j({ message: 'x' }, 456)]]) })
  })
  it('html 이 아닌 값은 문자열로 읽는다', async () => {
    await compare({ db: gdb, steps: [{ fn: 'translateHTML', args: [12345, false] }], responder: route([google()]) })
  })
})
