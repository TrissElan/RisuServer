import { describe, expect, test } from 'vitest'
import type { PromptItem } from '../../domain/prompt'
import { tokenizePreset } from './presetTokens'

describe('tokenizePreset', () => {
    test('plain·jailbreak 은 text, 그 밖의 종류는 innerFormat 이 있을 때만 센다. chat·chatML·cache 는 세지 않는다', async () => {
        const calls: [string, boolean | undefined][] = []
        const count = async (text: string, consti?: boolean) => {
            calls.push([text, consti])
            return text.length
        }
        const items: PromptItem[] = [
            { type: 'plain', type2: 'main', text: 'abc', role: 'system' },
            { type: 'jailbreak', type2: 'normal', text: 'de', role: 'user' },
            { type: 'cot', type2: 'normal', text: 'cotcot', role: 'user' },
            { type: 'persona', innerFormat: 'p' },
            { type: 'description' },
            { type: 'lorebook', innerFormat: '' },
            { type: 'postEverything', innerFormat: 'pe' },
            { type: 'authornote', innerFormat: 'an' },
            { type: 'memory', innerFormat: 'mem' },
            { type: 'chat', rangeStart: 0, rangeEnd: 'end' },
            { type: 'chatML', text: 'zzzz' },
            { type: 'cache', name: 'c', depth: 1, role: 'all' },
        ]
        expect(await tokenizePreset(count, items)).toBe(3 + 2 + 1 + 2 + 2 + 3)
        expect(calls).toEqual([['abc', false], ['de', false], ['p', false], ['pe', false], ['an', false], ['mem', false]])
    })

    test('consti 를 그대로 넘긴다', async () => {
        const seen: (boolean | undefined)[] = []
        await tokenizePreset(async (_t, c) => { seen.push(c); return 1 }, [{ type: 'plain', type2: 'main', text: 'a', role: 'system' }], true)
        expect(seen).toEqual([true])
    })
})
