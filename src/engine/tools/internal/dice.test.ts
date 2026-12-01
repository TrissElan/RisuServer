import { describe, expect, test } from 'vitest'
import { DiceClient } from './dice'

// 기대값은 원본 reference/src/ts/process/mcp/dice.ts:27-61 을 따라가 손으로 구했다.
function seq(values: number[]) {
    let i = 0
    return { random: () => values[i++] }
}

describe('DiceClient', () => {
    test('server info and tool list match the original', async () => {
        const c = new DiceClient({ random: seq([]) })
        expect(c.url).toBe('internal:dice')
        expect(c.serverInfo.serverInfo).toEqual({ name: 'Dice', version: '1.0.0' })
        expect(c.serverInfo.instructions).toBe("A tool to roll dice in various formats. like '2d6+3' or 'd20'.")
        const tools = await c.getToolList()
        expect(tools).toEqual([{
            name: 'rollDice',
            description: 'Roll dice based on the given notation.',
            inputSchema: {
                type: 'object',
                properties: { notation: { type: 'string', description: 'The dice notation to roll, e.g., "2d6+3".' } },
                required: ['notation'],
            },
        }])
    })

    test('2d6+3 with rolls 1 and 6', async () => {
        // floor(0*6)+1 = 1, floor(0.99*6)+1 = 6, 합 7 + 보정 3 = 10
        const c = new DiceClient({ random: seq([0, 0.99]) })
        const r = await c.callTool('rollDice', { notation: '2d6+3' })
        expect(r).toEqual([{ type: 'text', text: 'Rolled 2d6+3: 10 (Details: 2d6+3: [1, 6] +3 = 10)' }])
    })

    test('d20 means one die', async () => {
        const c = new DiceClient({ random: seq([0.5]) })
        const r = await c.callTool('rollDice', { notation: 'd20' })
        expect(r).toEqual([{ type: 'text', text: 'Rolled d20: 11 (Details: 1d20: [11] = 11)' }])
    })

    test('several groups, negative modifier, joined with "; "', async () => {
        // 1d4-1: roll 1, 보정 -1 => 0 / d6: floor(0.5*6)+1 = 4
        const c = new DiceClient({ random: seq([0, 0.5]) })
        const r = await c.callTool('rollDice', { notation: '1d4-1 and d6' })
        expect(r).toEqual([{ type: 'text', text: 'Rolled 1d4-1 and d6: 4 (Details: 1d4-1: [1] -1 = 0; 1d6: [4] = 4)' }])
    })

    test('no dice in the notation gives total 0 and empty details', async () => {
        const c = new DiceClient({ random: seq([]) })
        const r = await c.callTool('rollDice', { notation: 'hello' })
        expect(r).toEqual([{ type: 'text', text: 'Rolled hello: 0 (Details: )' }])
    })

    test('unknown tool throws', async () => {
        const c = new DiceClient({ random: seq([]) })
        await expect(c.callTool('nope', {})).rejects.toThrow('Unknown tool: nope')
    })
})
