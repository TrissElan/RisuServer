// 토크나이저 교차 확인: 원본(reference/src/ts/tokenizer.ts)을 실제로 실행해 이 프로젝트(src/engine/tokenizer, src/adapters/tokenizer)와 비교한다.
// 같은 입력에 대해 둘 다 예외면 예외 문구가 같은지, 둘 다 값이면 Array.from(결과)(토큰 id 목록과 길이)가 같은지 본다. 한쪽만 예외면 실패다.
// 가짜로 바꾸는 것은 바깥 세계(fetch 의 '/token/' 파일 읽기와 구글 주소)뿐이다. 원본 함수는 바꾸지 않는다.
// gemma 갈래: 원본 GemmaTokenizer(@huggingface/transformers 3.8.1)가 설치돼 있어 원본이 그대로 돈다. 넓은 입력 비교는 parity/tokenizerGemma.test.ts 가 한다.
// 짝 없는 서로게이트 입력은 helpers/tokenizerSurrogates 의 것으로 전 갈래를 비교한다.
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { tokenizerList as projectTokenizerList } from '../src/engine/tokenizer/tokenizerList'
import type { TokenizerEngine } from '../src/engine/tokenizer/tokenizerEngine'
import { tokenizerStrings, sampleEnglish, sampleKorean, sampleSpecial } from './fixtures/tokenizerStrings'
import { parityFetch } from './helpers/fetch'
import { prepareOriginalDb } from './helpers/originalDb'
import { googleControl, googleRequests, tokenizerFetch } from './helpers/tokenizerLibs'
import { loneSurrogateFixed, loneSurrogateSamples } from './helpers/tokenizerSurrogates'
import { createProjectTokenizer, projectModelCatalog } from './helpers/tokenizerProject'

// 원본 tokenizer.ts:319 의 await import('@mlc-ai/web-tokenizers') 는 vitest 에서 Tokenizer 없는 모듈이 돌아온다(vi.mock 없이 돌려 확인함).
// 같은 진짜 라이브러리 파일을 Node 에서 평가하는 방법만 바꾼다. 원본 함수는 그대로다.
vi.mock('@mlc-ai/web-tokenizers', async () => {
  const { loadRealWebTokenizers } = await import('./helpers/tokenizerLibs')
  const { Tokenizer } = await loadRealWebTokenizers()
  return { Tokenizer, default: { Tokenizer } }
})

const orig = await import('src/ts/tokenizer')
const origPlugins = await import('src/ts/plugins/plugins.svelte')
const origModels = await import('src/ts/model/modellist')
const origParser = await import('src/ts/parser/parser.svelte')

const DEFAULTS = {
  aiModel: 'gpt4o',
  customTokenizer: 'tik',
  currentPluginProvider: '',
  googleClaudeTokenizing: false,
  useTokenizerCaching: false,
  gptVisionQuality: 'low',
  google: { accessToken: '', projectId: '' },
}

// 이 프로젝트 쪽이 읽는 설정. 사례마다 고쳐 쓰고 엔진은 부를 때마다 다시 읽는다.
const settings: any = {}
const pluginOptions = new Map<string, any>()
let engine: TokenizerEngine
const catalog = projectModelCatalog(settings)

async function useCase(overrides: Record<string, any> = {}): Promise<void> {
  const full = { ...DEFAULTS, ...overrides, google: { ...DEFAULTS.google, ...(overrides.google ?? {}) } }
  await prepareOriginalDb(full)
  for (const k of Object.keys(settings)) delete settings[k]
  Object.assign(settings, structuredClone(full))
}

function setPlugin(name: string, opts: any): void {
  origPlugins.pluginV2.providerOptions.set(name, opts)
  pluginOptions.set(name, opts)
}
function clearPlugins(): void {
  origPlugins.pluginV2.providerOptions.clear()
  pluginOptions.clear()
}

type Outcome = { ok: number[] } | { err: string }
async function settle(fn: () => any): Promise<Outcome> {
  try {
    return { ok: Array.from(await fn()) as number[] }
  } catch (e: any) {
    return { err: `${e?.constructor?.name}: ${e?.message}` }
  }
}

