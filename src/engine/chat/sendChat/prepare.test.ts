import { describe, expect, test } from 'vitest'
import { createPresetTemplate } from '../../../domain/preset'
import { prepare } from './prepare'
import { createSendChatState } from './state'
import type { SendChatArg } from '../../contracts/chat'
import {
    makeCharacter, makeChat, makeDb, makeGroup, makeMessage, makeTestSendChatDeps,
} from './sendChat.testkit'

function makeState(index: number, arg: SendChatArg = {}, again: (i: number, a: SendChatArg) => Promise<boolean> = async () => true) {
    return createSendChatState(index, arg, again)
}

describe('prepare: 중복 실행 막기 (원본 index.svelte.ts:212-219)', () => {
    test('이미 처리 중이고 chatProcessIndex 가 -1 이면 아무것도 건드리지 않고 false 로 끝낸다', async () => {
        const { deps, stores } = makeTestSendChatDeps()
        stores.doingChat.set(true)
        const state = makeState(-1)
        const out = await prepare(state, deps)
        expect(out).toEqual({ done: true, result: false })
        expect(deps.db.statics.messages).toBe(0)
        expect(stores.doingChat.get()).toBe(true)
    })

    test('이미 처리 중이어도 chatProcessIndex 가 -1 이 아니면(그룹의 한 명) 계속한다', async () => {
        const group = makeGroup({ characters: ['cha-alice'], characterTalks: [1], characterActive: [true] })
        const alice = makeCharacter({ chaId: 'cha-alice' })
        const db = makeDb({ characters: [group, alice] })
        const { deps, stores } = makeTestSendChatDeps({ db })
        stores.doingChat.set(true)
        const state = makeState(0)
        const out = await prepare(state, deps)
        expect(out).toEqual({ done: false })
        expect(stores.doingChat.get()).toBe(true)
        expect(db.statics.messages).toBe(1)
    })

    test('처리 중이 아니면 doingChat 을 켜고 단계를 0 으로 만든다', async () => {
        const { deps, stores } = makeTestSendChatDeps()
        const state = makeState(-1)
        await prepare(state, deps)
        expect(stores.doingChat.get()).toBe(true)
        expect(stores.chatProcessStage.get()).toBe(0)
    })
})

describe('prepare: 프리셋 체인 (원본 index.svelte.ts:221-236)', () => {
    function presetDb(chain: string) {
        const a = { ...createPresetTemplate(), name: 'A', mainPrompt: 'main-A' }
        const b = { ...createPresetTemplate(), name: 'B', mainPrompt: 'main-B' }
        return makeDb({ presetChain: chain, botPresets: [a, b], botPresetsId: 0, mainPrompt: 'current-main', NAIsettings: {} })
    }

    test('난수로 고른 이름의 프리셋으로 바꾼다(쉼표로 나누고 앞뒤 공백을 자른다)', async () => {
        const db = presetDb('A , B')
        // names = ['A','B'], floor(0.9*2)=1 -> B
        const { deps } = makeTestSendChatDeps({ db, randoms: [0.9] })
        await prepare(makeState(-1), deps)
        expect(db.botPresetsId).toBe(1)
        expect(db.mainPrompt).toBe('main-B')
    })

    test('바꾸기 전에 지금 설정을 현재 프리셋 자리에 저장한다(changeToPreset 의 savecurrent=true)', async () => {
        const db = presetDb('B')
        const { deps } = makeTestSendChatDeps({ db, randoms: [0] })
        await prepare(makeState(-1), deps)
        // 지금 설정(mainPrompt 'current-main')이 id 0 자리의 프리셋에 저장된다
        expect(db.botPresets[0].mainPrompt).toBe('current-main')
        expect(db.botPresetsId).toBe(1)
    })

    test('없는 이름이면 알림만 띄우고 프리셋을 바꾸지 않는다', async () => {
        const db = presetDb('Nope')
        const { deps, calls } = makeTestSendChatDeps({ db, randoms: [0] })
        await prepare(makeState(-1), deps)
        expect(calls.log).toContainEqual(['alertToast', 'Cannot find preset: Nope'])
        expect(db.botPresetsId).toBe(0)
        expect(db.mainPrompt).toBe('current-main')
    })

    test('chatProcessIndex 가 -1 이 아니면 프리셋 체인을 쓰지 않는다', async () => {
        const db = presetDb('B')
        db.characters = [makeGroup({ characters: ['cha-alice'], characterTalks: [1], characterActive: [true] }), makeCharacter()]
        const { deps } = makeTestSendChatDeps({ db, randoms: [0] })
        await prepare(makeState(0), deps)
        expect(db.botPresetsId).toBe(0)
    })

    test('presetChain 이 비어 있으면 난수를 쓰지 않는다', async () => {
        const db = presetDb('')
        const { deps } = makeTestSendChatDeps({ db, randoms: [0.99] })
        await prepare(makeState(-1), deps)
        expect(db.botPresetsId).toBe(0)
    })
})

