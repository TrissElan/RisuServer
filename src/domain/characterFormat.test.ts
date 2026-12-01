import { describe, expect, it, vi } from 'vitest'
import type { character, groupChat } from './character'
import {
    characterFormatUpdate,
    checkCharOrder,
    createNewCharacter,
    createNewGroup,
    updateInlayScreen,
    updateLorebooks,
} from './characterFormat'
import { createBlankChar } from './characterLookup'
import type { Database } from './database'
import { defaultSdDataFunc } from './image'
import type { loreBook } from './lorebook'

// 기대값은 reference/src/ts/characters.ts 의 characterFormatUpdate(533-646줄), updateLorebooks(648-665줄),
// createNewCharacter/createNewGroup(18-52줄), reference/src/ts/globalApi.svelte.ts 의 checkCharOrder(1236-1296줄),
// reference/src/ts/process/inlayScreen.ts 의 updateInlayScreen 을 읽고 손으로 적었다.
function counter(prefix = 'id') {
    let n = 0
    return () => `${prefix}${++n}`
}

function deps(now = 1000, prefix = 'id') {
    return { newId: counter(prefix), now: () => now }
}

type Db = Pick<Database, 'characters'>

function emptyDb(): Db {
    return { characters: [] }
}

// 보정이 채워야 하는 필드가 모두 빠진 캐릭터(옛 세이브 모양).
function bare(): character {
    return {
        name: 'B', firstMessage: '', desc: '', notes: '', chats: [], chatFolders: [], chatPage: 0,
        emotionImages: [], bias: [], viewScreen: 'none', globalLore: [], chaId: 'keep',
    } as unknown as character
}

function bareLore(content: string, extra: Partial<loreBook> = {}): loreBook {
    return { key: '', secondkey: '', insertorder: 0, comment: '', content, mode: 'normal', alwaysActive: false, selective: false, ...extra }
}

describe('characterFormatUpdate: 채팅 보정', () => {
    it('채팅이 하나도 없으면 Chat 1 을 만들고 id 와 fmIndex 도 채운다', () => {
        const c = bare()
        characterFormatUpdate(emptyDb(), c, deps())
        // 첫 newId 는 chaId 가 이미 있으므로 채팅 id 에 쓰인다
        expect(c.chats).toEqual([{ message: [], note: '', name: 'Chat 1', localLore: [], fmIndex: -1, id: 'id1' }])
    })

    it('chatPage 가 범위 밖이면 0 으로 되돌린다', () => {
        const c = bare()
        c.chats = [{ message: [], note: '', name: 'a', localLore: [] }, { message: [], note: '', name: 'b', localLore: [] }]
        c.chatPage = 5
        characterFormatUpdate(emptyDb(), c, deps())
        expect(c.chatPage).toBe(0)
    })

    it('범위 안의 chatPage 는 그대로 둔다', () => {
        const c = bare()
        c.chats = [{ message: [], note: '', name: 'a', localLore: [] }, { message: [], note: '', name: 'b', localLore: [] }]
        c.chatPage = 1
        characterFormatUpdate(emptyDb(), c, deps())
        expect(c.chatPage).toBe(1)
    })

    it('현재 채팅에 message 가 없으면 빈 배열', () => {
        const c = bare()
        c.chats = [{ note: '', name: 'a', localLore: [] } as unknown as character['chats'][number]]
        characterFormatUpdate(emptyDb(), c, deps())
        expect(c.chats[0].message).toEqual([])
    })

    it('채팅마다 fmIndex(??= firstMsgIndex ?? -1), id, localLore 를 채우고 있는 값은 덮어쓰지 않는다', () => {
        const c = bare()
        c.firstMsgIndex = 3
        c.chats = [
            { message: [], note: '', name: 'a', localLore: [] } as character['chats'][number],
            { message: [], note: '', name: 'b', localLore: [], fmIndex: 0, id: 'mine' } as character['chats'][number],
            { message: [], note: '', name: 'c' } as unknown as character['chats'][number],
        ]
        characterFormatUpdate(emptyDb(), c, deps())
        expect(c.chats.map((x) => x.fmIndex)).toEqual([3, 0, 3])
        // id 는 없는 채팅에만 순서대로 붙는다(chaId 는 이미 있다)
        expect(c.chats.map((x) => x.id)).toEqual(['id1', 'mine', 'id2'])
        expect(c.chats[2].localLore).toEqual([])
    })

    it('식별자 호출 순서: chaId 가 먼저, 그다음 채팅들', () => {
        const c = bare()
        delete (c as Partial<character>).chaId
        c.chats = [{ message: [], note: '', name: 'a', localLore: [] }]
        characterFormatUpdate(emptyDb(), c, deps())
        expect(c.chaId).toBe('id1')
        expect(c.chats[0].id).toBe('id2')
    })
})

