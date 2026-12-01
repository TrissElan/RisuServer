// 메시지 모으기 단계(원본 index.svelte.ts:613-1218) 단위 테스트.
// 기대값은 원본 코드를 줄 단위로 읽어 손으로 계산했다. 토큰은 가짜 토크나이저(글자 수)로 센다.
import { describe, expect, test, vi } from 'vitest'
import type { OpenAIChat } from '../../../domain/chat'
import type { character, groupChat } from '../../../domain/character'
import type { Database } from '../../../domain/database'
import { LLMFlags } from '../../../domain/llm'
import type { PromptItem } from '../../../domain/prompt'
import type { LoreBookPromptActive } from '../../contracts/lorebook'
import type { TriggerRunResult } from '../../contracts/trigger'
import { UnsupportedFeatureError } from '../../../shared/unsupportedFeature'
import { collectChats } from './collectChats'
import type { SendChatDeps } from './deps'
import { makeMs } from './messageHistory'
import { prebuiltAssetCommand } from './prebuiltAssetCommand'
import {
    makeCharacter, makeChat, makeDb, makeGroup, makeLoreActive, makeMessage, makeTestSendChatDeps,
} from './sendChat.testkit'
import { createSendChatState, type SendChatState } from './state'
import { systemizeChat } from './systemizeChat'

interface SetupOpts {
    char?: character
    room?: character | groupChat
    db?: Database
    dbOver?: Record<string, unknown>
    over?: Partial<SendChatDeps>
    uuids?: string[]
    template?: PromptItem[]
    lore?: LoreBookPromptActive[]
}

// 준비 단계와 프롬프트 재료 단계가 채워 주는 필드를 직접 채운 상태를 만든다.
function setup(o: SetupOpts = {}) {
    const char = o.char ?? makeCharacter({ firstMessage: 'Hi' })
    const room = o.room ?? char
    const db = o.db ?? makeDb({ characters: o.room ? [o.room, char] : [char], ...(o.dbOver ?? {}) })
    const k = makeTestSendChatDeps({ db, uuids: o.uuids }, o.over)
    const state = createSendChatState(-1, {}, async () => true)
    state.selectedChar = 0
    state.selectedChat = 0
    state.currentChar = char
    state.nowChatroom = room
    state.currentChat = room.chats[0]
    state.tokenizer = k.deps.createChatTokenizer(0, 'noName')
    state.maxContextTokens = db.maxContext
    if (o.template) {
        state.promptTemplate = o.template
        state.usingPromptTemplate = true
    }
    if (o.lore) state.lorepmt = { actives: o.lore, matchLog: [] }
    return { ...k, state, db, char, room }
}

const contents = (list: OpenAIChat[]) => list.map((c) => c.content)

describe('collectChats: 1:1 채팅 기본 (원본 613-1218)', () => {
    test('틀이 없으면 새 채팅 표시, 첫 메시지, 메시지를 모으고 마지막 것은 lastChat 으로 뺀다. 토큰은 maxResponse+50+각 글', async () => {
        const char = makeCharacter({ firstMessage: 'Hi', chats: [makeChat({ message: [makeMessage({ role: 'user', data: 'hello' })] })] })
        const { deps, state } = setup({ char })
        const out = await collectChats(state, deps)
        expect(out).toEqual({ done: false })
        // 300 + 50 + 'Hi'(2) + 'hello'(5)
        expect(state.currentTokens).toBe(357)
        expect(state.unformated.chats).toEqual([
            { role: 'system', content: '[Start a new chat]', memo: 'NewChat', removable: true },
            { role: 'assistant', content: 'Hi', removable: true },
        ])
        expect(state.unformated.lastChat).toEqual([
            { role: 'user', content: 'hello', memo: 'uuid-1', attr: [], thoughts: [] },
        ])
        expect(state.currentChat.lastMemory).toBe('NewChat')
        expect(state.biases).toEqual([])
        expect(state.memories).toEqual([])
        // 메시지에 chatId 가 붙는다
        expect(char.chats[0].message[0].chatId).toBe('uuid-1')
    })

    test('char 메시지는 assistant, user 메시지는 user. 메시지 글은 정규식 스크립트(editprocess)와 CBS 를 거친다', async () => {
        const char = makeCharacter({
            firstMessage: 'F',
            chats: [makeChat({ message: [makeMessage({ role: 'char', data: 'a' }), makeMessage({ role: 'user', data: 'b' }), makeMessage({ role: 'char', data: 'c' })] })],
        })
        const seen: unknown[] = []
        const { deps, state } = setup({
            char,
            over: { processScriptFull: async (_c, data, mode, id, cond) => { seen.push([data, mode, id, cond]); return { data: data.toUpperCase(), emoChanged: false } } },
        })
        await collectChats(state, deps)
        expect(seen).toEqual([
            ['a', 'editprocess', 0, { chatRole: 'char' }],
            ['b', 'editprocess', 1, { chatRole: 'user' }],
            ['c', 'editprocess', 2, { chatRole: 'char' }],
        ])
        expect(state.unformated.chats.map((c) => [c.role, c.content])).toEqual([
            ['system', '[Start a new chat]'], ['assistant', 'F'], ['assistant', 'A'], ['user', 'B'],
        ])
        expect(state.unformated.lastChat[0]).toMatchObject({ role: 'assistant', content: 'C' })
    })

    test('novelai 모델이거나 trimStartNewChat 이면 새 채팅 표시를 넣지 않는다', async () => {
        const a = setup({ dbOver: { aiModel: 'novelai-kayra' } })
        await collectChats(a.state, a.deps)
        expect(contents(a.state.unformated.chats)).toEqual([])
        const b = setup({ dbOver: { promptSettings: { sendName: false, trimStartNewChat: true } } })
        await collectChats(b.state, b.deps)
        expect(contents(b.state.unformated.chats)).toEqual([])
        // 둘 다 첫 메시지 하나뿐이라 그것이 lastChat 으로 빠진다
        expect(contents(a.state.unformated.lastChat)).toEqual(['Hi'])
    })

    test('예시 메시지는 맨 앞에 오고 토큰이 더해진다', async () => {
        const { deps, state } = setup({
            over: { exampleMessage: () => [{ role: 'user', content: 'ex1', name: 'example_user' }, { role: 'assistant', content: 'ex22', name: 'example_assistant' }] },
        })
        await collectChats(state, deps)
        // 350 + 3 + 4 + 'Hi'(2)
        expect(state.currentTokens).toBe(359)
        expect(contents(state.unformated.chats)).toEqual(['ex1', 'ex22', '[Start a new chat]'])
    })

    test('끈 메시지는 건너뛰고, allBefore 를 만나면 그 앞은 버리며 첫 메시지도 넣지 않는다', async () => {
        const msgs = [
            makeMessage({ data: 'old' }),
            makeMessage({ data: 'cut', disabled: 'allBefore' }),
            makeMessage({ data: 'off', disabled: true }),
            makeMessage({ data: 'k1' }),
            makeMessage({ data: 'k2' }),
        ]
        expect(makeMs(makeChat({ message: msgs }))).toEqual({ ms: [msgs[3], msgs[4]], reseted: true })
        const char = makeCharacter({ firstMessage: 'Hi', chats: [makeChat({ message: msgs })] })
        const { deps, state } = setup({ char })
        await collectChats(state, deps)
        // 첫 메시지('Hi')가 없다. 새 채팅 표시 + k1 은 chats, 마지막 k2 는 lastChat
        expect(contents(state.unformated.chats)).toEqual(['[Start a new chat]', 'k1'])
        expect(contents(state.unformated.lastChat)).toEqual(['k2'])
        expect(state.currentTokens).toBe(350 + 2 + 2)
    })

    test('fmIndex 가 -1 이 아니면 그 순번의 다른 인사말을 첫 메시지로 쓴다', async () => {
        const char = makeCharacter({
            firstMessage: 'Hi', alternateGreetings: ['alt0', 'alt1'],
            chats: [makeChat({ fmIndex: 1 })],
        })
        const { deps, state } = setup({ char })
        await collectChats(state, deps)
        expect(contents(state.unformated.lastChat)).toEqual(['alt1'])
    })

    test('틀이 있고 sendName 이 켜져 있으면 첫 메시지에 이름이 붙고 nameAdded 표시가 된다. 메시지는 groupTemplate 로 감싸진다', async () => {
        const char = makeCharacter({ name: 'Alice', firstMessage: 'Hi', chats: [makeChat({ message: [makeMessage({ role: 'user', data: 'x' })] })] })
        const { deps, state } = setup({
            char,
            template: [{ type: 'chat', rangeStart: 0, rangeEnd: 'end' }],
            dbOver: { promptSettings: { sendName: true, postEndInnerFormat: '', sendChatAsSystem: false } },
            over: { parseCbs: (text, arg) => text.replaceAll('{{char}}', typeof arg?.chara === 'string' ? arg.chara : '') },
        })
        await collectChats(state, deps)
        const chats = state.unformated.chats
        expect(chats[1]).toMatchObject({ role: 'assistant', content: 'Alice: Hi', attr: ['nameAdded'] })
        // 사용자 메시지: findCharacterbyId(undefined) 가 Unknown Character 를 줘서 그 이름으로 감싸고, groupOtherBotRole 이 없으니 assistant
        expect(chats[2]).toMatchObject({ role: 'assistant', content: "<Unknown Character's Message>\nx\n</Unknown Character's Message>" })
    })
})

