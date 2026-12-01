import { describe, expect, it } from 'vitest'
import { createActionRegistry } from '../../session/actions'
import { createTestSession } from '../../session/session.testkit'
import { languageFor } from '../../../shared/lang'
import { GRID_CATALOG_ACTION as A, gridCatalogLocalState, registerGridCatalogActions } from './GridCatalogActions'
import type { Database } from '../../../domain/database'

// 기대값은 원본 reference/src/lib/Others/GridCatalog.svelte 의 핸들러와 원본 removeChar(reference/src/ts/characters.ts:809-840)를 읽어 구했다.
// 원본과 같은 모양인지는 parity/viewOthersGridCatalog.test.ts 가 원본을 mount 해 견준다.

function char(over: Record<string, unknown> = {}) {
    return {
        type: 'character',
        name: 'Alice',
        image: '',
        chats: [{ message: [], note: '', name: 'Chat 1', localLore: [], fmIndex: -1, id: 'c1' }],
        chatFolders: [],
        chatPage: 0,
        chaId: 'id-1',
        globalLore: [],
        supaMemory: false,
        customModuleToggle: '',
        lastInteraction: 0,
        ...over,
    }
}

function makeDb(characters: Record<string, unknown>[]): Database {
    return {
        usePlainFetch: false,
        language: 'en',
        characters,
        characterOrder: [],
        personas: [],
        selectedPersona: 0,
        username: 'User',
        customSidebarItems: [],
        customPromptTemplateToggle: '',
        globalChatVariables: {},
        jailbreak: '',
        jailbreakToggle: false,
        hypaV3: false,
        hypaV3Presets: [],
        hypaV3PresetId: 0,
        modules: [],
        enabledModules: [],
        moduleIntergration: '',
    } as unknown as Database
}

interface Calls {
    changeChar: { index: number, reseter: boolean }[]
    reload: number
    endGrid: number
}

function setup(characters: Record<string, unknown>[] = [char(), char({ name: 'Bob', chaId: 'id-2' })]) {
    const t = createTestSession({ db: makeDb(characters) })
    t.clock.value = 1234
    const calls: Calls = { changeChar: [], reload: 0, endGrid: 0 }
    const registry = createActionRegistry({ logger: t.logger })
    // 부모가 준 endGrid 동작 참조의 대상
    registry.register({
        name: 'test#parentEnd',
        touchesDatabase: false,
        run() {
            calls.endGrid += 1
        },
    })
    registerGridCatalogActions(registry, {
        logger: t.logger,
        clock: t.clock,
        getDatabase: () => t.db,
        getLanguage: () => languageFor('en'),
        async changeChar(session, index, reseter) {
            calls.changeChar.push({ index, reseter: typeof reseter === 'function' })
            session.stores.selectedCharID.set(index)
        },
        requestFullEncoderReload() {
            calls.reload += 1
        },
    })
    const start = (name: string, args: unknown, input: unknown = null) => registry.start(t.session, name, args, input)
    const run = async (name: string, args: unknown, input: unknown = null) => {
        const result = start(name, args, input)
        if (result.status === 'started') {
            await result.done
        }
        return result
    }
    return { ...t, registry, start, run, calls }
}

// 알림창이 뜨기를 기다렸다가 그 답을 넣는다(확인창의 답은 'yes' 여야 참이다).
async function answerWhen(t: ReturnType<typeof setup>, type: string, msg: string): Promise<void> {
    for (let i = 0; i < 500; i++) {
        if (t.session.stores.alertStore.get().type === type) {
            t.session.stores.alertStore.set({ type: 'none', msg })
            return
        }
        await new Promise<void>((resolve) => setTimeout(resolve, 0))
    }
    throw new Error(`알림 ${type} 이 뜨지 않았다`)
}

async function runWithAnswers(t: ReturnType<typeof setup>, name: string, args: unknown, answers: string[]) {
    const result = t.start(name, args, null)
    if (result.status !== 'started') {
        return result
    }
    for (const answer of answers) {
        await answerWhen(t, 'ask', answer)
    }
    await result.done
    return result
}

describe('GridCatalog 동작: 갈래·검색·뒤로', () => {
    it('selectTab 은 갈래 0~3 을 지역 상태 selected 에 넣는다(원본 72-81행)', async () => {
        const t = setup()
        for (const tab of [0, 1, 2, 3]) {
            await t.run(A.selectTab, { tab })
            expect(gridCatalogLocalState(t.session.local).selected.get()).toBe(tab)
        }
    })

    it('selectTab 은 0~3 밖의 갈래와 정수가 아닌 값을 거절한다', () => {
        const t = setup()
        expect(t.start(A.selectTab, { tab: 4 }, null).status).toBe('rejected')
        expect(t.start(A.selectTab, { tab: -1 }, null).status).toBe('rejected')
        expect(t.start(A.selectTab, { tab: 1.5 }, null).status).toBe('rejected')
        expect(gridCatalogLocalState(t.session.local).selected.get()).toBe(3)
    })

    it('setSearch 는 입력 글을 search 에 넣는다(원본 68행 bind:value)', async () => {
        const t = setup()
        await t.run(A.setSearch, null, 'ali')
        expect(gridCatalogLocalState(t.session.local).search.get()).toBe('ali')
    })

    it('setSearch 는 글이 아닌 입력을 거절한다', () => {
        const t = setup()
        expect(t.start(A.setSearch, null, 3).status).toBe('rejected')
    })

    it('endGrid 는 부모의 endGrid 동작을 부른다(원본 62행)', async () => {
        const t = setup()
        await t.run(A.endGrid, { endGrid: { name: 'test#parentEnd' } })
        expect(t.calls.endGrid).toBe(1)
    })

    it('endGrid 에 부모 동작이 없으면 아무것도 부르지 않는다', async () => {
        const t = setup()
        await t.run(A.endGrid, { endGrid: null })
        expect(t.calls.endGrid).toBe(0)
    })
})