describe('characterFormatUpdate: 캐릭터 필드 채우기', () => {
    it('type 이 없으면 character', () => {
        const c = bare()
        characterFormatUpdate(emptyDb(), c, deps())
        expect(c.type).toBe('character')
    })

    it('빠진 필드를 모두 기본값으로 채운다', () => {
        const c = bare()
        const r = characterFormatUpdate(emptyDb(), c, deps(777)) as character
        expect(r).toBe(c)
        expect(c.sdData).toEqual(defaultSdDataFunc())
        expect(c.utilityBot).toBe(false)
        expect(c.triggerscript).toEqual([])
        expect(c.alternateGreetings).toEqual([])
        expect(c.exampleMessage).toBe('')
        expect(c.creatorNotes).toBe('')
        expect(c.systemPrompt).toBe('')
        expect(c.tags).toEqual([])
        expect(c.creator).toBe('')
        expect(c.characterVersion).toBe('')
        expect(c.personality).toBe('')
        expect(c.scenario).toBe('')
        expect(c.firstMsgIndex).toBe(-1)
        expect(c.additionalData).toEqual({ tag: [], creator: '', character_version: '' })
        expect(c.voicevoxConfig).toEqual({ SPEED_SCALE: 1, PITCH_SCALE: 0, INTONATION_SCALE: 1, VOLUME_SCALE: 1 })
        expect(c.additionalText).toBe('')
        expect(c.depth_prompt).toEqual({ depth: 0, prompt: '' })
        expect(c.hfTTS).toEqual({ model: '', language: 'en' })
        expect(c.backgroundHTML).toBe('')
        expect(c.backgroundCSS).toBe('')
        expect(c.creation_date).toBe(777)
        expect(c.ttsMode).toBe('')
        expect(c.customscript).toEqual([])
        expect(c.lastInteraction).toBe(777)
    })

    it('이미 있는 값은 덮어쓰지 않는다(0, 빈 값 포함)', () => {
        const c = bare()
        c.type = 'character'
        c.sdData = [['x', 'y']]
        c.utilityBot = true
        c.triggerscript = [{ comment: 't', type: 'manual', conditions: [], effect: [] }]
        c.alternateGreetings = ['a']
        c.exampleMessage = 'ex'
        c.creatorNotes = 'cn'
        c.systemPrompt = 'sp'
        c.tags = ['t']
        c.creator = 'cr'
        c.characterVersion = 'v'
        c.personality = 'p'
        c.scenario = 's'
        c.firstMsgIndex = 0
        c.additionalData = { tag: ['q'] }
        c.voicevoxConfig = { speaker: '1' }
        c.additionalText = 'at'
        c.depth_prompt = { depth: 4, prompt: 'dp' }
        c.hfTTS = { model: 'm', language: 'ko' }
        c.backgroundHTML = 'h'
        c.backgroundCSS = 'c'
        c.creation_date = 0
        c.ttsMode = 'openai'
        c.customscript = [{ comment: 'c', in: 'a', out: 'b', type: 'editinput' }]
        const before = structuredClone(c)
        characterFormatUpdate(emptyDb(), c, deps(999))
        expect(c.sdData).toEqual(before.sdData)
        expect(c.utilityBot).toBe(true)
        expect(c.triggerscript).toEqual(before.triggerscript)
        expect(c.alternateGreetings).toEqual(['a'])
        expect(c.exampleMessage).toBe('ex')
        expect(c.creatorNotes).toBe('cn')
        expect(c.systemPrompt).toBe('sp')
        expect(c.tags).toEqual(['t'])
        expect(c.creator).toBe('cr')
        expect(c.characterVersion).toBe('v')
        expect(c.personality).toBe('p')
        expect(c.scenario).toBe('s')
        expect(c.firstMsgIndex).toBe(0)
        expect(c.additionalData).toEqual({ tag: ['q'] })
        expect(c.voicevoxConfig).toEqual({ speaker: '1' })
        expect(c.additionalText).toBe('at')
        expect(c.depth_prompt).toEqual({ depth: 4, prompt: 'dp' })
        expect(c.hfTTS).toEqual({ model: 'm', language: 'ko' })
        expect(c.backgroundHTML).toBe('h')
        expect(c.backgroundCSS).toBe('c')
        expect(c.creation_date).toBe(0)
        expect(c.ttsMode).toBe('openai')
        expect(c.customscript).toEqual(before.customscript)
        // lastInteraction 은 항상 지금으로 바뀐다
        expect(c.lastInteraction).toBe(999)
    })

    it('null 인 sdData, utilityBot 도 채운다(checkNullish)', () => {
        const c = bare()
        ;(c as unknown as Record<string, unknown>).sdData = null
        ;(c as unknown as Record<string, unknown>).utilityBot = null
        ;(c as unknown as Record<string, unknown>).customscript = null
        characterFormatUpdate(emptyDb(), c, deps())
        expect(c.sdData).toEqual(defaultSdDataFunc())
        expect(c.utilityBot).toBe(false)
        expect(c.customscript).toEqual([])
    })

    it('null 인 ?? 대상 필드도 채운다', () => {
        const c = bare()
        ;(c as unknown as Record<string, unknown>).exampleMessage = null
        ;(c as unknown as Record<string, unknown>).firstMsgIndex = null
        characterFormatUpdate(emptyDb(), c, deps())
        expect(c.exampleMessage).toBe('')
        expect(c.firstMsgIndex).toBe(-1)
    })

    it('ttsMode: 옛 값 none 은 빈 문자열로, 그 밖의 값은 그대로', () => {
        const a = bare()
        a.ttsMode = 'none'
        characterFormatUpdate(emptyDb(), a, deps())
        expect(a.ttsMode).toBe('')
        const b = bare()
        b.ttsMode = 'vits'
        characterFormatUpdate(emptyDb(), b, deps())
        expect(b.ttsMode).toBe('vits')
    })

    it('채팅 id 에는 chaId 다음 순서로 식별자를 쓴다', () => {
        const c = bare()
        const d = deps(1, 'z')
        characterFormatUpdate(emptyDb(), c, d)
        expect(c.chats[0].id).toBe('z1')
    })
})

