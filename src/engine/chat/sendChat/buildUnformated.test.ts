import { describe, expect, test } from 'vitest'
import type { Chat } from '../../../domain/chat'
import type { character, groupChat } from '../../../domain/character'
import type { PromptItem } from '../../../domain/prompt'
import { buildUnformated } from './buildUnformated'
import type { SendChatDeps } from './deps'
import { createSendChatState, type SendChatState } from './state'
import {
    makeCharacter, makeChat, makeDb, makeGroup, makeLoreActive, makeTestSendChatDeps,
} from './sendChat.testkit'
import type { MakeDepsInit } from './sendChat.testkit'

// 준비 단계가 채워 주는 필드를 직접 채운 상태를 만든다
function makeState(char: character, opts: { chat?: Chat, room?: character | groupChat } = {}): SendChatState {
    const state = createSendChatState(-1, {}, async () => true)
    state.currentChar = char
    state.nowChatroom = opts.room ?? char
    state.currentChat = opts.chat ?? char.chats[0]
    return state
}

function run(char: character, init: MakeDepsInit = {}, over: Partial<SendChatDeps> = {}, opts: { chat?: Chat, room?: character | groupChat } = {}) {
    const k = makeTestSendChatDeps(init, over)
    const state = makeState(char, opts)
    return { ...k, state }
}

const contents = (list: { content: string }[]) => list.map((c) => c.content)

describe('buildUnformated: 시작 (원본 index.svelte.ts:347-348)', () => {
    test('단계를 1 로 바꾸고 1단계 시작 시각을 기록한 뒤 계속한다', async () => {
        const { deps, state, stores } = run(makeCharacter(), { now: 777 })
        const out = await buildUnformated(state, deps)
        expect(out).toEqual({ done: false })
        expect(stores.chatProcessStage.get()).toBe(1)
        expect(state.stageTimings.stage1Start).toBe(777)
    })
})

describe('buildUnformated: 프롬프트 틀이 없을 때 (원본 index.svelte.ts:410-440)', () => {
    test('main·globalNote 가 만들어지고, jailbreak 는 토글이 꺼져 있으면 비어 있다', async () => {
        const { deps, state } = run(makeCharacter())
        await buildUnformated(state, deps)
        expect(state.usingPromptTemplate).toBe(false)
        expect(state.promptTemplate).toBeUndefined()
        expect(state.unformated.main).toEqual([{ role: 'system', content: 'MAIN' }])
        expect(state.unformated.jailbreak).toEqual([])
        expect(state.unformated.globalNote).toEqual([{ role: 'system', content: 'GN' }])
    })

    test('jailbreak 토글이 켜져 있으면 jailbreak 도 만든다', async () => {
        const { deps, state } = run(makeCharacter(), { db: makeDb({ jailbreakToggle: true }) })
        await buildUnformated(state, deps)
        expect(state.unformated.jailbreak).toEqual([{ role: 'system', content: 'JB' }])
    })

    test('@@역할 표시로 시작하면 역할별로 나누고 각 글은 앞뒤 공백을 자른다. 표시가 없으면 system 이다', async () => {
        const db = makeDb({ mainPrompt: '@@user\n hi \n@@@assistant\nyo\n@@system\nsys' })
        const { deps, state } = run(makeCharacter(), { db })
        await buildUnformated(state, deps)
        expect(state.unformated.main).toEqual([
            { role: 'user', content: 'hi' },
            { role: 'assistant', content: 'yo' },
            { role: 'system', content: 'sys' },
        ])
    })

    test('캐릭터 systemPrompt 의 {{original}} 은 db.mainPrompt 로 바뀐다. 비어 있으면 db.mainPrompt 를 쓴다', async () => {
        const a = run(makeCharacter({ systemPrompt: 'SYS[{{original}}]' }))
        await buildUnformated(a.state, a.deps)
        expect(contents(a.state.unformated.main)).toEqual(['SYS[MAIN]'])

        const b = run(makeCharacter({ systemPrompt: '' }))
        await buildUnformated(b.state, b.deps)
        expect(contents(b.state.unformated.main)).toEqual(['MAIN'])
    })

    test('additionalPrompt 는 promptPreprocess 가 켜져 있고 비어 있지 않을 때만 붙는다', async () => {
        const on = run(makeCharacter(), { db: makeDb({ promptPreprocess: true, additionalPrompt: 'ADD' }) })
        await buildUnformated(on.state, on.deps)
        expect(contents(on.state.unformated.main)).toEqual(['MAIN\nADD'])

        const empty = run(makeCharacter(), { db: makeDb({ promptPreprocess: true, additionalPrompt: '' }) })
        await buildUnformated(empty.state, empty.deps)
        expect(contents(empty.state.unformated.main)).toEqual(['MAIN'])

        const off = run(makeCharacter(), { db: makeDb({ promptPreprocess: false, additionalPrompt: 'ADD' }) })
        await buildUnformated(off.state, off.deps)
        expect(contents(off.state.unformated.main)).toEqual(['MAIN'])
    })

    test('캐릭터 replaceGlobalNote 의 {{original}} 은 db.globalNote 로 바뀐다', async () => {
        const { deps, state } = run(makeCharacter({ replaceGlobalNote: 'R<{{original}}>' }))
        await buildUnformated(state, deps)
        expect(contents(state.unformated.globalNote)).toEqual(['R<GN>'])
    })

    test('main 은 CBS 해석기에 현재 캐릭터와 함께 넘어간다', async () => {
        const char = makeCharacter()
        const seen: unknown[] = []
        const { deps, state } = run(char, {}, { parseCbs: (text, arg) => { seen.push([text, arg?.chara]); return text } })
        await buildUnformated(state, deps)
        // 원본은 부르는 순서가 main 이 먼저이고, 해석기에는 역할 표시를 붙이기 전의 글이 넘어간다
        expect(seen[0]).toEqual(['MAIN', char])
    })
})