let compared = 0
let bothThrew = 0
const bothMsgs = new Set<string>()
// 원본 결과와 이 프로젝트 결과를 비교해 다르면 이유 문자열을, 같으면 null 을 돌려준다.
function diffOutcome(o: Outcome, p: Outcome): string | null {
  compared++
  if ('err' in o || 'err' in p) {
    if ('err' in o && 'err' in p) { bothThrew++; bothMsgs.add(o.err) }
    if ('err' in o && 'err' in p) return o.err === p.err ? null : `예외 문구 다름: 원본=${o.err} / 프로젝트=${p.err}`
    return `한쪽만 예외: 원본=${'err' in o ? o.err : '값(길이 ' + o.ok.length + ')'} / 프로젝트=${'err' in p ? p.err : '값(길이 ' + p.ok.length + ')'}`
  }
  if (o.ok.length !== p.ok.length) return `길이 다름: 원본=${o.ok.length} / 프로젝트=${p.ok.length}`
  for (let i = 0; i < o.ok.length; i++) {
    if (o.ok[i] !== p.ok[i]) return `${i}번째 토큰 다름: 원본=${o.ok[i]} / 프로젝트=${p.ok[i]}`
  }
  return null
}

function short(s: string): string {
  return JSON.stringify(s.length > 30 ? s.slice(0, 30) + `...(${s.length}자)` : s)
}

beforeAll(async () => {
  vi.stubGlobal('fetch', tokenizerFetch)
  await useCase()
  engine = createProjectTokenizer(settings, { pluginOptions, parse: (t, a) => origParser.risuChatParser(t, a as any) })
})
afterAll(() => {
  vi.stubGlobal('fetch', parityFetch)
})
afterEach(() => {
  googleControl.status = 200
  googleControl.body = { totalTokens: 7 }
  googleRequests.length = 0
  clearPlugins()
})

// ---- 1. encodeWithTokenizer ----
describe('encodeWithTokenizer', () => {
  it('tokenizerList 가 같다', () => {
    expect(projectTokenizerList).toEqual(orig.tokenizerList)
  })

  const names = orig.tokenizerList.map((t) => t[0]).filter((n) => n !== 'gemma')
  expect(names.length).toBe(12)
  for (const name of names) {
    it(`${name} × 문자열 집합`, async () => {
      await useCase()
      const bad: string[] = []
      for (const { label, text } of tokenizerStrings) {
        const o = await settle(() => orig.encodeWithTokenizer(text, name))
        const p = await settle(() => engine.encodeWithTokenizer(text, name))
        const d = diffOutcome(o, p)
        if (d) bad.push(`${label}: ${d}`)
      }
      expect(bad).toEqual([])
    })
  }

  it('알 수 없는 이름(xyz)', async () => {
    await useCase()
    const bad: string[] = []
    for (const { label, text } of tokenizerStrings) {
      const d = diffOutcome(await settle(() => orig.encodeWithTokenizer(text, 'xyz')), await settle(() => engine.encodeWithTokenizer(text, 'xyz')))
      if (d) bad.push(`${label}: ${d}`)
    }
    expect(bad).toEqual([])
  })

  it('gemma × 문자열 집합', async () => {
    await useCase()
    const bad: string[] = []
    for (const { label, text } of tokenizerStrings) {
      const o = await settle(() => orig.encodeWithTokenizer(text, 'gemma'))
      const p = await settle(() => engine.encodeWithTokenizer(text, 'gemma'))
      const d = diffOutcome(o, p)
      if (d) bad.push(`${label}: ${d}`)
    }
    expect(bad).toEqual([])
  })

  it('짝 없는 서로게이트 × 전 이름(gemma 포함, xyz 포함)', async () => {
    await useCase()
    const allNames = [...orig.tokenizerList.map((t) => t[0]), 'xyz']
    const inputs = [...loneSurrogateFixed, ...loneSurrogateSamples(150, 20261130)]
    const bad: string[] = []
    for (const name of allNames) {
      for (const text of inputs) {
        const o = await settle(() => orig.encodeWithTokenizer(text, name))
        const p = await settle(() => engine.encodeWithTokenizer(text, name))
        const d = diffOutcome(o, p)
        if (d) bad.push(`${name} ${short(text)}: ${d}`)
      }
    }
    expect(allNames.length).toBe(14)
    expect(bad).toEqual([])
  }, 600000)
})