describe('characterFormatUpdate: postHistoryInstructions 옮기기', () => {
    it('채팅 노트 뒤에 줄바꿈으로 붙이고 trim 한 뒤 null 로 만든다', () => {
        const c = bare()
        c.chats = [{ message: [], note: 'NOTE', name: 'a', localLore: [] }]
        c.postHistoryInstructions = 'PHI'
        characterFormatUpdate(emptyDb(), c, deps())
        expect(c.chats[0].note).toBe('NOTE\nPHI')
        expect(c.postHistoryInstructions).toBeNull()
    })

    it('노트가 비어 있으면 앞 줄바꿈이 trim 으로 사라진다', () => {
        const c = bare()
        c.chats = [{ message: [], note: '', name: 'a', localLore: [] }]
        c.postHistoryInstructions = '  PHI  '
        characterFormatUpdate(emptyDb(), c, deps())
        expect(c.chats[0].note).toBe('PHI')
    })

    it('현재 채팅(chatPage)에만 붙인다', () => {
        const c = bare()
        c.chats = [{ message: [], note: 'a', name: 'a', localLore: [] }, { message: [], note: 'b', name: 'b', localLore: [] }]
        c.chatPage = 1
        c.postHistoryInstructions = 'X'
        characterFormatUpdate(emptyDb(), c, deps())
        expect(c.chats[0].note).toBe('a')
        expect(c.chats[1].note).toBe('b\nX')
    })

    it('빈 문자열이면 건드리지 않는다', () => {
        const c = bare()
        c.postHistoryInstructions = ''
        characterFormatUpdate(emptyDb(), c, deps())
        expect(c.postHistoryInstructions).toBe('')
    })

    it('이미 null 이면 그대로 null', () => {
        const c = bare()
        ;(c as unknown as Record<string, unknown>).postHistoryInstructions = null
        characterFormatUpdate(emptyDb(), c, deps())
        expect(c.postHistoryInstructions).toBeNull()
    })
})