describe('collectChats: 그룹 채팅', () => {
    function groupSetup(extra: Record<string, unknown> = {}) {
        const alice = makeCharacter({ chaId: 'cha-alice', name: 'Alice' })
        const bob = makeCharacter({ chaId: 'cha-bob', name: 'Bob' })
        const group = makeGroup({
            characters: ['cha-alice', 'cha-bob'],
            chats: [makeChat({
                message: [
                    makeMessage({ role: 'char', saying: 'cha-bob', data: 'from bob' }),
                    makeMessage({ role: 'char', saying: 'cha-alice', data: 'from alice' }),
                    makeMessage({ role: 'char', saying: 'cha-bob', data: 'last' }),
                ],
            })],
        })
        const db = makeDb({ characters: [group, alice, bob], groupOtherBotRole: 'user', ...extra })
        const parse: SendChatDeps['parseCbs'] = (text, arg) => text.replaceAll('{{char}}', typeof arg?.chara === 'string' ? arg.chara : '')
        const k = setup({ char: alice, room: group, db, over: { parseCbs: parse } })
        return k
    }

    test('그룹은 첫 메시지를 넣지 않는다. 다른 캐릭터의 말은 groupTemplate 로 감싸고 groupOtherBotRole 의 역할을 받는다', async () => {
        const { deps, state } = groupSetup()
        await collectChats(state, deps)
        expect(state.unformated.chats.map((c) => [c.role, c.content])).toEqual([
            ['system', '[Start a new chat]'],
            ['user', "<Bob's Message>\nfrom bob\n</Bob's Message>"],
            // 말하는 캐릭터(Alice) 자신의 말: 감싸지 않고 assistant
            ['assistant', 'from alice'],
        ])
        expect(state.unformated.lastChat[0]).toMatchObject({ role: 'user', content: "<Bob's Message>\nlast\n</Bob's Message>" })
    })

    test('groupOtherBotRole 이 assistant 이면 자기 말도 감싸고, 값이 알 수 없는 것이면 assistant 가 된다', async () => {
        const a = groupSetup({ groupOtherBotRole: 'assistant' })
        await collectChats(a.state, a.deps)
        expect(contents(a.state.unformated.chats).slice(1)).toEqual(["<Bob's Message>\nfrom bob\n</Bob's Message>", "<Alice's Message>\nfrom alice\n</Alice's Message>"])
        expect(a.state.unformated.chats[1].role).toBe('assistant')
        const b = groupSetup({ groupOtherBotRole: 'weird' })
        await collectChats(b.state, b.deps)
        expect(b.state.unformated.chats[1].role).toBe('assistant')
    })

    test('db.groupTemplate 가 있으면 그것으로 감싼다', async () => {
        const { deps, state } = groupSetup({ groupTemplate: '[{{char}}] {{slot}}' })
        await collectChats(state, deps)
        expect(state.unformated.chats[1].content).toBe('[Bob] from bob')
    })
})