// ---- 2. encode 갈래 ----
const branchStrings = [sampleEnglish, sampleKorean, sampleSpecial]

async function compareEncode(label: string, text: string, bad: string[]): Promise<void> {
  const o = await settle(() => orig.tokenizeNum(text))
  const p = await settle(() => engine.tokenizeNum(text))
  const d = diffOutcome(o, p)
  if (d) bad.push(`${label} ${short(text)}: ${d}`)
}

describe('encode 갈래 (a) openrouter / reverse_proxy', () => {
  const customs = ['tik', 'mistral', 'llama', 'novelai', 'claude', 'novellist', 'llama3', 'cohere', 'deepseek', 'deepseek-v4', 'glm4', 'glm5', 'xyz']
  for (const aiModel of ['openrouter', 'reverse_proxy']) {
    it(`${aiModel} × customTokenizer × 문자열`, async () => {
      const bad: string[] = []
      for (const customTokenizer of customs) {
        await useCase({ aiModel, customTokenizer })
        for (const t of branchStrings) await compareEncode(`${aiModel}/${customTokenizer}`, t, bad)
      }
      expect(bad).toEqual([])
    })
  }
  for (const aiModel of ['openrouter', 'reverse_proxy']) {
    it(`${aiModel} × customTokenizer gemma × 문자열`, async () => {
      const bad: string[] = []
      await useCase({ aiModel, customTokenizer: 'gemma' })
      for (const t of branchStrings) await compareEncode(`${aiModel}/gemma`, t, bad)
      expect(bad).toEqual([])
    })
  }
  it('openrouter × customTokenizer 전부 + gemma × 짝 없는 서로게이트', async () => {
    const bad: string[] = []
    for (const customTokenizer of [...customs, 'gemma']) {
      await useCase({ aiModel: 'openrouter', customTokenizer })
      for (const t of loneSurrogateFixed) await compareEncode(`openrouter/${customTokenizer}`, t, bad)
    }
    expect(bad).toEqual([])
  }, 600000)
})

describe('encode 갈래 (b) aiModel custom + 플러그인 tokenizer', () => {
  const names = ['tik', 'mistral', 'llama', 'novelai', 'claude', 'novellist', 'llama3', 'cohere', 'deepseek', 'deepseek-v4', 'glm4', 'glm5', 'xyz', 'o200k_base', 'cl100k_base']
  it('이름별', async () => {
    const bad: string[] = []
    for (const tokenizer of names) {
      await useCase({ aiModel: 'custom', currentPluginProvider: 'p1' })
      setPlugin('p1', { tokenizer })
      for (const t of branchStrings) await compareEncode(`plugin/${tokenizer}`, t, bad)
    }
    expect(bad).toEqual([])
  })

  it("'custom' (함수 있음): 길이 기반 배열, 불린 횟수 같음", async () => {
    await useCase({ aiModel: 'custom', currentPluginProvider: 'p1' })
    let calls = 0
    setPlugin('p1', {
      tokenizer: 'custom',
      tokenizerFunc: (s: string) => {
        calls++
        return Array.from({ length: s.length % 7 }, (_, i) => i + 100)
      },
    })
    const bad: string[] = []
    for (const t of branchStrings) {
      calls = 0
      const o = await settle(() => orig.tokenizeNum(t))
      const oc = calls
      calls = 0
      const p = await settle(() => engine.tokenizeNum(t))
      const pc = calls
      const d = diffOutcome(o, p)
      if (d) bad.push(`${short(t)}: ${d}`)
      if (oc !== pc) bad.push(`${short(t)}: 불린 횟수 원본=${oc} / 프로젝트=${pc}`)
    }
    expect(bad).toEqual([])
  })

  it("'custom' (함수 없음) → [0]", async () => {
    await useCase({ aiModel: 'custom', currentPluginProvider: 'p1' })
    setPlugin('p1', { tokenizer: 'custom' })
    const bad: string[] = []
    for (const t of branchStrings) await compareEncode('custom 함수 없음', t, bad)
    expect(bad).toEqual([])
    const o = await settle(() => orig.tokenizeNum('abc'))
    expect(o).toEqual({ ok: [0] })
  })

  it('tokenizer 가 undefined(→ none) / 빈 문자열(→ 모델 갈래) / 등록 안 된 provider', async () => {
    const bad: string[] = []
    await useCase({ aiModel: 'custom', currentPluginProvider: 'p1' })
    setPlugin('p1', { tokenizer: undefined })
    for (const t of branchStrings) await compareEncode('undefined', t, bad)
    setPlugin('p1', { tokenizer: '' })
    for (const t of branchStrings) await compareEncode("''", t, bad)
    await useCase({ aiModel: 'custom', currentPluginProvider: 'nope' })
    for (const t of branchStrings) await compareEncode('등록 안 된 provider', t, bad)
    expect(bad).toEqual([])
  })
  it("플러그인 tokenizer 'gemma'", async () => {
    await useCase({ aiModel: 'custom', currentPluginProvider: 'p1' })
    setPlugin('p1', { tokenizer: 'gemma' })
    const bad: string[] = []
    for (const t of branchStrings) await compareEncode('plugin/gemma', t, bad)
    expect(bad).toEqual([])
  })
})

