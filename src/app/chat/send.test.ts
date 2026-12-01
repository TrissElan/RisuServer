// 채팅 보내기, 다시 만들기, 되돌리기, 이어 쓰기, 멈추기. 원본: reference/src/lib/ChatScreens/DefaultChatScreen.svelte:138-351
// 기대값은 원본 코드를 읽어 구했다(각 시험 머리의 원본 줄). 원본과 같은 흐름인지 실제로 견주는 것은 parity/chatApp.test.ts 가 한다.
import { describe, expect, it } from 'vitest'
import { UnsupportedFeatureError } from '../../shared/unsupportedFeature'
import { charMsg, createChatTestEnv, deferred, testChar, tick, userMsg } from './chat.testkit'

describe('보내기', () => {
    // 원본 :145-217
    it('입력을 사용자 메시지로 넣고 입력칸을 비운 뒤 sendChat(-1)을 부르고, 끝나면 doingChat 을 끈다', async () => {
        const e = createChatTestEnv()
        e.use.ctx.screen().messageInput.set('Hi there')
        e.ai.plan.answers.push('Fine')
        await e.use.send()
        expect(e.messages().map((m) => [m.role, m.data])).toEqual([['user', 'Hi there'], ['char', 'Fine']])
        expect(e.ai.calls).toEqual([{ index: -1, continue: false, abortedAtCall: false, messagesBefore: 1, abortReason: null }])
        expect(e.use.ctx.screen().messageInput.get()).toBe('')
        expect(e.session.stores.doingChat.get()).toBe(false)
        expect(e.messages()[0].time).toBe(e.t.clock.now())
        // 저장 시점이 올라가 있다
        expect(e.notified.saved).toBeGreaterThan(0)
    })

    // 원본 :147-149
    it('이미 처리 중이면 아무것도 하지 않는다', async () => {
        const e = createChatTestEnv()
        e.session.stores.doingChat.set(true)
        e.use.ctx.screen().messageInput.set('x')
        await e.use.send()
        expect(e.ai.calls).toHaveLength(0)
        expect(e.messages()).toHaveLength(0)
        expect(e.use.ctx.screen().messageInput.get()).toBe('x')
    })

    // 원본 :158-165
    it('/ 로 시작하는 입력은 명령 처리기가 처리했으면(false 가 아니면) 입력만 비우고 끝낸다', async () => {
        const seen: string[] = []
        const e = createChatTestEnv({ deps: { processMultiCommand: async (c) => { seen.push(c); return 'done' } } })
        e.use.ctx.screen().messageInput.set('/cmd a')
        await e.use.send()
        expect(seen).toEqual(['/cmd a'])
        expect(e.ai.calls).toHaveLength(0)
        expect(e.messages()).toHaveLength(0)
        expect(e.use.ctx.screen().messageInput.get()).toBe('')
    })

    it('명령 처리기가 false 를 주면 보통 메시지로 보낸다', async () => {
        const e = createChatTestEnv({ deps: { processMultiCommand: async () => false } })
        e.use.ctx.screen().messageInput.set('/notacommand')
        await e.use.send()
        expect(e.messages()[0].data).toBe('/notacommand')
        expect(e.ai.calls).toHaveLength(1)
    })

    // 원본 :167-172
    it('붙인 파일은 {{inlayed::…}} 로 입력 뒤에 붙고 목록은 비워진다', async () => {
        const e = createChatTestEnv()
        const st = e.use.ctx.screen()
        st.messageInput.set('see')
        st.fileInput.set(['a.png', 'b.png'])
        await e.use.send()
        expect(e.messages()[0].data).toBe('see{{inlayed::a.png}}{{inlayed::b.png}}')
        expect(st.fileInput.get()).toEqual([])
    })

    // 원본 :174-184
    it('입력이 비어 있고 useSayNothing 이 켜졌으면 *says nothing* 을 넣는다(마지막이 사용자 메시지면 넣지 않는다)', async () => {
        const e = createChatTestEnv({ db: { useSayNothing: true }, characters: [testChar('Alice', [charMsg('hello')])] })
        await e.use.send()
        expect(e.messages().map((m) => m.data)).toEqual(['hello', '*says nothing*', 'answer'])
        const e2 = createChatTestEnv({ db: { useSayNothing: true }, characters: [testChar('Alice', [userMsg('hello')])] })
        await e2.use.send()
        expect(e2.messages().map((m) => m.data)).toEqual(['hello', 'answer'])
    })

    it('useSayNothing 이 꺼져 있으면 비어 있는 입력은 메시지를 더하지 않고 sendChat 만 부른다', async () => {
        const e = createChatTestEnv({ characters: [testChar('Alice', [charMsg('hello')])] })
        await e.use.send()
        expect(e.messages().map((m) => m.data)).toEqual(['hello', 'answer'])
    })

    // 원본 :186-189 (입력 트리거가 채팅을 바꿔 돌려주면 그 메시지 목록에 넣는다), :190-194 (editinput 스크립트)
    it('입력 트리거가 돌려준 채팅 목록에 사용자 메시지를 넣고, 글은 editinput 스크립트를 거친다', async () => {
        const replaced = [charMsg('from trigger')]
        const modes: string[] = []
        const e = createChatTestEnv({
            deps: {
                runTrigger: async (_c, mode) => (mode === 'input' ? ({ chat: { message: replaced } } as never) : null),
                processScript: async (_c, data, mode) => { modes.push(mode); return data.toUpperCase() },
            },
        })
        e.use.ctx.screen().messageInput.set('abc')
        await e.use.send()
        expect(modes).toEqual(['editinput'])
        expect(e.messages().map((m) => m.data)).toEqual(['from trigger', 'ABC', 'answer'])
    })

    it('그룹 채팅은 입력 트리거와 스크립트를 거치지 않는다', async () => {
        const group = { ...testChar('G'), type: 'group' } as never
        let triggered = 0
        const e = createChatTestEnv({ characters: [group], deps: { runTrigger: async () => { triggered += 1; return null }, processScript: async () => 'X' } })
        e.use.ctx.screen().messageInput.set('abc')
        await e.use.send()
        expect(triggered).toBe(0)
        expect(e.messages()[0].data).toBe('abc')
    })

    // 원본 :306-330
    it('sendChat 이 오류를 던지면 알림으로 띄우고 doingChat 을 끈다', async () => {
        const e = createChatTestEnv()
        e.ai.plan.fail = new Error('boom')
        e.use.ctx.screen().messageInput.set('x')
        await e.use.send()
        expect(e.errors).toEqual(['boom'])
        expect(e.session.stores.doingChat.get()).toBe(false)
    })

    // AGENTS.md 제외하는 기능
    it('제외한 기능을 만나 UnsupportedFeatureError 가 나도 알림으로 띄우고 doingChat 을 정리한다', async () => {
        const e = createChatTestEnv()
        e.ai.plan.fail = new UnsupportedFeatureError('hypaV2', 'unsupported')
        e.session.stores.doingChat.set(false)
        e.use.ctx.screen().messageInput.set('x')
        await e.use.send()
        expect(e.errors).toHaveLength(1)
        expect(e.session.stores.doingChat.get()).toBe(false)
    })
})