describe('characterFormatUpdate: 로어북과 inlay', () => {
    it('globalLore 를 updateLorebooks 로 보정한다', () => {
        const c = bare()
        c.globalLore = [bareLore('hi <user> and <char>')]
        characterFormatUpdate(emptyDb(), c, deps())
        expect(c.globalLore[0].content).toBe('hi {{user}} and {{char}}')
        expect(c.globalLore[0].bookVersion).toBe(2)
    })

    it('newGenData 가 없으면 viewScreen 에 맞춰 채운다', () => {
        const c = bare()
        c.viewScreen = 'imggen'
        characterFormatUpdate(emptyDb(), c, deps())
        expect(c.newGenData).toEqual({
            prompt: 'best quality, {{slot}}',
            negative: 'worse quality',
            instructions: 'You must always output the character\'s image as a keyword-formatted prompts that can be used in stable diffusion. only output the that prompt, depending on character, place, situation, etc. keyword should be long enough.',
            emotionInstructions: '',
        })
    })

    it('newGenData 가 이미 있으면 그대로 둔다', () => {
        const c = bare()
        c.viewScreen = 'emotion'
        c.newGenData = { prompt: 'p', negative: 'n', instructions: 'i', emotionInstructions: 'e' }
        characterFormatUpdate(emptyDb(), c, deps())
        expect(c.newGenData).toEqual({ prompt: 'p', negative: 'n', instructions: 'i', emotionInstructions: 'e' })
    })

    it('viewScreen 이 none 이면 모두 빈 문자열', () => {
        const c = bare()
        characterFormatUpdate(emptyDb(), c, deps())
        expect(c.newGenData).toEqual({ prompt: '', negative: '', instructions: '', emotionInstructions: '' })
    })
})