describe('collectChats: 인레이와 멀티모달 (원본 920-978, 1010-1050)', () => {
    // 인레이를 찾고 멀티모달로 바꾸는 동작(원본 920-978)은 src/engine/inlay/messageInlays.test.ts 가 시험한다. 여기서는 채팅 보내기가 그 함수를 어떻게 부르고 결과를 어떻게 쓰는지만 본다.
    type InlayDeps = Parameters<SendChatDeps['extractMessageInlays']>[0]
    type InlayResult = Awaited<ReturnType<SendChatDeps['extractMessageInlays']>>
    interface InlayCall { deps: InlayDeps, role: string, chat: string }

    function inlaySetup(msgs: { role: 'user' | 'char', data: string }[], reply: (call: InlayCall) => InlayResult | Promise<InlayResult>, over: Partial<SendChatDeps> = {}) {
        const calls: InlayCall[] = []
        const char = makeCharacter({ firstMessage: 'F', chats: [makeChat({ message: [...msgs.map((m) => makeMessage(m)), makeMessage({ data: 'tail' })] })] })
        const k = setup({
            char,
            over: {
                processScriptFull: async (_c, data) => ({ data: data + '!', emoChanged: false }),
                extractMessageInlays: async (d, role, chat) => {
                    const call = { deps: d, role, chat }
                    calls.push(call)
                    return reply(call)
                },
                ...over,
            },
        })
        // k.calls 는 setup 이 쌓는 기록(alertError 등)이라 인레이 호출 목록과 이름을 나눈다.
        return { ...k, calls, testCalls: k.calls }
    }
    const passThrough = (c: InlayCall): InlayResult => ({ formatedChat: c.chat, multimodal: [] })

    test('메시지마다 processScriptFull 결과 글과 msg.role 로 부른다', async () => {
        const { deps, state, calls } = inlaySetup([{ role: 'user', data: 'a' }, { role: 'char', data: 'b' }], passThrough)
        await collectChats(state, deps)
        expect(calls.map((c) => [c.role, c.chat])).toEqual([['user', 'a!'], ['char', 'b!'], ['user', 'tail!']])
    })

    test('getInlayAsset 은 deps 의 것을 그대로 넘긴다', async () => {
        const getInlayAsset: SendChatDeps['getInlayAsset'] = async () => null
        const { deps, state, calls } = inlaySetup([{ role: 'user', data: 'a' }], passThrough, { getInlayAsset })
        await collectChats(state, deps)
        expect(calls.length).toBeGreaterThan(0)
        for (const c of calls) expect(c.deps.getInlayAsset).toBe(getInlayAsset)
    })

    test('modelHasImageInput 은 getModelInfo(db.aiModel).flags 에 hasImageInput 이 있을 때만 true 다', async () => {
        const asked: (string | null | undefined)[] = []
        const withImage = inlaySetup([{ role: 'user', data: 'a' }], passThrough, { getModelInfo: (id) => { asked.push(id); return { flags: [LLMFlags.hasImageInput] } } })
        await collectChats(withImage.state, withImage.deps)
        expect(withImage.calls.every((c) => c.deps.modelHasImageInput === true)).toBe(true)
        expect(asked).toContain('gpt-4')
        const without = inlaySetup([{ role: 'user', data: 'a' }], passThrough, { getModelInfo: () => ({ flags: [LLMFlags.hasStreaming] }) })
        await collectChats(without.state, without.deps)
        expect(without.calls.every((c) => c.deps.modelHasImageInput === false)).toBe(true)
    })

    test('돌려준 글이 Thoughts·asset_prompt 처리에 쓰이고, 돌려준 멀티모달이 먼저 오고 에셋 그림이 뒤에 붙는다', async () => {
        const char = makeCharacter({
            firstMessage: 'F', additionalAssets: [['smile', 'smile.png', '']],
            chats: [makeChat({ message: [makeMessage({ role: 'char', data: 'orig' }), makeMessage({ data: 'tail' })] })],
        })
        const { deps, state } = setup({
            char,
            over: {
                extractMessageInlays: async (_d, _role, chat) => chat.startsWith('orig')
                    ? { formatedChat: 'X<Thoughts>t</Thoughts>{{asset_prompt::smile}}', multimodal: [{ type: 'image', base64: 'INLAY' }] }
                    : { formatedChat: chat, multimodal: [] },
                readImage: async () => new Uint8Array([1, 2, 3]),
            },
        })
        await collectChats(state, deps)
        const chat = state.unformated.chats[2]
        expect(chat.content).toBe('X')
        expect(chat.thoughts).toEqual([])
        expect(chat.multimodals).toEqual([{ type: 'image', base64: 'INLAY' }, { type: 'image', base64: 'data:image/png;base64,AQID' }])
    })

    test('돌려준 글이 그룹 틀에 들어간다', async () => {
        const group = makeGroup({
            characters: ['cha-alice', 'cha-bob'], characterTalks: [1, 1], characterActive: [true, true],
            chats: [makeChat({ message: [makeMessage({ role: 'char', data: 'from bob', saying: 'cha-bob' }), makeMessage({ data: 'tail' })] })],
        })
        const alice = makeCharacter({ chaId: 'cha-alice', name: 'Alice', firstMessage: 'F' })
        const bob = makeCharacter({ chaId: 'cha-bob', name: 'Bob' })
        const { deps, state } = setup({
            char: alice, room: group, dbOver: { characters: [group, alice, bob] },
            over: {
                parseCbs: (text, arg) => text.replaceAll('{{char}}', typeof arg?.chara === 'string' ? arg.chara : ''),
                extractMessageInlays: async (_d, _r, chat) => ({ formatedChat: chat.replace('from bob', 'INLAYED'), multimodal: [] }),
            },
        })
        await collectChats(state, deps)
        expect(state.unformated.chats.map((c) => c.content)).toContain("<Bob's Message>\nINLAYED\n</Bob's Message>")
    })

    test('멀티모달이 빈 배열이면 multimodals 가 지워진다', async () => {
        const { deps, state } = inlaySetup([{ role: 'user', data: 'a' }], passThrough)
        await collectChats(state, deps)
        expect(state.unformated.chats[2].multimodals).toBeUndefined()
    })

    test('본문이 비어도 멀티모달이 있으면 버리지 않고, 둘 다 없으면 버린다', async () => {
        const { deps, state } = inlaySetup([
            { role: 'user', data: 'sig' },
            { role: 'user', data: '' },
        ], (c) => c.chat.startsWith('sig') ? { formatedChat: '', multimodal: [{ type: 'signature', base64: 'S' }] } : { formatedChat: c.chat === '!' ? '' : c.chat, multimodal: [] })
        await collectChats(state, deps)
        // 새 채팅 표시, 첫 메시지, 서명만 있는 메시지. 빈 메시지는 버려진다. tail 은 lastChat
        expect(state.unformated.chats.map((c) => c.content)).toEqual(['[Start a new chat]', 'F', ''])
        expect(state.unformated.chats[2].multimodals).toHaveLength(1)
    })

    test('그림을 받지 못하는 모델에 그림 인레이가 와서 UnsupportedFeatureError 를 던지면 그 오류로 끝나고 알리지 않는다', async () => {
        const error = new UnsupportedFeatureError('imageCaption', '지원하지 않는 기능: 시험')
        const { deps, state, calls, testCalls } = inlaySetup([{ role: 'user', data: 'a{{inlay::img1}}' }], () => { throw error })
        await expect(collectChats(state, deps)).rejects.toBe(error)
        expect(calls.length).toBe(1)
        expect(testCalls.log.filter(([n]) => n === 'alertError')).toEqual([])
    })

    test('{{asset_prompt::이름}} 은 추가 에셋과 모듈 에셋에서 찾아 PNG 로 넣고, icon 은 캐릭터 그림을 넣는다. 찾지 못하면 지우기만 한다', async () => {
        const char = makeCharacter({
            firstMessage: 'F', image: 'icon.png',
            additionalAssets: [['smile', 'smile.png', '']],
            chats: [makeChat({ message: [makeMessage({ role: 'char', data: 'a{{asset_prompt::smile}}b{{assetprompt::mod}}c{{Asset_Prompt::icon}}d{{asset_prompt::none}}' }), makeMessage({ data: 'tail' })] })],
        })
        const read: string[] = []
        const { deps, state } = setup({
            char,
            over: {
                getModuleAssets: () => [['mod', 'mod.png', '']],
                readImage: async (p) => { read.push(p); return new Uint8Array([1, 2, 3]) },
            },
        })
        await collectChats(state, deps)
        expect(read).toEqual(['smile.png', 'mod.png', 'icon.png'])
        const chat = state.unformated.chats[2]
        expect(chat.content).toBe('abcd')
        expect(chat.multimodals).toEqual([
            { type: 'image', base64: 'data:image/png;base64,AQID' },
            { type: 'image', base64: 'data:image/png;base64,AQID' },
            { type: 'image', base64: 'data:image/png;base64,AQID' },
        ])
    })
})