describe('이어 쓰기', () => {
    // 원본 :141-143, :322
    it('continue 인자로 sendChat 을 부르고 마지막 메시지에 이어 붙는다', async () => {
        const e = createChatTestEnv({ characters: [testChar('Alice', [userMsg('q'), charMsg('Once')])] })
        e.ai.plan.answers.push(' upon')
        await e.use.sendContinue()
        expect(e.ai.calls[0].continue).toBe(true)
        expect(e.messages().map((m) => m.data)).toEqual(['q', 'Once upon'])
    })
})

describe('다시 만들기와 되돌리기', () => {
    // 원본 :219-272
    it('마지막 답을 지우고 다시 보낸다. 처음 한 번은 지운 답을 기억해 두고, 되돌리기가 이전 답을 되살린다', async () => {
        const e = createChatTestEnv({ characters: [testChar('Alice', [userMsg('q'), charMsg('first')])] })
        e.ai.plan.answers.push('second')
        await e.use.reroll()
        expect(e.messages().map((m) => m.data)).toEqual(['q', 'second'])
        expect(e.ai.calls).toHaveLength(1)
        expect(e.ai.calls[0].messagesBefore).toBe(1)
        await e.use.unReroll()
        expect(e.messages().map((m) => m.data)).toEqual(['q', 'first'])
        // 한 번 되돌린 뒤 다시 만들기는 새로 요청하지 않고 기억해 둔 다음 답을 쓴다
        await e.use.reroll()
        expect(e.messages().map((m) => m.data)).toEqual(['q', 'second'])
        expect(e.ai.calls).toHaveLength(1)
    })

    it('되돌릴 것이 없으면 아무것도 하지 않는다', async () => {
        const e = createChatTestEnv({ characters: [testChar('Alice', [userMsg('q'), charMsg('first')])] })
        await e.use.unReroll()
        expect(e.messages().map((m) => m.data)).toEqual(['q', 'first'])
        expect(e.ai.calls).toHaveLength(0)
    })

    it('채팅이 비어 있으면 다시 만들기는 요청하지 않는다', async () => {
        const e = createChatTestEnv()
        await e.use.reroll()
        expect(e.ai.calls).toHaveLength(0)
    })

    it('처리 중이면 다시 만들기도 되돌리기도 하지 않는다', async () => {
        const e = createChatTestEnv({ characters: [testChar('Alice', [userMsg('q'), charMsg('first')])] })
        e.session.stores.doingChat.set(true)
        await e.use.reroll()
        await e.use.unReroll()
        expect(e.ai.calls).toHaveLength(0)
        expect(e.messages()).toHaveLength(2)
    })

    it('메뉴를 닫는다', async () => {
        const e = createChatTestEnv({ characters: [testChar('Alice', [userMsg('q'), charMsg('first')])] })
        e.use.ctx.screen().openMenu.set(true)
        await e.use.reroll()
        expect(e.use.ctx.screen().openMenu.get()).toBe(false)
    })

    // 원본 :230-237 (생성 정보가 있으면 미리 만든 답을 쓴다)
    it('마지막 메시지에 생성 번호가 있고 미리 만든 답이 있으면 요청 없이 그 답을 쓴다', async () => {
        const e = createChatTestEnv({ characters: [testChar('Alice', [userMsg('q'), { ...charMsg('first'), generationInfo: { generationId: 'g1' } } as never])] })
        e.deps.prereroller.addRerolls('g1', ['alt-1', 'alt-2'])
        await e.use.reroll()
        expect(e.ai.calls).toHaveLength(0)
        expect(e.messages()[1].data).toBe('alt-2')
        // 한 번 더 부르면 이번에는 되돌리기가 앞의 답을 돌려준다
        await e.use.unReroll()
        expect(e.messages()[1].data).toBe('alt-1')
        expect(e.ai.calls).toHaveLength(0)
    })

    it('swipeNext 는 끝에서 새 AI 재생성 요청을 보내지 않고, regenerate 만 새 응답을 생성한다', async () => {
        const e = createChatTestEnv({ characters: [testChar('Alice', [userMsg('q'), charMsg('first')])] })
        // 후보가 없을 때 swipeNext 는 AI 요청을 보내지 않는다
        await e.use.swipeNext()
        expect(e.ai.calls).toHaveLength(0)
        expect(e.messages().map((m) => m.data)).toEqual(['q', 'first'])

        // regenerate 로 새 응답을 생성한다
        e.ai.plan.answers.push('second')
        await e.use.regenerate()
        expect(e.ai.calls).toHaveLength(1)
        expect(e.messages().map((m) => m.data)).toEqual(['q', 'second'])

        // unReroll → swipeNext 로 후보 사이만 이동한다
        await e.use.unReroll()
        expect(e.messages().map((m) => m.data)).toEqual(['q', 'first'])
        await e.use.swipeNext()
        expect(e.messages().map((m) => m.data)).toEqual(['q', 'second'])
        expect(e.ai.calls).toHaveLength(1)

        // 맨 끝에서 swipeNext 를 다시 불러도 추가 재생성 요청이 나가지 않는다
        await e.use.swipeNext()
        expect(e.ai.calls).toHaveLength(1)
        expect(e.messages().map((m) => m.data)).toEqual(['q', 'second'])

        // 이전 후보를 보는 중에 regenerate 를 부르면 새 응답을 바로 생성한다
        await e.use.unReroll()
        e.ai.plan.answers.push('third')
        await e.use.regenerate()
        expect(e.ai.calls).toHaveLength(2)
        expect(e.messages().map((m) => m.data)).toEqual(['q', 'third'])
    })
})

