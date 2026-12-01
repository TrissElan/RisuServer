import { describe, expect, it } from 'vitest'
import { HypaProcessorV2 } from './hypaProcessorV2'
import { fakeVector, makeEnv, steppingClock } from './embedding.testkit'
import { TaskRateLimiter } from '../../../shared/taskRateLimiter'

describe('HypaProcessorV2', () => {
    it('기본 옵션은 설정에서 읽고, 넘긴 옵션이 덮는다. 모델은 언제나 custom', () => {
        const { env } = makeEnv({ hypaModel: 'openai3large', hypaCustomSettings: { url: ' http://u ', key: '', model: '' } })
        const a = new HypaProcessorV2(env)
        expect(a.options.model).toBe('custom')
        expect(a.options.customEmbeddingUrl).toBe('http://u')
        expect(a.options.rateLimiter).toBeInstanceOf(TaskRateLimiter)
        expect(new HypaProcessorV2(env, { model: 'ada' }).options.model).toBe('custom')
        expect(new HypaProcessorV2(env, { customEmbeddingUrl: 'http://o' }).options.customEmbeddingUrl).toBe('http://o')
        expect(new HypaProcessorV2(makeEnv({ hypaModel: '' as any }).env).options.model).toBe('custom')
    })

    it('hypaModel 에 다른 값(MiniLM, openai3small, voyageContext3)이 들어 있어도 custom 서버로 요청이 나간다', async () => {
        for (const m of ['MiniLM', 'openai3small', 'voyageContext3', '', 'nope'] as const) {
            const { env, server } = makeEnv({ hypaModel: m as any, hypaCustomSettings: { url: 'http://h/v1', key: 'k', model: 'mm' } })
            await new HypaProcessorV2<null>(env).addTexts([{ id: '1', content: 'a' }])
            expect(server.requests).toEqual([{ url: 'http://h/v1/embeddings', authorization: 'Bearer k', body: { input: ['a'], model: 'mm' } }])
        }
    })

    it('addTexts: 50개씩 나눠 보내고 id 로 벡터를 쌓는다', async () => {
        const { env, server } = makeEnv()
        const p = new HypaProcessorV2<string>(env)
        const items = Array.from({ length: 70 }, (_, i) => ({ id: 'id' + i, content: 'c' + i, metadata: 'm' }))
        await p.addTexts(items)
        expect(server.requests.map(r => r.body.input.length).sort()).toEqual([20, 50])
        expect(p.vectors.size).toBe(70)
        expect(p.vectors.get('id3')).toEqual({ id: 'id3', content: 'c3', embedding: fakeVector('c3'), metadata: 'm' })
    })

    it('같은 글은 캐시에서 읽고 메타데이터는 새로 붙인다', async () => {
        const { env, server } = makeEnv()
        await new HypaProcessorV2<string>(env).addTexts([{ id: 'a', content: 'x', metadata: 'm1' }])
        const p = new HypaProcessorV2<string>(env)
        await p.addTexts([{ id: 'b', content: 'x', metadata: 'm2' }])
        expect(server.requests.length).toBe(1)
        expect(p.vectors.get('b')!.metadata).toBe('m2')
        expect(p.vectors.get('b')!.embedding).toEqual(fakeVector('x'))
    })

    it('similaritySearchScoredBatch: 검색어는 저장하지 않고, 코사인 유사도 내림차순, 중복 검색어는 한 번만 요청', async () => {
        const { env, server } = makeEnv()
        const p = new HypaProcessorV2<null>(env)
        await p.addTexts([
            { id: '1', content: 'apple pie' }, { id: '2', content: 'zzzz' }, { id: '3', content: 'apple tart' },
        ])
        server.requests.length = 0
        const res = await p.similaritySearchScoredBatch(['apple', 'zz', 'apple'])
        expect(server.requests.length).toBe(1)
        expect(server.requests[0].body.input).toEqual(['apple', 'zz'])
        expect(p.vectors.size).toBe(3)
        expect(res.length).toBe(3)
        expect(res[0]).toBe(res[2])
        expect(res[0].map(r => r[1])).toEqual([...res[0].map(r => r[1])].sort((a, b) => b - a))
        expect(await p.similaritySearchScoredBatch([])).toEqual([])
        // 이미 저장한 글을 검색어로 쓰면 캐시에서 읽어 요청하지 않고, 유사도는 1 이다
        server.requests.length = 0
        const same = await p.similaritySearchScored('zzzz')
        expect(server.requests.length).toBe(0)
        expect(same[0][0].id).toBe('2')
        expect(same[0][1]).toBeCloseTo(1, 12)
    })

    it('실패하면 취소된 것이 아닌 첫 오류를 던진다', async () => {
        const { env, server } = makeEnv()
        server.control.fail = { status: 500, data: 'boom' }
        const p = new HypaProcessorV2<null>(env)
        await expect(p.addTexts([{ id: '1', content: 'a' }])).rejects.toThrow('"boom"')
    })

    it('응답에 data 가 없으면 오류', async () => {
        const { env, server } = makeEnv()
        server.control.fail = undefined
        const clock = steppingClock()
        const p = new HypaProcessorV2<null>(env, { rateLimiter: new TaskRateLimiter(() => clock.now()) })
        const orig = env.http.globalFetch
        env.http.globalFetch = async () => ({ ok: true, data: {}, headers: {}, status: 200 })
        await expect(p.addTexts([{ id: '1', content: 'a' }])).rejects.toThrow('{}')
        env.http.globalFetch = async () => ({ ok: true, data: { data: [{}] }, headers: {}, status: 200 })
        await expect(p.addTexts([{ id: '1', content: 'a' }])).rejects.toThrow('No embeddings found in the response.')
        env.http.globalFetch = orig
        expect(server.requests.length).toBe(0)
    })

    it('progressCallback 은 요청 대기열이 바뀔 때 불린다', async () => {
        const { env } = makeEnv()
        const p = new HypaProcessorV2<null>(env)
        const seen: number[] = []
        p.progressCallback = n => seen.push(n)
        await p.addTexts([{ id: '1', content: 'a' }])
        expect(seen).toEqual([1, 0])
    })

    it('custom 은 모델 이름을 캐시 키에 붙이고, 주소가 없으면 오류', async () => {
        const a = makeEnv({ hypaCustomSettings: { url: 'http://h', key: 'k', model: 'm' } })
        await new HypaProcessorV2<null>(a.env).addTexts([{ id: '1', content: 'a' }])
        expect(a.server.requests[0]).toEqual({ url: 'http://h/embeddings', authorization: 'Bearer k', body: { input: ['a'], model: 'm' } })
        const keys = await a.blobStore.keys()
        expect(keys.length).toBe(1)
        const b = makeEnv({ hypaCustomSettings: { url: '', key: '', model: '' } })
        await expect(new HypaProcessorV2<null>(b.env).addTexts([{ id: '1', content: 'a' }])).rejects.toThrow('Custom model requires a Custom Server URL')
    })

    // 저장을 시작한 차례의 반대로 끝나는 저장소. 원본 저장소(localforage)는 시작한 순서대로 끝난다.
    // 타이머 없이, 같은 차례에 시작된 저장을 모아 두었다가 거꾸로 푼다(미뤄 둔 Promise).
    function useLateFinishingStore(blobStore: ReturnType<typeof makeEnv>['blobStore']) {
        const pending: { key: string, data: Uint8Array, resolve: () => void }[] = []
        let scheduled = false
        const flush = () => {
            scheduled = false
            for (const item of pending.splice(0).reverse()) {
                blobStore.map.set(item.key, item.data)
                item.resolve()
            }
        }
        blobStore.set = (key, data) => new Promise<void>(resolve => {
            pending.push({ key, data, resolve })
            if (!scheduled) {
                scheduled = true
                queueMicrotask(flush)
            }
        })
    }

    // 원본: reference/src/ts/process/memory/hypamemoryv2.ts:299-337 (저장 순서가 글의 순서)
    it('저장이 끝나는 순서와 상관없이 vectors 는 글의 순서다', async () => {
        const { env, blobStore } = makeEnv()
        useLateFinishingStore(blobStore)
        const p = new HypaProcessorV2<null>(env)
        const texts = Array.from({ length: 120 }, (_, i) => ({ id: `i${i}`, content: `chunk ${i}` }))
        await p.addTexts(texts)
        expect([...p.vectors.keys()]).toEqual(texts.map(t => t.id))
    })

    it('점수가 같으면 검색 결과는 글의 순서다', async () => {
        const { env, blobStore } = makeEnv()
        useLateFinishingStore(blobStore)
        env.http.globalFetch = async (_url, arg) => {
            const input: string[] = arg?.body?.input ?? []
            return { ok: true, data: { data: input.map(() => ({ embedding: [1, 0, 0, 0] })) }, headers: {}, status: 200 }
        }
        const p = new HypaProcessorV2<null>(env)
        const ids = ['a', 'b', 'c', 'd', 'e', 'f']
        await p.addTexts(ids.map(id => ({ id, content: `text ${id}` })))
        const found = await p.similaritySearchScored('q')
        expect(found.map(([r]) => r.id)).toEqual(ids)
    })
})
