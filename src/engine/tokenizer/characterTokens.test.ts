import { describe, expect, it } from 'vitest'
import { createChatTokenizer } from './chatTokenizer'
import { getCharToken, getChatToken } from './characterTokens'

function tok() {
    const seen: string[] = []
    const tokenize = async (t: string) => { seen.push(t); return t.length }
    return { seen, tokenize }
}
const chara = (o: any) => ({ type: 'character', name: 'Bob', desc: '', globalLore: [], ...o }) as any

describe('getCharToken (원본 tokenizer.ts:544-578)', () => {
    it('group 은 {0,0}', async () => {
        const { tokenize, seen } = tok()
        expect(await getCharToken(tokenize, { type: 'group' } as any)).toEqual({ persistant: 0, dynamic: 0 })
        expect(seen).toEqual([])
    })
    it('{{char}}·<char> 대체, desc+personality+scenario 가 persistant', async () => {
        const { tokenize, seen } = tok()
        const r = await getCharToken(tokenize, chara({ desc: '{{char}}<char>x', personality: 'pp', scenario: 's' }))
        expect(seen).toEqual(['BobBobx', 'pp', 's'])
        expect(r).toEqual({ persistant: 7 + 2 + 1, dynamic: 0 })
    })
    it('personality/scenario 가 undefined 이면 빈 문자열', async () => {
        const { tokenize, seen } = tok()
        const r = await getCharToken(tokenize, chara({ desc: 'ab' }))
        expect(seen).toEqual(['ab', '', ''])
        expect(r).toEqual({ persistant: 2, dynamic: 0 })
    })
    it("이름에 '$&' 가 있으면 원본 replace 처럼 대체 패턴으로 해석", async () => {
        const { tokenize, seen } = tok()
        await getCharToken(tokenize, chara({ name: 'A$&B', desc: '{{char}}', personality: '<char>' }))
        // '$&' 는 일치한 문자열을 넣는다: 'A' + '{{char}}' + 'B', 'A' + '<char>' + 'B'
        expect(seen[0]).toBe('A{{char}}B')
        expect(seen[1]).toBe('A<char>B')
    })
    it('globalLore: @@ 줄과 빈 줄을 빼고 \\n 으로 잇는다', async () => {
        const { tokenize, seen } = tok()
        const r = await getCharToken(tokenize, chara({
            globalLore: [
                { content: '@@depth 1\nabc\n\nde\n@@x' },
                { content: '@@only\n\n' },
            ],
        }))
        expect(seen.slice(3)).toEqual(['abc\nde', ''])
        expect(r).toEqual({ persistant: 0, dynamic: 6 })
    })
})

describe('getChatToken (원본 tokenizer.ts:580-595)', () => {
    it('role 은 user 만 user, 나머지는 assistant. useName name, 추가 토큰 0', async () => {
        const seen: any[] = []
        const encode = async (t: string) => { seen.push(t); return Array.from({ length: t.length }, (_, i) => i) }
        const create = (a: number, u: 'name' | 'noName') => createChatTokenizer({
            encode,
            getSettings: () => ({ aiModel: 'm', gptVisionQuality: 'low' }) as any,
            getModelInfo: () => ({ flags: [] }),
        }, a, u)
        const r = await getChatToken(create, {
            message: [
                { role: 'user', data: 'abc', time: 0 },
                { role: 'char', data: 'de', time: 0 },
            ],
        } as any)
        expect(r).toBe(5)
        expect(seen).toEqual(['abc', 'de'])
    })
    it('createChatTokenizer 를 (0, "name") 으로 부르고 role 을 변환해 넘긴다', async () => {
        const args: any[] = []
        const chats: any[] = []
        const create = (a: number, u: any) => {
            args.push([a, u])
            return {
                tokenizeChat: async (c: any) => { chats.push(c); return 2 },
                tokenizeChats: async () => 0,
                tokenizeMultiModal: () => 0,
            }
        }
        const r = await getChatToken(create, { message: [{ role: 'user', data: 'a' }, { role: 'char', data: 'b' }, { role: 'user', data: 'c' }] } as any)
        expect(args).toEqual([[0, 'name']])
        expect(chats).toEqual([
            { role: 'user', content: 'a' },
            { role: 'assistant', content: 'b' },
            { role: 'user', content: 'c' },
        ])
        expect(r).toBe(6)
    })
    it('빈 채팅은 0', async () => {
        const create = () => ({ tokenizeChat: async () => 9, tokenizeChats: async () => 0, tokenizeMultiModal: () => 0 })
        expect(await getChatToken(create, { message: [] } as any)).toBe(0)
    })
})