describe('멈추기', () => {
    // 원본 :332-336. 요청을 중단할 때는 AGENTS.md "연결할 때 지킬 것"의 문구로 한다.
    it('abortChat 은 정해진 문구의 AbortError 로 신호를 끊고, 답은 들어오지 않으며 doingChat 은 꺼진다', async () => {
        const e = createChatTestEnv()
        e.ai.plan.hold = deferred().promise
        e.use.ctx.screen().messageInput.set('x')
        const running = e.use.send()
        await tick()
        expect(e.session.stores.doingChat.get()).toBe(true)
        e.use.abortChat()
        await running
        expect(e.ai.calls[0].abortReason).toBe('AbortError:signal is aborted without reason')
        expect(e.session.stores.doingChat.get()).toBe(false)
        expect(e.messages().map((m) => m.data)).toEqual(['x'])
    })

    it('돌고 있는 것이 없을 때 멈추기는 아무 일도 없다', () => {
        const e = createChatTestEnv()
        expect(() => e.use.abortChat()).not.toThrow()
    })
})

describe('브라우저가 죽어도 끝까지 돈다 (AGENTS.md 서버)', () => {
    it('보내기 시작 → 세션의 연결을 끊음 → 가짜 AI 응답이 끝남 → DB 에 답이 들어가 있고 저장 시점이 올라가 있다', async () => {
        const e = createChatTestEnv()
        const gate = deferred()
        e.ai.plan.hold = gate.promise
        e.ai.plan.answers.push('late answer')
        // 브라우저 연결: 바뀜을 받는 구독. 끊으면 구독을 푼다.
        const received: string[] = []
        const unsubscribe = e.session.subscribe((c) => received.push(...c.names))
        e.use.ctx.screen().messageInput.set('hello')
        const running = e.use.send()
        await tick()
        expect(e.session.stores.doingChat.get()).toBe(true)
        const savedBefore = e.notified.saved
        // 브라우저가 죽는다
        unsubscribe()
        const receivedAtDisconnect = received.length
        gate.resolve()
        await running
        expect(e.messages().map((m) => m.data)).toEqual(['hello', 'late answer'])
        expect(e.session.stores.doingChat.get()).toBe(false)
        expect(e.notified.saved).toBeGreaterThan(savedBefore)
        // 끊긴 뒤에는 아무것도 받지 못한다
        expect(received.length).toBe(receivedAtDisconnect)
        // 다시 연결하면 지금 상태를 읽을 수 있다
        expect(e.use.ctx.messages().at(-1)?.data).toBe('late answer')
    })

    it('보내기는 응답을 기다리지 않는 약속으로 시작한다(응답이 오기 전에 호출한 쪽이 돌려받는다)', async () => {
        const e = createChatTestEnv()
        const gate = deferred()
        e.ai.plan.hold = gate.promise
        e.use.ctx.screen().messageInput.set('hello')
        const running = e.use.send()
        let finished = false
        void running.then(() => { finished = true })
        await tick()
        expect(finished).toBe(false)
        expect(e.messages()).toHaveLength(1)
        gate.resolve()
        await running
        expect(finished).toBe(true)
    })
})

