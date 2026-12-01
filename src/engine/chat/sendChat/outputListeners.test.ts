import { describe, expect, test } from 'vitest'
import { makeChat, makeMessage, makeTestSendChatDeps } from './sendChat.testkit'
import { findMessageIndexByChatId, runChatOutputListeners } from './outputListeners'

describe('findMessageIndexByChatId (원본 index.svelte.ts:49-55)', () => {
    const chat = makeChat({ message: [makeMessage({ chatId: 'a' }), makeMessage({ chatId: 'b' }), makeMessage({})] })

    test('id 가 없거나 빈 글이면 -1', () => {
        expect(findMessageIndexByChatId(chat, undefined)).toBe(-1)
        expect(findMessageIndexByChatId(chat, '')).toBe(-1)
    })
    test('찾으면 그 번호, 없으면 -1', () => {
        expect(findMessageIndexByChatId(chat, 'b')).toBe(1)
        expect(findMessageIndexByChatId(chat, 'zzz')).toBe(-1)
    })
})

describe('runChatOutputListeners (원본 index.svelte.ts:57-78)', () => {
    test('리스너가 없으면 복사도 하지 않고 끝낸다', async () => {
        const { deps } = makeTestSendChatDeps()
        const char = { toJSON() { throw new Error('복사하면 안 된다') } }
        await expect(runChatOutputListeners(deps, char, {}, 0, 0, 0)).resolves.toBeUndefined()
    })

    test('모든 리스너가 같은 복사본과 번호를 받고, 차례로 불린다', async () => {
        const order: string[] = []
        const args: any[] = []
        const { deps } = makeTestSendChatDeps({}, {
            pluginChat: {
                chatOutputListeners: () => [
                    async (a) => { order.push('1'); args.push(a) },
                    (a) => { order.push('2'); args.push(a) },
                ],
            },
        })
        const char = { name: 'c' }
        const chat = { message: [] as unknown[] }
        await runChatOutputListeners(deps, char, chat, 3, 4, 5)
        expect(order).toEqual(['1', '2'])
        expect(args[0]).toEqual({ char, chat, characterIndex: 3, chatIndex: 4, messageIndex: 5 })
        expect(args[0].char).not.toBe(char)
        expect(args[0].char).toBe(args[1].char)
    })

    test('리스너가 던지면 기록하고 다음 리스너로 간다', async () => {
        const ran: string[] = []
        const { deps, calls } = makeTestSendChatDeps({}, {
            pluginChat: { chatOutputListeners: () => [() => { throw new Error('x') }, () => { ran.push('second') }] },
        })
        await runChatOutputListeners(deps, {}, {}, 0, 0, 0)
        expect(ran).toEqual(['second'])
        expect(calls.log.filter((l) => l[0] === 'logError')).toHaveLength(1)
    })
})
