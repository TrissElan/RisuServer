// 임베딩 처리기 교차 확인: 원본(reference/src/ts/process/memory/hypamemory.ts, hypamemoryv2.ts)을 hypaModel='custom' 으로
// 실제로 실행해 이 프로젝트(src/engine/memory/embedding)와 비교한다.
// AGENTS.md 바꾸는 기능: 임베딩 모델은 custom 만. 로컬 모델, ada, openai3small, openai3large, voyageContext3 는 비교하지 않는다.
// 같은 설정·같은 입력에 대해 (1) 바깥으로 나가는 요청(주소, 인증 머리, 본문), (2) 돌려주는 값, (3) 던지는 오류가 같은지 본다.
// 가짜로 바꾸는 것은 바깥 세계뿐이다: 네트워크(전역 fetch. 원본 globalFetch 는 usePlainFetch 로 이 길을 탄다)와
// 임베딩 서버의 응답. 저장소(localforage)는 진짜를 쓴다(happy-dom 의 저장소). 원본 함수는 바꾸지 않는다.
import localforage from 'localforage'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeEmbeddingServer, makeEnv } from '../src/engine/memory/embedding/embedding.testkit'
import { HypaProcesser as ProjectProcesser } from '../src/engine/memory/embedding/hypaProcesser'
import { HypaProcessorV2 as ProjectProcessorV2 } from '../src/engine/memory/embedding/hypaProcessorV2'
import * as projectSimilarity from '../src/engine/memory/embedding/similarity'
import type { EmbeddingSettings } from '../src/engine/memory/embedding/types'
import { prepareOriginalDb } from './helpers/originalDb'

const origV1 = await import('src/ts/process/memory/hypamemory')
const origV2 = await import('src/ts/process/memory/hypamemoryv2')

type Rec = { url: string, authorization?: string, body: any }

let origServer: ReturnType<typeof fakeEmbeddingServer>
const savedFetch = globalThis.fetch

beforeEach(async () => {
  origServer = fakeEmbeddingServer()
  vi.stubGlobal('fetch', async (url: any, init: any) => {
    const body = JSON.parse(init.body)
    const r = origServer.respond(String(url), init.headers?.Authorization, body)
    return new Response(JSON.stringify(r.data), { status: r.status })
  })
  await localforage.createInstance({ name: 'hypaVector' }).clear()
})

afterEach(() => {
  vi.stubGlobal('fetch', savedFetch)
})

const BASE: EmbeddingSettings = {
  hypaModel: 'custom',
  hypaCustomSettings: { url: 'http://emb.test/v1', key: '', model: '' },
}

// 같은 설정으로 원본 DB 와 이 프로젝트 환경을 만든다.
async function setup(over: Partial<EmbeddingSettings> = {}) {
  const settings: EmbeddingSettings = { ...BASE, ...over }
  await prepareOriginalDb({ ...structuredClone(settings), usePlainFetch: true })
  const project = makeEnv(structuredClone(settings))
  return { project, projectRequests: () => project.server.requests as Rec[], origRequests: () => origServer.requests as Rec[] }
}

async function settle<T>(fn: () => Promise<T>): Promise<{ ok: T } | { err: string }> {
  try {
    return { ok: await fn() }
  } catch (e) {
    return { err: (typeof e === 'string' ? 'string:' : 'error:') + (e instanceof Error ? e.message : String(e)) }
  }
}

const TEXTS = ['apple pie recipe', 'zzzz yyyy', 'apple tart recipe', '한국어 문장', 'banana bread']

