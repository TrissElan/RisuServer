import { describe, expect, it } from 'vitest'
import { convertOffSpecCards } from './convertOffSpecCards'
import { defaultSdDataFunc } from '../../../domain/image'

const ids = () => {
    let n = 0
    return { newId: () => `cid-${++n}` }
}

describe('convertOffSpecCards 옛 Tavern 형식', () => {
    it('필드를 원본 규칙대로 옮긴다', () => {
        const c = convertOffSpecCards({
            avatar: 'none', chat: 'x', create_date: 'd', name: 'N', description: 'D', first_mes: 'F',
            mes_example: 'E', personality: 'P', scenario: 'S', talkativeness: '0.5',
        }, 'img1', ids())
        expect(c).toEqual({
            name: 'N', firstMessage: 'F', desc: 'D', notes: '',
            chats: [{ message: [], note: '', name: 'Chat 1', localLore: [] }],
            chatPage: 0, image: 'img1', emotionImages: [], bias: [], globalLore: [],
            viewScreen: 'none', chaId: 'cid-1', sdData: defaultSdDataFunc(), utilityBot: false,
            customscript: [], exampleMessage: 'E', creatorNotes: '',
            // 옛 형식에는 spec_version 이 '2.0' 이 아니므로 시스템 프롬프트 자리는 '' 이다
            systemPrompt: '', postHistoryInstructions: '',
            alternateGreetings: [], tags: [], creator: '', characterVersion: '',
            personality: 'P', scenario: 'S', firstMsgIndex: -1, replaceGlobalNote: '',
            triggerscript: [], additionalText: '', loreExt: undefined, loreSettings: undefined,
            chatFolders: [],
        })
    })

    it('비어 있으면 이름과 첫 메시지에 기본 문구를 쓴다', () => {
        const c = convertOffSpecCards({} as any, undefined, ids())
        expect(c.name).toBe('unknown name')
        expect(c.firstMessage).toBe('unknown first message')
        expect(c.desc).toBe('')
        expect(c.exampleMessage).toBeUndefined()
        expect(c.personality).toBe('')
        expect(c.scenario).toBe('')
        expect(c.image).toBeUndefined()
    })

    it('char_name 같은 다른 이름의 필드는 읽지 않는다(원본은 name, first_mes 만 읽는다)', () => {
        const c = convertOffSpecCards({ char_name: 'X', char_persona: 'Y', char_greeting: 'Z' } as any, undefined, ids())
        expect(c.name).toBe('unknown name')
        expect(c.firstMessage).toBe('unknown first message')
        expect(c.desc).toBe('')
    })

    it('spec_version 이 2.0 이면 data 를 읽고 시스템 프롬프트와 로어북도 옮긴다', () => {
        const c = convertOffSpecCards({
            spec: 'chara_card_v2', spec_version: '2.0',
            data: {
                name: 'V2N', first_mes: 'V2F', description: 'V2D', mes_example: 'V2E', personality: 'V2P', scenario: 'V2S',
                system_prompt: 'SYS', post_history_instructions: 'PHI',
                character_book: {
                    extensions: {},
                    entries: [{ keys: ['a'], content: 'ca', extensions: {}, enabled: true, insertion_order: 1 }],
                },
            },
        } as any, undefined, ids())
        expect(c.name).toBe('V2N')
        expect(c.systemPrompt).toBe('SYS')
        expect(c.postHistoryInstructions).toBe('PHI')
        expect(c.globalLore.length).toBe(1)
        expect(c.globalLore[0]).toMatchObject({ key: 'a', content: 'ca', insertorder: 1 })
        // 설정 값이 모자라서 loreSettings 는 undefined, loreExt 는 charbook.extensions
        expect(c.loreSettings).toBeUndefined()
        expect(c.loreExt).toEqual({})
        // 이 함수는 replaceGlobalNote 에 post_history_instructions 를 넣지 않는다
        expect(c.replaceGlobalNote).toBe('')
    })

    it('2.0 인데 시스템 프롬프트가 없으면 undefined ?? "" 로 빈 문자열이다', () => {
        const c = convertOffSpecCards({ spec_version: '2.0', data: { name: 'n' } } as any, undefined, ids())
        expect(c.systemPrompt).toBe('')
        expect(c.postHistoryInstructions).toBe('')
    })

    it('2.0 인데 data 가 없으면 원본처럼 TypeError', () => {
        expect(() => convertOffSpecCards({ spec_version: '2.0' } as any, undefined, ids())).toThrow(TypeError)
    })
})