describe('buildUnformated: 프롬프트 틀이 있을 때 (원본 index.svelte.ts:362-378)', () => {
    const plain: PromptItem = { type: 'plain', text: 'T', role: 'system', type2: 'main' }

    test('틀이 있으면 main·jailbreak·globalNote 를 만들지 않고, postEverything 이 없으면 끝에 하나 더한다', async () => {
        const db = makeDb({ promptTemplate: [plain], jailbreakToggle: true })
        const { deps, state } = run(makeCharacter(), { db })
        await buildUnformated(state, deps)
        expect(state.usingPromptTemplate).toBe(true)
        expect(state.promptTemplate).toEqual([plain, { type: 'postEverything' }])
        expect(state.unformated.main).toEqual([])
        expect(state.unformated.jailbreak).toEqual([])
        expect(state.unformated.globalNote).toEqual([])
        // 틀은 복사본이다. db 의 틀은 바뀌지 않는다
        expect(db.promptTemplate).toEqual([plain])
    })

    test('postEverything 이 이미 있으면 더하지 않는다', async () => {
        const tpl: PromptItem[] = [{ type: 'postEverything' }, plain]
        const db = makeDb({ promptTemplate: tpl })
        const { deps, state } = run(makeCharacter(), { db })
        await buildUnformated(state, deps)
        expect(state.promptTemplate).toEqual([{ type: 'postEverything' }, plain])
    })
})

