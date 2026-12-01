import { describe, expect, it } from 'vitest'
import type { Database } from '../../../domain/database'
import { createActionRegistry } from '../../session/actions'
import { createTestSession } from '../../session/session.testkit'
import { createRunner } from '../core/parentActions.testkit'
import { TOGGLES_ACTION as A, registerTogglesActions } from './TogglesActions'

// 기대값은 원본 reference/src/lib/SideBars/Toggles.svelte 의 핸들러와 src/engine/cbs/chatVar 의 함수를 읽어 구했다.
// 원본 핸들러 → 동작 대응표는 TogglesActions.ts 머리에 있다.

function makeDb(extra: Record<string, unknown> = {}): Database {
    const chat = { message: [], note: '', name: 'Chat 1', localLore: [], bindedPersona: '', useLocallySetGlobalVariables: false, GLGlobalVariables: {}, scriptstate: {} }
    const char = { type: 'character', name: 'Alice', chats: [chat], chatPage: 0, chaId: 'id-1', supaMemory: false, customModuleToggle: '' }
    return { usePlainFetch: false, language: 'en', characters: [char], globalChatVariables: {}, jailbreakToggle: false, ...extra } as unknown as Database
}

function setup(dbExtra: Record<string, unknown> = {}) {
    const t = createTestSession({ db: makeDb(dbExtra) })
    t.session.stores.selectedCharID.set(0)
    const registry = createActionRegistry({ logger: t.logger })
    registerTogglesActions(registry, { getDatabase: () => t.db })
    const changed: string[] = []
    t.session.subscribe((c) => changed.push(...c.names))
    const run = createRunner(registry, t.session)
    return { ...t, registry, changed, run }
}

type ChatState = { GLGlobalVariables: Record<string, string>, useLocallySetGlobalVariables: boolean }
const chatOf = (t: ReturnType<typeof setup>) => (t.db.characters[0] as unknown as { chats: ChatState[] }).chats[0]
const charOf = (t: ReturnType<typeof setup>) => t.db.characters[0] as unknown as { supaMemory: boolean }

describe('Toggles 동작: removeLocalToggle(원본 103-111행)', () => {
    it('채팅에 있는 전역 변수를 지운다', async () => {
        const t = setup()
        chatOf(t).GLGlobalVariables.toggle_a = '1'
        await t.run(A.removeLocalToggle, { key: 'a' })
        expect(chatOf(t).GLGlobalVariables.toggle_a).toBeUndefined()
        expect(t.changed).toContain('DBState.characters')
    })

    it('없는 변수를 지워도 아무 일도 없다', async () => {
        const t = setup()
        await t.run(A.removeLocalToggle, { key: 'nope' })
        expect(chatOf(t).GLGlobalVariables).toEqual({})
    })
})

describe('Toggles 동작: setToggle(원본 128-153행)', () => {
    it('전역 모드에서는 db.globalChatVariables 에 쓴다(select·text·textarea 공통)', async () => {
        const t = setup()
        await t.run(A.setToggle, { key: 'b' }, '1')
        expect(t.db.globalChatVariables.toggle_b).toBe('1')
        await t.run(A.setToggle, { key: 'c' }, 'hello')
        expect(t.db.globalChatVariables.toggle_c).toBe('hello')
        await t.run(A.setToggle, { key: 'd' }, 'multi')
        expect(t.db.globalChatVariables.toggle_d).toBe('multi')
        expect(t.changed).toContain('DBState.globalChatVariables')
        expect(t.changed).toContain('DBState.characters')
    })

    it('전역 모드에서 채팅에 같은 변수가 있으면 지우고 전역에 쓴다', async () => {
        const t = setup()
        chatOf(t).GLGlobalVariables.toggle_a = 'local'
        await t.run(A.setToggle, { key: 'a' }, 'global')
        expect(chatOf(t).GLGlobalVariables.toggle_a).toBeUndefined()
        expect(t.db.globalChatVariables.toggle_a).toBe('global')
    })

    it('채팅 로컬 모드에서는 채팅의 GLGlobalVariables 에 쓴다', async () => {
        const t = setup()
        chatOf(t).useLocallySetGlobalVariables = true
        await t.run(A.setToggle, { key: 'a' }, 'local')
        expect(chatOf(t).GLGlobalVariables.toggle_a).toBe('local')
        expect(t.db.globalChatVariables.toggle_a).toBeUndefined()
    })
})

