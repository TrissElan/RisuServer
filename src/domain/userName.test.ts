import { describe, expect, it } from 'vitest'
import { checkPersonaBinded, getPersonaPrompt, getUserIcon, getUserIconProtrait, getUserName } from './userName'

// 기대값은 reference/src/ts/util.ts:110-133 에서 읽었다.
const personas = [{ id: 'p1', name: 'One' }, { id: 'p2', name: 'Two' }]
function dbOf(bindedPersona: string | undefined, username: string | undefined = 'Base') {
    return { characters: [{ chatPage: 0, chats: [{ bindedPersona }] }], personas, username } as never
}

describe('getUserName', () => {
    it('채팅에 페르소나가 묶여 있으면 그 이름', () => {
        expect(getUserName(dbOf('p2'), 0)).toBe('Two')
    })
    it('묶인 페르소나가 없거나 못 찾으면 설정의 이름', () => {
        expect(getUserName(dbOf(undefined), 0)).toBe('Base')
        const db = dbOf('none')
        expect(checkPersonaBinded(db, 0)).toBeUndefined()
        expect(getUserName(db, 0)).toBe('Base')
    })
    it('선택된 캐릭터가 없거나 범위 밖이면 null 이고 설정의 이름', () => {
        const db = dbOf('p2')
        expect(checkPersonaBinded(db, -1)).toBeNull()
        expect(getUserName(db, -1)).toBe('Base')
        expect(checkPersonaBinded(db, 5)).toBeNull()
        expect(getUserName(db, 5)).toBe('Base')
    })
    it('chatPage 가 가리키는 채팅이 없으면 null', () => {
        const db = { characters: [{ chatPage: 3, chats: [{ bindedPersona: 'p2' }] }], personas, username: 'Base' } as never
        expect(checkPersonaBinded(db, 0)).toBeNull()
        expect(getUserName(db, 0)).toBe('Base')
    })
    it('설정의 이름이 없으면 User', () => {
        expect(getUserName({ characters: [], personas, username: undefined } as never, -1)).toBe('User')
    })
})

// 기대값은 reference/src/ts/util.ts:135-164 를 따라 구했다.
const richPersonas = [
    { id: 'p1', name: 'One', icon: 'icon-1', personaPrompt: 'prompt-1', largePortrait: true },
    { id: 'p2', name: 'Two', icon: 'icon-2', personaPrompt: 'prompt-2' },
]
function richDb(bindedPersona: string | undefined, extra: Record<string, unknown> = {}) {
    return {
        characters: [{ chatPage: 0, chats: [{ bindedPersona }] }],
        personas: richPersonas,
        userIcon: 'base-icon',
        personaPrompt: 'base-prompt',
        selectedPersona: 0,
        ...extra,
    } as never
}

describe('getUserIcon', () => {
    it('묶인 페르소나가 있으면 그 아이콘', () => {
        expect(getUserIcon(richDb('p2'), 0)).toBe('icon-2')
    })
    it('묶인 페르소나가 없거나 못 찾으면 설정 값', () => {
        expect(getUserIcon(richDb(undefined), 0)).toBe('base-icon')
        expect(getUserIcon(richDb('none'), 0)).toBe('base-icon')
    })
    it('선택 번호가 범위 밖이면 설정 값', () => {
        expect(getUserIcon(richDb('p2'), 5)).toBe('base-icon')
        expect(getUserIcon(richDb('p2'), -1)).toBe('base-icon')
    })
    it('설정 값이 undefined 이면 빈 문자열', () => {
        expect(getUserIcon(richDb(undefined, { userIcon: undefined }), 0)).toBe('')
    })
})

describe('getPersonaPrompt', () => {
    it('묶인 페르소나가 있으면 그 프롬프트', () => {
        expect(getPersonaPrompt(richDb('p1'), 0)).toBe('prompt-1')
    })
    it('묶인 페르소나가 없거나 못 찾으면 설정 값', () => {
        expect(getPersonaPrompt(richDb(undefined), 0)).toBe('base-prompt')
        expect(getPersonaPrompt(richDb('none'), 0)).toBe('base-prompt')
    })
    it('선택 번호가 범위 밖이면 설정 값', () => {
        expect(getPersonaPrompt(richDb('p1'), 9)).toBe('base-prompt')
    })
    it('설정 값이 undefined 이면 빈 문자열', () => {
        expect(getPersonaPrompt(richDb(undefined, { personaPrompt: undefined }), 0)).toBe('')
    })
})

describe('getUserIconProtrait', () => {
    it('묶인 페르소나가 있으면 그 largePortrait', () => {
        expect(getUserIconProtrait(richDb('p1'), 0)).toBe(true)
    })
    it('묶인 페르소나의 largePortrait 가 없으면 false 가 아니라 undefined', () => {
        expect(getUserIconProtrait(richDb('p2'), 0)).toBeUndefined()
    })
    it('묶인 페르소나가 없거나 못 찾으면 선택된 페르소나의 값', () => {
        expect(getUserIconProtrait(richDb(undefined, { selectedPersona: 0 }), 0)).toBe(true)
        expect(getUserIconProtrait(richDb('none', { selectedPersona: 0 }), 0)).toBe(true)
        expect(getUserIconProtrait(richDb(undefined, { selectedPersona: 1 }), 0)).toBeUndefined()
    })
    it('선택 번호가 범위 밖이어도 선택된 페르소나의 값', () => {
        expect(getUserIconProtrait(richDb('p2', { selectedPersona: 0 }), 5)).toBe(true)
    })
    it('선택된 페르소나가 없으면 false', () => {
        expect(getUserIconProtrait(richDb(undefined, { selectedPersona: 7 }), 0)).toBe(false)
    })
})