describe('characterFormatUpdate: 그룹', () => {
    function group(): groupChat {
        return {
            type: 'group', name: 'G', firstMessage: '', chats: [], chatFolders: [], chatPage: 0, viewScreen: 'none',
            globalLore: [], characters: ['a', 'b', 'c'], autoMode: false, useCharacterLore: true, emotionImages: [],
            customscript: [], chaId: 'gid', realmId: '',
        } as unknown as groupChat
    }

    it('characterTalks, characterActive 가 없으면 4/6 과 true 로 채운다', () => {
        const g = group()
        characterFormatUpdate(emptyDb(), g as unknown as character, deps())
        expect(g.characterTalks).toEqual([4 / 6, 4 / 6, 4 / 6])
        expect(g.characterActive).toEqual([true, true, true])
    })

    it('길이가 다르면 다시 만들고 같으면 그대로 둔다', () => {
        const g = group()
        g.characterTalks = [0.1, 0.2]
        g.characterActive = [false, true, false]
        characterFormatUpdate(emptyDb(), g as unknown as character, deps())
        expect(g.characterTalks).toEqual([4 / 6, 4 / 6, 4 / 6])
        expect(g.characterActive).toEqual([false, true, false])
    })

    it('캐릭터 전용 필드는 채우지 않지만 customscript 와 lastInteraction, 채팅 보정은 한다', () => {
        const g = group()
        ;(g as unknown as Record<string, unknown>).customscript = undefined
        characterFormatUpdate(emptyDb(), g as unknown as character, deps(55))
        expect('sdData' in g).toBe(false)
        expect('creation_date' in g).toBe(false)
        expect('newGenData' in g).toBe(false)
        expect(g.customscript).toEqual([])
        expect(g.lastInteraction).toBe(55)
        expect(g.chats).toEqual([{ message: [], note: '', name: 'Chat 1', localLore: [], fmIndex: -1, id: 'id1' }])
    })

    it('그룹의 firstMsgIndex 를 채팅 fmIndex 로 쓴다', () => {
        const g = group()
        g.firstMsgIndex = 2
        characterFormatUpdate(emptyDb(), g as unknown as character, deps())
        expect(g.chats[0].fmIndex).toBe(2)
    })
})

describe('characterFormatUpdate: 번호로 부르는 형태', () => {
    it('db 에서 찾아 보정하고 다시 넣는다', () => {
        const c = bare()
        const db: Db = { characters: [createBlankChar(() => 'x'), c] }
        const r = characterFormatUpdate(db, 1, deps(5))
        expect(r).toBe(c)
        expect(db.characters[1]).toBe(c)
        expect((db.characters[1] as character).lastInteraction).toBe(5)
        expect((db.characters[1] as character).sdData).toEqual(defaultSdDataFunc())
        // 다른 캐릭터는 건드리지 않는다
        expect((db.characters[0] as character).lastInteraction).toBeUndefined()
    })

    it('캐릭터를 직접 받으면 db 를 건드리지 않는다', () => {
        const other = createBlankChar(() => 'x')
        const db: Db = { characters: [other] }
        characterFormatUpdate(db, bare(), deps())
        expect(db.characters).toEqual([other])
        expect(db.characters[0]).toBe(other)
        expect((other as character).lastInteraction).toBeUndefined()
    })

    it('번호와 직접 받는 형태의 결과가 같다', () => {
        const a = bare()
        const b = bare()
        characterFormatUpdate({ characters: [a] }, 0, deps(9))
        characterFormatUpdate(emptyDb(), b, deps(9))
        expect(a).toEqual(b)
    })

    it('db.characters 가 없으면 빈 배열로 만든 뒤 없는 번호를 읽다 실패한다(원본과 같다)', () => {
        const db = {} as Db
        expect(() => characterFormatUpdate(db, 0, deps())).toThrow()
        expect(db.characters).toEqual([])
    })
})

describe('updateLorebooks', () => {
    it('bookVersion 이 2 이상이면 그대로', () => {
        const l = bareLore('<user> @@end', { bookVersion: 2, activationPercent: 40 })
        const r = updateLorebooks([l])
        expect(r[0]).toBe(l)
        expect(r[0].content).toBe('<user> @@end')
        expect(r[0].activationPercent).toBe(40)
    })

    it('bookVersion 이 없으면 1 로 보고 변환한다', () => {
        const r = updateLorebooks([bareLore('a @@end b @@@end c <char> d <bot> e <user>')])
        expect(r[0].content).toBe('a @@depth 0 b @@depth 0 c {{char}} d {{char}} e {{user}}')
        expect(r[0].bookVersion).toBe(2)
    })

    it('activationPercent 는 @@probability 줄로 바뀌고 null 이 된다(치환보다 먼저)', () => {
        const r = updateLorebooks([bareLore('x @@end', { bookVersion: 1, activationPercent: 50 })])
        expect(r[0].content).toBe('@@probability 50\nx @@depth 0')
        expect(r[0].activationPercent).toBeNull()
    })

    it('activationPercent 가 0 이면 건드리지 않는다', () => {
        const r = updateLorebooks([bareLore('x', { activationPercent: 0 })])
        expect(r[0].content).toBe('x')
        expect(r[0].activationPercent).toBe(0)
    })

    it('같은 항목 객체를 고쳐 쓰고 새 배열을 돌려준다', () => {
        const l = bareLore('<user>')
        const input = [l]
        const r = updateLorebooks(input)
        expect(r).not.toBe(input)
        expect(r[0]).toBe(l)
        // 이미 2 가 된 항목에 다시 부르면 변하지 않는다
        updateLorebooks(r)
        expect(l.content).toBe('{{user}}')
    })

    it('대소문자는 구별한다', () => {
        const r = updateLorebooks([bareLore('<User> <CHAR>')])
        expect(r[0].content).toBe('<User> <CHAR>')
    })
})