describe('prepare: 현재 채팅 (원본 index.svelte.ts:251-262, 337-345)', () => {
    test('메시지 수를 올리고, 마지막 대화 시각을 쓰고, chatId 가 없는 메시지에만 새 id 를 준다', async () => {
        const chat = makeChat({ message: [makeMessage({ chatId: 'keep' }), makeMessage(), makeMessage()] })
        const db = makeDb({ characters: [makeCharacter({ chats: [chat] })] })
        const { deps } = makeTestSendChatDeps({ db, now: 5555, uuids: ['n1', 'n2'] })
        const state = makeState(-1)
        await prepare(state, deps)
        expect(db.statics.messages).toBe(1)
        expect(db.characters[0].lastInteraction).toBe(5555)
        expect(chat.message.map((m) => m.chatId)).toEqual(['keep', 'n1', 'n2'])
        expect(state.selectedChar).toBe(0)
        expect(state.selectedChat).toBe(0)
    })

    test('일반 캐릭터는 방 자신이 currentChar 이고, 메시지는 CBS 로 해석한 글(runVar)로 바뀐다', async () => {
        const chat = makeChat({ message: [makeMessage({ data: 'a' }), makeMessage({ data: 'b', role: 'char' })] })
        const char = makeCharacter({ chats: [chat] })
        const db = makeDb({ characters: [char] })
        const seen: unknown[] = []
        const { deps } = makeTestSendChatDeps({ db }, {
            parseCbs: (text, arg) => { seen.push([text, arg?.chara, arg?.runVar]); return text.toUpperCase() },
        })
        const state = makeState(-1)
        await prepare(state, deps)
        expect(state.currentChar).toBe(char)
        expect(state.nowChatroom).toBe(char)
        expect(chat.message.map((m) => m.data)).toEqual(['A', 'B'])
        expect(seen).toEqual([['a', char, true], ['b', char, true]])
        expect(state.currentChat).toBe(chat)
        expect(db.characters[0].chats[0]).toBe(chat)
    })

    test('최대 문맥은 db.maxContext 를 그대로 쓴다', async () => {
        const { deps } = makeTestSendChatDeps({ db: makeDb({ maxContext: 1234 }) })
        const state = makeState(-1)
        await prepare(state, deps)
        expect(state.maxContextTokens).toBe(1234)
    })

    test('selectedCharID 스토어가 가리키는 방을 쓴다', async () => {
        const a = makeCharacter({ name: 'A', chaId: 'a' })
        const b = makeCharacter({ name: 'B', chaId: 'b' })
        const { deps } = makeTestSendChatDeps({ db: makeDb({ characters: [a, b] }), selectedCharID: 1 })
        const state = makeState(-1)
        await prepare(state, deps)
        expect(state.selectedChar).toBe(1)
        expect(state.currentChar).toBe(b)
    })
})

describe('prepare: 토크나이저 (원본 index.svelte.ts:287-293, 341-342)', () => {
    test('gpt 계열 모델이면 추가 토큰 5, 이름을 넣지 않는 방식', async () => {
        const { deps, calls } = makeTestSendChatDeps({ db: makeDb({ aiModel: 'gpt-4o' }) })
        await prepare(makeState(-1), deps)
        expect(calls.tokenizers).toEqual([[5, 'noName']])
    })

    test('gpt 가 아니면 추가 토큰 3, 이름을 넣는 방식', async () => {
        const { deps, calls } = makeTestSendChatDeps({ db: makeDb({ aiModel: 'claude-3' }) })
        await prepare(makeState(-1), deps)
        expect(calls.tokenizers).toEqual([[3, 'name']])
    })

    test('arg.chatAdditonalTokens 가 있으면 그 값을 쓴다(0 도 그대로)', async () => {
        const { deps, calls } = makeTestSendChatDeps()
        await prepare(makeState(-1, { chatAdditonalTokens: 0 }), deps)
        expect(calls.tokenizers).toEqual([[0, 'noName']])
    })
})

