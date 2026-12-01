import { MCPToolHandler } from '../mcp/toolHandler'
import type { MCPTool, RPCToolCallContent } from '../mcp/types'
import type { RisuAccessDeps } from './types'
import { resolveCharacter, textContent } from './utils'

// 채팅 기록을 읽는 도구 1개
// 원본: reference/src/ts/process/mcp/risuaccess/chats.ts:5-83
export class ChatHandler extends MCPToolHandler {
  private readonly deps: RisuAccessDeps

  constructor(deps: RisuAccessDeps) {
    super()
    this.deps = deps
  }

  getTools(): MCPTool[] {
    return [
      {
        name: 'risu-get-chat-history',
        description: 'Get the chat history with user and a Risuai character. ordered by time, newest first.',
        inputSchema: {
          type: 'object',
          properties: {
            id: {
              type: 'string',
              description:
                'The ID or name of the Risuai character. This can be a character name or ID. if its blank string, it will use the current character.',
            },
            count: {
              type: 'integer',
              description: 'The number of chat history entries to retrieve. maximum and default is 20.',
              default: 20,
            },
            offset: {
              type: 'integer',
              description: 'The offset to start retrieving chat history entries from. This is useful for pagination.',
            },
          },
          required: ['id'],
        },
      },
    ]
  }

  async handle(toolName: string, args: any): Promise<RPCToolCallContent[] | null> {
    if (toolName === 'risu-get-chat-history') {
      return await this.getChatHistory(args.id, args.count, args.offset)
    }
    return null
  }

  async getChatHistory(id: string, count: number = 20, offset: number = 0): Promise<RPCToolCallContent[]> {
    const found = resolveCharacter(this.deps, id)
    if ('error' in found) return found.error
    const char = found.char

    if (count > 100) count = 100
    if (count < 1) count = 1
    if (offset < 0) offset = 0

    // To get "newest first", we must reverse the array.
    const reversedMessages = [...char.chats[char.chatPage].message].reverse()

    // Now that the array is sorted from newest to oldest, we can slice it
    const history = reversedMessages.slice(offset, offset + count)

    const ordered = history.map((entry) => ({
      type: 'text',
      text: `${entry.role === 'char' ? char.name : 'User'}: ${entry.data}`,
    }))

    return textContent(JSON.stringify(ordered))
  }
}