describe('updateInlayScreen', () => {
    function withView(viewScreen: character['viewScreen'], inlay?: boolean): character {
        const c = bare()
        c.viewScreen = viewScreen
        c.inlayViewScreen = inlay
        return c
    }

    it('emotion', () => {
        const c = updateInlayScreen(withView('emotion'))
        expect(c.newGenData).toEqual({
            prompt: '', negative: '', instructions: '',
            emotionInstructions: 'You must always output the character\'s emotional image as a command. The command must be selected from a given list, only output the command, depending on the character\'s emotion. List of commands: {{slot}}',
        })
    })

    it('emotion + inlayViewScreen', () => {
        const c = updateInlayScreen(withView('emotion', true))
        expect(c.newGenData).toEqual({
            prompt: '', negative: '', instructions: '',
            emotionInstructions: 'You must always output the character\'s emotional image as a command at the end of a conversation. The command must be selected from a given list, and it\'s better to have variety than to repeat images used in previous chats. Use one image, depending on the character\'s emotion. See the list below. Form: <Emotion="<image command>"> Example: <Emotion="Agree"> List of commands: {{slot}}',
        })
    })

    it('imggen + inlayViewScreen', () => {
        const c = updateInlayScreen(withView('imggen', true))
        expect(c.newGenData).toEqual({
            prompt: 'best quality, {{slot}}',
            negative: 'worse quality',
            instructions: 'You must always output the character\'s image as a keyword-formatted prompts that can be used in stable diffusion  at the end of a conversation. Use one image, depending on character, place, situation, etc. keyword should be long enough. Form: <ImgGen="<keyword-formatted prompt>">',
            emotionInstructions: '',
        })
    })

    it('single 같은 그 밖의 화면은 모두 빈 값, 같은 객체를 돌려준다', () => {
        const c = withView('none')
        expect(updateInlayScreen(c)).toBe(c)
        expect(c.newGenData).toEqual({ prompt: '', negative: '', instructions: '', emotionInstructions: '' })
    })
})

