import type { OpenAIChat } from '../../../domain/chat'
import type { RequestChatData } from '../../contracts/llmRequest'
import { MCPClientLike } from '../mcp/clientLike'
import type { MCPTool, RPCToolCallContent } from '../mcp/types'

export interface AIAccessDeps {
    // 원본: reference/src/ts/process/request/request.ts:205 (requestChatData)
    requestChatData: RequestChatData
}

// AI 호출 묶음(internal:aiaccess)
// 원본: reference/src/ts/process/mcp/aiaccess.ts:7-84
// 원본의 쓰이지 않는 필드(directoryHandle, initialized)는 옮기지 않았다.
export class AIAccessClient extends MCPClientLike {
    private readonly deps: AIAccessDeps

    constructor(deps: AIAccessDeps) {
        super("internal:aiaccess");
        this.deps = deps
        this.serverInfo.serverInfo.name = "AI Access Client";
        this.serverInfo.instructions = "Client for accessing AI services and tools.";
    }
    async getToolList(): Promise<MCPTool[]> {
        return [{
            name: 'runLLM',
            description: 'Run a large language model (LLM) with specified parameters.',
            inputSchema: {
                type: 'object',
                properties: {
                    model: {
                        type: 'string',
                        description: 'The type of the LLM to use. "normal" for full model, "lite" for a smaller, faster model.',
                        enum: ['normal','lite']
                    },
                    messages: {
                        type: 'array',
                        items: {
                            type: 'object',
                            properties: {
                                role: {
                                    type: 'string',
                                    enum: ['user', 'assistant', 'system'],
                                    description: 'The role of the message sender.'
                                },
                                content: {
                                    type: 'string',
                                    description: 'The content of the message.'
                                }
                            },
                            required: ['role', 'content']
                        },
                        description: 'Messages to send to the LLM.'
                    }
                },
                required: ['model', 'messages']
            }
        }]
    }

    async callTool(methodName: string, args: any): Promise<RPCToolCallContent[]> {
        if (methodName === 'runLLM') {
            const { model, messages } = args;
            if (!model || !messages || !Array.isArray(messages)) {
                return [{
                    type: 'text',
                    text: 'Invalid arguments for runLLM. Please provide a valid model and messages.'
                }];
            }
            const r = await this.deps.requestChatData({
                formated: messages.map((msg: any) => ({
                    role: msg.role,
                    content: msg.content
                })) as OpenAIChat[],
                bias: {}
            }, model === 'lite' ? 'otherAx' : 'model')

            return [{
                type: 'text',
                text: JSON.stringify({
                    success: r.type === 'success',
                    message: r.result
                })
            }]
        }
        return [{
            type: 'text',
            text: `Method ${methodName} not found.`
        }];
    }

}