describe('collectChats: 생각 블록 (AGENTS.md 바꾸는 기능 > <Thoughts> 처리)', () => {
    function thoughtSetup(maxThoughtTagDepth?: number) {
        const char = makeCharacter({
            firstMessage: 'F',
            chats: [makeChat({ message: [
                makeMessage({ role: 'char', data: '<Thoughts>t0</Thoughts>m0' }),
                makeMessage({ role: 'char', data: '<think>t1</think>m1' }),
                makeMessage({ role: 'char', data: '<Thoughts>t2</Thoughts>m2' }),
                makeMessage({ data: 'tail' }),
            ] })],
        })
        return setup({ char, dbOver: { promptSettings: { sendName: false, maxThoughtTagDepth } } })
    }

    test('토큰 효율을 위해 <Thoughts>와 <think>는 요청 본문과 thoughts 배열 모두에서 제외되며 원본 기록(msg.data)은 남는다', async () => {
        const { deps, state } = thoughtSetup()
        await collectChats(state, deps)
        const chats = state.unformated.chats.slice(2)
        expect(chats.map((c) => [c.content, c.thoughts])).toEqual([['m0', []], ['m1', []], ['m2', []]])
        expect(state.currentChat.message[0].data).toBe('<Thoughts>t0</Thoughts>m0')
        expect(state.currentChat.message[1].data).toBe('<think>t1</think>m1')
    })

    test('maxThoughtTagDepth 설정이 있어도 과거 메시지의 추론은 AI 요청에 포함하지 않는다', async () => {
        const { deps, state } = thoughtSetup(5)
        await collectChats(state, deps)
        const chats = state.unformated.chats.slice(2)
        expect(chats.map((c) => [c.content, c.thoughts])).toEqual([['m0', []], ['m1', []], ['m2', []]])
    })
})

describe('collectChats: 토큰 한도 (원본 1141-1154)', () => {
    // 350(maxResponse+50) + 'F'(1) + 10 * 3 = 381. 새 채팅 표시(18)는 세지 않았지만 버릴 때는 뺀다.
    function limitSetup(maxContext: number) {
        const char = makeCharacter({
            firstMessage: 'F',
            chats: [makeChat({ message: [
                makeMessage({ data: 'aaaaaaaaaa' }), makeMessage({ data: 'bbbbbbbbbb' }), makeMessage({ data: 'cccccccccc' }), makeMessage({ data: 'tail' }),
            ] })],
        })
        // 마지막 'tail'(4)도 센다: 385
        return setup({ char, dbOver: { maxContext } })
    }

    test('한도 이내면 아무것도 버리지 않는다', async () => {
        const { deps, state } = limitSetup(385)
        await collectChats(state, deps)
        expect(state.currentTokens).toBe(385)
        expect(contents(state.unformated.chats)[0]).toBe('[Start a new chat]')
        expect(state.currentChat.lastMemory).toBe('NewChat')
    })

    test('한도를 넘으면 앞에서부터 버린다. 경계: 버린 뒤 토큰이 한도와 같으면 멈춘다', async () => {
        // 385 > 367 → 새 채팅 표시(18) 버림 → 367 (같으므로 멈춤)
        const a = limitSetup(367)
        await collectChats(a.state, a.deps)
        expect(a.state.currentTokens).toBe(367)
        expect(contents(a.state.unformated.chats)[0]).toBe('F')
        expect(a.state.currentChat.lastMemory).toBeUndefined()
        // 한도 366: 367 > 366 → 첫 메시지(1)도 버림 → 366
        const b = limitSetup(366)
        await collectChats(b.state, b.deps)
        expect(b.state.currentTokens).toBe(366)
        expect(contents(b.state.unformated.chats)[0]).toBe('aaaaaaaaaa')
        expect(b.state.currentChat.lastMemory).toMatch(/^uuid-/)
    })

    test('하나만 남아도 한도를 넘으면 오류를 알리고 false 로 끝낸다(doingChat 은 건드리지 않는다)', async () => {
        const { deps, state, calls, stores } = limitSetup(100)
        stores.doingChat.set(true)
        const out = await collectChats(state, deps)
        expect(out).toEqual({ done: true, result: false })
        // 5개 중 4개를 버리면 385-18-1-10-10-10 = 336 (마지막 'tail' 은 chats 에 남는다)
        const err = calls.log.find((l) => l[0] === 'alertError')!
        expect(err[1]).toBe(deps.language.errors.toomuchtoken + '\n\nRequired Tokens: ' + 336)
        expect(stores.doingChat.get()).toBe(true)
    })
})