describe('encode 갈래 (c) 모델 갈래', () => {
  const SKIP_IDS = new Set(['openrouter', 'reverse_proxy', 'custom'])
  const T = origModels.LLMTokenizer as Record<string, number>
  const picks: { tokenizerName: string; id: string }[] = []
  for (const [tokenizerName, value] of Object.entries(T)) {
    if (value === T.Gemma || value === T.GoogleCloud || value === T.Local) continue
    const m = origModels.LLMModels.find((x: any) => x.tokenizer === value && !SKIP_IDS.has(x.id))
    if (m) picks.push({ tokenizerName, id: m.id })
  }
  it('고른 모델이 있다', () => {
    expect(picks.length).toBeGreaterThanOrEqual(8)
  })
  for (const { tokenizerName, id } of picks) {
    it(`LLMTokenizer.${tokenizerName} (${id})`, async () => {
      expect(catalog.getModelInfo(id).tokenizer, '이 프로젝트 모델 목록에서도 같은 tokenizer').toBe((origModels.LLMModels.find((x: any) => x.id === id) as any).tokenizer)
      await useCase({ aiModel: id })
      const bad: string[] = []
      for (const t of branchStrings) await compareEncode(id, t, bad)
      expect(bad).toEqual([])
    })
  }
  // Local(hf:::)은 원본 목록의 모델이 이 프로젝트 목록에는 없다(AGENTS.md: 목록에서 뺀다). 판별 분기는 남아 있으므로 임의의 hf::: id 로 비교한다. 등록 안 된 id 는 Unknown.
  for (const id of ['hf:::some-local-model', 'not-a-registered-model', 'horde:::x']) {
    it(`모델 판별 분기 ${id}`, async () => {
      expect(catalog.getModelInfo(id).tokenizer).toBe(origModels.getModelInfo(id).tokenizer)
      await useCase({ aiModel: id })
      const bad: string[] = []
      for (const t of branchStrings) await compareEncode(id, t, bad)
      expect(bad).toEqual([])
    })
  }
  // Gemma 또는 GoogleCloud 모델(googleClaudeTokenizing 거짓)은 원본이 GemmaTokenizer 로 센다.
  for (const [tokenizerName, value] of [['Gemma', T.Gemma], ['GoogleCloud', T.GoogleCloud]] as const) {
    const m = origModels.LLMModels.find((x: any) => x.tokenizer === value && !SKIP_IDS.has(x.id)) as any
    if (!m) {
      it.todo(`LLMTokenizer.${tokenizerName}: 원본 모델 목록에 해당 모델이 없다`)
      continue
    }
    it(`LLMTokenizer.${tokenizerName} (${m.id}, googleClaudeTokenizing 거짓)`, async () => {
      expect(catalog.getModelInfo(m.id).tokenizer, '이 프로젝트 모델 목록에서도 같은 tokenizer').toBe(m.tokenizer)
      await useCase({ aiModel: m.id, googleClaudeTokenizing: false })
      const bad: string[] = []
      for (const t of branchStrings) await compareEncode(m.id, t, bad)
      expect(bad).toEqual([])
    })
  }
})