describe('createNewCharacter / createNewGroup', () => {
    it('빈 캐릭터를 더하고 번호를 돌려주고 순서 목록에 넣는다', () => {
        const db = { characters: [], characterOrder: [] } as unknown as Pick<Database, 'characters' | 'characterOrder'>
        const newId = vi.fn(() => 'new1')
        const idx = createNewCharacter(db, newId)
        expect(idx).toBe(0)
        expect(db.characters).toHaveLength(1)
        expect(db.characters[0]).toEqual(createBlankChar(() => 'new1'))
        expect(db.characterOrder).toEqual(['new1'])
        expect(newId).toHaveBeenCalledTimes(1)
        expect(createNewCharacter(db, () => 'new2')).toBe(1)
        expect(db.characterOrder).toEqual(['new1', 'new2'])
    })

    it('그룹을 더한다(원본과 같은 필드와 순서)', () => {
        const db = { characters: [createBlankChar(() => 'a')], characterOrder: ['a'] } as unknown as Pick<Database, 'characters' | 'characterOrder'>
        const idx = createNewGroup(db, () => 'gid')
        expect(idx).toBe(1)
        const g = db.characters[1] as groupChat
        expect(g).toEqual({
            type: 'group', name: '', firstMessage: '',
            chats: [{ message: [], note: '', name: 'Chat 1', localLore: [] }],
            chatFolders: [], chatPage: 0, viewScreen: 'none', globalLore: [], characters: [],
            autoMode: false, useCharacterLore: true, emotionImages: [], customscript: [],
            chaId: 'gid', firstMsgIndex: -1, characterTalks: [], characterActive: [], realmId: '',
        })
        expect(Object.keys(g)).toEqual([
            'type', 'name', 'firstMessage', 'chats', 'chatFolders', 'chatPage', 'viewScreen', 'globalLore',
            'characters', 'autoMode', 'useCharacterLore', 'emotionImages', 'customscript', 'chaId',
            'firstMsgIndex', 'characterTalks', 'characterActive', 'realmId',
        ])
        expect(db.characterOrder).toEqual(['a', 'gid'])
    })

    it('characterOrder 가 없으면 만든다', () => {
        const db = { characters: [] } as unknown as Pick<Database, 'characters' | 'characterOrder'>
        createNewCharacter(db, () => 'q')
        expect(db.characterOrder).toEqual(['q'])
    })
})

describe('checkCharOrder', () => {
    type OrderDb = Pick<Database, 'characters' | 'characterOrder'>
    function mk(ids: Array<[string, boolean?]>, order: OrderDb['characterOrder']): OrderDb {
        return {
            characters: ids.map(([id, trashed]) => ({ chaId: id, trashTime: trashed ? 1 : undefined })) as unknown as OrderDb['characters'],
            characterOrder: order,
        }
    }
    const folder = (id: string, data: string[]) => ({ name: id, data, color: '', id })

    it('순서에 없는 캐릭터를 뒤에 더한다', () => {
        const db = mk([['a'], ['b'], ['c']], ['b'])
        checkCharOrder(db)
        expect(db.characterOrder).toEqual(['b', 'a', 'c'])
    })

    it('폴더 안에 있는 캐릭터는 순서에 따로 더하지 않는다', () => {
        const db = mk([['a'], ['b']], [folder('f', ['a'])])
        checkCharOrder(db)
        expect(db.characterOrder).toEqual([folder('f', ['a']), 'b'])
    })

    it('§temp, §playground, 휴지통 캐릭터는 더하지 않는다', () => {
        const db = mk([['§temp'], ['§playground'], ['t', true], ['ok']], [])
        checkCharOrder(db)
        expect(db.characterOrder).toEqual(['ok'])
    })

    it('없어졌거나 휴지통에 있는 캐릭터의 id 를 순서와 폴더에서 뺀다', () => {
        const db = mk([['a'], ['t', true]], ['a', 't', 'gone', folder('f', ['a', 'gone', 't'])])
        checkCharOrder(db)
        expect(db.characterOrder).toEqual(['a', folder('f', ['a'])])
    })

    it('빈 폴더와 빈 항목은 지운다', () => {
        const db = mk([['a']], [folder('e', []), null as unknown as string, 'a', folder('g', ['zz'])])
        checkCharOrder(db)
        // g 는 안의 id 가 모두 사라져 비게 되지만 그 폴더 검사는 한 번뿐이라 남는다
        expect(db.characterOrder).toEqual(['a', folder('g', [])])
    })

    it('characterOrder 가 없으면 만든다', () => {
        const db = mk([['a']], undefined as unknown as OrderDb['characterOrder'])
        checkCharOrder(db)
        expect(db.characterOrder).toEqual(['a'])
    })

    it('이미 맞으면 그대로', () => {
        const db = mk([['a'], ['b']], ['b', 'a'])
        checkCharOrder(db)
        expect(db.characterOrder).toEqual(['b', 'a'])
    })
})