describe('collectChats: 기억 (원본 1068-1140)', () => {
    function memSetup(over: Partial<SendChatDeps>, dbOver: Record<string, unknown> = {}, room: Partial<character> = { supaMemory: true }) {
        const char = makeCharacter({
            firstMessage: 'F', ...room,
            chats: [makeChat({ message: [makeMessage({ data: 'm1' }), makeMessage({ data: 'tail' })] })],
        })
        const k = setup({ char, over, dbOver: { supaModelType: 'openai', ...dbOver } })
        // 단계 시각: 1단계 시작 100, 이후 시계가 부른 순서대로 130, 150, 190
        const times = [130, 150, 190]
        k.deps.clock = { now: () => times.shift() ?? 0 }
        k.state.stageTimings.stage1Start = 100
        return k
    }
    const supaChats = (): OpenAIChat[] => [{ role: 'system', content: 'SUM', memo: 'supaMemory' }, { role: 'user', content: 'keep', memo: 'k' }, { role: 'user', content: 'last', memo: 'l' }]

    const unsupportedText = {
        hanurai: '지원하지 않는 기능: 기억 방식 Hanurai는 서버판에서 쓸 수 없습니다. 기억 방식으로 HypaV3를 고르세요.',
        hypaV2: '지원하지 않는 기능: 기억 방식 HypaV2는 서버판에서 쓸 수 없습니다. 기억 방식으로 HypaV3를 고르세요.',
        supa: '지원하지 않는 기능: 기억 방식 SupaMemory(HypaMemory 포함)는 서버판에서 쓸 수 없습니다. 기억 방식으로 HypaV3를 고르세요.',
    }
    const never = async () => { throw new Error('부르면 안 된다') }

    test('hypaV3 성공: 인자를 원본 순서로 넘기고, 결과를 채팅과 DB 에 저장한다. 기억 메시지는 <Previous Conversation> 으로 감싼다', async () => {
        const data = { summaries: [] } as never
        const hypaMemoryV3 = vi.fn(async () => ({ currentTokens: 77, chats: supaChats(), memory: data }))
        const { deps, state, db, stores } = memSetup({ hypaMemoryV3 }, { hypaV3: true })
        const chatBefore = state.currentChat
        await collectChats(state, deps)
        expect(hypaMemoryV3).toHaveBeenCalledTimes(1)
        const args = hypaMemoryV3.mock.calls[0] as unknown[]
        expect(args[1]).toBe(350 + 1 + 2 + 4)
        expect(args[2]).toBe(4000)
        expect(args[3]).toBe(chatBefore)
        expect(args[4]).toBe(state.nowChatroom)
        expect(args[5]).toBe(state.tokenizer)
        expect(args).toHaveLength(6)
        expect(state.currentTokens).toBe(77)
        expect(db.characters[0].chats[0].hypaV3Data).toBe(data)
        expect(state.currentChat).toBe(db.characters[0].chats[0])
        expect(stores.chatProcessStage.get()).toBe(1)
        expect(state.stageTimings).toMatchObject({ stage1Duration: 30, stage2Start: 150, stage2Duration: 40 })
        // 틀이 없으니 마지막 'last' 는 lastChat, 나머지는 chats
        expect(contents(state.unformated.chats)).toEqual(['<Previous Conversation>SUM</Previous Conversation>', 'keep'])
        expect(contents(state.unformated.lastChat)).toEqual(['last'])
    })

    test('틀에 memory 항목이 있으면 기억 메시지는 memories 로 빠지고 그 자리는 빈 글이라 버려진다', async () => {
        const hypaMemoryV3 = async () => ({ currentTokens: 5, chats: supaChats() })
        const k = memSetup({ hypaMemoryV3 }, { hypaV3: true })
        k.state.promptTemplate = [{ type: 'memory' }, { type: 'chat', rangeStart: 0, rangeEnd: 'end' }]
        k.state.usingPromptTemplate = true
        await collectChats(k.state, k.deps)
        expect(k.state.supaMemoryCardUsed).toBe(true)
        expect(contents(k.state.memories)).toEqual(['SUM'])
        expect(contents(k.state.unformated.chats)).toEqual(['keep', 'last'])
        expect(k.state.unformated.lastChat).toEqual([])
    })

    test('hypaV3: memory 가 없으면 이전 값을 유지한다', async () => {
        const prev = { summaries: [1] } as never
        const k = memSetup({ hypaMemoryV3: async (chats) => ({ currentTokens: 1, chats }) }, { hypaV3: true })
        k.state.currentChat.hypaV3Data = prev
        await collectChats(k.state, k.deps)
        expect(k.db.characters[0].chats[0].hypaV3Data).toBe(prev)
    })

    test('hypaV3: 오류여도 memory 가 있으면 먼저 저장하고 오류를 알린다', async () => {
        const data = { summaries: [] } as never
        const b = memSetup({ hypaMemoryV3: async () => ({ currentTokens: 0, chats: [], error: 'v3err', memory: data }) }, { hypaV3: true })
        const out = await collectChats(b.state, b.deps)
        expect(out).toEqual({ done: true, result: false })
        expect(b.db.characters[0].chats[0].hypaV3Data).toBe(data)
        expect(b.calls.log.find((l) => l[0] === 'alertError')![1]).toBe('v3err')

        const c = memSetup({ hypaMemoryV3: async () => ({ currentTokens: 0, chats: [], error: 'v3err2' }) }, { hypaV3: true })
        await collectChats(c.state, c.deps)
        expect(c.db.characters[0].chats[0].hypaV3Data).toBeUndefined()
    })

    const unsupported: [string, Record<string, unknown>, string][] = [
        ['hanurai', { hanuraiEnable: true }, unsupportedText.hanurai],
        ['hypaV2', { hypav2: true }, unsupportedText.hypaV2],
        ['supaMemory', {}, unsupportedText.supa],
        ['supaMemory + hypaMemory', { hypaMemory: true }, unsupportedText.supa],
    ]
    for (const [name, dbOver, message] of unsupported) {
        test(`${name}: 지원하지 않는 기능 오류를 한 번 알리고 false 로 끝낸다. 단계는 2 로 남는다`, async () => {
            const { deps, state, calls, stores } = memSetup({ hypaMemoryV3: never }, dbOver)
            const out = await collectChats(state, deps)
            expect(out).toEqual({ done: true, result: false })
            expect(calls.log.filter((l) => l[0] === 'alertError')).toEqual([['alertError', message]])
            expect(stores.chatProcessStage.get()).toBe(2)
            // 원본은 오류로 끝나면 stage2Duration 을 계산하지 않는다(처음 값 0 그대로)
            expect(state.stageTimings.stage2Duration).toBe(0)
        })
    }

    test('지원하지 않는 기억 방식의 오류는 inlayErrorResponse 가 켜져 있으면 알리지 않고 마지막 메시지에 risuerror 블록으로 붙는다 (원본 throwError 159-210)', async () => {
        const { deps, state, calls, db } = memSetup({ hypaMemoryV3: never }, { hanuraiEnable: true, inlayErrorResponse: true })
        const out = await collectChats(state, deps)
        expect(out).toEqual({ done: true, result: false })
        expect(calls.log.filter((l) => l[0] === 'alertError')).toEqual([])
        const messages = db.characters[0].chats[0].message
        // 마지막이 user 메시지라 새 char 메시지가 만들어진다(시각은 세 번째 시계 값 190, saying 은 현재 캐릭터)
        expect(messages[messages.length - 1]).toEqual({ role: 'char', data: '```risuerror\n' + unsupportedText.hanurai + '\n```', time: 190, saying: 'cha-alice' })
        // 마지막이 char 메시지이면 그 글 뒤에 붙는다
        const k = memSetup({ hypaMemoryV3: never }, { hypav2: true, inlayErrorResponse: true })
        k.db.characters[0].chats[0].message.push(makeMessage({ role: 'char', data: 'last char' }))
        await collectChats(k.state, k.deps)
        const m2 = k.db.characters[0].chats[0].message
        expect(m2[m2.length - 1].data).toBe('last char\n```risuerror\n' + unsupportedText.hypaV2 + '\n```')
    })

    test('우선순위: hanurai > hypaV2 > hypaV3 > supa. 켠 방식의 오류 글로 알아본다', async () => {
        const text = (k: { calls: { log: [string, ...unknown[]][] } }) => k.calls.log.find((l) => l[0] === 'alertError')![1]
        const a = memSetup({ hypaMemoryV3: never }, { hanuraiEnable: true, hypav2: true, hypaV3: true })
        await collectChats(a.state, a.deps)
        expect(text(a)).toBe(unsupportedText.hanurai)
        const b = memSetup({ hypaMemoryV3: never }, { hypav2: true, hypaV3: true })
        await collectChats(b.state, b.deps)
        expect(text(b)).toBe(unsupportedText.hypaV2)
        const hy = vi.fn(async (chats: OpenAIChat[]) => ({ currentTokens: 1, chats }))
        const c = memSetup({ hypaMemoryV3: hy }, { hypaV3: true })
        await collectChats(c.state, c.deps)
        expect(hy).toHaveBeenCalledTimes(1)
        expect(c.calls.log.find((l) => l[0] === 'alertError')).toBeUndefined()
    })

    test('방의 supaMemory 가 꺼져 있거나 켠 방식이 없으면 토큰 한도 가지로 간다', async () => {
        // 방의 supaMemory 꺼짐: 기억 함수를 부르지 않고 단계를 2 로 바꾸지 않는다(1 로 만드는 것은 앞 단계의 일)
        const c = memSetup({ hypaMemoryV3: never }, { hypav2: true }, { supaMemory: false })
        await collectChats(c.state, c.deps)
        expect(c.stores.chatProcessStage.get()).not.toBe(2)
        expect(c.calls.log.find((l) => l[0] === 'alertError')).toBeUndefined()
        // supaModelType 이 none 이고 다른 방식도 없으면 기억 없음
        const d = memSetup({ hypaMemoryV3: never }, { supaModelType: 'none', hypav2: false, hypaV3: false, hanuraiEnable: false })
        await collectChats(d.state, d.deps)
        expect(d.state.currentChat.lastMemory).toBe('NewChat')
    })
})

