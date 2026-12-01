import { describe, expect, it } from 'vitest'
import type { Database } from '../../../domain/database'
import type { OpenAIChat } from '../../../domain/chat'
import type { LorebookResult } from '../../../engine/lorebook/types'
import type { RisuModule } from '../../../domain/module'
import type { FetchLogEntry } from '../../../ports/http'
import { createActionRegistry } from '../../session/actions'
import type { ActionRegistry } from '../../session/actions'
import { createTestSession } from '../../session/session.testkit'
import { createRunner } from '../core/parentActions.testkit'
import { DEV_TOOL_ACTION as A, devToolLocalState, registerDevToolActions } from './DevToolActions'
import type { DevToolActionDeps } from './DevToolActions'

// 기대값은 원본 reference/src/lib/SideBars/DevTool.svelte 의 핸들러를 읽어 구했다(동작 파일 머리의 대응표).

function makeDb(extra: Record<string, unknown> = {}): Database {
    const char = {
        type: 'character',
        name: 'Alice',
        desc: 'desc',
        personality: 'p',
        scenario: 's',
        globalLore: [],
        chats: [{
            message: [{ role: 'user', data: 'hello' }],
            scriptstate: { hp: 10, name: 'Bob', obj: { a: 1 } },
        }],
        chatPage: 0,
    }
    return { usePlainFetch: false, language: 'en', characters: [char], promptTemplate: [], ...extra } as unknown as Database
}

interface World {
    sendChatCalls: { index: number | undefined, arg: unknown }[]
    lorebookCalls: number
    moduleCalls: number
    fetchLogCalls: number
    picked: { name: string, data: Uint8Array }[]
    previewFormated: OpenAIChat[]
    previewBody: string
    lorebook: LorebookResult
    modules: RisuModule[]
    fetchLogs: FetchLogEntry[]
}

function setup(dbExtra: Record<string, unknown> = {}) {
    const t = createTestSession({ db: makeDb(dbExtra) })
    t.session.stores.selectedCharID.set(0)
    const world: World = {
        sendChatCalls: [],
        lorebookCalls: 0,
        moduleCalls: 0,
        fetchLogCalls: 0,
        picked: [],
        previewFormated: [],
        previewBody: '',
        lorebook: { actives: [], matchLog: [] },
        modules: [],
        fetchLogs: [],
    }
    const deps: DevToolActionDeps = {
        logger: t.logger,
        getDatabase: () => t.db,
        async sendChat(session, index, arg) {
            // 단추를 누른 세션이 넘어와야 한다
            expect(session).toBe(t.session)
            world.sendChatCalls.push({ index, arg })
            t.session.stores.previewFormated.set(world.previewFormated)
            t.session.stores.previewBody.set(world.previewBody)
            return true
        },
        async loadLoreBookV3Prompt(session) {
            expect(session).toBe(t.session)
            world.lorebookCalls += 1
            return world.lorebook
        },
        getModules(session) {
            expect(session).toBe(t.session)
            world.moduleCalls += 1
            return world.modules
        },
        getFetchLogs() {
            world.fetchLogCalls += 1
            return world.fetchLogs
        },
        getFiles: () => ({ pickFiles: async () => world.picked }),
    }
    const registry: ActionRegistry = createActionRegistry({ logger: t.logger })
    registerDevToolActions(registry, deps)
    const changed: string[] = []
    t.session.subscribe((c) => changed.push(...c.names))
    const run = createRunner(registry, t.session)
    const alert = () => t.session.stores.alertStore.get()
    return { ...t, world, registry, changed, run, alert }
}

const chatOf = (t: ReturnType<typeof setup>) => (t.db.characters[0] as unknown as { chats: { message: { role: string, data: string }[], scriptstate: Record<string, unknown> }[] }).chats[0]

describe('DevTool 동작: Variables 칸의 scriptstate(원본 119, 121행)', () => {
    it('글 칸은 글을, 숫자 칸은 숫자를 DB 에 쓴다', async () => {
        const t = setup()
        await t.run(A.setScriptState, { key: 'name' }, 'Carol')
        expect(chatOf(t).scriptstate.name).toBe('Carol')
        expect(t.changed).toContain('DBState')
        await t.run(A.setScriptState, { key: 'hp' }, 42)
        expect(chatOf(t).scriptstate.hp).toBe(42)
    })

    it('숫자 칸을 비우면 null 이 들어간다(원본 bind:value)', async () => {
        const t = setup()
        await t.run(A.setScriptState, { key: 'hp' }, null)
        expect(chatOf(t).scriptstate.hp).toBeNull()
    })

    it('없는 키는 무시한다', async () => {
        const t = setup()
        await t.run(A.setScriptState, { key: 'nope' }, 'x')
        expect(chatOf(t).scriptstate.nope).toBeUndefined()
    })
})

