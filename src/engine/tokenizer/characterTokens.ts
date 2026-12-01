import type { character, groupChat } from '../../domain/character'
import type { Chat, OpenAIChat } from '../../domain/chat'
import type { CreateChatTokenizer, TokenCounter } from '../contracts/tokenizer'

// 원본: reference/src/ts/tokenizer.ts:544-578 (대상 캐릭터는 인자로 받는다. 원본 549-550 의 getCurrentCharacter 자리)
export async function getCharToken(tokenize: TokenCounter, char: character | groupChat): Promise<{ persistant: number; dynamic: number }> {
    let persistant = 0
    let dynamic = 0

    if (char.type === 'group') {
        return { persistant: 0, dynamic: 0 }
    }

    const basicTokenize = async (data: string) => {
        data = data.replace(/{{char}}/g, char.name).replace(/<char>/g, char.name)
        return await tokenize(data)
    }

    persistant += await basicTokenize(char.desc)
    persistant += await basicTokenize(char.personality ?? '')
    persistant += await basicTokenize(char.scenario ?? '')
    for (const lore of char.globalLore) {
        const cont = lore.content.split('\n').filter((line) => {
            if (line.startsWith('@@')) {
                return false
            }
            if (line === '') {
                return false
            }
            return true
        }).join('\n')
        dynamic += await basicTokenize(cont)
    }

    return { persistant, dynamic }
}

// 원본: reference/src/ts/tokenizer.ts:580-595
export async function getChatToken(createChatTokenizer: CreateChatTokenizer, chat: Chat): Promise<number> {
    let persistant = 0

    const chatTokenizer = createChatTokenizer(0, 'name')
    const chatf = chat.message.map((d) => {
        return {
            role: d.role === 'user' ? 'user' : 'assistant',
            content: d.data,
        } as OpenAIChat
    })
    for (const c of chatf) {
        persistant += await chatTokenizer.tokenizeChat(c)
    }

    return persistant
}
