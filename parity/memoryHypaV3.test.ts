// hypaMemoryV3 교차 확인: 원본(reference/src/ts/process/memory/hypav3.ts)의 내보내는 함수
// (hypaMemoryV3, summarize, getCurrentHypaV3Preset, createHypaV3Preset)를 실제로 실행해
// 이 프로젝트(src/engine/memory/hypav3, src/domain/memory.ts)와 비교한다.
// 기본 구현(Main)과 실험 구현(Exp, useExperimentalImpl)을 같은 사례로 둘 다 본다.
// 같은 채팅·같은 설정·같은 저장된 기억에 대해 (1) 돌려준 값(채팅 목록, 토큰 수, 오류 글, 저장될 기억 데이터), (2) 고쳐 쓴 인자,
// (3) 바깥으로 나간 요청(임베딩, 요약)의 순서와 본문, (4) 토큰 수를 센 순서, (5) 진행 표시, (6) 난수를 부른 횟수가 같은지 본다.
// 가짜로 바꾸는 것은 바깥 세계뿐이다: 네트워크(임베딩 서버), AI 요청(requestChatData), 난수(Math.random 을 정해진 순서로).
// 원본 함수는 바꾸지 않는다. 원본의 localforage 저장소(hypaVector)는 사례마다 비운다.
// 브라우저 안 요약 모델(summarizationModel 이 subModel 이 아닌 값)은 AGENTS.md 가 뺀 기능이라 비교하지 않는다.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { steppingClock } from '../src/engine/memory/embedding/embedding.testkit'
import { getCurrentHypaV3Preset as projectGetPreset, hypaMemoryV3 as projectHypaV3, summarize as projectSummarize } from '../src/engine/memory/hypav3'
import { createHypaV3Preset as projectCreatePreset } from '../src/domain/memory'
import type { OpenAIChat } from '../src/domain/chat'
import type { SerializableHypaV3Data } from '../src/domain/memory'
import type { HypaV3Environment } from '../src/engine/memory/hypav3'
import { clearOriginalVectorStore, makeChatList, makeProjectParseChatML, makeRandomSequence, originalFetch, plain, projectEmbeddingEnv, projectRequestChatData, recordingTokenizer, settle, sumLength, World } from './helpers/memoryWorld'
import type { WorldControl } from './helpers/memoryWorld'
import { prepareOriginalDb } from './helpers/originalDb'

const origHypaV3 = await import('src/ts/process/memory/hypav3')
const origRequest = await import('src/ts/process/request/request')
const origStores = await import('src/ts/stores.svelte')
const projectParseChatML = await makeProjectParseChatML()

const savedFetch = globalThis.fetch
afterEach(() => {
  vi.stubGlobal('fetch', savedFetch)
  vi.restoreAllMocks()
})

interface Db {
  maxResponse: number
  // AGENTS.md 바꾸는 기능: 임베딩 모델은 custom 만. 원본도 hypaModel='custom' 으로 돌려 비교한다.
  hypaCustomSettings: { url: string, key: string, model: string }
  presetId: number
}
const DB_DEFAULT: Db = { maxResponse: 0, hypaCustomSettings: { url: 'http://embed.test/v1', key: '', model: '' }, presetId: 0 }

interface Scenario {
  exp?: boolean
  settings?: Record<string, unknown>
  db?: Partial<Db>
  chats: OpenAIChat[]
  currentTokens?: number
  maxContextTokens: number
  hypaV3Data?: unknown
  control?: Partial<WorldControl>
  seed?: number
}

// 요청 횟수 제한에 걸려 기다리지 않도록 크게 둔다(원본 TaskRateLimiter 가 분당 횟수를 넘으면 기다린다).
const FAST = { summarizationRequestsPerMinute: 1000, embeddingRequestsPerMinute: 1000 }
const settingsOf = (s: Scenario) => ({ ...FAST, ...s.settings, useExperimentalImpl: !!s.exp })