describe('DevTool 동작: Autopilot 칸(원본 166-211행)', () => {
    it('setAutopilot 은 지역 상태를 고친다', async () => {
        const t = setup()
        const state = devToolLocalState(t.session.local)
        state.autopilot.push('a', 'b')
        await t.run(A.setAutopilot, { index: 1 }, 'B')
        expect(state.autopilot).toEqual(['a', 'B'])
    })

    it('더하기·지우기는 지역 상태를 고친다', async () => {
        const t = setup()
        const state = devToolLocalState(t.session.local)
        await t.run(A.addAutopilot, null, null)
        await t.run(A.addAutopilot, null, null)
        expect(state.autopilot).toEqual(['', ''])
        await t.run(A.removeAutopilot, null, null)
        expect(state.autopilot).toEqual([''])
    })

    it('파일 가져오기: txt 는 줄마다, csv 는 \\n·\\t·\\r 을 풀고, json 은 배열', async () => {
        const t = setup()
        const state = devToolLocalState(t.session.local)
        t.world.picked = [{ name: 'a.txt', data: new TextEncoder().encode('x\ny') }]
        await t.run(A.importAutopilot, null, null)
        expect(state.autopilot).toEqual(['x', 'y'])

        t.world.picked = [{ name: 'a.csv', data: new TextEncoder().encode('a\\nb,c\\td\r\n') }]
        await t.run(A.importAutopilot, null, null)
        expect(state.autopilot).toEqual(['a\nb,c\td', ''])

        t.world.picked = [{ name: 'a.json', data: new TextEncoder().encode('["p","q"]') }]
        await t.run(A.importAutopilot, null, null)
        expect(state.autopilot).toEqual(['p', 'q'])
    })

    it('파일을 고르지 않으면 그대로 둔다', async () => {
        const t = setup()
        const state = devToolLocalState(t.session.local)
        state.autopilot.push('keep')
        t.world.picked = []
        await t.run(A.importAutopilot, null, null)
        expect(state.autopilot).toEqual(['keep'])
    })
})

describe('DevTool 동작: 미리보기 방식(원본 244-262행)', () => {
    it('setPreviewMode, setInstructType, setInstructCustom, setPreviewJoin 은 지역 상태를 고친다', async () => {
        const t = setup()
        const state = devToolLocalState(t.session.local)
        await t.run(A.setPreviewMode, null, 'instruct')
        expect(state.previewMode.get()).toBe('instruct')
        await t.run(A.setInstructType, null, 'jinja')
        expect(state.instructType.get()).toBe('jinja')
        await t.run(A.setInstructCustom, null, 'custom')
        expect(state.instructCustom.get()).toBe('custom')
        await t.run(A.setPreviewJoin, null, 'prompt')
        expect(state.previewJoin.get()).toBe('prompt')
    })

    it('모르는 값은 거절한다', async () => {
        const t = setup()
        expect((await t.run(A.setPreviewMode, null, 'nope')).status).toBe('rejected')
        expect((await t.run(A.setInstructType, null, 'nope')).status).toBe('rejected')
        expect((await t.run(A.setPreviewJoin, null, 'nope')).status).toBe('rejected')
    })
})

describe('DevTool 동작: Run(원본 213-238행)', () => {
    it('autopilot 마다 메시지를 밀어 넣고 sendChat(순번) 을 부른다', async () => {
        const t = setup()
        const state = devToolLocalState(t.session.local)
        state.autopilot.push('one', 'two')
        await t.run(A.run, null, null)
        expect(chatOf(t).message.map((m) => m.data)).toEqual(['hello', 'one', 'two'])
        expect(t.world.sendChatCalls.map((c) => c.index)).toEqual([0, 1])
        expect(t.session.stores.doingChat.get()).toBe(false)
    })

    it('이미 채팅 중이면 아무것도 하지 않는다', async () => {
        const t = setup()
        const state = devToolLocalState(t.session.local)
        state.autopilot.push('one')
        t.session.stores.doingChat.set(true)
        await t.run(A.run, null, null)
        expect(chatOf(t).message.map((m) => m.data)).toEqual(['hello'])
        expect(t.world.sendChatCalls).toEqual([])
    })
})