describe('HypaProcesser: 원본과 같은 요청과 결과', () => {
  it('custom: addText, 검색', async () => {
    const s = await setup()
    const o = new origV1.HypaProcesser()
    const p = new ProjectProcesser(s.project.env)
    await o.addText(TEXTS)
    await p.addText(TEXTS)
    expect(s.projectRequests()).toEqual(s.origRequests())
    expect(s.origRequests().length).toBe(1)
    for (const q of ['apple pie recipe', 'banana', '한국어']) {
      expect(await p.similaritySearchScored(q)).toEqual(await o.similaritySearchScored(q))
      expect(await p.similaritySearch(q)).toEqual(await o.similaritySearch(q))
    }
    expect(s.projectRequests()).toEqual(s.origRequests())
    expect(p.vectors.map(v => v.content)).toEqual(o.vectors.map(v => v.content))
  })

  it('120개는 50개씩 세 번에 나눠 보낸다', async () => {
    const s = await setup()
    const texts = Array.from({ length: 120 }, (_, i) => `text number ${i}`)
    const o = new origV1.HypaProcesser()
    const p = new ProjectProcesser(s.project.env)
    await o.addText(texts)
    await p.addText(texts)
    expect(s.projectRequests()).toEqual(s.origRequests())
    expect(s.origRequests().map(r => r.body.input.length)).toEqual([50, 50, 20])
    expect(await p.similaritySearch('text number 7')).toEqual(await o.similaritySearch('text number 7'))
  })

  for (const [name, custom] of [
    ['주소 끝에 /embeddings 없음, 키와 모델', { url: ' http://emb.test:7997/v1/ ', key: ' key1 ', model: ' model1 ' }],
    ['주소 끝에 /embeddings 있음', { url: 'http://emb.test/embeddings', key: '', model: '' }],
    ['주소만', { url: 'http://emb.test', key: '', model: '' }],
  ] as const) {
    it(`custom: ${name}`, async () => {
      const s = await setup({ hypaModel: 'custom', hypaCustomSettings: { ...custom } })
      const o = new origV1.HypaProcesser()
      const p = new ProjectProcesser(s.project.env)
      await o.addText(TEXTS)
      await p.addText(TEXTS)
      expect(s.projectRequests()).toEqual(s.origRequests())
      expect(await p.similaritySearchScored('apple')).toEqual(await o.similaritySearchScored('apple'))
    })
  }

  it('custom: 두 번째 인자로 준 주소, 주소 없음 오류', async () => {
    const s = await setup({ hypaCustomSettings: { url: '', key: '', model: '' } })
    const o = new origV1.HypaProcesser('custom', ' http://arg.test/x ')
    const p = new ProjectProcesser(s.project.env, 'custom', ' http://arg.test/x ')
    await o.addText(['a'])
    await p.addText(['a'])
    expect(s.projectRequests()).toEqual(s.origRequests())
    const o2 = new origV1.HypaProcesser()
    const p2 = new ProjectProcesser(s.project.env)
    expect(await settle(() => p2.addText(['zz']))).toEqual(await settle(() => o2.addText(['zz'])))
    expect(await settle(() => p2.addText(['zz']))).toEqual({ err: 'error:Custom model requires a Custom Server URL' })
  })

  it('custom 모델 이름이 다르면 캐시를 따로 쓴다', async () => {
    const s = await setup({ hypaModel: 'custom', hypaCustomSettings: { url: 'http://emb.test', key: '', model: 'm1' } })
    const db = (await import('src/ts/storage/database.svelte')).getDatabase()
    const o1 = new origV1.HypaProcesser()
    const p1 = new ProjectProcesser(s.project.env)
    await o1.addText(['q'])
    await p1.addText(['q'])
    const o1b = new origV1.HypaProcesser()
    const p1b = new ProjectProcesser(s.project.env)
    await o1b.addText(['q'])
    await p1b.addText(['q'])
    db.hypaCustomSettings.model = 'm2'
    s.project.settings.hypaCustomSettings.model = 'm2'
    const o2 = new origV1.HypaProcesser()
    const p2 = new ProjectProcesser(s.project.env)
    await o2.addText(['q'])
    await p2.addText(['q'])
    expect(s.projectRequests()).toEqual(s.origRequests())
    expect(s.origRequests().length).toBe(2)
    expect(o1b.vectors.length).toBe(p1b.vectors.length)
    expect(o1b.vectors[0].alreadySaved).toBe(p1b.vectors[0].alreadySaved)
  })

  it('캐시: 두 번째 처리기는 저장된 것을 읽고 새 것만 요청한다', async () => {
    const s = await setup()
    const o1 = new origV1.HypaProcesser()
    const p1 = new ProjectProcesser(s.project.env)
    await o1.addText(['a', 'b'])
    await p1.addText(['a', 'b'])
    const o2 = new origV1.HypaProcesser()
    const p2 = new ProjectProcesser(s.project.env)
    await o2.addText(['b', 'c', 'a'])
    await p2.addText(['b', 'c', 'a'])
    expect(s.projectRequests()).toEqual(s.origRequests())
    expect(p2.vectors.map(v => [v.content, v.alreadySaved])).toEqual(o2.vectors.map(v => [v.content, v.alreadySaved]))
    expect(p2.vectors.map(v => Array.from(v.embedding))).toEqual(o2.vectors.map(v => Array.from(v.embedding)))
    await o2.addText(['a'])
    await p2.addText(['a'])
    expect(p2.vectors.map(v => v.content)).toEqual(o2.vectors.map(v => v.content))
  })

  it('testText', async () => {
    const s = await setup()
    const o = new origV1.HypaProcesser()
    const p = new ProjectProcesser(s.project.env)
    expect(await p.testText('hello')).toEqual(await o.testText('hello'))
    expect(await p.testText('hello')).toEqual(await o.testText('hello'))
    expect(s.projectRequests()).toEqual(s.origRequests())
    expect(s.origRequests().length).toBe(1)
  })

  it('요청 실패: 응답 데이터를 JSON 글자로 던진다', async () => {
    const s = await setup()
    origServer.control.fail = { status: 401, data: { error: { message: 'bad key' } } }
    s.project.server.control.fail = { status: 401, data: { error: { message: 'bad key' } } }
    const o = new origV1.HypaProcesser()
    const p = new ProjectProcesser(s.project.env)
    const a = await settle(() => p.addText(['x']))
    const b = await settle(() => o.addText(['x']))
    expect(a).toEqual(b)
    expect(a).toEqual({ err: 'string:{"error":{"message":"bad key"}}' })
    expect(s.projectRequests()).toEqual(s.origRequests())
  })

  it('유사도 함수 두 개(similarity, cosineSimilarity)', () => {
    const cases: [number[], number[]][] = [[[1, 2, 3], [4, 5, 6]], [[0.1, -0.2, 0.3], [0.3, 0.2, -0.1]], [[0, 0], [1, 1]]]
    for (const [a, b] of cases) {
      expect(projectSimilarity.similarity(a, b)).toEqual(origV1.similarity(a, b))
      expect(projectSimilarity.cosineSimilarity(a, b)).toEqual(origV1.cosineSimilarity(a, b))
    }
    const f = new Float32Array([0.25, 0.5])
    expect(projectSimilarity.similarity(f, [1, 2])).toEqual(origV1.similarity(f, [1, 2]))
  })
})