// ---- 3. google ----
describe('google countTokens', () => {
  const GOOGLE_MODEL = 'gemini-flash-latest'
  async function setup(): Promise<void> {
    expect((origModels.getModelInfo(GOOGLE_MODEL) as any).tokenizer).toBe(origModels.LLMTokenizer.GoogleCloud)
    expect(catalog.getModelInfo(GOOGLE_MODEL).tokenizer).toBe(origModels.LLMTokenizer.GoogleCloud)
    await useCase({ aiModel: GOOGLE_MODEL, googleClaudeTokenizing: true, google: { accessToken: 'test-key' } })
  }

  it('응답 200: 길이 7, 요청이 같고, 같은 글 두 번째는 fetch 하지 않는다', async () => {
    await setup()
    const text = 'google parity text number one'
    googleRequests.length = 0
    const o = await settle(() => orig.tokenizeNum(text))
    const oReq = googleRequests.splice(0)
    const p = await settle(() => engine.tokenizeNum(text))
    const pReq = googleRequests.splice(0)
    expect(diffOutcome(o, p)).toBeNull()
    expect('ok' in o && o.ok.length).toBe(7)
    expect('ok' in p && p.ok.length).toBe(7)
    expect(oReq.length).toBe(1)
    expect(pReq).toEqual(oReq)
    // 두 번째
    const o2 = await settle(() => orig.tokenizeNum(text))
    const p2 = await settle(() => engine.tokenizeNum(text))
    expect(diffOutcome(o2, p2)).toBeNull()
    expect('ok' in o2 && o2.ok.length).toBe(7)
    expect(googleRequests.length).toBe(0)
  })

  it('응답 404: 양쪽 다 웹 gemma(spm) 결과', async () => {
    await setup()
    googleControl.status = 404
    googleControl.body = { error: 'not found' }
    const text = 'google parity text number two, fallback to the web gemma tokenizer'
    googleRequests.length = 0
    const o = await settle(() => orig.tokenizeNum(text))
    const oReq = googleRequests.splice(0)
    const p = await settle(() => engine.tokenizeNum(text))
    const pReq = googleRequests.splice(0)
    expect(diffOutcome(o, p)).toBeNull()
    expect('ok' in o && o.ok.length).toBeGreaterThan(0)
    expect(oReq.length).toBe(1)
    expect(pReq).toEqual(oReq)
  })
})

// ---- 4. 캐시 ----
describe('useTokenizerCaching', () => {
  async function callsFor(cache: boolean, text: string): Promise<[number, number]> {
    await useCase({ aiModel: 'custom', currentPluginProvider: 'p1', useTokenizerCaching: cache })
    let calls = 0
    setPlugin('p1', { tokenizer: 'custom', tokenizerFunc: () => { calls++; return [1, 2, 3] } })
    await orig.tokenizeNum(text)
    await orig.tokenizeNum(text)
    const oc = calls
    calls = 0
    await engine.tokenizeNum(text)
    await engine.tokenizeNum(text)
    return [oc, calls]
  }
  it('켜면 같은 입력 두 번에 1번만 부른다', async () => {
    expect(await callsFor(true, 'cache case with caching on')).toEqual([1, 1])
  })
  it('끄면 2번 부른다', async () => {
    expect(await callsFor(false, 'cache case with caching off')).toEqual([2, 2])
  })
})

// ---- 5. 채팅 단위 ----
const sizes: { label: string; mm?: { type: 'image'; base64: string; width: number; height: number } }[] = [
  { label: '없음' },
  ...[[512, 512], [1000, 1000], [500, 2000], [2000, 500], [900, 1000]].map(([w, h]) => ({
    label: `${w}x${h}`,
    mm: { type: 'image' as const, base64: '', width: w, height: h },
  })),
]

function chatMessages(): any[] {
  const msgs: any[] = [
    { role: 'user', content: 'hello world' },
    { role: 'assistant', content: sampleEnglish, name: 'Alice' },
    { role: 'user', content: sampleKorean, name: 'Bob', thoughts: ['thinking one', '생각 둘'] },
    { role: 'assistant', content: '', name: '' },
  ]
  for (const s of sizes) msgs.push({ role: 'user', content: 'pic ' + s.label, name: 'Carol', ...(s.mm ? { multimodals: [s.mm] } : {}) })
  msgs.push({ role: 'user', content: 'two pics', multimodals: [sizes[1].mm, sizes[3].mm] })
  return msgs
}