describe('DevTool 동작: preview(원본 28-106행)', () => {
    it('chat: 역할별로 나눠 markdown 을 띄운다', async () => {
        const t = setup()
        t.world.previewFormated = [{ role: 'user', content: 'hi' }, { role: 'assistant', content: 'yo' }]
        await t.run(A.preview, null, null)
        expect(t.world.sendChatCalls).toEqual([{ index: -1, arg: { preview: true, previewPrompt: false } }])
        expect(t.alert()).toEqual({ type: 'markdown', msg: '### 😐 User\n```\nhi\n```\n### ✨ Assistant\n```\nyo\n```\n' })
        expect(t.session.stores.doingChat.get()).toBe(false)
    })

    it('With Join: 같은 역할이 이어지면 한 칸으로 합친다', async () => {
        const t = setup()
        t.world.previewFormated = [{ role: 'user', content: 'a' }, { role: 'user', content: 'b' }]
        await t.run(A.preview, null, null)
        expect(t.alert().msg).toBe('### 😐 User\n```\na\nb\n```\n')
    })

    it('As Request: previewBody 를 JSON 으로 보여 준다', async () => {
        const t = setup()
        devToolLocalState(t.session.local).previewJoin.set('prompt')
        t.world.previewBody = '{"a":1}'
        await t.run(A.preview, null, null)
        expect(t.world.sendChatCalls).toEqual([{ index: -1, arg: { preview: false, previewPrompt: true } }])
        expect(t.alert().msg).toBe('### Prompt\n```json\n{\n  "a": 1\n}\n```\n')
    })

    it('Instruct: applyChatTemplate 로 지시문을 만든다', async () => {
        const t = setup({ instructChatTemplate: 'chatml' })
        devToolLocalState(t.session.local).previewMode.set('instruct')
        t.world.previewFormated = [{ role: 'user', content: 'hi' }]
        await t.run(A.preview, null, null)
        expect(t.alert().msg).toContain('### Instruction')
        expect(t.alert().msg).toContain('<|im_start|>user\nhi<|im_end|>')
    })

    it('이미 채팅 중이면 아무것도 하지 않는다', async () => {
        const t = setup()
        t.session.stores.doingChat.set(true)
        await t.run(A.preview, null, null)
        expect(t.world.sendChatCalls).toEqual([])
        expect(t.alert().type).toBe('none')
    })
})

describe('DevTool 동작: 로어북·모듈·요청 기록(원본 271-316행)', () => {
    it('Test Lore: 활성 로어를 markdown 으로 띄운다', async () => {
        const t = setup()
        t.world.lorebook = { actives: [{ source: 'S', prompt: 'P' } as never], matchLog: [] }
        await t.run(A.testLore, null, null)
        expect(t.world.lorebookCalls).toBe(1)
        expect(t.alert()).toEqual({ type: 'markdown', msg: '## S\n\n```\nP\n```' })
    })

    it('Match Sources: 맞은 키와 출처를 표로 띄운다', async () => {
        const t = setup()
        t.world.lorebook = { actives: [], matchLog: [{ activated: ' K ', source: ' S ' } as never] }
        await t.run(A.matchSources, null, null)
        expect(t.alert().msg).toContain('<th>Key</th>')
        expect(t.alert().msg).toContain('<td><pre>K</pre></td>')
        expect(t.alert().msg).toContain('<td><pre>S</pre></td>')
    })

    it('Preview Module: 모듈 이름과 설명을 markdown 으로 띄운다', async () => {
        const t = setup()
        t.world.modules = [{ name: 'M', description: 'D', id: 'm' }]
        await t.run(A.previewModule, null, null)
        expect(t.world.moduleCalls).toBe(1)
        expect(t.alert()).toEqual({ type: 'markdown', msg: '## M\n\n```\nD\n```' })
    })

    it('Request Log: 요청 기록을 markdown 으로 띄운다', async () => {
        const t = setup()
        t.world.fetchLogs = [{ date: 'D', url: 'U', body: 'B', header: 'H', response: 'R', success: true }]
        await t.run(A.requestLog, null, null)
        expect(t.world.fetchLogCalls).toBe(1)
        expect(t.alert().msg).toContain('## D')
        expect(t.alert().msg).toContain('* Request URL')
        expect(t.alert().msg).toContain('U')
    })
})