describe('buildUnformated: 유틸리티 봇 (원본 index.svelte.ts:379-408)', () => {
    const utilityTemplate = [
        { type: 'plain', text: '', role: 'system', type2: 'main' },
        { type: 'description' },
        { type: 'lorebook' },
        { type: 'chat', rangeStart: 0, rangeEnd: 'end' },
        { type: 'plain', text: '', role: 'system', type2: 'globalNote' },
        { type: 'postEverything' },
    ]

    test('틀이 없으면 고정된 6칸 틀을 쓰고 main 등은 만들지 않는다', async () => {
        const { deps, state } = run(makeCharacter({ utilityBot: true }))
        await buildUnformated(state, deps)
        expect(state.promptTemplate).toEqual(utilityTemplate)
        expect(state.usingPromptTemplate).toBe(false)
        expect(state.unformated.main).toEqual([])
        expect(state.unformated.globalNote).toEqual([])
    })

    test('틀이 있어도 utilOverride 가 꺼져 있으면 고정 틀로 바꾼다. 그래도 usingPromptTemplate 는 참이다', async () => {
        const db = makeDb({ promptTemplate: [{ type: 'plain', text: 'T', role: 'user', type2: 'main' }] })
        const { deps, state } = run(makeCharacter({ utilityBot: true }), { db })
        await buildUnformated(state, deps)
        expect(state.promptTemplate).toEqual(utilityTemplate)
        expect(state.usingPromptTemplate).toBe(true)
    })

    test('틀이 있고 utilOverride 가 켜져 있으면 사용자의 틀을 그대로 쓴다', async () => {
        const mine: PromptItem = { type: 'plain', text: 'T', role: 'user', type2: 'main' }
        const db = makeDb({ promptTemplate: [mine], promptSettings: { assistantPrefill: '', postEndInnerFormat: '', sendChatAsSystem: false, sendName: false, utilOverride: true } })
        const { deps, state } = run(makeCharacter({ utilityBot: true }), { db })
        await buildUnformated(state, deps)
        expect(state.promptTemplate).toEqual([mine, { type: 'postEverything' }])
    })

    test('utilOverride 가 켜져 있어도 틀이 없으면(usingPromptTemplate 가 거짓) 고정 틀을 쓴다', async () => {
        const db = makeDb({ promptSettings: { assistantPrefill: '', postEndInnerFormat: '', sendChatAsSystem: false, sendName: false, utilOverride: true } })
        const { deps, state } = run(makeCharacter({ utilityBot: true }), { db })
        await buildUnformated(state, deps)
        expect(state.promptTemplate).toEqual(utilityTemplate)
    })
})

describe('buildUnformated: 작가 노트 (원본 index.svelte.ts:446-457)', () => {
    test('채팅의 note 가 있으면 그것을 쓴다', async () => {
        const chat = makeChat({ note: 'NOTE' })
        const { deps, state } = run(makeCharacter({ chats: [chat] }), {}, { getAuthorNoteDefaultText: () => 'DEFAULT' })
        await buildUnformated(state, deps)
        expect(state.unformated.authorNote).toEqual([{ role: 'system', content: 'NOTE' }])
    })

    test('note 가 비어 있으면 틀의 기본 글을 쓴다', async () => {
        const { deps, state } = run(makeCharacter(), {}, { getAuthorNoteDefaultText: () => 'DEFAULT' })
        await buildUnformated(state, deps)
        expect(state.unformated.authorNote).toEqual([{ role: 'system', content: 'DEFAULT' }])
    })

    test('둘 다 없으면 비어 있다', async () => {
        const { deps, state } = run(makeCharacter())
        await buildUnformated(state, deps)
        expect(state.unformated.authorNote).toEqual([])
    })
})

describe('buildUnformated: 생각의 사슬 (원본 index.svelte.ts:459-464)', () => {
    const cot = '<instruction> - before respond everything, Think step by step as a ai assistant how would you respond inside <Thoughts> xml tag. this must be less than 5 paragraphs.</instruction>'

    test('chainOfThought 가 켜져 있으면 postEverything 에 안내문을 넣는다', async () => {
        const { deps, state } = run(makeCharacter(), { db: makeDb({ chainOfThought: true }) })
        await buildUnformated(state, deps)
        expect(state.unformated.postEverything).toEqual([{ role: 'system', content: cot }])
    })

    test('틀을 쓰고 customChainOfThought 가 켜져 있으면 넣지 않는다', async () => {
        const db = makeDb({
            chainOfThought: true,
            promptTemplate: [{ type: 'cot' }],
            promptSettings: { assistantPrefill: '', postEndInnerFormat: '', sendChatAsSystem: false, sendName: false, utilOverride: false, customChainOfThought: true },
        })
        const { deps, state } = run(makeCharacter(), { db })
        await buildUnformated(state, deps)
        expect(state.unformated.postEverything).toEqual([])
    })

    test('틀을 쓰지 않으면 customChainOfThought 가 켜져 있어도 넣는다', async () => {
        const db = makeDb({
            chainOfThought: true,
            promptSettings: { assistantPrefill: '', postEndInnerFormat: '', sendChatAsSystem: false, sendName: false, utilOverride: false, customChainOfThought: true },
        })
        const { deps, state } = run(makeCharacter(), { db })
        await buildUnformated(state, deps)
        expect(contents(state.unformated.postEverything)).toEqual([cot])
    })
})