describe('자동 이어가기', () => {
    // 원본 :338-351
    it('켜면 선택이 바뀌기 전까지 계속 보내고, 다시 부르면 끈다', async () => {
        const e = createChatTestEnv({ characters: [testChar('Alice', [userMsg('q')]), testChar('Bob')] })
        const st = e.use.ctx.screen()
        let n = 0
        const realSend = e.deps.sendChat
        ;(e.deps as { sendChat: typeof realSend }).sendChat = async (...a) => {
            n += 1
            if (n === 2) {
                e.session.stores.selectedCharID.set(1)
            }
            return realSend(...a)
        }
        await e.use.runAutoMode()
        expect(n).toBe(2)
        expect(st.autoMode.get()).toBe(false)
    })

    it('이미 켜져 있으면 끄기만 한다', async () => {
        const e = createChatTestEnv()
        e.use.ctx.screen().autoMode.set(true)
        await e.use.runAutoMode()
        expect(e.use.ctx.screen().autoMode.get()).toBe(false)
        expect(e.ai.calls).toHaveLength(0)
    })
})

describe('제안(자동 제안)은 사용자가 보낸 채팅에 딸려서만 나간다 (AGENTS.md 서버)', () => {
    it('useAutoSuggestions 가 꺼져 있으면 보내기가 끝나도 AI 요청을 더 보내지 않는다', async () => {
        let requested = 0
        const e = createChatTestEnv({ deps: { requestChatData: (async () => { requested += 1; return { type: 'fail', result: '' } }) as never } })
        e.use.ctx.screen().messageInput.set('x')
        await e.use.send()
        await tick()
        expect(requested).toBe(0)
    })

    it('켜져 있으면 보내기가 끝난 뒤 보조 모델에 한 번 요청한다', async () => {
        const seen: unknown[] = []
        const e = createChatTestEnv({
            db: { useAutoSuggestions: true, subModel: 'gpt35', autoSuggestPrompt: '' } as never,
            deps: { requestChatData: (async (_a: unknown, mode: unknown) => { seen.push(mode); return { type: 'success', result: '- one\n- two\nnot' } }) as never },
        })
        e.use.ctx.screen().messageInput.set('x')
        await e.use.send()
        await tick()
        await tick()
        expect(seen).toEqual(['submodel'])
        expect(e.messages().length).toBe(2)
    })

    it('화면을 처음 그리거나 선택이 바뀔 때(syncSuggestions)는 요청하지 않는다', async () => {
        let requested = 0
        const e = createChatTestEnv({ db: { useAutoSuggestions: true } as never, deps: { requestChatData: (async () => { requested += 1; return { type: 'fail', result: '' } }) as never } })
        e.use.syncSuggestions()
        await tick()
        expect(requested).toBe(0)
    })
})
