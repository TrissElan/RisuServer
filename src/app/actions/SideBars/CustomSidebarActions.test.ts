import { describe, expect, it } from 'vitest'
import { createActionRegistry } from '../../session/actions'
import { createFakeDb, createTestSession, yieldTurn } from '../../session/session.testkit'
import { CUSTOM_SIDEBAR_ACTION, registerCustomSidebarActions } from './CustomSidebarActions'

function setup(dbExtra: Record<string, unknown> = {}) {
    const db = createFakeDb({
        characters: [{ chatPage: 0, chats: [{ bindedPersona: '' }] }] as never,
        personas: [{ name: 'P', personaPrompt: '', icon: '', id: '' }] as never,
        selectedPersona: 0,
        ...dbExtra,
    })
    const t = createTestSession({ db })
    t.session.stores.selectedCharID.set(0)
    const registry = createActionRegistry({ logger: t.logger })
    registerCustomSidebarActions(registry, { getDatabase: () => t.db, ids: { uuid: () => 'new-id' } })
    const run = async (name: string, input: unknown = null) => {
        const result = registry.start(t.session, name, null, input)
        if (result.status === 'started') {
            await result.done
        }
        return result
    }
    return { t, db, registry, run }
}

describe('CustomSidebar 동작', () => {
    it('preset 단추: openPresetList 를 뒤집는다(원본 38-40행)', async () => {
        const { t, run } = setup()
        expect(t.session.stores.openPresetList.get()).toBe(false)
        await run(CUSTOM_SIDEBAR_ACTION.togglePresetList)
        expect(t.session.stores.openPresetList.get()).toBe(true)
        await run(CUSTOM_SIDEBAR_ACTION.togglePresetList)
        expect(t.session.stores.openPresetList.get()).toBe(false)
    })

    it('loadout 단추: loadoutModalStore.open 을 뒤집는다(원본 46-48행)', async () => {
        const { t, run } = setup()
        expect(t.session.stores.loadoutModalStore.open).toBe(false)
        await run(CUSTOM_SIDEBAR_ACTION.toggleLoadoutModal)
        expect(t.session.stores.loadoutModalStore.open).toBe(true)
        await run(CUSTOM_SIDEBAR_ACTION.toggleLoadoutModal)
        expect(t.session.stores.loadoutModalStore.open).toBe(false)
    })

    it('persona 단추: 묶인 페르소나가 없을 때만 openPersonaList 를 뒤집는다(원본 50-55행)', async () => {
        const free = setup()
        await free.run(CUSTOM_SIDEBAR_ACTION.togglePersonaList)
        expect(free.t.session.stores.openPersonaList.get()).toBe(true)

        const bound = setup({ characters: [{ chatPage: 0, chats: [{ bindedPersona: 'pid' }] }] as never, personas: [{ name: 'P', personaPrompt: '', icon: '', id: 'pid' }] as never })
        await bound.run(CUSTOM_SIDEBAR_ACTION.togglePersonaList)
        expect(bound.t.session.stores.openPersonaList.get()).toBe(false)
    })

    it('핀 단추: 페르소나 id 가 없으면 만들고, 채팅의 bindedPersona 를 그 id 로 묶는다(원본 67-79행)', async () => {
        const { t, db, run } = setup()
        const seen: string[] = []
        t.session.subscribe((change) => seen.push(...change.names))
        await run(CUSTOM_SIDEBAR_ACTION.togglePersonaBind)
        await yieldTurn()
        expect(db.personas[0].id).toBe('new-id')
        expect(db.characters[0].chats[0].bindedPersona).toBe('new-id')
        expect(seen).toContain('DBState.characters')
        expect(seen).toContain('DBState.personas')
    })

    it('핀 단추: 이미 묶여 있으면 빈 글로 푼다', async () => {
        const { db, run } = setup({ characters: [{ chatPage: 0, chats: [{ bindedPersona: 'pid' }] }] as never, personas: [{ name: 'P', personaPrompt: '', icon: '', id: 'pid' }] as never })
        await run(CUSTOM_SIDEBAR_ACTION.togglePersonaBind)
        expect(db.characters[0].chats[0].bindedPersona).toBe('')
    })

    it('ModelList 의 bind: aiModel 을 고치고 알린다(원본 36행)', async () => {
        const { t, db, run } = setup()
        const seen: string[] = []
        t.session.subscribe((change) => seen.push(...change.names))
        await run(CUSTOM_SIDEBAR_ACTION.setAiModel, 'gpt4o')
        await yieldTurn()
        expect(db.aiModel).toBe('gpt4o')
        expect(seen).toContain('DBState.aiModel')
    })

    it('모델 id 가 글이 아니면 거절한다', async () => {
        const { t, registry } = setup()
        expect(registry.start(t.session, CUSTOM_SIDEBAR_ACTION.setAiModel, null, 3)).toEqual({ status: 'rejected', reason: 'invalid_input' })
    })
})