async function prepareOriginal(s: Scenario, world: World) {
  const db = { ...DB_DEFAULT, ...s.db }
  const preset = origHypaV3.createHypaV3Preset('test', settingsOf(s))
  await prepareOriginalDb({ maxResponse: db.maxResponse, hypaModel: 'custom', hypaCustomSettings: structuredClone(db.hypaCustomSettings), subModel: 'sub', hypaV3Presets: [preset], hypaV3PresetId: db.presetId, usePlainFetch: true })
  Object.assign(world.control, s.control)
  vi.stubGlobal('fetch', originalFetch(world))
  vi.spyOn(origRequest, 'requestChatData').mockImplementation((async (arg: any, mode: any) => world.chat(JSON.parse(JSON.stringify(arg)), mode)) as any)
}

async function runOriginal(s: Scenario) {
  await clearOriginalVectorStore()
  const world = new World()
  await prepareOriginal(s, world)
  const rnd = makeRandomSequence(s.seed ?? 7)
  let randomCalls = 0
  vi.spyOn(Math, 'random').mockImplementation(() => { randomCalls += 1; return rnd() })
  let first = true
  const unsub = origStores.hypaV3ProgressStore.subscribe((v: any) => {
    if (first) { first = false; return }
    world.events.push({ kind: 'progress', value: { ...v } })
  })
  try {
    const chats = structuredClone(s.chats)
    const room: any = { hypaV3Data: structuredClone(s.hypaV3Data) }
    const result = await settle(() => origHypaV3.hypaMemoryV3(chats, s.currentTokens ?? sumLength(s.chats), s.maxContextTokens, room, { name: 'Char', type: 'character' } as any, recordingTokenizer(world) as any))
    return { result: plain(result), chatsAfter: plain(chats), roomAfter: plain(room), events: plain(world.events), randomCalls }
  } finally {
    unsub()
    vi.restoreAllMocks()
  }
}

function projectEnv(s: Scenario, world: World, rnd: () => number): HypaV3Environment {
  const db = { ...DB_DEFAULT, ...s.db }
  const dbValue = {
    maxResponse: db.maxResponse, subModel: 'sub', hypaModel: 'custom',
    hypaV3Presets: [projectCreatePreset('test', settingsOf(s))], hypaV3PresetId: db.presetId,
  }
  return {
    getDb: () => dbValue as any,
    embedding: projectEmbeddingEnv(world, { hypaModel: 'custom', hypaCustomSettings: structuredClone(db.hypaCustomSettings) }),
    requestChatData: projectRequestChatData(world),
    parseChatML: projectParseChatML,
    random: { random: rnd },
    clock: steppingClock(),
    setProgress: (v) => { world.events.push({ kind: 'progress', value: { ...v } }) },
  }
}

async function runProject(s: Scenario) {
  const world = new World()
  Object.assign(world.control, s.control)
  const rnd = makeRandomSequence(s.seed ?? 7)
  let randomCalls = 0
  const env = projectEnv(s, world, () => { randomCalls += 1; return rnd() })
  const chats = structuredClone(s.chats)
  const room: any = { hypaV3Data: structuredClone(s.hypaV3Data) }
  const result = await settle(() => projectHypaV3(env, chats, s.currentTokens ?? sumLength(s.chats), s.maxContextTokens, room, recordingTokenizer(world)))
  return { result: plain(result), chatsAfter: plain(chats), roomAfter: plain(room), events: plain(world.events), randomCalls }
}

async function same(s: Scenario) {
  const o = await runOriginal(s)
  const p = await runProject(s)
  expect(p.result).toEqual(o.result)
  expect(p.chatsAfter).toEqual(o.chatsAfter)
  expect(p.roomAfter).toEqual(o.roomAfter)
  expect(p.events).toEqual(o.events)
  expect(p.randomCalls).toBe(o.randomCalls)
  return o
}

const kinds = (o: { events: any[] }, kind: string) => o.events.filter((e) => e.kind === kind)
const okOf = (o: { result: any }) => o.result.ok
const memoryOf = (o: { result: any }): SerializableHypaV3Data => o.result.ok.memory

const CHATS = makeChatList(30, 60)
const TOTAL = sumLength(CHATS)
const EMPTY_MEMORY = '<Past Events Summary>\n\n</Past Events Summary>'.length

