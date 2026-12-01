// src/app/chat 의 테스트와 parity/chatApp*.test.ts 가 함께 쓰는 도우미: 가짜 바깥 세계로 채운 ChatUseCaseDeps 와 가짜 AI(sendChat).
// 가짜로 바꾸는 것은 바깥 세계(AI 요청, 번역, 소리, 브라우저 알림)뿐이다. 사용 사례 자체는 진짜를 쓴다.
import type { Chat, Message } from '../../domain/chat'
import { createBlankChar } from '../../domain/characterLookup'
import type { character } from '../../domain/character'
import type { Database } from '../../domain/database'
import { createPrereroller } from '../../engine/chat/prereroll'
import type { SendChat, SendChatArg } from '../../engine/contracts/chat'
import { languageFor } from '../../shared/lang'
import { createFakeDb, createIds, createTestSession } from '../session/session.testkit'
import { createChatUseCases } from './index'
import type { ChatUseCaseDeps, ChatUseCases } from './index'

// 가짜 AI 의 동작을 정하는 것(사례마다 바꾼다)
export interface FakeAiPlan {
    // 차례로 쓰는 답. 비면 'answer'
    answers: string[]
    // 있으면 이 약속이 풀릴 때까지(또는 중단 신호가 올 때까지) 응답하지 않는다
    hold: Promise<void> | null
    // 있으면 응답하는 대신 이 오류를 던진다
    fail: unknown
}

// sendChat 이 불린 기록
export interface FakeAiCall {
    index: number
    continue: boolean
    abortedAtCall: boolean
    messagesBefore: number
    // 중단된 채 끝났으면 그 이유(이름, 글)
    abortReason: string | null
}

export interface FakeAi {
    plan: FakeAiPlan
    calls: FakeAiCall[]
    // 이 가짜가 DB 에 쓴 횟수 순서(시험이 '언제 DB 가 바뀌었나'를 볼 때 쓴다)
    sendChat: SendChat
}

// 원본 sendChat 의 겉모습만 닮은 가짜: doingChat 을 켜고, 기다리다가, 답을 DB 에 넣고, doingChat 을 끈다. 중단되면 false.
// 원본 reference/src/ts/process/index.svelte.ts 의 sendChat 은 중단되면 오류를 던지지 않고 false 를 돌려준다.
export function createFakeAi(env: {
    messages(): Message[]
    setDoing(value: boolean): void
    notify?(): void
    now(): number
}): FakeAi {
    const plan: FakeAiPlan = { answers: [], hold: null, fail: null }
    const calls: FakeAiCall[] = []
    const sendChat: SendChat = async (index = -1, arg: SendChatArg = {}) => {
        const call: FakeAiCall = {
            index,
            continue: arg.continue ?? false,
            abortedAtCall: arg.signal?.aborted ?? false,
            messagesBefore: env.messages().length,
            abortReason: null,
        }
        calls.push(call)
        env.setDoing(true)
        env.notify?.()
        if (plan.hold) {
            const signal = arg.signal
            await Promise.race([
                plan.hold,
                new Promise<void>((resolve) => {
                    if (!signal) {
                        return
                    }
                    if (signal.aborted) {
                        resolve()
                        return
                    }
                    signal.addEventListener('abort', () => resolve(), { once: true })
                }),
            ])
        }
        if (arg.signal?.aborted) {
            const reason = arg.signal.reason as { name?: string, message?: string } | undefined
            call.abortReason = `${reason?.name ?? ''}:${reason?.message ?? ''}`
            env.setDoing(false)
            return false
        }
        if (plan.fail) {
            env.setDoing(false)
            throw plan.fail
        }
        const text = plan.answers.shift() ?? 'answer'
        const msgs = env.messages()
        if (arg.continue && msgs.length > 0) {
            msgs[msgs.length - 1].data += text
        }
        else {
            msgs.push({ role: 'char', data: text, time: env.now() })
        }
        env.setDoing(false)
        env.notify?.()
        return true
    }
    return { plan, calls, sendChat }
}

