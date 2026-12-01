// 로어북 API.
import type { LuaApiScope, LuaDeclare } from './scope'

// 원본: reference/src/ts/process/scriptings.ts:786-895
export function declareLoreApi(declare: LuaDeclare, scope: LuaApiScope): void {
    const { state, keys, creation } = scope

    declare('getLoreBooksMain', (id: string, search: string) => {
        const env = state.env!
        const selectedChar: any = env.db.characters[env.selectedCharID]
        if (selectedChar.type !== 'character') {
            return
        }

        const loreSources = [
            selectedChar.chats[selectedChar.chatPage]?.localLore ?? [],
            selectedChar.globalLore,
            env.getModuleLorebooks(),
        ]

        const found = []
        for (const source of loreSources) {
            for (const b of source) {
                if (b.comment === search) {
                    found.push({ ...b, content: env.parseCbs(b.content, { chara: selectedChar }) })
                }
            }
        }

        return JSON.stringify(found)
    })

    type upsertLoreBookOptions = {
        alwaysActive?: boolean
        insertOrder?: number
        key?: string
        secondKey?: string
        regex?: boolean
    }

    declare('upsertLocalLoreBook', (id: string, name: string, content: string, options: upsertLoreBookOptions) => {
        if (!keys.safe.has(id)) {
            return
        }

        const char: any = creation.char
        if (char.type !== 'character') {
            return
        }

        const {
            alwaysActive = false,
            insertOrder = 100,
            key = '',
            regex = false,
            secondKey = '',
        } = options

        const currentChat = char.chats[char.chatPage]

        const newLocalLoreBooks = currentChat.localLore.filter((book: any) => book.comment !== name)
        newLocalLoreBooks.push({
            alwaysActive,
            comment: name,
            content: content,
            insertorder: insertOrder,
            mode: 'normal',
            key,
            secondkey: secondKey,
            selective: !!secondKey,
            useRegex: regex,
        })
        currentChat.localLore = newLocalLoreBooks
        state.env!.onMutated?.('character')
    })

    declare('loadLoreBooksMain', async (id: string, reserve: number) => {
        if (!keys.lowLevel.has(id)) {
            return
        }

        const env = state.env!
        const selectedChar: any = env.db.characters[env.selectedCharID]

        if (selectedChar.type !== 'character') {
            return
        }

        const fullLoreBooks = (await env.loadLorebookPrompt()).actives
        const maxContext = env.db.maxContext - reserve
        if (maxContext < 0) {
            return JSON.stringify([])
        }

        let totalTokens = 0
        const loreBooks = []

        for (const book of fullLoreBooks) {
            const parsed = env.parseCbs(book.prompt, { chara: selectedChar }).trim()
            if (parsed.length === 0) {
                continue
            }

            const tokens = await env.tokenize(parsed)

            if (totalTokens + tokens > maxContext) {
                break
            }
            totalTokens += tokens
            loreBooks.push({
                data: parsed,
                role: book.role === 'assistant' ? 'char' : book.role,
            })
        }

        return JSON.stringify(loreBooks)
    })
}