describe('buildUnformated: 설명 (원본 index.svelte.ts:466-496)', () => {
    test('설명은 desc 뒤에 personality, scenario 순서로 붙고 baseDescriptionPrompt 와 같은 객체가 description 에 들어간다', async () => {
        const char = makeCharacter({ desc: 'DESC', personality: 'PERS', scenario: 'SCEN' })
        const { deps, state } = run(char)
        await buildUnformated(state, deps)
        const expected = 'DESC\n\nDescription of {{char}}: PERS\n\nCircumstances and context of the dialogue: SCEN'
        expect(state.baseDescriptionPrompt).toEqual({ role: 'system', content: expected })
        expect(state.unformated.description).toEqual([{ role: 'system', content: expected }])
        expect(state.unformated.description[0]).toBe(state.baseDescriptionPrompt)
    })

    test('promptPreprocess 가 켜져 있을 때만 descriptionPrefix 가 앞에 붙는다', async () => {
        const on = run(makeCharacter({ desc: 'D' }), { db: makeDb({ promptPreprocess: true, descriptionPrefix: 'PRE:' }) })
        await buildUnformated(on.state, on.deps)
        expect(on.state.baseDescriptionPrompt?.content).toBe('PRE:D')

        const off = run(makeCharacter({ desc: 'D' }), { db: makeDb({ promptPreprocess: false, descriptionPrefix: 'PRE:' }) })
        await buildUnformated(off.state, off.deps)
        expect(off.state.baseDescriptionPrompt?.content).toBe('D')
    })

    test('추가 정보(additionalText)가 있으면 비슷한 것을 골라 두 줄 띄우고 붙인다', async () => {
        const char = makeCharacter({ desc: 'D', additionalText: 'x1\n\nx2\n\nx3\n\nx4' })
        const { deps, state, calls } = run(char)
        await buildUnformated(state, deps)
        // 가짜 유사도 색인은 후보를 거꾸로 돌려준다. 원본은 앞의 3개를 두 줄 띄워 잇는다.
        expect(calls.log).toContainEqual(['createSimilarityIndex', ['x1', 'x2', 'x3', 'x4']])
        expect(state.baseDescriptionPrompt?.content).toBe('D\n\nx4\n\nx3\n\nx2')
    })

    test('그룹 채팅이면 postEverything 에 이번에 말할 캐릭터를 알리는 글을 넣는다', async () => {
        const char = makeCharacter({ name: 'Bob' })
        const group = makeGroup()
        const { deps, state } = run(char, {}, {}, { room: group })
        await buildUnformated(state, deps)
        expect(state.unformated.postEverything).toEqual([{ role: 'system', content: '[Write the next reply only as Bob]' }])
    })

    test('그룹이 아니면 그 글을 넣지 않는다', async () => {
        const { deps, state } = run(makeCharacter())
        await buildUnformated(state, deps)
        expect(state.unformated.postEverything).toEqual([])
    })
})