describe('Toggles 동작: toggleCheck(원본 169-176행)', () => {
    it('값이 없으면 1 로 만든다', async () => {
        const t = setup()
        await t.run(A.toggleCheck, { key: 'a' }, true)
        expect(t.db.globalChatVariables.toggle_a).toBe('1')
    })

    it('1 이면 0 으로 뒤집는다', async () => {
        const t = setup({ globalChatVariables: { toggle_a: '1' } })
        await t.run(A.toggleCheck, { key: 'a' }, false)
        expect(t.db.globalChatVariables.toggle_a).toBe('0')
    })

    it('채팅 로컬 모드에서는 채팅의 값을 뒤집는다', async () => {
        const t = setup()
        chatOf(t).useLocallySetGlobalVariables = true
        chatOf(t).GLGlobalVariables.toggle_a = '1'
        await t.run(A.toggleCheck, { key: 'a' }, false)
        expect(chatOf(t).GLGlobalVariables.toggle_a).toBe('0')
    })
})

describe('Toggles 동작: setJailbreakToggle(원본 185-205행)', () => {
    it('db.jailbreakToggle 을 입력값으로 맞춘다', async () => {
        const t = setup()
        await t.run(A.setJailbreakToggle, null, true)
        expect(t.db.jailbreakToggle).toBe(true)
        await t.run(A.setJailbreakToggle, null, false)
        expect(t.db.jailbreakToggle).toBe(false)
        expect(t.changed).toContain('DBState.jailbreakToggle')
    })
})

describe('Toggles 동작: setSupaMemory(원본 192-211행)', () => {
    it('그 캐릭터의 supaMemory 를 입력값으로 맞춘다', async () => {
        const t = setup()
        await t.run(A.setSupaMemory, { index: 0 }, true)
        expect(charOf(t).supaMemory).toBe(true)
        await t.run(A.setSupaMemory, { index: 0 }, false)
        expect(charOf(t).supaMemory).toBe(false)
        expect(t.changed).toContain('DBState.characters')
    })

    it('없는 캐릭터 번호는 기록만 남기고 DB 를 고치지 않는다', async () => {
        const t = setup()
        await t.run(A.setSupaMemory, { index: 9 }, true)
        expect(charOf(t).supaMemory).toBe(false)
        expect(t.logger.errors.length).toBeGreaterThan(0)
    })
})

describe('Toggles 동작: toggleLocalVariables(원본 213-223행)', () => {
    it('지금 채팅의 useLocallySetGlobalVariables 를 뒤집는다', async () => {
        const t = setup()
        await t.run(A.toggleLocalVariables, null, true)
        expect(chatOf(t).useLocallySetGlobalVariables).toBe(true)
        await t.run(A.toggleLocalVariables, null, false)
        expect(chatOf(t).useLocallySetGlobalVariables).toBe(false)
        expect(t.changed).toContain('DBState.characters')
    })
})

describe('Toggles 동작: 인자 검사와 DB 깃발', () => {
    it('모양이 틀린 인자·입력은 거절한다', () => {
        const t = setup()
        expect(t.registry.start(t.session, A.removeLocalToggle, { key: 3 }, null)).toEqual({ status: 'rejected', reason: 'invalid_args' })
        expect(t.registry.start(t.session, A.setToggle, { key: 'a' }, 3)).toEqual({ status: 'rejected', reason: 'invalid_input' })
        expect(t.registry.start(t.session, A.toggleCheck, { key: 'a' }, '1')).toEqual({ status: 'rejected', reason: 'invalid_input' })
        expect(t.registry.start(t.session, A.setJailbreakToggle, null, 'yes')).toEqual({ status: 'rejected', reason: 'invalid_input' })
        expect(t.registry.start(t.session, A.setSupaMemory, { index: -1 }, true)).toEqual({ status: 'rejected', reason: 'invalid_args' })
        expect(t.registry.start(t.session, A.toggleLocalVariables, null, 'yes')).toEqual({ status: 'rejected', reason: 'invalid_input' })
    })

    it('여섯 동작 모두 DB 를 고친다고 밝힌다', () => {
        const t = setup()
        const cases: [string, unknown, unknown][] = [
            [A.removeLocalToggle, { key: 'a' }, null],
            [A.setToggle, { key: 'a' }, 'x'],
            [A.toggleCheck, { key: 'a' }, true],
            [A.setJailbreakToggle, null, true],
            [A.setSupaMemory, { index: 0 }, true],
            [A.toggleLocalVariables, null, true],
        ]
        for (const [name, args, input] of cases) {
            const result = t.registry.start(t.session, name, args, input)
            expect(result.status, name).toBe('started')
            if (result.status === 'started') {
                expect(result.touchesDatabase, name).toBe(true)
            }
        }
    })
})
