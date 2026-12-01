import { describe, expect, it, vi } from 'vitest'
import { createBlankChar, findCharacterbyId, findCharacterIndexbyId } from './characterLookup'
import { defaultSdDataFunc } from './image'
import type { Database } from './database'

const group = { type: 'group', chaId: 'g' }
const c1 = { type: 'character', chaId: 'c1', name: 'A' }
const db = { characters: [group, c1] } as unknown as Pick<Database, 'characters'>

describe('findCharacterbyId', () => {
    it('찾으면 그 객체 자체를 돌려주고 newId 를 부르지 않는다', () => {
        const newId = vi.fn(() => 'new-id')
        expect(findCharacterbyId(db, 'c1', newId)).toBe(c1)
        expect(newId).toHaveBeenCalledTimes(0)
    })
    it('그룹만 같은 id 면 Unknown Character 빈 캐릭터', () => {
        const newId = vi.fn(() => 'new-id')
        const r = findCharacterbyId(db, 'g', newId)
        expect(r).toEqual({
            name: 'Unknown Character',
            firstMessage: '',
            desc: '',
            notes: '',
            chats: [{ message: [], note: '', name: 'Chat 1', localLore: [] }],
            chatFolders: [],
            chatPage: 0,
            emotionImages: [],
            bias: [],
            viewScreen: 'none',
            globalLore: [],
            chaId: 'new-id',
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
            triggerscript: [
                { comment: '', type: 'manual', conditions: [], effect: [{ type: 'v2Header', code: '', indent: 0 }] },
                { comment: 'New Event', type: 'manual', conditions: [], effect: [] },
            ],
            additionalText: '',
        })
        expect(newId).toHaveBeenCalledTimes(1)
    })
    it('두 번 받은 빈 캐릭터는 서로 다른 객체이고 sdData 도 공유하지 않는다', () => {
        const a = findCharacterbyId(db, 'none', () => 'x')
        const b = findCharacterbyId(db, 'none', () => 'x')
        expect(a).not.toBe(b)
        expect(a.sdData).not.toBe(b.sdData)
    })
})

describe('createBlankChar', () => {
    it('이름, id, 키 순서', () => {
        const c = createBlankChar(() => 'x')
        expect(c.name).toBe('')
        expect(c.chaId).toBe('x')
        expect(Object.keys(c)).toEqual([
            'name', 'firstMessage', 'desc', 'notes', 'chats', 'chatFolders', 'chatPage', 'emotionImages', 'bias',
            'viewScreen', 'globalLore', 'chaId', 'type', 'sdData', 'utilityBot', 'customscript', 'exampleMessage',
            'creatorNotes', 'systemPrompt', 'postHistoryInstructions', 'alternateGreetings', 'tags', 'creator',
            'characterVersion', 'personality', 'scenario', 'firstMsgIndex', 'replaceGlobalNote', 'triggerscript',
            'additionalText',
        ])
    })
})

describe('findCharacterIndexbyId', () => {
    it('그룹도 센다', () => {
        expect(findCharacterIndexbyId(db, 'g')).toBe(0)
        expect(findCharacterIndexbyId(db, 'c1')).toBe(1)
        expect(findCharacterIndexbyId(db, 'none')).toBe(-1)
    })
})
