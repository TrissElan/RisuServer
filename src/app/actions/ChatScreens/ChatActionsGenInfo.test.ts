// 원본: reference/src/lib/ChatScreens/Chat.svelte:452-467 (생성 정보 단추)
// showGenerationInfo 의 시험. idx 0 이상은 DB 의 메시지 생성 정보, 0 미만은 화면이 보낸 생성 정보를 쓴다(원본의 idx >= 0 ? DB : props).
import { describe, expect, it } from 'vitest'
import { createChatTestEnv, userMsg } from '../../chat/chat.testkit'
import { createActionRegistry } from '../../session/actions'
import { registerChatActions, CHAT_ACTION } from './ChatActions'
import type { ChatScreensActionDeps } from './deps'

function setup() {
    const env = createChatTestEnv({ characters: undefined })
    env.session.stores.selectedCharID.set(0)
    const shown: unknown[] = []
    ;(env.session.dialog as unknown as { alertRequestData(info: unknown): void }).alertRequestData = (info) => { shown.push(info) }
    const registry = createActionRegistry({ logger: env.t.logger })
    const deps: ChatScreensActionDeps = {
        logger: env.t.logger,
        getDatabase: () => env.db,
        chat: () => env.use,
        pickFiles: async () => [],
        saveAsset: async () => 'assets/saved.png',
        screenShot: async () => {},
        scrollToLatestMessage: () => {},
        scrollToMessage: async () => {},
    }
    registerChatActions(registry, deps)
    const run = async (args: unknown) => {
        const result = registry.start(env.session, CHAT_ACTION.showGenerationInfo, args, null)
        expect(result.status).toBe('started')
        if (result.status === 'started') await result.done
    }
    return { env, run, shown }
}

describe('showGenerationInfo (원본 Chat.svelte:452-467)', () => {
    it('idx 가 0 이상이면 DB 의 그 메시지 생성 정보를 보인다', async () => {
        const t = setup()
        const msg = { ...userMsg('hi'), generationInfo: { model: 'db-model' } }
        t.env.use.ctx.chat().message.push(msg as never)
        await t.run({ idx: 0 })
        expect(t.shown).toEqual([{ genInfo: { model: 'db-model' }, idx: 0 }])
    })

    it('idx 가 0 미만이면 화면이 보낸 생성 정보를 보인다', async () => {
        const t = setup()
        await t.run({ idx: -1, genInfo: { model: 'screen-model' } })
        expect(t.shown).toEqual([{ genInfo: { model: 'screen-model' }, idx: -1 }])
    })

    it('idx 가 0 미만이고 생성 정보가 없으면 아무것도 보이지 않는다', async () => {
        const t = setup()
        await t.run({ idx: -1 })
        expect(t.shown).toEqual([])
    })

    it('idx 가 0 미만일 때 모델 이름이 없는 생성 정보는 받지 않는다', async () => {
        const t = setup()
        await t.run({ idx: -1, genInfo: { model: 3 } })
        expect(t.shown).toEqual([])
    })
})
