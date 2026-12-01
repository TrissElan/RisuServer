import { describe, expect, it } from 'vitest'
import { createPresetTemplate } from '../../../domain/preset'
import { createActionRegistry } from '../../session/actions'
import { createTestSession } from '../../session/session.testkit'
import { CHAT_BINDING_ACTION as A, registerChatBindingActions } from './ChatBindingActions'

describe('ChatBindingActions', () => {
    it('채팅별 메인/보조 모델 바인딩, 프롬프트 프리셋 및 페르소나 전환이 동작한다', async () => {
        const t = createTestSession()
        t.db.characters = [{
            type: 'character',
            chaId: 'c1',
            name: 'Alice',
            chatPage: 0,
            chats: [{ message: [], note: '', name: 'Chat 1', localLore: [] }],
        }] as never
        t.db.botPresets = [
            { ...createPresetTemplate(), name: 'Preset A' },
            { ...createPresetTemplate(), name: 'Preset B' },
        ]
        t.db.botPresetsId = 0
        t.db.personas = [
            { name: 'User1', personaPrompt: 'p1', icon: '', id: 'u1', note: '' },
            { name: 'User2', personaPrompt: 'p2', icon: '', id: 'u2', note: '' },
        ]
        t.db.selectedPersona = 0
        t.db.username = 'User1'
        t.session.stores.selectedCharID.set(0)

        const registry = createActionRegistry({ logger: t.logger })
        registerChatBindingActions(registry, { getDatabase: () => t.db })
        const run = async (name: string, args: unknown = null, input: unknown = null) => {
            const r = registry.start(t.session, name, args, input)
            if (r.status === 'started') {
                await r.done
            }
        }

        await run(A.setChatModel, { slot: 'main' }, 'um-1')
        await run(A.setChatModel, { slot: 'sub' }, 'um-2')
        expect(t.db.characters[0].chats[0].unifiedModelBinding).toEqual({ main: 'um-1', sub: 'um-2' })

        await run(A.selectPreset, null, '1')
        expect(t.db.botPresetsId).toBe(1)

        await run(A.selectPersona, null, '1')
        expect(t.db.selectedPersona).toBe(1)
        expect(t.db.username).toBe('User2')

        await run(A.openPresetList)
        expect(t.session.stores.openPresetList.get()).toBe(true)
        await run(A.openPersonaList)
        expect(t.session.stores.openPersonaList.get()).toBe(true)
    })
})
