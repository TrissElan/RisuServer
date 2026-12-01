import { describe, expect, it, vi } from 'vitest'
import type { Database } from '../../../domain/database'
import { createActionRegistry } from '../../session/actions'
import { createTestSession } from '../../session/session.testkit'
import { HYPA_V3_MEMORY_ACTION as A, registerHypaV3MemoryActions } from './HypaV3MemoryActions'

function makeDb(): Database {
    return {
        characters: [{
            chaId: 'char-1',
            name: 'Alice',
            chatPage: 0,
            chats: [{
                id: 'chat-1',
                name: 'Chat 1',
                message: [
                    { role: 'user', data: '안녕', chatId: 'm1' },
                    { role: 'char', data: '반가워', chatId: 'm2' },
                    { role: 'user', data: '어디 가?', chatId: 'm3' },
                ],
                hypaV3Data: {
                    summaries: [
                        { text: '첫 요약', chatMemos: ['m1', 'm2'], isImportant: false },
                        { text: '둘째 요약', chatMemos: ['m3'], isImportant: true },
                    ],
                },
            }],
        }],
    } as unknown as Database
}

async function runAct(registry: ReturnType<typeof createActionRegistry>, session: ReturnType<typeof createTestSession>['session'], name: string, args: unknown = null, input: unknown = null) {
    const res = registry.start(session, name, args, input)
    expect(res.status).toBe('started')
    if (res.status === 'started') {
        await res.done
    }
}

describe('HypaV3MemoryActions', () => {
    it('편집 저장, 개별 삭제, 연결 메시지 재요약, 전체 삭제가 모두 동작한다', async () => {
        const db = makeDb()
        const { session, logger } = createTestSession({ db })
        session.stores.selectedCharID.set(0)
        session.stores.hypaV3ModalOpen.set(true)

        const resummarize = vi.fn(async (_s, msgs) => `재요약(${msgs.length})`)
        const registry = createActionRegistry({ logger })
        registerHypaV3MemoryActions(registry, { getDatabase: () => db, logger, resummarize })

        // 1. 편집 저장
        await runAct(registry, session, A.setDraft, { index: 0 }, '수정된 첫 요약')
        await runAct(registry, session, A.saveSummary, { index: 0 })
        expect(db.characters[0].chats[0].hypaV3Data!.summaries[0].text).toBe('수정된 첫 요약')

        // 2. 연결 메시지 재요약
        await runAct(registry, session, A.resummarize, { index: 0 })
        expect(resummarize).toHaveBeenCalledTimes(1)
        expect(resummarize.mock.calls[0][1]).toEqual([
            { role: 'user', content: '안녕', memo: 'm1' },
            { role: 'assistant', content: '반가워', memo: 'm2' },
        ])
        expect(db.characters[0].chats[0].hypaV3Data!.summaries[0].text).toBe('재요약(2)')

        // 3. 개별 삭제
        await runAct(registry, session, A.deleteSummary, { index: 0 })
        expect(db.characters[0].chats[0].hypaV3Data!.summaries).toHaveLength(1)
        expect(db.characters[0].chats[0].hypaV3Data!.summaries[0].text).toBe('둘째 요약')

        // 4. 전체 삭제 (확인창 응답)
        const pendingClear = runAct(registry, session, A.clearAllSummaries)
        await new Promise((r) => setTimeout(r, 0))
        const alert = session.stores.alertStore.get()
        expect(alert.type).toBe('ask')
        session.stores.alertStore.set({ type: 'none', msg: 'yes' })
        await pendingClear
        expect(db.characters[0].chats[0].hypaV3Data!.summaries).toEqual([])
    })
})