// 직접 쓴 저장 데이터(chatMemos 는 채팅 memo 이다)
function saved(over: Partial<SerializableHypaV3Data> = {}): SerializableHypaV3Data {
  return {
    summaries: [
      { text: 'Early story: apple pie.\n\nThey baked a pie.', chatMemos: ['m0', 'm1', 'm2'], isImportant: false, tags: [] },
      { text: 'Important vow: never forget.', chatMemos: ['m3', 'm4'], isImportant: true, categoryId: 'c1', tags: ['vow'] },
      { text: 'Middle story: banana bread.\n\nThey ate bread.', chatMemos: ['m5', 'm6', 'm7'], isImportant: false, tags: [] },
      { text: 'Late story: a long trip.', chatMemos: ['m8', 'm9'], isImportant: false, tags: [] },
    ],
    categories: [{ id: 'c1', name: 'Vows' }],
    ...over,
  } as SerializableHypaV3Data
}

for (const exp of [false, true]) {
  const label = exp ? '실험 구현(Exp)' : '기본 구현(Main)'
  const base = (s: Scenario): Scenario => ({ exp, ...s })

  describe(`hypaMemoryV3 ${label}: 원본과 같은 결과`, () => {
    describe('요약이 필요 없는 채팅', () => {
      it('한도가 넉넉하다', async () => {
        const o = await same(base({ chats: CHATS, maxContextTokens: 100000 }))
        expect(kinds(o, 'chat').length).toBe(0)
      })
      for (const n of [0, 1, 2, 3, 5]) {
        it(`짧은 채팅 ${n}개`, async () => {
          await same(base({ chats: makeChatList(n, 60), maxContextTokens: 100000 }))
        })
      }
    })

    describe('토큰 한도 경계', () => {
      it('빈 기억 글만 들어가면 딱 맞는다 / 1 모자란다', async () => {
        await same(base({ chats: CHATS, maxContextTokens: TOTAL + EMPTY_MEMORY }))
        await same(base({ chats: CHATS, maxContextTokens: TOTAL + EMPTY_MEMORY - 1 }))
        await same(base({ chats: CHATS, maxContextTokens: TOTAL + EMPTY_MEMORY + 1 }))
      })
      it('한도가 기억 예약분만큼 모자란다', async () => {
        for (const max of [TOTAL, TOTAL - 100, TOTAL - 400, 1000, 800, 600]) await same(base({ chats: CHATS, maxContextTokens: max }))
      })
      it('아주 긴 채팅', async () => {
        const o = await same(base({ chats: makeChatList(120, 70), maxContextTokens: 1500 }))
        expect(kinds(o, 'chat').length).toBeGreaterThan(3)
      })
      it('요약할 수 없을 만큼 한도가 작다', async () => {
        const o = await same(base({ chats: CHATS, maxContextTokens: 100 }))
        expect(okOf(o).error).toBeDefined()
      })
      it('queryChatCount 개 이하만 남았다', async () => {
        await same(base({ chats: makeChatList(3, 60), maxContextTokens: 100 }))
        await same(base({ chats: makeChatList(4, 60), maxContextTokens: 100 }))
      })
      it('maxResponse 를 뺀다', async () => {
        await same(base({ db: { maxResponse: 150 }, chats: CHATS, maxContextTokens: 1000 }))
        await same(base({ db: { maxResponse: 150 }, chats: CHATS, maxContextTokens: TOTAL }))
      })
      it('currentTokens 를 따로 준다', async () => {
        await same(base({ chats: CHATS, currentTokens: 1500, maxContextTokens: 1000 }))
        await same(base({ chats: CHATS, currentTokens: 100, maxContextTokens: 1000 }))
      })
      it('memoryTokensRatio, extraSummarizationRatio', async () => {
        for (const settings of [{ memoryTokensRatio: 0.1 }, { memoryTokensRatio: 0.5 }, { memoryTokensRatio: 0 }, { extraSummarizationRatio: 0.2 }, { extraSummarizationRatio: 0.5, memoryTokensRatio: 0.3 }]) {
          await same(base({ settings, chats: CHATS, maxContextTokens: 1000 }))
        }
      })
    })

    describe('설정', () => {
      it('최근과 비슷한 기억 비율의 합이 1 을 넘으면 오류', async () => {
        const o = await same(base({ settings: { recentMemoryRatio: 0.6, similarMemoryRatio: 0.5 }, chats: CHATS, maxContextTokens: 1000 }))
        expect(okOf(o).error).toContain('greater than 1')
      })
      it('비율 조합: 최근만, 비슷한 것만, 무작위만, 셋 다', async () => {
        const settingsList = [
          { recentMemoryRatio: 1, similarMemoryRatio: 0 },
          { recentMemoryRatio: 0, similarMemoryRatio: 1 },
          { recentMemoryRatio: 0, similarMemoryRatio: 0 },
          { recentMemoryRatio: 0.3, similarMemoryRatio: 0.3 },
          { recentMemoryRatio: 0.5, similarMemoryRatio: 0.5 },
        ]
        for (const settings of settingsList) {
          for (const seed of [1, 2, 3]) {
            await same(base({ settings, seed, chats: CHATS, maxContextTokens: 1000 }))
          }
        }
      })
      it('maxChatsPerSummary, queryChatCount', async () => {
        for (const settings of [{ maxChatsPerSummary: 1 }, { maxChatsPerSummary: 2 }, { maxChatsPerSummary: 20 }, { queryChatCount: 1 }, { queryChatCount: 6 }, { maxChatsPerSummary: 3, queryChatCount: 5 }]) {
          await same(base({ settings, chats: CHATS, maxContextTokens: 1000 }))
        }
      })
      it('doNotSummarizeUserMessage', async () => {
        await same(base({ settings: { doNotSummarizeUserMessage: true }, chats: CHATS, maxContextTokens: 1000 }))
      })
      it('enableSimilarityCorrection: 최근 채팅을 요약해 검색어에 더한다', async () => {
        const o = await same(base({ settings: { enableSimilarityCorrection: true }, chats: CHATS, maxContextTokens: 1000 }))
        expect(kinds(o, 'chat').length).toBeGreaterThan(0)
        await same(base({ settings: { enableSimilarityCorrection: true, queryChatCount: 1 }, chats: CHATS, maxContextTokens: 1000 }))
      })
      // 기본 글, 정규식 글(/.../플래그), 잘못된 정규식, 빈 문자열, 보통 글, 묶는 괄호가 있는 정규식
      for (const sep of ['\\n\\n', '/\\n\\n/g', '/[.]\\s/', '[', '', 'alpha', '/(\\n)/']) {
        it(`summaryChunkSeparator ${JSON.stringify(sep)}`, async () => {
          await same(base({ settings: { summaryChunkSeparator: sep }, chats: CHATS, maxContextTokens: 1000, hypaV3Data: saved() }))
        })
      }
      it('요약 프롬프트: {{slot}} 이 있는 것, ChatML, 없는 것', async () => {
        for (const prompt of ['Please summarize: {{slot}} -- thanks', '<|im_start|>system\nYou summarize.<|im_end|>\n<|im_start|>user\n{{slot}}<|im_end|>', '  ', 'Just summarize it.']) {
          await same(base({ settings: { summarizationPrompt: prompt }, chats: CHATS, maxContextTokens: 1000 }))
        }
      })
      it('임베딩 서버 설정(custom): 주소 끝 /embeddings, 키, 요청 모델 이름', async () => {
        for (const hypaCustomSettings of [
          { url: 'http://embed.test/v1', key: '', model: '' },
          { url: ' http://embed.test/v1/embeddings ', key: ' key1 ', model: ' model1 ' },
        ]) {
          await same(base({ db: { hypaCustomSettings }, chats: CHATS, maxContextTokens: 1000, hypaV3Data: saved() }))
        }
      })
      it('서버 주소가 비어 있으면 같은 오류', async () => {
        await same(base({ db: { hypaCustomSettings: { url: '', key: '', model: '' } }, chats: CHATS, maxContextTokens: 1000, hypaV3Data: saved() }))
      })
      it('요청 횟수 제한과 동시 실행 수', async () => {
        await same(base({ settings: { summarizationMaxConcurrent: 3, embeddingMaxConcurrent: 2 }, chats: CHATS, maxContextTokens: 1000 }))
        await same(base({ settings: { summarizationMaxConcurrent: 1, embeddingMaxConcurrent: 5, summarizationRequestsPerMinute: 10, embeddingRequestsPerMinute: 10 }, chats: CHATS, maxContextTokens: 1000 }))
      })
      it('프리셋 번호가 없는 것: 같은 오류', async () => {
        const o = await same(base({ db: { presetId: 3 }, chats: CHATS, maxContextTokens: 1000 }))
        expect(o.result).toEqual({ err: 'error:Preset not found. Please select a valid preset.' })
      })
    })

    describe('채팅 내용', () => {
      it('NewChat, 예시 채팅, 빈 채팅이 섞여 있다', async () => {
        const chats = makeChatList(30, 60)
        chats[0].memo = 'NewChat'
        chats[1].memo = 'NewChatExample'
        chats[2].name = 'example_user'
        chats[3].name = 'example_assistant'
        chats[4].content = ''
        chats[5].content = ' \n '
        await same(base({ chats, maxContextTokens: 1000 }))
      })
      it('그림 표시({{inlay::...}})는 요약 요청에서 [Image] 로 바뀐다', async () => {
        const chats = makeChatList(30, 60)
        chats[2].content = 'look {{inlay::img1.png}} and {{inlayed::img2}} and {{inlayeddata::abc}} done'
        chats[3].content = 'text {{inlay::}} {{other::x}}'
        const o = await same(base({ chats, maxContextTokens: 1000 }))
        expect(JSON.stringify(kinds(o, 'chat'))).toContain('[Image]')
      })
      it('한국어 채팅', async () => {
        const chats = makeChatList(30, 40).map((c, i) => ({ ...c, content: `${i}번째 대화입니다. 오늘은 날씨가 좋네요. 같이 산책하러 갈까요?` }))
        await same(base({ chats, maxContextTokens: 1000, hypaV3Data: saved() }))
      })
      it('memo 가 없는 채팅', async () => {
        const chats = makeChatList(30, 60).map((c) => ({ ...c, memo: undefined })) as any
        await same(base({ chats, maxContextTokens: 1000 }))
      })
    })

    describe('요약 요청 오류', () => {
      for (const failAt of [[1], [2], [3]]) {
        it(`요약 요청 ${failAt.join(',')}번째 실패`, async () => {
          const o = await same(base({ chats: CHATS, maxContextTokens: 1000, control: { failSummaryAt: failAt } }))
          expect(okOf(o).error).toContain('Summarization failed')
        })
      }
      it('빈 답, <Thoughts> 만 있는 답, <Thoughts> 가 섞인 답', async () => {
        const o = await same(base({ chats: CHATS, maxContextTokens: 1000, control: { emptySummaryAt: [1] } }))
        expect(okOf(o).error).toContain('Empty summary returned')
        await same(base({ chats: CHATS, maxContextTokens: 1000, control: { thoughtsSummaryAt: [1, 2] } }))
      })
      it('검색어 요약(enableSimilarityCorrection)이 실패한다', async () => {
        await same(base({ settings: { enableSimilarityCorrection: true }, chats: CHATS, maxContextTokens: 1000, hypaV3Data: saved(), control: { failSummaryAt: [1] } }))
      })
      it('임베딩 요청이 실패하면 같은 오류', async () => {
        const o = await same(base({ chats: CHATS, maxContextTokens: 1000, hypaV3Data: saved(), control: { failEmbedAt: [1] } }))
        expect(okOf(o).error).toContain('Similarity search failed')
        await same(base({ chats: CHATS, maxContextTokens: 1000, hypaV3Data: saved(), control: { failEmbedAt: [2] } }))
      })
    })

    describe('저장된 기억을 이어서 처리한다', () => {
      it('이전 처리 결과를 받아 채팅이 늘어난 뒤 이어간다', async () => {
        const first = await same(base({ chats: CHATS, maxContextTokens: 1000 }))
        const mem1 = memoryOf(first)
        expect(mem1.summaries.length).toBeGreaterThan(0)
        const more = [...CHATS, ...makeChatList(20, 60, 'n')]
        const second = await same(base({ chats: more, maxContextTokens: 1000, hypaV3Data: mem1 }))
        expect(memoryOf(second).summaries.length).toBeGreaterThanOrEqual(mem1.summaries.length)
        const even = [...more, ...makeChatList(20, 60, 'k')]
        await same(base({ chats: even, maxContextTokens: 1000, hypaV3Data: memoryOf(second) }))
      })
      it('저장된 기억이 있고 채팅이 그대로이다(요약 요청 없음)', async () => {
        const first = await same(base({ chats: CHATS, maxContextTokens: 1000 }))
        const again = await same(base({ chats: CHATS, maxContextTokens: 1000, hypaV3Data: memoryOf(first) }))
        expect(kinds(again, 'chat').length).toBe(0)
      })
      it('직접 쓴 저장 데이터: 중요 요약, 최근, 비슷한 것, 무작위', async () => {
        for (const seed of [1, 2, 3, 4]) {
          await same(base({ seed, chats: CHATS, maxContextTokens: 1000, hypaV3Data: saved() }))
        }
        await same(base({ chats: CHATS, maxContextTokens: 100000, hypaV3Data: saved() }))
      })
      it('저장된 기억 요약이 한도보다 훨씬 많다', async () => {
        const summaries = Array.from({ length: 40 }, (_, i) => ({
          text: `Summary number ${i} about topic ${i % 5}.\n\nMore detail ${i}.`,
          chatMemos: [`m${i}`], isImportant: i % 9 === 0, tags: [],
        }))
        for (const seed of [1, 5]) {
          await same(base({ seed, chats: makeChatList(60, 60), maxContextTokens: 1200, hypaV3Data: { summaries } }))
        }
      })
      it('중요 요약이 예약분보다 많다', async () => {
        const summaries = Array.from({ length: 10 }, (_, i) => ({ text: `Important number ${i} with some text`, chatMemos: [`m${i}`], isImportant: true, tags: [] }))
        await same(base({ chats: CHATS, maxContextTokens: 1000, hypaV3Data: { summaries } }))
      })
      it('채팅이 사라진 요약(고아 요약): 지운다 / preserveOrphanedMemory 로 남긴다', async () => {
        const other = makeChatList(30, 60).map((c, i) => (i < 4 ? { ...c, memo: 'z' + i } : c))
        await same(base({ chats: other, maxContextTokens: 1000, hypaV3Data: saved() }))
        await same(base({ settings: { preserveOrphanedMemory: true }, chats: other, maxContextTokens: 1000, hypaV3Data: saved() }))
        const none = makeChatList(30, 60, 'q')
        await same(base({ chats: none, maxContextTokens: 1000, hypaV3Data: saved() }))
        await same(base({ settings: { preserveOrphanedMemory: true }, chats: none, maxContextTokens: 1000, hypaV3Data: saved() }))
      })
      it('저장 데이터에 옛 값과 표시 설정이 들어 있다', async () => {
        const data = saved({
          lastSelectedSummaries: [0, 1],
          metrics: { lastImportantSummaries: [1], lastRecentSummaries: [3], lastSimilarSummaries: [], lastRandomSummaries: [] },
          modalSettings: { displayMode: 'All', displayRangeFrom: 0, displayRangeTo: 5, displayRecentCount: 3, displayImportant: false, displaySelected: false },
        } as any)
        await same(base({ chats: CHATS, maxContextTokens: 1000, hypaV3Data: data }))
      })
      it('저장 데이터 chatMemos 에 null 이 있다(JSON 으로 저장되며 undefined 가 null 이 된 것)', async () => {
        const data = saved()
        data.summaries[0].chatMemos = [null as any, 'm1']
        await same(base({ chats: CHATS, maxContextTokens: 1000, hypaV3Data: data }))
        await same(base({ settings: { preserveOrphanedMemory: true }, chats: CHATS, maxContextTokens: 1000, hypaV3Data: data }))
      })
      it('빈 요약 목록', async () => {
        await same(base({ chats: CHATS, maxContextTokens: 1000, hypaV3Data: { summaries: [] } }))
      })
    })
  })
}

