import type { character } from './character'
import type { Database } from './database'
import { defaultSdDataFunc } from './image'

// 원본: reference/src/ts/characters.ts:667-719
// 식별자는 domain 이 ports 를 가져올 수 없으므로 newId 인자로 받는다.
export function createBlankChar(newId: () => string): character {
    return {
        name: '',
        firstMessage: '',
        desc: '',
        notes: '',
        chats: [{
            message: [],
            note: '',
            name: 'Chat 1',
            localLore: []
        }],
        chatFolders: [],
        chatPage: 0,
        emotionImages: [],
        bias: [],
        viewScreen: 'none',
        globalLore: [],
        chaId: newId(),
        type: 'character',
        sdData: defaultSdDataFunc(),
        utilityBot: false,
        customscript: [],
        exampleMessage: '',
        creatorNotes: '',
        systemPrompt: '',
        postHistoryInstructions: '',
        alternateGreetings: [],
        tags: [],
        creator: '',
        characterVersion: '',
        personality: '',
        scenario: '',
        firstMsgIndex: -1,
        replaceGlobalNote: '',
        triggerscript: [{
            comment: '',
            type: 'manual',
            conditions: [],
            effect: [{
                type: 'v2Header',
                code: '',
                indent: 0
            }]
        }, {
            comment: 'New Event',
            type: 'manual',
            conditions: [],
            effect: []
        }],
        additionalText: ''
    }
}

// 원본: reference/src/ts/util.ts:242-254
// 못 찾았을 때만 newId 를 한 번 부른다.
export function findCharacterbyId(db: Pick<Database, 'characters'>, id: string, newId: () => string): character {
    for (const char of db.characters) {
        if (char.type !== 'group') {
            if (char.chaId === id) {
                return char
            }
        }
    }
    const unknown = createBlankChar(newId)
    unknown.name = 'Unknown Character'
    return unknown
}

// 원본: reference/src/ts/util.ts:256-266
export function findCharacterIndexbyId(db: Pick<Database, 'characters'>, id: string): number {
    let i = 0
    for (const char of db.characters) {
        if (char.chaId === id) {
            return i
        }
        i += 1
    }
    return -1
}