function hasImage(m: any): boolean {
  return m.flags.includes(origModels.LLMFlags.hasImageInput)
}

describe('채팅 단위 ChatTokenizer', () => {
  const all = origModels.LLMModels as any[]
  const isTik = (m: any) => m.tokenizer === origModels.LLMTokenizer.tiktokenCl100kBase || m.tokenizer === origModels.LLMTokenizer.tiktokenO200Base
  const picks: { label: string; id: string }[] = []
  const tikImg = all.find((m) => isTik(m) && hasImage(m))
  const tikNo = all.find((m) => isTik(m) && !hasImage(m))
  const claudeImg = all.find((m) => m.tokenizer === origModels.LLMTokenizer.Claude && hasImage(m))
  const claudeNo = all.find((m) => m.tokenizer === origModels.LLMTokenizer.Claude && !hasImage(m))
  if (tikImg) picks.push({ label: 'tik+이미지', id: tikImg.id })
  if (tikNo) picks.push({ label: 'tik 이미지 없음', id: tikNo.id })
  if (claudeImg) picks.push({ label: 'claude+이미지', id: claudeImg.id })
  if (claudeNo) picks.push({ label: 'claude 이미지 없음', id: claudeNo.id })

  it('고른 모델: tik 이미지 있음·없음, claude 이미지 있음', () => {
    expect(tikImg, 'tik+이미지 모델').toBeDefined()
    expect(tikNo, 'tik 이미지 없는 모델').toBeDefined()
    expect(claudeImg, 'claude+이미지 모델').toBeDefined()
  })

  for (const { label, id } of picks) {
    it(`${label} (${id})`, async () => {
      const bad: string[] = []
      for (const quality of ['low', 'high']) {
        await useCase({ aiModel: id, gptVisionQuality: quality })
        expect(catalog.getModelInfo(id).flags.includes(origModels.LLMFlags.hasImageInput)).toBe(hasImage(origModels.getModelInfo(id)))
        for (const n of [0, 3]) {
          for (const useName of ['name', 'noName'] as const) {
            const o = new orig.ChatTokenizer(n, useName)
            const p = engine.createChatTokenizer(n, useName)
            const tag = `q=${quality} n=${n} ${useName}`
            const msgs = chatMessages()
            for (const [i, m] of msgs.entries()) {
              for (const args of [undefined, { countThoughts: true }, { countThoughts: false }]) {
                const a = await o.tokenizeChat(m, args as any)
                const b = await p.tokenizeChat(m, args as any)
                compared++
                if (!Object.is(a, b)) bad.push(`${tag} tokenizeChat #${i} ${JSON.stringify(args)}: 원본=${a} / 프로젝트=${b}`)
              }
            }
            const a = await o.tokenizeChats(msgs)
            const b = await p.tokenizeChats(msgs)
            compared++
            if (!Object.is(a, b)) bad.push(`${tag} tokenizeChats: 원본=${a} / 프로젝트=${b}`)
            for (const s of sizes) {
              if (!s.mm) continue
              const x = o.tokenizeMultiModal(s.mm)
              const y = p.tokenizeMultiModal(s.mm)
              compared++
              if (!Object.is(x, y)) bad.push(`${tag} tokenizeMultiModal ${s.label}: 원본=${x} / 프로젝트=${y}`)
            }
          }
        }
      }
      expect(bad).toEqual([])
    })
  }
})