describe('hypaMemoryV3: 내보내는 나머지 함수', () => {
  const messages: OpenAIChat[] = [
    { role: 'user', content: 'Hello {{inlay::pic.png}} there' },
    { role: 'assistant', content: 'Hi\n\nsecond paragraph' },
  ]

  async function summarizeBoth(settings: Record<string, unknown>, isRe: boolean, control: Partial<WorldControl> = {}) {
    const s: Scenario = { settings, chats: [], maxContextTokens: 0, control }
    const oWorld = new World()
    await prepareOriginal(s, oWorld)
    const o = await settle(() => origHypaV3.summarize(structuredClone(messages), isRe))
    vi.restoreAllMocks()
    const pWorld = new World()
    Object.assign(pWorld.control, control)
    const p = await settle(() => projectSummarize(projectEnv(s, pWorld, Math.random), structuredClone(messages), isRe))
    expect(p).toEqual(o)
    expect(plain(pWorld.events)).toEqual(plain(oWorld.events))
    return { o, world: oWorld }
  }

  it('summarize: 기본 프롬프트와 다시 요약 프롬프트', async () => {
    await summarizeBoth({}, false)
    await summarizeBoth({}, true)
  })
  it('summarize: 사용자 프롬프트(빈 글, 공백, {{slot}}, ChatML)', async () => {
    for (const prompt of ['', '   ', 'Do: {{slot}}', '<|im_start|>system\nS<|im_end|>\n<|im_start|>user\n{{slot}}<|im_end|>']) {
      await summarizeBoth({ summarizationPrompt: prompt }, false)
      await summarizeBoth({ reSummarizationPrompt: prompt }, true)
    }
  })
  it('summarize: 요청 실패, 빈 답, <Thoughts> 만 있는 답', async () => {
    const f = await summarizeBoth({}, false, { failSummaryAt: [1] })
    expect(f.o).toEqual({ err: 'error:boom#1' })
    const e = await summarizeBoth({}, false, { emptySummaryAt: [1] })
    expect(e.o).toEqual({ err: 'error:Empty summary returned' })
    await summarizeBoth({}, false, { thoughtsSummaryAt: [1] })
  })

  it('getCurrentHypaV3Preset: 고른 프리셋과 없는 번호', async () => {
    const presets = [origHypaV3.createHypaV3Preset('a', { maxChatsPerSummary: 2 }), origHypaV3.createHypaV3Preset('b', { queryChatCount: 5 })]
    const db: any = { hypaV3Presets: structuredClone(presets), hypaV3PresetId: 1 }
    await prepareOriginalDb({ hypaV3Presets: structuredClone(presets), hypaV3PresetId: 1 })
    expect(projectGetPreset(db)).toEqual(origHypaV3.getCurrentHypaV3Preset())
    for (const id of [5, -1]) {
      db.hypaV3PresetId = id
      await prepareOriginalDb({ hypaV3PresetId: id })
      expect(await settle(async () => projectGetPreset(db))).toEqual(await settle(async () => origHypaV3.getCurrentHypaV3Preset()))
    }
    delete db.hypaV3Presets
    expect(await settle(async () => projectGetPreset(db))).toEqual({ err: 'error:Preset not found. Please select a valid preset.' })
  })

  it('createHypaV3Preset: 기본값과 덮어쓰기 규칙(키가 없는 것, 값의 종류가 다른 것)', () => {
    const cases: unknown[] = [
      undefined, {}, { maxChatsPerSummary: 3 }, { maxChatsPerSummary: '3' }, { unknownKey: 1 }, { summaryChunkSeparator: '/x/' },
      { recentMemoryRatio: 0, similarMemoryRatio: 0.9, useExperimentalImpl: true }, null, [], [1, 2], 'text', { enableSimilarityCorrection: 1 },
      { alwaysToggleOn: true, queryChatCount: NaN },
    ]
    for (const c of cases) {
      expect(projectCreatePreset('n', c as any)).toEqual(origHypaV3.createHypaV3Preset('n', c as any))
    }
    expect(projectCreatePreset()).toEqual(origHypaV3.createHypaV3Preset())
  })

  it.todo('summarizationModel 이 subModel 이 아닌 값(브라우저 안 요약 모델): AGENTS.md 가 뺀 기능이라 비교하지 않는다. 원본은 webllm 으로 돌린다')
})
