import { describe, expect, it } from 'vitest'
import { createApiTestEnv } from './api.testkit'

function makeChars() {
    return [
        { chaId: 'a', name: 'A', chatPage: 1, globalLore: [{ key: 'g' }], chats: [{ message: [], localLore: [{ key: 'l0' }] }, { message: [{ role: 'user', data: 'hi' }, { role: 'char', data: 'yo' }], localLore: [{ key: 'l1' }] }] },
        { chaId: 'b', name: 'B', chatPage: 0, chats: [{ message: [] }] },
    ]
}

describe('캐릭터·채팅 접근 API', () => {
    it('getChar / getCharacter: 지금 선택된 캐릭터의 복사본', () => {
        const env = createApiTestEnv({ db: { characters: makeChars() } })
        env.state.selectedCharID = 1
        const c = env.api.getChar() as any
        expect(c.name).toBe('B')
        c.name = 'changed'
        expect((env.db as any).characters[1].name).toBe('B')
        expect((env.api.getCharacter() as any).name).toBe('B')
    })
    it('getChar: 선택된 캐릭터가 없으면 undefined', () => {
        const env = createApiTestEnv({ db: { characters: makeChars() } })
        env.state.selectedCharID = 9
        expect(env.api.getChar()).toBeUndefined()
    })
    it('setChar / setCharacter: 권한이 있으면 선택된 자리에 넣고 DB 를 저장한다', async () => {
        const env = createApiTestEnv({ db: { characters: makeChars() } })
        env.state.selectedCharID = 1
        await env.api.setChar({ chaId: 'z', name: 'Z' })
        expect((env.db as any).characters[1].name).toBe('Z')
        expect(env.calls.map((c) => c.name)).toEqual(['setDatabaseLite'])
        await env.api.setCharacter({ chaId: 'y', name: 'Y' })
        expect((env.db as any).characters[1].name).toBe('Y')
    })
    it('setChar: 권한이 없으면 아무것도 하지 않는다', async () => {
        const env = createApiTestEnv({ db: { characters: makeChars() }, confirmAnswer: false })
        await env.api.setChar({ name: 'Z' })
        expect((env.db as any).characters[0].name).toBe('A')
    })
    it('getCharacterFromIndex: 번호로 복사본을, 없으면 null', () => {
        const env = createApiTestEnv({ db: { characters: makeChars() } })
        expect((env.api.getCharacterFromIndex(1) as any).name).toBe('B')
        expect(env.api.getCharacterFromIndex(5)).toBeNull()
    })
    it('setCharacterToIndex: 권한이 있으면 그 번호에 넣고, 없는 번호면 무시한다', async () => {
        const env = createApiTestEnv({ db: { characters: makeChars() } })
        await env.api.setCharacterToIndex(0, { name: 'X' })
        await env.api.setCharacterToIndex(8, { name: 'never' })
        expect((env.db as any).characters.map((c: any) => c.name)).toEqual(['X', 'B'])
    })
    it('getChatFromIndex / setChatToIndex', async () => {
        const env = createApiTestEnv({ db: { characters: makeChars() } })
        expect((env.api.getChatFromIndex(0, 1) as any).message).toHaveLength(2)
        expect(env.api.getChatFromIndex(0, 7)).toBeNull()
        expect(env.api.getChatFromIndex(7, 0)).toBeNull()
        await env.api.setChatToIndex(0, 1, { message: [] })
        await env.api.setChatToIndex(0, 7, { message: ['no'] })
        expect((env.db as any).characters[0].chats[1].message).toEqual([])
        expect((env.db as any).characters[0].chats).toHaveLength(2)
    })
    it('getCurrentCharacterIndex / getCurrentChatIndex', () => {
        const env = createApiTestEnv({ db: { characters: makeChars() } })
        expect(env.api.getCurrentCharacterIndex()).toBe(0)
        expect(env.api.getCurrentChatIndex()).toBe(1)
        env.state.selectedCharID = 5
        expect(() => env.api.getCurrentChatIndex()).toThrow(TypeError)
    })
    it('getCurrentLorebookEntries: 캐릭터, 채팅, 모듈 로어북을 이어 붙인 복사본', () => {
        const env = createApiTestEnv({ db: { characters: makeChars() } })
        const entries = env.api.getCurrentLorebookEntries() as any[]
        expect(entries.map((e) => e.key)).toEqual(['g', 'l1', 'mk'])
        env.state.selectedCharID = 9
        expect(env.api.getCurrentLorebookEntries()).toEqual([])
    })
})

describe('parseRisuChat', () => {
    it('선택된 캐릭터가 없으면 No character selected', async () => {
        const env = createApiTestEnv({ db: { characters: makeChars() } })
        env.state.selectedCharID = 9
        await expect(env.api.parseRisuChat('x')).rejects.toThrow('No character selected')
    })
    it('채팅이 없으면 No active chat found', async () => {
        const env = createApiTestEnv({ db: { characters: [{ chaId: 'a', chatPage: 3, chats: [] }] } })
        await expect(env.api.parseRisuChat('x')).rejects.toThrow('No active chat found')
    })
    it('messageIndex 가 범위 밖이거나 정수가 아니면 Invalid messageIndex', async () => {
        const env = createApiTestEnv({ db: { characters: makeChars() } })
        for (const bad of [-2, 2, 1.5]) {
            await expect(env.api.parseRisuChat('x', { messageIndex: bad })).rejects.toThrow(`Invalid messageIndex: ${bad}`)
        }
    })
    it('기본은 chatID -1 로 CBS 만 처리한다', async () => {
        const env = createApiTestEnv({ db: { characters: makeChars() } })
        expect(await env.api.parseRisuChat('hello')).toBe('parsed:hello')
        const [text, arg] = env.calls[0].args as [string, any]
        expect(text).toBe('hello')
        expect(arg.chatID).toBe(-1)
        expect(arg.chara.chaId).toBe('a')
        expect(arg.cbsConditions).toEqual({})
        expect(env.calls.some((c) => c.name === 'processScriptFull')).toBe(false)
    })
    it('role 은 cbsConditions.chatRole 이 되고 직접 준 조건이 덮어쓴다', async () => {
        const env = createApiTestEnv({ db: { characters: makeChars() } })
        await env.api.parseRisuChat('t', { role: 'user', messageIndex: 1, cbsConditions: { firstmsg: true } })
        const arg = env.calls[0].args[1] as any
        expect(arg.cbsConditions).toEqual({ chatRole: 'user', firstmsg: true })
        expect(arg.role).toBe('user')
        await env.api.parseRisuChat('t', { role: 'user', cbsConditions: { chatRole: 'char' } })
        expect((env.calls[1].args[1] as any).cbsConditions).toEqual({ chatRole: 'char' })
    })
    it('text 가 없으면 빈 글로 처리한다', async () => {
        const env = createApiTestEnv({ db: { characters: makeChars() } })
        await env.api.parseRisuChat(undefined as any)
        expect(env.calls[0].args[0]).toBe('')
    })
    it('processRegex 가 켜져 있으면 editprocess 정규식 처리를 거친 값을 돌려준다', async () => {
        const env = createApiTestEnv({ db: { characters: makeChars() } })
        expect(await env.api.parseRisuChat('t', { processRegex: true, messageIndex: 0 })).toBe('script:parsed:t')
        const call = env.calls.find((c) => c.name === 'processScriptFull')!
        expect(call.args.slice(1)).toEqual(['parsed:t', 'editprocess', 0, {}])
    })
})