describe('HypaProcessorV2: 원본과 같은 요청과 결과', () => {
  // 여러 묶음을 동시에 보내므로(최대 5개) 응답이 끝나는 순서, 곧 Map 에 들어가는 순서는 양쪽 모두 매번 다를 수 있다. 내용 비교는 키 순서로 맞춰서 한다.
  const summarize = (m: Map<string, any>) => [...m.entries()].map(([k, v]) => [k, v.id, v.content, Array.from(v.embedding), v.metadata]).sort((a, b) => (a[0] as string) < (b[0] as string) ? -1 : (a[0] as string) > (b[0] as string) ? 1 : 0)
  const scoredSummary = (r: [any, number][][]) => r.map(list => list.map(([v, score]) => [v.id, v.content, score]))

  it('addTexts, 검색(중복 검색어), 캐시', async () => {
    const s = await setup()
    const o = new origV2.HypaProcessorV2<string>()
    const p = new ProjectProcessorV2<string>(s.project.env)
    const items = TEXTS.map((content, i) => ({ id: 'id' + i, content, metadata: i % 2 ? 'odd' : 'even' }))
    await o.addTexts(items)
    await p.addTexts(items)
    expect(s.projectRequests()).toEqual(s.origRequests())
    expect(summarize(p.vectors)).toEqual(summarize(o.vectors))
    const queries = ['apple', 'banana', 'apple', TEXTS[1]]
    expect(scoredSummary(await p.similaritySearchScoredBatch(queries))).toEqual(scoredSummary(await o.similaritySearchScoredBatch(queries)))
    expect(s.projectRequests()).toEqual(s.origRequests())
    expect(scoredSummary([await p.similaritySearchScored('apple')])).toEqual(scoredSummary([await o.similaritySearchScored('apple')]))
    expect(await p.similaritySearchScoredBatch([])).toEqual(await o.similaritySearchScoredBatch([]))

    const o2 = new origV2.HypaProcessorV2<string>()
    const p2 = new ProjectProcessorV2<string>(s.project.env)
    const items2 = [...items.slice(0, 2).map(i => ({ ...i, id: 'n' + i.id, metadata: 'new' })), { id: 'x', content: 'fresh text', metadata: 'new' }]
    await o2.addTexts(items2)
    await p2.addTexts(items2)
    expect(s.projectRequests()).toEqual(s.origRequests())
    expect(summarize(p2.vectors)).toEqual(summarize(o2.vectors))
  })

  it('120개는 50개씩 나눠 보낸다', async () => {
    const s = await setup()
    const o = new origV2.HypaProcessorV2<null>()
    const p = new ProjectProcessorV2<null>(s.project.env)
    const items = Array.from({ length: 120 }, (_, i) => ({ id: 'i' + i, content: `chunk ${i}` }))
    await o.addTexts(items)
    await p.addTexts(items)
    expect(s.projectRequests()).toEqual(s.origRequests())
    expect(s.origRequests().map(r => r.body.input.length)).toEqual([50, 50, 20])
    expect(summarize(p.vectors)).toEqual(summarize(o.vectors))
  })

  it('옵션: customEmbeddingUrl 을 넘길 때', async () => {
    const s = await setup({ hypaModel: 'custom', hypaCustomSettings: { url: 'http://base.test', key: 'k', model: 'mm' } })
    const opt = { model: 'custom' as const, customEmbeddingUrl: 'http://opt.test/v2' }
    const o = new origV2.HypaProcessorV2<null>(opt)
    const p = new ProjectProcessorV2<null>(s.project.env, opt)
    await o.addTexts([{ id: '1', content: 'a' }])
    await p.addTexts([{ id: '1', content: 'a' }])
    expect(s.projectRequests()).toEqual(s.origRequests())
    expect(s.origRequests()[0].url).toBe('http://opt.test/v2/embeddings')
  })

  it('요청 실패와 잘못된 응답: 같은 오류 문구', async () => {
    const s = await setup()
    origServer.control.fail = { status: 500, data: { message: 'down' } }
    s.project.server.control.fail = { status: 500, data: { message: 'down' } }
    const o = new origV2.HypaProcessorV2<null>()
    const p = new ProjectProcessorV2<null>(s.project.env)
    const a = await settle(() => p.addTexts([{ id: '1', content: 'a' }]))
    const b = await settle(() => o.addTexts([{ id: '1', content: 'a' }]))
    expect(a).toEqual(b)
    expect(a).toEqual({ err: 'error:{"message":"down"}' })

    const s3 = await setup({ hypaCustomSettings: { url: '', key: '', model: '' } })
    const o3 = new origV2.HypaProcessorV2<null>()
    const p3 = new ProjectProcessorV2<null>(s3.project.env)
    expect(await settle(() => p3.addTexts([{ id: '1', content: 'a' }]))).toEqual(await settle(() => o3.addTexts([{ id: '1', content: 'a' }])))
  })

  // 프로젝트는 hypaModel 이 무엇이든 custom 으로 요청한다. 원본을 hypaModel='custom' 으로 돌린 것과 같아야 한다.
  it('프로젝트 쪽 설정에 다른 모델 값(MiniLM, openai3small, voyageContext3, 빈 값)이 있어도 원본 custom 과 같은 요청', async () => {
    for (const other of ['MiniLM', 'openai3small', 'voyageContext3', ''] as const) {
      const custom = { url: 'http://emb.test/v1', key: ' k ', model: ' mm ' }
      await setup({ hypaModel: 'custom', hypaCustomSettings: custom })
      const project = makeEnv({ hypaModel: other as any, hypaCustomSettings: { ...custom } })
      const o = new origV2.HypaProcessorV2<null>()
      const p = new ProjectProcessorV2<null>(project.env)
      const o1 = new origV1.HypaProcesser()
      const p1 = new ProjectProcesser(project.env)
      await o.addTexts([{ id: '1', content: 'a' }])
      await p.addTexts([{ id: '1', content: 'a' }])
      await o1.addText(['b'])
      await p1.addText(['b'])
      expect(project.server.requests).toEqual(origServer.requests)
      expect(origServer.requests.length).toBe(2)
      expect(origServer.requests[0].authorization).toBe('Bearer k')
      expect(origServer.requests[0].body).toEqual({ input: ['a'], model: 'mm' })
      origServer.requests.length = 0
      await localforage.createInstance({ name: 'hypaVector' }).clear()
    }
  })

  // 원본은 값이 비면 'MiniLM' 으로 채워 로컬 모델 갈래로 간다. 프로젝트는 AGENTS.md 바꾸는 기능에 따라 custom 으로 한다(이 필드 하나만 다르다).
  it('값이 비었을 때: 원본은 MiniLM, 프로젝트는 custom (바꾸는 기능)', async () => {
    const s = await setup({ hypaModel: '' as any })
    expect(new origV2.HypaProcessorV2<null>().options.model).toBe('MiniLM')
    expect(new ProjectProcessorV2<null>(s.project.env).options.model).toBe('custom')
    expect(new origV1.HypaProcesser().model).toBe('MiniLM')
    expect(new ProjectProcesser(s.project.env).model).toBe('custom')
  })
})