describe('prepare: 프롬프트 정보 (원본 index.svelte.ts:261-285)', () => {
    test('promptInfoInsideChat 가 꺼져 있으면 빈 객체다', async () => {
        const { deps } = makeTestSendChatDeps()
        const state = makeState(-1)
        await prepare(state, deps)
        expect(state.promptInfo).toEqual({})
    })

    test('켜져 있으면 프리셋 이름과, 켜진 토글(select·text 는 고른 값, 그 밖은 ON)을 담는다. 모듈 토글도 이어 붙는다', async () => {
        const db = makeDb({
            promptInfoInsideChat: true,
            botPresets: [{ name: 'Preset X' }, { name: 'Preset Y' }],
            botPresetsId: 1,
            customPromptTemplateToggle: 'k1=Label1\nk2=Label2=select=a,b\nk4=Label4',
            globalChatVariables: { toggle_k1: '1', toggle_k2: '1', toggle_k3: '1', toggle_k4: '0' },
        })
        const { deps } = makeTestSendChatDeps({ db }, { getModuleToggles: () => '\nk3=Label3\n' })
        const state = makeState(-1)
        await prepare(state, deps)
        expect(state.promptInfo).toEqual({
            promptName: 'Preset Y',
            promptToggles: [
                { key: 'Label1', value: 'ON' },
                { key: 'Label2', value: 'b' },
                { key: 'Label3', value: 'ON' },
            ],
        })
    })

    test('현재 프리셋 번호가 범위 밖이면 이름은 빈 글이다', async () => {
        const db = makeDb({ promptInfoInsideChat: true, botPresets: [], botPresetsId: 3 })
        const { deps } = makeTestSendChatDeps({ db })
        const state = makeState(-1)
        await prepare(state, deps)
        expect(state.promptInfo).toEqual({ promptName: '', promptToggles: [] })
    })
})