describe('collectChats: 시작 트리거 (원본 888-898, 1197-1216)', () => {
    function triggerResult(over: Partial<TriggerRunResult> = {}): TriggerRunResult {
        return {
            additonalSysPrompt: { start: '', historyend: '', promptend: '' },
            chat: makeChat({ message: [makeMessage({ data: 'new1' }), makeMessage({ data: 'new2' })] }),
            tokens: 7, stopSending: false, sendAIprompt: true, displayData: undefined, tempVars: undefined,
            ...over,
        }
    }

    test("'start' 로 트리거를 부르고, 돌려준 채팅으로 현재 채팅과 DB 를 바꾸고 메시지를 다시 만든다. 토큰이 더해진다", async () => {
        const calls: unknown[][] = []
        const result = triggerResult()
        const char = makeCharacter({ firstMessage: 'F', chats: [makeChat({ message: [makeMessage({ data: 'old' })] })] })
        const { deps, state, db } = setup({
            char,
            over: { runTrigger: async (...a) => { calls.push(a); return result } },
        })
        const before = state.currentChat
        await collectChats(state, deps)
        expect(calls).toEqual([[char, 'start', { chat: before }]])
        expect(state.currentChat).toBe(result.chat)
        expect(db.characters[0].chats[0]).toBe(result.chat)
        // 350 + 'F'(1) + 7 + 'new1'(4) + 'new2'(4)
        expect(state.currentTokens).toBe(366)
        expect(contents(state.unformated.chats)).toEqual(['[Start a new chat]', 'F', 'new1'])
        expect(contents(state.unformated.lastChat)).toEqual(['new2'])
    })

    test('stopSending 이면 doingChat 을 끄고 false 로 끝낸다', async () => {
        const { deps, state, stores } = setup({ over: { runTrigger: async () => triggerResult({ stopSending: true }) } })
        stores.doingChat.set(true)
        expect(await collectChats(state, deps)).toEqual({ done: true, result: false })
        expect(stores.doingChat.get()).toBe(false)
    })

    test('추가 시스템 글: promptend 는 postEverything 끝, historyend 는 lastChat 끝, start 는 lastChat 앞', async () => {
        const { deps, state } = setup({
            over: { runTrigger: async () => triggerResult({ additonalSysPrompt: { start: 'S', historyend: 'H', promptend: 'P' } }) },
        })
        state.unformated.postEverything.push({ role: 'system', content: 'pe' })
        await collectChats(state, deps)
        expect(state.unformated.postEverything.map((c) => c.content)).toEqual(['pe', 'P'])
        expect(state.unformated.lastChat.map((c) => c.content)).toEqual(['S', 'new2', 'H'])
        expect(state.unformated.lastChat[0].role).toBe('system')
    })

    test('트리거가 null 이면 아무것도 바꾸지 않는다', async () => {
        const { deps, state, db } = setup({ over: { runTrigger: async () => null } })
        const chat = state.currentChat
        await collectChats(state, deps)
        expect(state.currentChat).toBe(chat)
        expect(db.characters[0].chats[0]).toBe(chat)
    })
})