// ---- 6. getChatToken, getCharToken ----
describe('getChatToken / getCharToken', () => {
  const all = origModels.LLMModels as any[]
  const tik = all.find((m) => m.tokenizer === origModels.LLMTokenizer.tiktokenO200Base).id
  const claude = all.find((m) => m.tokenizer === origModels.LLMTokenizer.Claude).id

  const chat: any = {
    message: [
      { role: 'user', data: 'hello there, how are you today?' },
      { role: 'char', data: sampleKorean },
      { role: 'user', data: sampleEnglish },
      { role: 'char', data: '' },
    ],
    note: '',
    name: 'c',
    localLore: [],
  }
  const character: any = {
    type: 'character',
    name: 'Bo$&b',
    desc: 'About {{char}} and <char>. {{char}} again; <char> too.',
    personality: 'Kind to {{char}}',
    scenario: '<char> lives in a town.',
    globalLore: [
      { key: 'k', comment: 'c', content: '@@depth 3\n\nLine about {{char}}\n<char> and more\n@@end\n', alwaysActive: false, selective: false, insertorder: 0 },
      { key: 'k2', comment: 'c2', content: '', alwaysActive: false, selective: false, insertorder: 0 },
      { key: 'k3', comment: 'c3', content: '\n\n@@only\n', alwaysActive: false, selective: false, insertorder: 0 },
    ],
    firstMessage: 'hi',
  }
  const noOptional: any = { type: 'character', name: 'Zed', desc: 'plain', globalLore: [] }
  const group: any = { type: 'group', name: 'Team', desc: 'ignored {{char}}', globalLore: [] }

  for (const [label, id] of [['tik', tik], ['claude', claude]]) {
    it(`getChatToken (${label})`, async () => {
      await useCase({ aiModel: id })
      expect(await engine.getChatToken(chat)).toBe(await orig.getChatToken(chat))
      expect(await engine.getChatToken({ ...chat, message: [] })).toBe(await orig.getChatToken({ ...chat, message: [] }))
    })
    it(`getCharToken (${label})`, async () => {
      await useCase({ aiModel: id })
      for (const c of [character, noOptional, group]) {
        expect(await engine.getCharToken(c), c.name).toEqual(await orig.getCharToken(c))
      }
    })
  }
})

// ---- 7. strongBan ----
describe('strongBan', () => {
  async function fresh(): Promise<TokenizerEngine> {
    localStorage.clear()
    await useCase({ aiModel: 'gpt4o' })
    return createProjectTokenizer(settings, { pluginOptions })
  }
  for (const data of ['hello', ' Test ', '안녕']) {
    it(`${JSON.stringify(data)}: 결과가 같고 두 번째 호출은 저장된 값을 돌려준다`, async () => {
      const e = await fresh()
      const o = await orig.strongBan(data, {})
      const p = await e.strongBan(data, {})
      expect(Object.keys(o).length).toBeGreaterThan(0)
      expect(p).toEqual(o)
      expect(JSON.stringify(p)).toBe(JSON.stringify(o))
      const o2 = await orig.strongBan(data, { 5: 1 })
      const p2 = await e.strongBan(data, { 5: 1 })
      expect(p2).toEqual(o2)
      expect(o2).toEqual(o)
    })
  }
  it('빈 글은 양쪽 다 TypeError', async () => {
    const e = await fresh()
    const o = await settle(() => orig.strongBan('', {}) as any)
    const p = await settle(() => e.strongBan('', {}) as any)
    expect('err' in o && o.err.startsWith('TypeError')).toBe(true)
    expect(p).toEqual(o)
  })
})

// ---- 8. tokenizeAccurate ----
// 파서(risuChatParser)는 다른 영역의 기능이다. 여기서는 이 영역의 '{{slot}}' 처리와 파서에 넘기는 인자만 비교하므로
// 이 프로젝트 쪽 parse 에도 원본 risuChatParser 를 넘긴다.
describe('tokenizeAccurate', () => {
  const texts = ['a{{slot}}b{{slot}}c', 'plain text without cbs', 'hello {{slot}} world']
  for (const consistantChar of [true, false, undefined]) {
    it(`consistantChar=${consistantChar}`, async () => {
      await useCase({ aiModel: 'gpt4o' })
      const bad: string[] = []
      for (const t of texts) {
        const o = await settle(async () => [await orig.tokenizeAccurate(t, consistantChar)])
        const p = await settle(async () => [await engine.tokenizeAccurate(t, consistantChar)])
        const d = diffOutcome(o, p)
        if (d) bad.push(`${short(t)}: ${d}`)
      }
      expect(bad).toEqual([])
    })
  }
})

afterAll(() => {
  console.log(`[tokenizer parity] 비교 ${compared}개, 둘 다 예외 ${bothThrew}개 ${[...bothMsgs].join(" | ")}`)
})