describe('prepare: 그룹 채팅 (원본 index.svelte.ts:295-339)', () => {
    function groupDb(over: { orderByOrder?: boolean, talks?: number[], active?: boolean[], last?: { saying?: string, data?: string, role?: 'user' | 'char' } } = {}) {
        const chars = ['a', 'b', 'c']
        const message = over.last ? [makeMessage({ role: over.last.role ?? 'char', data: over.last.data ?? '', saying: over.last.saying })] : []
        const group = makeGroup({
            characters: chars,
            characterTalks: over.talks ?? [0.5, 0.5, 0.5],
            characterActive: over.active ?? [true, true, true],
            orderByOrder: over.orderByOrder ?? true,
            chats: [makeChat({ message })],
        })
        const members = chars.map((id) => makeCharacter({ chaId: id, name: id.toUpperCase() }))
        return makeDb({ characters: [group, ...members], aiModel: 'gpt-4' })
    }

    test('chatProcessIndex -1 이면 말할 수 있는 캐릭터마다 sendChat 을 순서대로 다시 부르고, 모두 성공하면 true 로 끝낸다', async () => {
        const db = groupDb({ talks: [0.5, 0, 0.5], active: [true, true, true] })
        const { deps } = makeTestSendChatDeps({ db })
        const calls: [number, SendChatArg][] = []
        const state = makeState(-1, {}, async (i, a) => { calls.push([i, a]); return true })
        const out = await prepare(state, deps)
        expect(out).toEqual({ done: true, result: true })
        // talkness 0 인 b(1)는 뺀다. 추가 토큰은 gpt 라서 5, signal 은 이번 처리의 것
        expect(calls).toEqual([
            [0, { chatAdditonalTokens: 5, signal: state.abortSignal }],
            [2, { chatAdditonalTokens: 5, signal: state.abortSignal }],
        ])
    })

    test('active 가 꺼진 캐릭터는 talkness -1 로 보아 뺀다', async () => {
        const db = groupDb({ active: [false, true, false] })
        const { deps } = makeTestSendChatDeps({ db })
        const calls: number[] = []
        await prepare(makeState(-1, {}, async (i) => { calls.push(i); return true }), deps)
        expect(calls).toEqual([1])
    })

    test('gpt 가 아니면 추가 토큰은 3 이다', async () => {
        const db = groupDb()
        db.aiModel = 'claude-3'
        const { deps } = makeTestSendChatDeps({ db })
        const args: SendChatArg[] = []
        await prepare(makeState(-1, {}, async (_i, a) => { args.push(a); return true }), deps)
        expect(args.map((a) => a.chatAdditonalTokens)).toEqual([3, 3, 3])
    })

    test('한 명이라도 false 를 돌려주면 거기서 멈추고 false 로 끝낸다', async () => {
        const db = groupDb()
        const { deps } = makeTestSendChatDeps({ db })
        const calls: number[] = []
        const out = await prepare(makeState(-1, {}, async (i) => { calls.push(i); return i !== 1 }), deps)
        expect(out).toEqual({ done: true, result: false })
        expect(calls).toEqual([0, 1])
    })

    test('orderByOrder 가 꺼져 있으면 groupOrder 로 순서를 정하고, 마지막 메시지를 말한 캐릭터는 뺀다', async () => {
        // 난수가 항상 0: 섞기는 제자리, 확률 판정(talkness >= 0)은 모두 통과 -> groupOrder 결과는 a, b, c
        const db = groupDb({ orderByOrder: false, last: { saying: 'b', data: '', role: 'char' } })
        const { deps } = makeTestSendChatDeps({ db, randoms: [] })
        const calls: number[] = []
        await prepare(makeState(-1, {}, async (i) => { calls.push(i); return true }), deps)
        expect(calls).toEqual([0, 2])
    })

    test('orderByOrder 가 꺼져 있고 마지막 메시지에 이름이 나오면 그 캐릭터가 앞에 온다', async () => {
        const db = groupDb({ orderByOrder: false, last: { saying: 'zzz', data: 'hello C there', role: 'user' } })
        const { deps } = makeTestSendChatDeps({ db })
        const calls: number[] = []
        await prepare(makeState(-1, {}, async (i) => { calls.push(i); return true }), deps)
        // 원본 groupOrder: 입력의 단어 'c'(소문자) 가 캐릭터 C 의 이름 단어와 맞아 c 가 먼저, 나머지는 섞은 순서(난수 0 이면 제자리) 중 확률 통과
        expect(calls).toEqual([2, 0, 1])
    })

    test('orderByOrder 가 켜져 있으면 groupOrder 를 쓰지 않으므로 마지막 말한 캐릭터도 뺀다는 필터가 없다', async () => {
        const db = groupDb({ orderByOrder: true, last: { saying: 'b', data: 'x', role: 'char' } })
        const { deps } = makeTestSendChatDeps({ db })
        const calls: number[] = []
        await prepare(makeState(-1, {}, async (i) => { calls.push(i); return true }), deps)
        expect(calls).toEqual([0, 1, 2])
    })

    test('chatProcessIndex 가 있으면 그 순번의 캐릭터가 currentChar 가 된다', async () => {
        const db = groupDb()
        const { deps } = makeTestSendChatDeps({ db })
        const state = makeState(1)
        const out = await prepare(state, deps)
        expect(out).toEqual({ done: false })
        expect(state.currentChar.name).toBe('B')
        expect(state.findCharCache.b).toBe(state.currentChar)
        expect(state.nowChatroom.type).toBe('group')
    })

    test('순번의 캐릭터를 찾지 못하면(undefined) 오류를 알리고 false 로 끝낸다', async () => {
        const db = groupDb()
        const { deps, calls } = makeTestSendChatDeps({ db }, { findCharacterbyId: () => undefined as never })
        const out = await prepare(makeState(2), deps)
        expect(out).toEqual({ done: true, result: false })
        expect(calls.log).toContainEqual(['alertError', 'cannot find character: c'])
    })

    test('캐릭터 찾기는 처리 한 번 동안 한 id 에 한 번만 부른다(캐시)', async () => {
        const db = groupDb()
        let count = 0
        const base = makeTestSendChatDeps({ db })
        const { deps } = makeTestSendChatDeps({ db }, {
            findCharacterbyId: (id) => { count++; return base.deps.findCharacterbyId(id) },
        })
        const state = makeState(-1, {}, async () => true)
        await prepare(state, deps)
        // 그룹 처리의 charNames 계산이 id 3개를 한 번씩 찾는다
        expect(count).toBe(3)
    })
})
