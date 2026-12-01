import { describe, expect, it } from 'vitest'
import { HypaProcesser } from './hypaProcesser'
import { fakeVector, makeEnv } from './embedding.testkit'
import { similarity } from './similarity'

describe('HypaProcesser', () => {
    it('모델은 언제나 custom: 설정에 다른 값이나 빈 값이 있어도, 인자로 다른 모델을 줘도', () => {
        for (const m of ['MiniLM', 'openai3small', 'voyageContext3', 'ada', '', 'nope']) {
            expect(new HypaProcesser(makeEnv({ hypaModel: m as any }).env).model).toBe('custom')
        }
        expect(new HypaProcesser(makeEnv().env, 'openai3small').model).toBe('custom')
    })

    it('hypaModel 에 다른 값(MiniLM, openai3small, voyageContext3)이 들어 있어도 custom 서버로 요청이 나간다', async () => {
        for (const m of ['MiniLM', 'openai3small', 'voyageContext3', 'bgem3GPU'] as const) {
            const { env, server } = makeEnv({ hypaModel: m, hypaCustomSettings: { url: 'http://h:1/v1', key: ' k ', model: ' mm ' } })
            await new HypaProcesser(env).addText(['a', 'b'])
            expect(server.requests).toEqual([{
                url: 'http://h:1/v1/embeddings',
                authorization: 'Bearer k',
                body: { input: ['a', 'b'], model: 'mm' },
            }])
        }
    })

    it('hypaModel 이 비어도 custom 서버로 요청이 나가고, 주소가 없으면 오류', async () => {
        const { env, server } = makeEnv({ hypaModel: '' as any })
        await new HypaProcesser(env).addText(['a'])
        expect(server.requests.length).toBe(1)
        expect(server.requests[0].url).toBe('http://embed.test/v1/embeddings')
        const none = makeEnv({ hypaModel: '' as any, hypaCustomSettings: { url: '', key: '', model: '' } })
        await expect(new HypaProcesser(none.env).addText(['a'])).rejects.toThrow('Custom model requires a Custom Server URL')
        expect(none.server.requests).toEqual([])
    })

    it('50개씩 나눠 보낸다', async () => {
        const { env, server } = makeEnv()
        const texts = Array.from({ length: 120 }, (_, i) => 't' + i)
        await new HypaProcesser(env).addText(texts)
        expect(server.requests.map(r => r.body.input.length)).toEqual([50, 50, 20])
    })

    it('custom: 주소 끝에 /embeddings 가 없으면 붙인다, 키와 모델 이름을 넣는다', async () => {
        const { env, server } = makeEnv({ hypaCustomSettings: { url: ' http://h:1/v1/ ', key: ' k ', model: ' m ' } })
        await new HypaProcesser(env).addText(['q'])
        expect(server.requests[0]).toEqual({ url: 'http://h:1/v1/embeddings', authorization: 'Bearer k', body: { input: ['q'], model: 'm' } })
        const e2 = makeEnv({ hypaCustomSettings: { url: 'http://h/embeddings', key: '', model: '' } })
        await new HypaProcesser(e2.env).addText(['q'])
        expect(e2.server.requests[0]).toEqual({ url: 'http://h/embeddings', authorization: undefined, body: { input: ['q'] } })
    })

    it('custom: 주소가 없으면 오류', async () => {
        const { env } = makeEnv({ hypaCustomSettings: { url: '', key: '', model: '' } })
        await expect(new HypaProcesser(env).addText(['q'])).rejects.toThrow('Custom model requires a Custom Server URL')
    })

    it('custom 모델 이름은 캐시 키에 붙는다(모델 이름이 다르면 다시 요청)', async () => {
        const a = makeEnv({ hypaCustomSettings: { url: 'http://h', key: '', model: 'm1' } })
        await new HypaProcesser(a.env).addText(['q'])
        expect(a.server.requests.length).toBe(1)
        await new HypaProcesser(a.env).addText(['q'])
        expect(a.server.requests.length).toBe(1)
        a.settings.hypaCustomSettings.model = 'm2'
        await new HypaProcesser(a.env).addText(['q'])
        expect(a.server.requests.length).toBe(2)
    })

    it('요청이 실패하면 응답 데이터를 JSON 글자로 던진다(문자열)', async () => {
        const { env, server } = makeEnv()
        server.control.fail = { status: 401, data: { error: 'no' } }
        await expect(new HypaProcesser(env).addText(['q'])).rejects.toBe('{"error":"no"}')
    })

    it('캐시에서 읽은 벡터는 다시 요청하지 않고, 앞에 못 찾은 새 벡터가 온다', async () => {
        const { env, server } = makeEnv()
        await new HypaProcesser(env).addText(['a'])
        const p = new HypaProcesser(env)
        await p.addText(['a', 'b'])
        expect(server.requests.length).toBe(2)
        expect(server.requests[1].body.input).toEqual(['b'])
        expect(p.vectors.map(v => v.content)).toEqual(['b', 'a'])
        expect(p.vectors[1].alreadySaved).toBe(true)
        expect(p.vectors[0].embedding).toEqual(fakeVector('b'))
    })

    it('이미 가진 글은 다시 요청하지 않는다(캐시에서 읽은 것은 중복으로 들어간다. 원본과 같다)', async () => {
        const { env, server } = makeEnv()
        const p = new HypaProcesser(env)
        await p.addText(['a'])
        await p.addText(['a'])
        expect(server.requests.length).toBe(1)
        expect(p.vectors.length).toBe(2)
    })

    it('유사도 검색: 내적이 큰 순서, 점수는 내적', async () => {
        const { env } = makeEnv()
        const p = new HypaProcesser(env)
        await p.addText(['apple pie', 'zzzz', 'apple tart'])
        const scored = await p.similaritySearchScored('apple pie')
        const q = fakeVector('apple pie')
        for (const [content, score] of scored) {
            expect(score).toBe(similarity(q, fakeVector(content)))
        }
        expect(scored[0][0]).toBe('apple pie')
        expect(await p.similaritySearch('apple pie')).toEqual(scored.map(s => s[0]))
        expect(p.similarityCheck([1, 2], [3, 4])).toBe(11)
    })

    it('testText: 글 그대로를 키로 저장해 두 번째는 요청하지 않는다', async () => {
        const { env, server } = makeEnv()
        const p = new HypaProcesser(env)
        expect(await p.testText('hello')).toEqual(fakeVector('hello'))
        expect(await p.testText('hello')).toEqual(fakeVector('hello'))
        expect(server.requests.length).toBe(1)
    })

    it('Float32Array 벡터도 캐시에서 그대로 되살아난다', async () => {
        const { env } = makeEnv()
        const p = new HypaProcesser(env)
        await p.forage.setItem('k', { content: 'c', embedding: new Float32Array([0.5, 0.25]) })
        const got = await p.forage.getItem<{ content: string, embedding: Float32Array }>('k')
        expect(got!.embedding).toBeInstanceOf(Float32Array)
        expect(Array.from(got!.embedding)).toEqual([0.5, 0.25])
        expect(await p.forage.getItem('none')).toBeNull()
    })
})
