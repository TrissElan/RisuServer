import { describe, expect, test } from 'vitest'
import type { character } from '../../domain/character'
import type { Chat, Message } from '../../domain/chat'
import type { SimilarityIndexFactory } from '../contracts/similarity'
import { additionalInformations } from './additionalInformations'

function setup(results: string[]) {
    const calls: { candidates: string[]; query: string }[] = []
    const createSimilarityIndex: SimilarityIndexFactory = async (candidates) => ({
        async similaritySearch(query) {
            calls.push({ candidates, query })
            return results
        },
    })
    return { calls, ctx: { createSimilarityIndex, getUserName: () => 'USER' } }
}
const chatOf = (message: Message[]) => ({ message }) as Chat
const charOf = (additionalText: string) => ({ name: 'CHAR', additionalText }) as character

describe('additionalInformations', () => {
    test('additionalText 가 비면 빈 문자열이고 색인을 만들지 않는다', async () => {
        const { ctx, calls } = setup(['x'])
        expect(await additionalInformations(ctx, charOf(''), chatOf([]))).toBe('')
        expect(calls).toEqual([])
    })

    test('빈 줄로 나눠 후보로 삼고, 앞 4개 메시지를 이름을 붙여 질의로 보낸다', async () => {
        const { ctx, calls } = setup(['r1', 'r2', 'r3', 'r4'])
        const messages: Message[] = [
            { role: 'user', data: 'u1' },
            { role: 'char', data: 'c1' },
            { role: 'char', data: 'c2', saying: 'Other' },
            { role: 'user', data: 'u2', saying: 'Me' },
            { role: 'user', data: 'u3' },
        ]
        const out = await additionalInformations(ctx, charOf('A\n\nB\nb\n\nC'), chatOf(messages))
        expect(calls).toHaveLength(1)
        expect(calls[0].candidates).toEqual(['A', 'B\nb', 'C'])
        expect(calls[0].query).toBe('USER: u1\n\nCHAR: c1\n\nOther: c2\n\nMe: u2')
        // 결과는 앞 3개를 빈 줄로 잇는다
        expect(out).toBe('r1\n\nr2\n\nr3')
    })

    test('메시지가 없으면 빈 질의로 찾는다', async () => {
        const { ctx, calls } = setup([])
        expect(await additionalInformations(ctx, charOf('A'), chatOf([]))).toBe('')
        expect(calls[0].query).toBe('')
    })
})