describe('GridCatalog 동작: 캐릭터 고르기', () => {
    it('changeChar 는 DB 범위 안의 번호로 changeChar 를 부른다(원본 changeChar(char.index))', async () => {
        const t = setup()
        await t.run(A.changeChar, { index: 1 })
        expect(t.calls.changeChar).toEqual([{ index: 1, reseter: true }])
    })

    it('changeChar 는 DB 범위 밖의 번호면 아무것도 하지 않는다', async () => {
        const t = setup()
        await t.run(A.changeChar, { index: 5 })
        expect(t.calls.changeChar).toEqual([])
    })

    it('changeChar 는 음수나 정수가 아닌 번호를 거절한다', () => {
        const t = setup()
        expect(t.start(A.changeChar, { index: -1 }, null).status).toBe('rejected')
        expect(t.start(A.changeChar, { index: 0.5 }, null).status).toBe('rejected')
    })
})

describe('GridCatalog 동작: 지우기·되살리기', () => {
    it('removeChar normal 은 chaId 로 찾아 이름을 DB 에서 읽고 휴지통(trashTime)으로 보낸다(원본 123-126행, removeChar 809-840)', async () => {
        const t = setup()
        await runWithAnswers(t, A.removeChar, { chaId: 'id-2', type: 'normal' }, ['yes', 'yes'])
        const db = t.db as unknown as { characters: { chaId: string, trashTime?: number }[] }
        const bob = db.characters.find((c) => c.chaId === 'id-2')
        expect(bob?.trashTime).toBe(1234)
        expect(t.calls.reload).toBe(1)
        expect(t.session.stores.selectedCharID.get()).toBe(-1)
    })

    it('removeChar 의 확인창에 답하지 않으면(아니요) 지우지 않는다', async () => {
        const t = setup()
        await runWithAnswers(t, A.removeChar, { chaId: 'id-2', type: 'normal' }, ['no'])
        const db = t.db as unknown as { characters: { chaId: string, trashTime?: number }[] }
        expect(db.characters.find((c) => c.chaId === 'id-2')?.trashTime).toBeUndefined()
        expect(t.calls.reload).toBe(0)
    })

    it('removeChar permanent 은 목록에서 뺀다(원본 150-153행, 휴지통의 영구 지우기)', async () => {
        const t = setup([char(), char({ name: 'Bob', chaId: 'id-2', trashTime: 500 })])
        await runWithAnswers(t, A.removeChar, { chaId: 'id-2', type: 'permanent' }, ['yes', 'yes'])
        const db = t.db as unknown as { characters: { chaId: string }[] }
        expect(db.characters.map((c) => c.chaId)).toEqual(['id-1'])
        expect(t.calls.reload).toBe(1)
    })

    it('removeChar 는 없는 chaId 면 확인창도 띄우지 않고 아무것도 하지 않는다', async () => {
        const t = setup()
        const result = await t.run(A.removeChar, { chaId: 'nope', type: 'normal' })
        expect(result.status).toBe('started')
        expect(t.session.stores.alertStore.get().type).toBe('none')
        expect(t.calls.reload).toBe(0)
    })

    it('removeChar 는 type 이 normal·permanent 가 아니면 거절한다', () => {
        const t = setup()
        expect(t.start(A.removeChar, { chaId: 'id-2', type: 'permanentForce' }, null).status).toBe('rejected')
        expect(t.start(A.removeChar, { chaId: 3, type: 'normal' }, null).status).toBe('rejected')
    })

    it('restoreChar 는 chaId 로 찾아 trashTime 을 지운다(원본 141-149행)', async () => {
        const t = setup([char(), char({ name: 'Bob', chaId: 'id-2', trashTime: 500 })])
        await t.run(A.restoreChar, { chaId: 'id-2' })
        const db = t.db as unknown as { characters: { chaId: string, trashTime?: number }[] }
        expect(db.characters.find((c) => c.chaId === 'id-2')?.trashTime).toBeUndefined()
    })

    it('restoreChar 는 없는 chaId 면 아무것도 하지 않는다', async () => {
        const t = setup([char(), char({ name: 'Bob', chaId: 'id-2', trashTime: 500 })])
        await t.run(A.restoreChar, { chaId: 'nope' })
        const db = t.db as unknown as { characters: { chaId: string, trashTime?: number }[] }
        expect(db.characters.find((c) => c.chaId === 'id-2')?.trashTime).toBe(500)
    })
})