describe('collectChats: 깊이 프롬프트 (원본 1056-1066, 1188-1195)', () => {
    function depthSetup(lore: LoreBookPromptActive[]) {
        const char = makeCharacter({
            firstMessage: 'F',
            chats: [makeChat({ message: [makeMessage({ data: 'm1' }), makeMessage({ data: 'tail' })] })],
        })
        return setup({ char, lore })
    }

    test('depth(>0)와 reverse_depth 만 골라 토큰을 세고, 메시지 사이에 끼워 넣는다', async () => {
        const { deps, state } = depthSetup([
            makeLoreActive({ pos: 'depth', depth: 1, prompt: 'DDD', role: 'user' }),
            makeLoreActive({ pos: 'depth', depth: 0, prompt: 'zero' }),
            makeLoreActive({ pos: 'reverse_depth', depth: 1, prompt: 'RR', role: 'assistant' }),
            makeLoreActive({ pos: 'other', depth: 3, prompt: 'no' }),
        ])
        await collectChats(state, deps)
        // 350 + 'F'(1) + 'm1'(2) + 'tail'(4) + 'DDD'(3) + 'RR'(2)
        expect(state.currentTokens).toBe(362)
        // chats(마지막 tail 제외) = [새 채팅, F, m1]. depth 1 → 1번 자리, reverse_depth 1 → (길이 4) - 1 = 3번 자리
        expect(state.unformated.chats.map((c) => [c.role, c.content])).toEqual([
            ['system', '[Start a new chat]'], ['user', 'DDD'], ['assistant', 'F'], ['assistant', 'RR'], ['user', 'm1'],
        ])
    })

    test('깊이 프롬프트 글의 {{position::}} 은 그 위치 로어북 글로 풀린다', async () => {
        const { deps, state } = depthSetup([
            makeLoreActive({ pos: 'depth', depth: 1, prompt: 'a{{position::x}}b' }),
            makeLoreActive({ pos: 'pt_x', prompt: 'XX' }),
        ])
        await collectChats(state, deps)
        expect(state.unformated.chats[1].content).toBe('aXXb')
    })
})

describe('collectChats: 편향(bias) (원본 1156-1158)', () => {
    test('db.bias 와 캐릭터 bias 를 이어 붙이고 이스케이프(\\n, \\r, \\\\)를 풀어 CBS 를 적용한다', async () => {
        const char = makeCharacter({ bias: [['c\\\\x', 5]] })
        const { deps, state } = setup({
            char, dbOver: { bias: [['a\\nb\\rc', -10]] },
            over: { parseCbs: (t) => `[${t}]` },
        })
        await collectChats(state, deps)
        expect(state.biases).toEqual([['[a\nb\rc]', -10], ['[c\\x]', 5]])
    })
})