export function testChar(name = 'Alice', messages: Message[] = []): character {
    const c = createBlankChar(() => 'chaid-' + name)
    c.name = name
    c.firstMessage = `Hello from ${name}`
    c.chats = [{ message: messages, note: '', name: 'Chat 1', localLore: [], fmIndex: -1 } as unknown as Chat]
    c.triggerscript = []
    return c
}

export function userMsg(data: string): Message {
    return { role: 'user', data, time: 1700000000000 }
}
export function charMsg(data: string): Message {
    return { role: 'char', data, time: 1700000000001 }
}

function unused(name: string) {
    return () => {
        throw new Error(`테스트가 채우지 않은 의존: ${name}`)
    }
}

export interface ChatTestEnv {
    db: Database
    session: ReturnType<typeof createTestSession>['session']
    t: ReturnType<typeof createTestSession>
    deps: ChatUseCaseDeps
    use: ChatUseCases
    ai: FakeAi
    // DB 바뀜 알림과 저장 시점 올림 횟수
    notified: { changed: number, saved: number }
    // 알림창에 뜬 오류(글)
    errors: string[]
    messages(): Message[]
}

export interface ChatTestOptions {
    db?: Partial<Database>
    characters?: character[]
    // 시험이 쓸 의존을 덮어쓴다
    deps?: Partial<ChatUseCaseDeps>
}

// 캐릭터 하나(Alice)와 채팅 하나로 된 세션과 사용 사례
export function createChatTestEnv(opts: ChatTestOptions = {}): ChatTestEnv {
    const characters = opts.characters ?? [testChar()]
    const db = createFakeDb({ characters, ...opts.db } as Partial<Database>)
    const t = createTestSession({ db })
    const { session } = t
    session.stores.selectedCharID.set(0)
    const notified = { changed: 0, saved: 0 }
    const errors: string[] = []
    ;(session.dialog as unknown as { alertError(m: unknown): void }).alertError = (m) => {
        errors.push(m instanceof Error ? m.message : String(m))
    }
    const messages = () => {
        const c = db.characters[session.stores.selectedCharID.get()]
        return c.chats[c.chatPage].message
    }
    const ai = createFakeAi({
        messages,
        setDoing: (v) => session.stores.doingChat.set(v),
        notify: () => { notified.changed += 1 },
        now: () => t.clock.now(),
    })
    const deps: ChatUseCaseDeps = {
        session,
        getDb: () => db,
        getLanguage: () => languageFor('en'),
        clock: t.clock,
        ids: createIds(),
        random: { random: () => 0.5 },
        sleep: async () => {},
        logger: t.logger,
        sendChat: ai.sendChat,
        prereroller: createPrereroller(),
        processScript: async (_char, data) => data,
        runTrigger: async () => null,
        processMultiCommand: async () => false,
        runLuaInteractionTrigger: unused('runLuaInteractionTrigger'),
        requestChatData: unused('requestChatData'),
        translate: unused('translate'),
        isExpTranslator: () => false,
        getLLMCache: async () => null,
        setLLMCache: async () => {},
        parseMarkdown: async (data) => data,
        sayTTS: async () => {},
        stopTTS: () => {},
        postChatFile: unused('postChatFile'),
        preLoadChat: async () => {},
        htmlWindow: unused('htmlWindow'),
        getUserName: () => 'User',
        playSendSound: async () => {},
        notifyDatabaseChanged: () => { notified.changed += 1 },
        markDatabaseChanged: () => { notified.saved += 1 },
        ...opts.deps,
    }
    return { db, session, t, deps, use: createChatUseCases(deps), ai, notified, errors, messages }
}

// 약속이 풀릴 차례를 한 번 준다
export const tick = () => new Promise<void>((resolve) => setImmediate(resolve))

export function deferred(): { promise: Promise<void>, resolve(): void } {
    let resolve!: () => void
    const promise = new Promise<void>((r) => { resolve = r })
    return { promise, resolve }
}
