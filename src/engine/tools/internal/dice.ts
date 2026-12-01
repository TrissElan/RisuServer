import type { RandomSource } from '../../../ports/random'
import { MCPClientLike } from '../mcp/clientLike'
import type { RPCToolCallContent } from '../mcp/types'

export interface DiceDeps {
    // 원본이 Math.random() 을 직접 부르던 자리
    random: RandomSource
}

// 주사위 묶음(internal:dice)
// 원본: reference/src/ts/process/mcp/dice.ts:4-38
export class DiceClient extends MCPClientLike {
    private readonly deps: DiceDeps

    constructor(deps: DiceDeps) {
        super("internal:dice");
        this.deps = deps
        this.serverInfo.serverInfo.name = "Dice";
        this.serverInfo.serverInfo.version = "1.0.0";
        this.serverInfo.instructions = "A tool to roll dice in various formats. like '2d6+3' or 'd20'.";
    }
    async getToolList() {
        return [{
            name: 'rollDice',
            description: 'Roll dice based on the given notation.',
            inputSchema: {
                type: 'object',
                properties: {
                    notation: {
                        type: 'string',
                        description: 'The dice notation to roll, e.g., "2d6+3".'
                    }
                },
                required: ['notation']
            }
        }];
    }
    async callTool(toolName: string, args: any): Promise<RPCToolCallContent[]> {
        if (toolName === 'rollDice') {
            const notation: string = args.notation;
            const result = rollDice(notation, this.deps.random);
            return [{
                type: 'text',
                text: `Rolled ${notation}: ${result.total} (Details: ${result.details})`
            }]
        }
        throw new Error(`Unknown tool: ${toolName}`);
    }
}

// 원본: reference/src/ts/process/mcp/dice.ts:40-61 (파일 안에서만 쓰이는 함수)
function rollDice(notation: string, random: RandomSource): { total: number, details: string } {
    const dicePattern = /(\d*)d(\d+)([+-]\d+)?/g;
    let match;
    let total = 0;
    let details = [];
    while ((match = dicePattern.exec(notation)) !== null) {
        const count = parseInt(match[1]) || 1;
        const sides = parseInt(match[2]);
        const modifier = match[3] ? parseInt(match[3]) : 0;
        let rollTotal = 0;
        let rolls = [];
        for (let i = 0; i < count; i++) {
            const roll = Math.floor(random.random() * sides) + 1;
            rolls.push(roll);
            rollTotal += roll;
        }
        rollTotal += modifier;
        total += rollTotal;
        details.push(`${count}d${sides}${modifier ? match[3] : ''}: [${rolls.join(', ')}]${modifier ? ` ${match[3]}` : ''} = ${rollTotal}`);
    }
    return { total, details: details.join('; ') };
}