describe('collectChats: 틀의 토큰 세기 (원본 676-829)', () => {
    // 첫 메시지가 빈 글이고 메시지가 없는 상태에서 틀 때문에 더해지는 토큰만 본다. 기본 350 이 바탕이다.
    function tplSetup(template: PromptItem[], o: SetupOpts = {}) {
        const char = o.char ?? makeCharacter({ firstMessage: '' })
        return setup({ ...o, char, template })
    }
    const base = 350

    test('plain: 글을 CBS 로 풀고 역할을 바꿔(bot→assistant) 센다. jailbreak 와 cot 는 토글이 꺼져 있으면 건너뛴다', async () => {
        const parsed: [string, unknown][] = []
        const { deps, state } = tplSetup([
            { type: 'plain', type2: 'main', role: 'system', text: 'abc' },
            { type: 'jailbreak', type2: 'normal', role: 'user', text: 'zzzzz' },
            { type: 'cot', type2: 'normal', role: 'user', text: 'yyyyyyy' },
            { type: 'plain', type2: 'normal', role: 'bot', text: 'de' },
        ], { over: { parseCbs: (t, a) => { parsed.push([t, a?.role]); return t } } })
        await collectChats(state, deps)
        expect(state.currentTokens).toBe(base + 3 + 2)
        expect(parsed.filter((p) => ['abc', 'de'].includes(p[0]))).toEqual([['abc', 'system'], ['de', 'bot']])
        expect(parsed.some((p) => p[0] === 'zzzzz' || p[0] === 'yyyyyyy')).toBe(false)
    })

    test('jailbreak 와 cot 는 토글이 켜져 있으면 센다', async () => {
        const { deps, state } = tplSetup([
            { type: 'jailbreak', type2: 'normal', role: 'user', text: 'zzzzz' },
            { type: 'cot', type2: 'normal', role: 'user', text: 'yyyyyyy' },
        ], { dbOver: { jailbreakToggle: true, chainOfThought: true } })
        await collectChats(state, deps)
        expect(state.currentTokens).toBe(base + 5 + 7)
    })

    test('globalNote: 캐릭터의 replaceGlobalNote 로 {{original}} 을 바꾸고, prebuiltAssetCommand 가 켜져 있으면 안내문을 붙인다(customimageinstruction 이 있으면 붙이지 않는다)', async () => {
        const char = makeCharacter({ firstMessage: '', replaceGlobalNote: 'R{{original}}', prebuiltAssetCommand: true })
        const a = tplSetup([{ type: 'plain', type2: 'globalNote', role: 'system', text: 'T' }], { char })
        await collectChats(a.state, a.deps)
        expect(a.state.currentTokens).toBe(base + 'RT'.length + prebuiltAssetCommand.length)
        const b = tplSetup([{ type: 'plain', type2: 'globalNote', role: 'system', text: 'T{{//@customimageinstruction}}' }], { char })
        await collectChats(b.state, b.deps)
        expect(b.state.currentTokens).toBe(base + 'RT{{//@customimageinstruction}}'.length)
    })

    test('postEverything: unformated.postEverything 와 postEndInnerFormat 을 센다', async () => {
        const { deps, state } = tplSetup([{ type: 'postEverything' }], { dbOver: { promptSettings: { sendName: false, postEndInnerFormat: 'XY', sendChatAsSystem: false } } })
        state.unformated.postEverything.push({ role: 'system', content: '12345' })
        await collectChats(state, deps)
        expect(state.currentTokens).toBe(base + 5 + 2)
    })

    test('lorebook, chatML 항목을 센다', async () => {
        const { deps, state } = tplSetup([{ type: 'lorebook' }, { type: 'chatML', text: 'raw' }], {
            over: { parseChatML: (t) => (t === 'raw' ? [{ role: 'user', content: 'xx' }, { role: 'assistant', content: 'yyy' }] : null) },
        })
        state.unformated.lorebook.push({ role: 'system', content: 'lore' })
        await collectChats(state, deps)
        expect(state.currentTokens).toBe(base + 4 + 2 + 3)
    })

    test('persona: 복사해 역할을 바꾸고 innerFormat 의 {{slot}} 에 끼운다. 그 위치(persona)에 끼워 넣기 로어북이 있으면 반영한다. 원본 항목은 바뀌지 않는다', async () => {
        const lore = (operation: 'append' | 'prepend' | 'replace', prompt: string, param = '') =>
            makeLoreActive({ prompt, inject: { operation, location: 'persona', param, lore: true } })
        const { deps, state } = tplSetup([{ type: 'persona', innerFormat: '<{{slot}}>', role2: 'user' }])
        state.unformated.personaPrompt.push({ role: 'system', content: 'P' })
        state.injectionLorebooks = [lore('append', 'AA'), lore('prepend', 'BB')]
        state.injectionLorePosSet = new Set(['persona'])
        await collectChats(state, deps)
        // 'BB <{{slot}}> AA' → 'BB <P> AA'
        expect(state.currentTokens).toBe(base + 'BB <P> AA'.length)
        expect(state.unformated.personaPrompt).toEqual([{ role: 'system', content: 'P' }])

        const r = tplSetup([{ type: 'persona', innerFormat: '<{{slot}}>' }])
        r.state.unformated.personaPrompt.push({ role: 'system', content: 'P' })
        r.state.injectionLorebooks = [lore('replace', 'Z', '<')]
        r.state.injectionLorePosSet = new Set(['persona'])
        await collectChats(r.state, r.deps)
        expect(r.state.currentTokens).toBe(base + 'Z{{slot}}>'.length - '{{slot}}'.length + 1)
    })

    test('description: 앞·본문·뒤를 이어 세고, innerFormat 이 있으면 각각에 적용한다', async () => {
        const { deps, state } = tplSetup([{ type: 'description', innerFormat: '({{slot}})', role2: 'user' }])
        state.beforeDescriptionPrompts = [{ role: 'system', content: 'b' }]
        state.baseDescriptionPrompt = { role: 'system', content: 'BASE' }
        state.afterDescriptionPrompts = [{ role: 'system', content: 'a' }]
        await collectChats(state, deps)
        expect(state.currentTokens).toBe(base + '(b)'.length + '(BASE)'.length + '(a)'.length)
    })

    test('authornote: 글이 비어 있으면 defaultText 를 쓴다', async () => {
        const { deps, state } = tplSetup([{ type: 'authornote', innerFormat: '[{{slot}}]', defaultText: 'DEF' }])
        state.unformated.authorNote.push({ role: 'system', content: '' })
        await collectChats(state, deps)
        expect(state.currentTokens).toBe(base + '[DEF]'.length)
    })

    test('chat 항목: 범위(-1000 은 전체, 음수는 뒤에서부터, end), 빈 범위는 건너뛴다', async () => {
        const mk = (rangeStart: number, rangeEnd: number | 'end') => {
            const k = tplSetup([{ type: 'chat', rangeStart, rangeEnd }])
            k.state.unformated.chats = [{ role: 'user', content: 'aa' }, { role: 'user', content: 'bbb' }, { role: 'user', content: 'c' }]
            return k
        }
        const tokensOf = async (start: number, end: number | 'end') => {
            const k = mk(start, end)
            await collectChats(k.state, k.deps)
            return k.state.currentTokens - base
        }
        expect(await tokensOf(-1000, 1)).toBe(6)
        expect(await tokensOf(0, 'end')).toBe(6)
        expect(await tokensOf(1, 2)).toBe(3)
        expect(await tokensOf(-1, 'end')).toBe(1)
        expect(await tokensOf(-100, -1)).toBe(5)
        expect(await tokensOf(2, 1)).toBe(0)
        expect(await tokensOf(5, 'end')).toBe(0)
    })

    test('chat 항목: sendChatAsSystem 이면 역할 이름을 글 앞에 붙여 system 으로 바꿔 세고 원본 항목도 바뀐다. chatAsOriginalOnSystem 이면 그대로 센다', async () => {
        const settings = { sendName: false, postEndInnerFormat: '', sendChatAsSystem: true }
        const a = tplSetup([{ type: 'chat', rangeStart: 0, rangeEnd: 'end' }], { dbOver: { promptSettings: settings } })
        a.state.unformated.chats = [{ role: 'user', content: 'aa', memo: 'm' }]
        await collectChats(a.state, a.deps)
        // 'user: aa' = 8
        expect(a.state.currentTokens).toBe(base + 8)
        const b = tplSetup([{ type: 'chat', rangeStart: 0, rangeEnd: 'end', chatAsOriginalOnSystem: true }], { dbOver: { promptSettings: settings } })
        b.state.unformated.chats = [{ role: 'user', content: 'aa' }]
        await collectChats(b.state, b.deps)
        expect(b.state.currentTokens).toBe(base + 2)
    })

    test('memory 항목은 supaMemoryCardUsed 를, cache 항목은 hasCachePoint 를 켠다', async () => {
        const { deps, state } = tplSetup([{ type: 'memory' }, { type: 'cache', name: 'c', depth: 0, role: 'all' }])
        await collectChats(state, deps)
        expect(state.supaMemoryCardUsed).toBe(true)
        expect(state.hasCachePoint).toBe(true)
        const k = setup()
        await collectChats(k.state, k.deps)
        expect(k.state.supaMemoryCardUsed).toBe(false)
        expect(k.state.hasCachePoint).toBe(false)
    })

    test('틀이 없으면 unformated 의 모든 배열을 센다', async () => {
        const { deps, state } = setup({ char: makeCharacter({ firstMessage: '' }) })
        state.unformated.main.push({ role: 'system', content: 'abcd' })
        state.unformated.lorebook.push({ role: 'system', content: 'xx' })
        state.unformated.postEverything.push({ role: 'system', content: '1' })
        await collectChats(state, deps)
        expect(state.currentTokens).toBe(base + 4 + 2 + 1)
    })
})

describe('systemizeChat (원본 2210-2226)', () => {
    test('user·assistant 는 역할 이름을 붙여 system 으로 바꾸고 memo·name 을 지운다. example_ 이름이면 이름을 붙인다. nameAdded 이면 붙이지 않는다', () => {
        const list: OpenAIChat[] = [
            { role: 'user', content: 'a', memo: 'm', name: 'n' },
            { role: 'assistant', content: 'b', name: 'example_user' },
            { role: 'assistant', content: 'c', attr: ['nameAdded'] },
            { role: 'system', content: 's', memo: 'keep' },
        ]
        expect(systemizeChat(list)).toEqual([
            { role: 'system', content: 'user: a' },
            { role: 'system', content: 'example_user: b' },
            { role: 'system', content: 'c', attr: ['nameAdded'] },
            { role: 'system', content: 's', memo: 'keep' },
        ])
    })
})
