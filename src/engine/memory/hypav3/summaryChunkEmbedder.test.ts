import { describe, expect, it } from 'vitest'
import type { Summary } from '../../../domain/memory'
import { makeEmbeddingEnv } from './hypav3.testkit'
import { HypaProcesserEx } from './summaryChunkEmbedder'
import type { SummaryChunk } from './types'

const summary = (text: string): Summary => ({ text, chatMemos: new Set(), isImportant: false })

describe('HypaProcesserEx', () => {
    it('조각을 임베딩해 두고, 같은 글로 찾으면 그 조각이 1 점으로 맨 앞에 온다', async () => {
        const { env, server } = makeEmbeddingEnv()
        const s1 = summary('apple pie'), s2 = summary('zzzzqqq')
        const chunks: SummaryChunk[] = [
            { text: 'apple pie', summary: s1 },
            { text: 'zzzzqqq', summary: s2 },
            { text: 'mmmm kkk', summary: s2 },
        ]
        const p = new HypaProcesserEx(env)
        await p.addSummaryChunks(chunks)
        expect(p.summaryChunkVectors.map(v => v.chunk)).toEqual(chunks)
        expect(server.requests.length).toBe(1)
        expect(server.requests[0].body.input).toEqual(['apple pie', 'zzzzqqq', 'mmmm kkk'])

        const scored = await p.similaritySearchScoredEx('zzzzqqq')
        expect(scored.length).toBe(3)
        expect(scored[0][0]).toBe(chunks[1])
        expect(scored[0][1]).toBeCloseTo(1, 10)
        expect(scored[1][1]).toBeLessThan(scored[0][1])
        expect(scored[1][1]).toBeGreaterThanOrEqual(scored[2][1])
    })

    it('hypaModel 에 다른 값(voyageContext3)이 들어 있어도 custom 서버로 조각을 한 번에 보낸다', async () => {
        const { env, server } = makeEmbeddingEnv({ hypaModel: 'voyageContext3' })
        const s1 = summary('a1 a2'), s2 = summary('b1')
        const chunks: SummaryChunk[] = [
            { text: 'a1', summary: s1 },
            { text: 'b1', summary: s2 },
            { text: 'a2', summary: s1 },
        ]
        const p = new HypaProcesserEx(env)
        expect(p.model).toBe('custom')
        await p.addSummaryChunks(chunks)
        expect(server.requests.length).toBe(1)
        expect(server.requests[0].url).toBe('http://embed.test/v1/embeddings')
        expect(server.requests[0].body).toEqual({ input: ['a1', 'b1', 'a2'] })
        expect(p.summaryChunkVectors.map(v => v.chunk)).toEqual(chunks)
    })

    it('임베딩 요청이 실패하면 그대로 오류를 던진다', async () => {
        const { env, server } = makeEmbeddingEnv()
        server.control.fail = { status: 500, data: 'x' }
        const p = new HypaProcesserEx(env)
        await expect(p.addSummaryChunks([{ text: 'a', summary: summary('a') }])).rejects.toBeTruthy()
    })
})