describe('buildUnformated: 로어북 위치별 배분 (원본 index.svelte.ts:498-611)', () => {
    test('위치가 비어 있고 끼워 넣기가 없는 것은 lorebook 에, 역할을 그대로 넣는다', async () => {
        const lore = [
            makeLoreActive({ pos: '', prompt: 'L1', role: 'user' }),
            makeLoreActive({ pos: '', prompt: 'L2', role: 'system' }),
            makeLoreActive({ pos: '', prompt: 'IGN', inject: { operation: 'append', location: 'main', param: '', lore: true } }),
        ]
        const { deps, state } = run(makeCharacter(), { lore })
        await buildUnformated(state, deps)
        expect(state.unformated.lorebook).toEqual([
            { role: 'user', content: 'L1' },
            { role: 'system', content: 'L2' },
        ])
        expect(state.lorepmt.actives).toBe(lore)
    })

    test('before_desc 는 설명 맨 앞에(여러 개면 나중 것이 더 앞), after_desc·personality·scenario 는 설명 뒤에 쌓는다', async () => {
        const lore = [
            makeLoreActive({ pos: 'before_desc', prompt: 'B1' }),
            makeLoreActive({ pos: 'after_desc', prompt: 'A1' }),
            makeLoreActive({ pos: 'before_desc', prompt: 'B2' }),
            makeLoreActive({ pos: 'personality', prompt: 'P1' }),
            makeLoreActive({ pos: 'scenario', prompt: 'S1' }),
        ]
        const { deps, state } = run(makeCharacter({ desc: 'DESC' }), { lore })
        await buildUnformated(state, deps)
        expect(contents(state.beforeDescriptionPrompts)).toEqual(['B2', 'B1'])
        expect(contents(state.afterDescriptionPrompts)).toEqual(['A1', 'P1', 'S1'])
        expect(contents(state.unformated.description)).toEqual(['B2', 'B1', 'DESC', 'A1', 'P1', 'S1'])
        // 설명 본문은 baseDescriptionPrompt 그대로이고, 앞뒤 글은 따로 쌓인 같은 객체다
        expect(state.unformated.description[2]).toBe(state.baseDescriptionPrompt)
        expect(state.unformated.description[0]).toBe(state.beforeDescriptionPrompts[0])
    })

    test('깊이 0 의 것은 postEverything 으로 가되 assistant 는 user·system 뒤로 보낸다. 깊이 1 이상은 건드리지 않는다', async () => {
        const lore = [
            makeLoreActive({ pos: 'depth', depth: 0, role: 'assistant', prompt: 'ASSIST' }),
            makeLoreActive({ pos: 'depth', depth: 0, role: 'user', prompt: 'USER0' }),
            makeLoreActive({ pos: 'depth', depth: 2, role: 'system', prompt: 'DEEP' }),
            makeLoreActive({ pos: 'depth', depth: 0, role: 'system', prompt: 'SYS0' }),
        ]
        const { deps, state } = run(makeCharacter(), { lore })
        await buildUnformated(state, deps)
        expect(state.unformated.postEverything).toEqual([
            { role: 'user', content: 'USER0' },
            { role: 'system', content: 'SYS0' },
            { role: 'assistant', content: 'ASSIST' },
        ])
        expect(state.unformated.lorebook).toEqual([])
    })

    test('깊이 0 로어북은 페르소나·감정 안내 뒤, 그리고 앞서 들어간 안내문 뒤에 들어간다', async () => {
        const char = makeCharacter({
            inlayViewScreen: true, viewScreen: 'emotion',
            emotionImages: [['happy', 'a'], ['sad', 'b']],
            newGenData: { emotionInstructions: 'EMO {{slot}}', instructions: 'IMG' },
        } as Partial<character>)
        const db = makeDb({ chainOfThought: true })
        const lore = [makeLoreActive({ pos: 'depth', depth: 0, role: 'system', prompt: 'Z' })]
        const { deps, state } = run(char, { db, lore })
        await buildUnformated(state, deps)
        const c = contents(state.unformated.postEverything)
        expect(c[0]).toContain('<instruction>')
        expect(c.slice(1)).toEqual(['EMO happy, sad', 'Z'])
    })

    test('끼워 넣기(inject) 로어북 중 lore 가 거짓인 것만 injectionLorebooks 에, 그 위치가 집합에 들어간다', async () => {
        const i1 = makeLoreActive({ prompt: 'I1', inject: { operation: 'append', location: 'main', param: '', lore: false } })
        const i2 = makeLoreActive({ prompt: 'I2', inject: { operation: 'replace', location: 'description', param: 'x', lore: false } })
        const i3 = makeLoreActive({ prompt: 'I3', inject: { operation: 'prepend', location: 'jailbreak', param: '', lore: true } })
        const plain = makeLoreActive({ prompt: 'P' })
        const { deps, state } = run(makeCharacter(), { lore: [i1, plain, i2, i3] })
        await buildUnformated(state, deps)
        expect(state.injectionLorebooks).toEqual([i1, i2])
        expect([...state.injectionLorePosSet]).toEqual(['main', 'description'])
    })

    test('{{position::이름}} 은 pt_이름 위치 로어북의 글(여러 개면 줄바꿈으로 이음)으로 바뀌고, 맞는 것이 없으면 사라진다', async () => {
        const lore = [
            makeLoreActive({ pos: '', prompt: 'A {{position::foo}} B {{position::none}} C' }),
            makeLoreActive({ pos: 'pt_foo', prompt: 'X' }),
            makeLoreActive({ pos: 'pt_foo', prompt: 'Y' }),
        ]
        const { deps, state } = run(makeCharacter(), { lore })
        await buildUnformated(state, deps)
        expect(contents(state.unformated.lorebook)).toEqual(['A X\nY B  C'])
    })

    test('{{position::}} 안에 또 {{position::}} 이 있으면 단계적으로 풀고, 5단계를 넘기면 남은 것은 지운다', async () => {
        const lore = [
            makeLoreActive({ pos: '', prompt: '{{position::p1}}' }),
            makeLoreActive({ pos: 'pt_p1', prompt: '1{{position::p2}}' }),
            makeLoreActive({ pos: 'pt_p2', prompt: '2{{position::p3}}' }),
            makeLoreActive({ pos: 'pt_p3', prompt: '3{{position::p4}}' }),
            makeLoreActive({ pos: 'pt_p4', prompt: '4{{position::p5}}' }),
            makeLoreActive({ pos: 'pt_p5', prompt: '5{{position::p6}}' }),
            makeLoreActive({ pos: 'pt_p6', prompt: '6' }),
        ]
        const { deps, state } = run(makeCharacter(), { lore })
        await buildUnformated(state, deps)
        // 풀이 5번: p1→1{p2}, →12{p3}, →123{p4}, →1234{p5}, →12345{p6}. 마지막에 남은 {p6} 은 지운다.
        expect(contents(state.unformated.lorebook)).toEqual(['12345'])
    })

    test('설명 앞뒤 로어북과 깊이 0 로어북에도 {{position::}} 풀이가 쓰인다', async () => {
        const lore = [
            makeLoreActive({ pos: 'after_desc', prompt: 'a{{position::q}}' }),
            makeLoreActive({ pos: 'depth', depth: 0, role: 'user', prompt: 'd{{position::q}}' }),
            makeLoreActive({ pos: 'pt_q', prompt: 'Q' }),
        ]
        const { deps, state } = run(makeCharacter({ desc: 'D' }), { lore })
        await buildUnformated(state, deps)
        expect(contents(state.afterDescriptionPrompts)).toEqual(['aQ'])
        expect(contents(state.unformated.postEverything)).toEqual(['dQ'])
    })

    test('페르소나 프롬프트는 db.personaPrompt 가 있을 때만, getPersonaPrompt 의 글로 만든다', async () => {
        const on = run(makeCharacter(), { db: makeDb({ personaPrompt: 'yes' }) }, { getPersonaPrompt: () => 'PERSONA' })
        await buildUnformated(on.state, on.deps)
        expect(on.state.unformated.personaPrompt).toEqual([{ role: 'system', content: 'PERSONA' }])

        const off = run(makeCharacter(), { db: makeDb({ personaPrompt: '' }) }, { getPersonaPrompt: () => 'PERSONA' })
        await buildUnformated(off.state, off.deps)
        expect(off.state.unformated.personaPrompt).toEqual([])
    })

    test('inlayViewScreen 이 imggen 이면 그림 안내문(instructions)을 postEverything 에 넣는다', async () => {
        const char = makeCharacter({
            inlayViewScreen: true, viewScreen: 'imggen',
            newGenData: { emotionInstructions: 'EMO', instructions: 'IMG' },
        } as Partial<character>)
        const { deps, state } = run(char)
        await buildUnformated(state, deps)
        expect(state.unformated.postEverything).toEqual([{ role: 'system', content: 'IMG' }])
    })

    test('inlayViewScreen 이 꺼져 있으면 viewScreen 이 emotion 이어도 안내문이 없다', async () => {
        const char = makeCharacter({ inlayViewScreen: false, viewScreen: 'emotion' } as Partial<character>)
        const { deps, state } = run(char)
        await buildUnformated(state, deps)
        expect(state.unformated.postEverything).toEqual([])
    })
})
