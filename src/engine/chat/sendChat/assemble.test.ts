// 조립 단계(원본 index.svelte.ts:1219-1546) 단위 테스트.
// 기대값은 원본 코드를 줄 단위로 읽어 손으로 계산했다. 토큰은 가짜 토크나이저(글자 수)로 센다.
import { describe, expect, test } from 'vitest'
import type { OpenAIChat } from '../../../domain/chat'
import type { character } from '../../../domain/character'
import type { PromptItem } from '../../../domain/prompt'
import { assemble } from './assemble'
import type { SendChatDeps } from './deps'
import { prebuiltAssetCommand } from './prebuiltAssetCommand'
import { makeCharacter, makeDb, makeLoreActive, makeTestSendChatDeps } from './sendChat.testkit'
import { createSendChatState, type SendChatState } from './state'

interface SetupOpts {
    char?: character
    dbOver?: Record<string, unknown>
    over?: Partial<SendChatDeps>
    template?: PromptItem[]
    // 틀이 있어도 유틸리티 봇 때문에 usingPromptTemplate 가 거짓인 경우를 만들 때 쓴다
    usingTemplate?: boolean
    max?: number
    arg?: SendChatState['arg']
    unformated?: Partial<SendChatState['unformated']>
    memories?: OpenAIChat[]
    uuids?: string[]
}

function setup(o: SetupOpts = {}) {
    const char = o.char ?? makeCharacter()
    const db = makeDb({ characters: [char], ...(o.dbOver ?? {}) })
    const k = makeTestSendChatDeps({ db, uuids: o.uuids }, o.over)
    const state = createSendChatState(-1, o.arg ?? {}, async () => true)
    state.selectedChar = 0
    state.selectedChat = 0
    state.currentChar = char
    state.nowChatroom = char
    state.currentChat = char.chats[0]
    state.tokenizer = k.deps.createChatTokenizer(0, 'noName')
    state.maxContextTokens = o.max ?? 100000
    Object.assign(state.unformated, o.unformated ?? {})
    if (o.template) {
        state.promptTemplate = o.template
        state.usingPromptTemplate = o.usingTemplate ?? true
    }
    if (o.memories) state.memories = o.memories
    return { ...k, state, db, char }
}

const sys = (content: string, extra: Partial<OpenAIChat> = {}): OpenAIChat => ({ role: 'system', content, ...extra })
const usr = (content: string, extra: Partial<OpenAIChat> = {}): OpenAIChat => ({ role: 'user', content, ...extra })
const ast = (content: string, extra: Partial<OpenAIChat> = {}): OpenAIChat => ({ role: 'assistant', content, ...extra })
const pairs = (list: OpenAIChat[]) => list.map((c) => [c.role, c.content])

describe('assemble: formatingOrder 갈래 (원본 1221-1226, 1463-1468)', () => {
    test('formatingOrder 순서대로 재료를 놓고 끝에 postEverything 을 붙인다. DB 의 순서 목록은 바뀌지 않는다. 글은 trim 된다', async () => {
        const { deps, state, db } = setup({
            dbOver: { aiModel: 'custom', formatingOrder: ['main', 'description', 'chats', 'lastChat', 'globalNote'] },
            unformated: {
                main: [sys('  M  ')], description: [sys('D')], chats: [usr('u1')], lastChat: [usr('last')],
                globalNote: [sys('G')], jailbreak: [sys('JB')], postEverything: [sys('P')],
            },
        })
        expect(await assemble(state, deps)).toEqual({ done: false })
        expect(pairs(state.formated)).toEqual([
            ['system', 'M'], ['system', 'D'], ['user', 'u1'], ['user', 'last'], ['system', 'G'], ['system', 'P'],
        ])
        expect(db.formatingOrder).toEqual(['main', 'description', 'chats', 'lastChat', 'globalNote'])
    })

    test('gpt 모델이면 바로 앞 system 글과 memo·name 이 같을 때 \\n\\n 으로 이어 붙이고, 다르면 따로 둔다', async () => {
        const { deps, state } = setup({
            dbOver: { aiModel: 'gpt-4', formatingOrder: ['main', 'description', 'globalNote', 'chats'] },
            unformated: {
                main: [sys('A')], description: [sys('B')], globalNote: [sys('C', { memo: 'm' })],
                chats: [usr('u'), sys('X'), sys('Y')],
            },
        })
        await assemble(state, deps)
        expect(pairs(state.formated)).toEqual([
            ['system', 'A\n\nB'], ['system', 'C'], ['user', 'u'], ['system', 'X\n\nY'],
        ])
    })

    test('gpt·claude·openrouter·reverse_proxy 가 아닌 모델은 이어 붙이지 않는다. 빈 글은 건너뛰고 멀티모달만 있는 글은 넣는다', async () => {
        const mm = { type: 'image' as const, base64: 'data:x' }
        const { deps, state } = setup({
            dbOver: { aiModel: 'custom', formatingOrder: ['main'] },
            unformated: { main: [sys('A'), sys('B'), sys('   '), sys('', { multimodals: [mm] })] },
        })
        await assemble(state, deps)
        expect(state.formated).toEqual([sys('A'), sys('B'), sys('', { multimodals: [mm] })])
    })

    test('claude·openrouter·reverse_proxy 도 이어 붙인다. 모델 이름이 openrouter 로 시작만 하면(예: openrouter2) 이어 붙이지 않는다', async () => {
        for (const model of ['claude-3', 'openrouter', 'reverse_proxy']) {
            const { deps, state } = setup({ dbOver: { aiModel: model, formatingOrder: ['main'] }, unformated: { main: [sys('A'), sys('B')] } })
            await assemble(state, deps)
            expect(pairs(state.formated)).toEqual([['system', 'A\n\nB']])
        }
        const { deps, state } = setup({ dbOver: { aiModel: 'openrouter2', formatingOrder: ['main'] }, unformated: { main: [sys('A'), sys('B')] } })
        await assemble(state, deps)
        expect(pairs(state.formated)).toEqual([['system', 'A'], ['system', 'B']])
    })

    test('이어 쓰기(continue)이면 claude·gpt·openrouter·reverse_proxy 로 시작하는 모델만 [Continue the last response] 를 postEverything 에 더한다', async () => {
        for (const model of ['gpt-4', 'claude-3', 'openrouter2', 'reverse_proxy']) {
            const { deps, state } = setup({ dbOver: { aiModel: model, formatingOrder: [] }, arg: { continue: true } })
            await assemble(state, deps)
            expect(state.unformated.postEverything).toEqual([sys('[Continue the last response]')])
            expect(pairs(state.formated)).toEqual([['system', '[Continue the last response]']])
        }
        const a = setup({ dbOver: { aiModel: 'novelai', formatingOrder: [] }, arg: { continue: true } })
        await assemble(a.state, a.deps)
        expect(a.state.formated).toEqual([])
        const b = setup({ dbOver: { aiModel: 'gpt-4', formatingOrder: [] } })
        await assemble(b.state, b.deps)
        expect(b.state.formated).toEqual([])
    })

    test('틀이 없으면 formatingOrder 가 있어야 한다(원본도 없으면 오류). 틀이 있으면 formatingOrder 를 쓰지 않는다', async () => {
        const a = setup({ dbOver: { formatingOrder: undefined } })
        await expect(assemble(a.state, a.deps)).rejects.toThrow(TypeError)
        const b = setup({
            dbOver: { formatingOrder: undefined, aiModel: 'custom' },
            template: [{ type: 'lorebook' }], unformated: { lorebook: [sys('L')] },
        })
        await assemble(b.state, b.deps)
        expect(pairs(b.state.formated)).toEqual([['system', 'L']])
    })
})

describe('assemble: 틀 항목 종류별 (원본 1271-1462)', () => {
    const base = { dbOver: { aiModel: 'custom' } }

    test('plain(normal): 역할 bot 은 assistant 로 바뀌고 CBS 가 {chara, role} 로 풀린다', async () => {
        const seen: unknown[] = []
        const { deps, state } = setup({
            ...base,
            template: [
                { type: 'plain', type2: 'normal', text: 'T1', role: 'bot' },
                { type: 'plain', type2: 'normal', text: 'T2', role: 'user' },
                { type: 'plain', type2: 'main', text: 'T3', role: 'system' },
            ],
            over: { parseCbs: (text, arg) => { seen.push([text, arg?.role]); return text } },
        })
        await assemble(state, deps)
        expect(pairs(state.formated)).toEqual([['assistant', 'T1'], ['user', 'T2'], ['system', 'T3']])
        expect(seen).toContainEqual(['T1', 'bot'])
        expect(seen).toContainEqual(['T2', 'user'])
    })

    test('plain(globalNote): replaceGlobalNote 가 {{original}} 로 원래 글을 품고, prebuiltAssetCommand 가 있으면 안내 글이 붙는다', async () => {
        const char = makeCharacter({ replaceGlobalNote: 'R[{{original}}]', prebuiltAssetCommand: true } as Partial<character>)
        const { deps, state } = setup({
            ...base, char,
            template: [{ type: 'plain', type2: 'globalNote', text: 'GN', role: 'system' }],
        })
        await assemble(state, deps)
        expect(state.formated).toEqual([sys(('R[GN]' + prebuiltAssetCommand).trim())])
    })

    test('plain(globalNote): 틀 글에 {{//@customimageinstruction}} 이 있으면 안내 글을 붙이지 않고, replaceGlobalNote 가 없으면 그대로다', async () => {
        const char = makeCharacter({ prebuiltAssetCommand: true } as Partial<character>)
        const { deps, state } = setup({
            ...base, char,
            template: [{ type: 'plain', type2: 'globalNote', text: 'GN{{//@customimageinstruction}}', role: 'system' }],
        })
        await assemble(state, deps)
        expect(pairs(state.formated)).toEqual([['system', 'GN{{//@customimageinstruction}}']])
    })

    test('jailbreak 는 jailbreakToggle 가, cot 는 chainOfThought 가 꺼져 있으면 건너뛴다. 켜져 있으면 들어간다', async () => {
        const template: PromptItem[] = [
            { type: 'jailbreak', type2: 'normal', text: 'JB', role: 'system' },
            { type: 'cot', type2: 'normal', text: 'COT', role: 'system' },
            { type: 'plain', type2: 'normal', text: 'P', role: 'system' },
        ]
        const off = setup({ ...base, template })
        await assemble(off.state, off.deps)
        expect(pairs(off.state.formated)).toEqual([['system', 'P']])
        const on = setup({ dbOver: { aiModel: 'custom', jailbreakToggle: true, chainOfThought: true }, template })
        await assemble(on.state, on.deps)
        expect(pairs(on.state.formated)).toEqual([['system', 'JB'], ['system', 'COT'], ['system', 'P']])
    })

    test('jailbreak·cot 의 위치 이름은 항목 종류(jailbreak, cot), plain 은 type2 다. {{position::}} 이 로어북 글로 바뀐다', async () => {
        const lore = [
            makeLoreActive({ pos: 'pt_jailbreak', prompt: 'LJ' }), makeLoreActive({ pos: 'pt_cot', prompt: 'LC' }),
            makeLoreActive({ pos: 'pt_main', prompt: 'LM' }), makeLoreActive({ pos: 'pt_normal', prompt: 'LN' }),
        ]
        const { deps, state } = setup({
            dbOver: { aiModel: 'custom', jailbreakToggle: true, chainOfThought: true },
            template: [
                { type: 'jailbreak', type2: 'normal', text: '{{position::jailbreak}}', role: 'system' },
                { type: 'cot', type2: 'normal', text: '{{position::cot}}', role: 'system' },
                { type: 'plain', type2: 'main', text: '{{position::main}}', role: 'system' },
                { type: 'plain', type2: 'normal', text: '{{position::normal}}', role: 'system' },
            ],
        })
        state.lorepmt = { actives: lore, matchLog: [] }
        await assemble(state, deps)
        expect(pairs(state.formated)).toEqual([['system', 'LJ'], ['system', 'LC'], ['system', 'LM'], ['system', 'LN']])
    })

    test('persona: 역할을 바꾸고 innerFormat 의 {{slot}} 자리에 글을 넣는다. 원본 재료는 바뀌지 않는다', async () => {
        const { deps, state } = setup({
            ...base,
            template: [
                { type: 'persona', role2: 'user', innerFormat: '<P>{{slot}}</P>' },
                { type: 'persona', role2: 'bot' },
            ],
            unformated: { personaPrompt: [sys('me')] },
        })
        await assemble(state, deps)
        expect(pairs(state.formated)).toEqual([['user', '<P>me</P>'], ['assistant', 'me']])
        expect(state.unformated.personaPrompt).toEqual([sys('me')])
    })

    test('description: 앞·본문·뒤 항목 중 본문에만 역할이 적용되고, innerFormat 은 모든 항목에 적용된다', async () => {
        const { deps, state } = setup({
            ...base,
            template: [
                { type: 'description', role2: 'bot' },
                { type: 'description', innerFormat: '[{{slot}}]', role2: 'user' },
            ],
        })
        state.beforeDescriptionPrompts = [sys('before')]
        state.baseDescriptionPrompt = sys('base')
        state.afterDescriptionPrompts = [sys('after')]
        await assemble(state, deps)
        expect(pairs(state.formated)).toEqual([
            ['system', 'before'], ['assistant', 'base'], ['system', 'after'],
            ['system', '[before]'], ['user', '[base]'], ['system', '[after]'],
        ])
    })

    test('authornote: 글이 비어 있으면 defaultText 를 {{slot}} 자리에 넣는다', async () => {
        const { deps, state } = setup({
            ...base,
            template: [
                { type: 'authornote', innerFormat: '(({{slot}}))', defaultText: 'dflt', role2: 'user' },
                { type: 'authornote', innerFormat: '<{{slot}}>' },
            ],
            unformated: { authorNote: [sys('')] },
        })
        await assemble(state, deps)
        // 두 번째 항목의 글은 비어 있고 defaultText 도 없으므로 '<>' 다
        expect(pairs(state.formated)).toEqual([['user', '((dflt))'], ['system', '<>']])
    })

    test('authornote: innerFormat 이 없으면 글을 그대로 쓴다(빈 글이면 건너뛴다)', async () => {
        const { deps, state } = setup({
            ...base,
            template: [{ type: 'authornote', defaultText: 'dflt' }],
            unformated: { authorNote: [sys('')] },
        })
        await assemble(state, deps)
        expect(state.formated).toEqual([])
    })

    test('lorebook, postEverything: 그대로 놓는다. postEverything 뒤에 postEndInnerFormat 이 붙는다(틀 사용 중일 때만)', async () => {
        const items: PromptItem[] = [{ type: 'lorebook' }, { type: 'postEverything' }]
        const unformated = { lorebook: [sys('L')], postEverything: [sys('P')] }
        const a = setup({ dbOver: { aiModel: 'custom', promptSettings: { postEndInnerFormat: 'END', sendChatAsSystem: false } }, template: items, unformated })
        await assemble(a.state, a.deps)
        expect(pairs(a.state.formated)).toEqual([['system', 'L'], ['system', 'P'], ['system', 'END']])
        const b = setup({ dbOver: { aiModel: 'custom', promptSettings: { postEndInnerFormat: 'END', sendChatAsSystem: false } }, template: items, usingTemplate: false, unformated })
        await assemble(b.state, b.deps)
        expect(pairs(b.state.formated)).toEqual([['system', 'L'], ['system', 'P']])
    })

    test('chatML: parseChatML 이 돌려준 글을 놓는다', async () => {
        const { deps, state } = setup({
            ...base,
            template: [{ type: 'chatML', text: 'raw' }],
            over: { parseChatML: (text) => (text === 'raw' ? [usr('a'), ast('b')] : null) },
        })
        await assemble(state, deps)
        expect(pairs(state.formated)).toEqual([['user', 'a'], ['assistant', 'b']])
    })

    test('chatML: parseChatML 이 null 이면 원본처럼 오류가 난다', async () => {
        const { deps, state } = setup({ ...base, template: [{ type: 'chatML', text: 'raw' }] })
        await expect(assemble(state, deps)).rejects.toThrow(TypeError)
    })

    describe('chat 범위', () => {
        const chats = ['c0', 'c1', 'c2', 'c3', 'c4'].map((c) => usr(c))
        const run = async (rangeStart: number, rangeEnd: number | 'end') => {
            const { deps, state } = setup({
                ...base, template: [{ type: 'chat', rangeStart, rangeEnd }],
                unformated: { chats: chats.map((c) => ({ ...c })) },
            })
            await assemble(state, deps)
            return state.formated.map((c) => c.content)
        }
        test('앞에서 세는 범위', async () => {
            expect(await run(1, 3)).toEqual(['c1', 'c2'])
            expect(await run(2, 'end')).toEqual(['c2', 'c3', 'c4'])
            expect(await run(0, 100)).toEqual(['c0', 'c1', 'c2', 'c3', 'c4'])
        })
        test('음수는 뒤에서 센다. 범위를 벗어난 음수는 0 이 된다', async () => {
            expect(await run(-2, 'end')).toEqual(['c3', 'c4'])
            expect(await run(0, -1)).toEqual(['c0', 'c1', 'c2', 'c3'])
            expect(await run(-100, 2)).toEqual(['c0', 'c1'])
            expect(await run(0, -100)).toEqual([])
        })
        test('-1000 은 전부', async () => {
            expect(await run(-1000, 1)).toEqual(['c0', 'c1', 'c2', 'c3', 'c4'])
        })
        test('시작이 끝보다 크거나 같으면 아무것도 넣지 않는다', async () => {
            expect(await run(3, 3)).toEqual([])
            expect(await run(4, 2)).toEqual([])
        })
    })

    test('chat: 틀 사용 중이고 sendChatAsSystem 이면 system 으로 바꾸고 역할 이름을 붙인다. chatAsOriginalOnSystem 이면 그대로 둔다', async () => {
        const unformated = () => ({ chats: [usr('u'), ast('a', { name: 'example_assistant' }), usr('n', { attr: ['nameAdded'] })] })
        const a = setup({
            dbOver: { aiModel: 'custom', promptSettings: { sendChatAsSystem: true, postEndInnerFormat: '' } },
            template: [{ type: 'chat', rangeStart: 0, rangeEnd: 'end' }], unformated: unformated(),
        })
        await assemble(a.state, a.deps)
        expect(pairs(a.state.formated)).toEqual([['system', 'user: u'], ['system', 'example_assistant: a'], ['system', 'n']])
        const b = setup({
            dbOver: { aiModel: 'custom', promptSettings: { sendChatAsSystem: true, postEndInnerFormat: '' } },
            template: [{ type: 'chat', rangeStart: 0, rangeEnd: 'end', chatAsOriginalOnSystem: true }], unformated: unformated(),
        })
        await assemble(b.state, b.deps)
        expect(pairs(b.state.formated)).toEqual([['user', 'u'], ['assistant', 'a'], ['user', 'n']])
        const c = setup({
            dbOver: { aiModel: 'custom', promptSettings: { sendChatAsSystem: true, postEndInnerFormat: '' } },
            template: [{ type: 'chat', rangeStart: 0, rangeEnd: 'end' }], usingTemplate: false, unformated: unformated(),
        })
        await assemble(c.state, c.deps)
        expect(pairs(c.state.formated)).toEqual([['user', 'u'], ['assistant', 'a'], ['user', 'n']])
    })

    test('memory: 기억 글에 역할과 innerFormat 을 적용한다. 원본 memories 는 바뀌지 않는다', async () => {
        const { deps, state } = setup({
            ...base,
            template: [{ type: 'memory', role2: 'user', innerFormat: 'Mem:{{slot}}' }, { type: 'memory' }],
            memories: [sys('m1'), sys('m2')],
        })
        await assemble(state, deps)
        expect(pairs(state.formated)).toEqual([['user', 'Mem:m1'], ['user', 'Mem:m2'], ['system', 'm1'], ['system', 'm2']])
        expect(state.memories).toEqual([sys('m1'), sys('m2')])
    })

    test('memory 의 innerFormat 은 positionParser 를 거치지 않는다(원본 1434). persona 는 거친다(원본 1281)', async () => {
        const { deps, state } = setup({
            ...base,
            template: [
                { type: 'memory', innerFormat: 'a{{position::x}}b{{slot}}' },
                { type: 'persona', innerFormat: 'a{{position::x}}b{{slot}}' },
            ],
            memories: [sys('m')], unformated: { personaPrompt: [sys('p')] },
        })
        state.lorepmt = { actives: [makeLoreActive({ pos: 'pt_x', prompt: 'LORE' })], matchLog: [] }
        await assemble(state, deps)
        expect(pairs(state.formated)).toEqual([['system', 'a{{position::x}}bm'], ['system', 'aLOREbp']])
    })

    test('로어북 inject 위치(append/prepend/replace)가 persona 항목에 반영된다', async () => {
        const { deps, state } = setup({
            ...base, template: [{ type: 'persona', innerFormat: 'F{{slot}}' }], unformated: { personaPrompt: [sys('p')] },
        })
        state.injectionLorePosSet = new Set(['persona'])
        state.injectionLorebooks = [
            makeLoreActive({ prompt: 'AP', inject: { operation: 'append', location: 'persona', param: '', lore: false } }),
            makeLoreActive({ prompt: 'PR', inject: { operation: 'prepend', location: 'persona', param: '', lore: false } }),
            makeLoreActive({ prompt: 'RP', inject: { operation: 'replace', location: 'persona', param: 'F', lore: false } }),
        ]
        await assemble(state, deps)
        // F{{slot}} → append: 'F{{slot}} AP' → prepend: 'PR F{{slot}} AP' → replace F → 'PR RP{{slot}} AP' → slot → 'PR RPp AP'
        expect(pairs(state.formated)).toEqual([['system', 'PR RPp AP']])
    })

    describe('cache 항목과 자동 캐시 지점', () => {
        const hist = () => [usr('u1'), ast('a1'), usr('u2'), ast('a2')]
        const cached = (list: OpenAIChat[]) => list.map((c) => !!c.cachePoint)

        test('cache: 뒤에서부터 역할이 맞는 depth 개에 표시한다', async () => {
            const { deps, state } = setup({
                ...base,
                template: [{ type: 'chat', rangeStart: 0, rangeEnd: 'end' }, { type: 'cache', name: 'c', depth: 1, role: 'user' }],
                unformated: { chats: hist() },
            })
            await assemble(state, deps)
            expect(cached(state.formated)).toEqual([false, false, true, false])
        })

        test('cache: role 이 all 이면 모든 글이 센다. depth 가 글 수보다 크면 전부, 0 이면 아무것도 없다', async () => {
            const a = setup({
                ...base,
                template: [{ type: 'chat', rangeStart: 0, rangeEnd: 'end' }, { type: 'cache', name: 'c', depth: 3, role: 'all' }],
                unformated: { chats: hist() },
            })
            await assemble(a.state, a.deps)
            expect(cached(a.state.formated)).toEqual([false, true, true, true])
            const b = setup({
                ...base,
                template: [{ type: 'chat', rangeStart: 0, rangeEnd: 'end' }, { type: 'cache', name: 'c', depth: 10, role: 'assistant' }],
                unformated: { chats: hist() },
            })
            await assemble(b.state, b.deps)
            expect(cached(b.state.formated)).toEqual([false, true, false, true])
            const c = setup({
                ...base,
                template: [{ type: 'chat', rangeStart: 0, rangeEnd: 'end' }, { type: 'cache', name: 'c', depth: 0, role: 'all' }],
                unformated: { chats: hist() },
            })
            await assemble(c.state, c.deps)
            expect(cached(c.state.formated)).toEqual([false, false, false, false])
        })

        test('cache 항목이 맨 앞에 있어 글이 없으면 아무 일도 없다', async () => {
            const { deps, state } = setup({ ...base, template: [{ type: 'cache', name: 'c', depth: 2, role: 'all' }] })
            await assemble(state, deps)
            expect(state.formated).toEqual([])
        })

        test('automaticCachePoint: chat 항목 뒤에 user 글 3개에 표시한다. 4번째 user 글은 표시하지 않는다', async () => {
            const chats = [usr('u1'), ast('a1'), usr('u2'), usr('u3'), ast('a2'), usr('u4')]
            const { deps, state } = setup({
                dbOver: { aiModel: 'custom', automaticCachePoint: true },
                template: [{ type: 'chat', rangeStart: 0, rangeEnd: 'end' }], unformated: { chats },
            })
            await assemble(state, deps)
            expect(cached(state.formated)).toEqual([false, false, true, true, false, true])
        })

        test('automaticCachePoint 는 틀에 cache 항목이 있어 hasCachePoint 이면 하지 않고, 꺼져 있어도 하지 않는다', async () => {
            const a = setup({
                dbOver: { aiModel: 'custom', automaticCachePoint: true },
                template: [{ type: 'chat', rangeStart: 0, rangeEnd: 'end' }], unformated: { chats: hist() },
            })
            a.state.hasCachePoint = true
            await assemble(a.state, a.deps)
            expect(cached(a.state.formated)).toEqual([false, false, false, false])
            const b = setup({
                dbOver: { aiModel: 'custom', automaticCachePoint: false },
                template: [{ type: 'chat', rangeStart: 0, rangeEnd: 'end' }], unformated: { chats: hist() },
            })
            await assemble(b.state, b.deps)
            expect(cached(b.state.formated)).toEqual([false, false, false, false])
        })

        test('automaticCachePoint: 범위가 비어 chat 항목이 아무것도 놓지 않으면 표시도 하지 않는다(원본은 break 로 건너뛴다)', async () => {
            const { deps, state } = setup({
                dbOver: { aiModel: 'custom', automaticCachePoint: true },
                template: [{ type: 'lorebook' }, { type: 'chat', rangeStart: 3, rangeEnd: 1 }], unformated: { lorebook: [usr('lore-user')] },
            })
            await assemble(state, deps)
            expect(cached(state.formated)).toEqual([false])
        })
    })

    test('여러 항목을 틀 순서대로 놓는다(조합)', async () => {
        const { deps, state } = setup({
            dbOver: { aiModel: 'custom', jailbreakToggle: true, promptSettings: { postEndInnerFormat: 'END', sendChatAsSystem: false } },
            template: [
                { type: 'plain', type2: 'main', text: 'MAIN', role: 'system' },
                { type: 'persona' },
                { type: 'description' },
                { type: 'lorebook' },
                { type: 'chat', rangeStart: 0, rangeEnd: 'end' },
                { type: 'jailbreak', type2: 'normal', text: 'JB', role: 'system' },
                { type: 'postEverything' },
            ],
            unformated: { personaPrompt: [sys('PER')], lorebook: [sys('LORE')], chats: [usr('hi')], postEverything: [sys('POST')] },
        })
        state.baseDescriptionPrompt = sys('DESC')
        await assemble(state, deps)
        expect(pairs(state.formated)).toEqual([
            ['system', 'MAIN'], ['system', 'PER'], ['system', 'DESC'], ['system', 'LORE'], ['user', 'hi'],
            ['system', 'JB'], ['system', 'POST'], ['system', 'END'],
        ])
    })
})

describe('assemble: 프롬프트 정보 저장 (원본 1260, 1283, 1476-1481, 1495-1498)', () => {
    const on = { aiModel: 'custom', promptInfoInsideChat: true, promptTextInfoInsideChat: true }

    test('두 설정이 모두 켜져 있으면 틀 항목의 형식이 promptInfo.promptText 에 저장된다. globalNote 와 chat 은 저장하지 않는다', async () => {
        const { deps, state } = setup({
            dbOver: on,
            template: [
                { type: 'plain', type2: 'main', text: ' M ', role: 'system' },
                { type: 'plain', type2: 'globalNote', text: 'GN', role: 'system' },
                { type: 'persona', innerFormat: ' <{{slot}}> ', role2: 'user' },
                { type: 'memory', innerFormat: 'mem{{slot}}' },
                { type: 'chat', rangeStart: 0, rangeEnd: 'end' },
            ],
            unformated: { personaPrompt: [sys('p')], chats: [usr('c')] },
            memories: [sys('m')],
        })
        await assemble(state, deps)
        // 원본: persona 는 innerFormat 자체(slot 을 풀기 전)를 저장하고 마지막에 trim 한다
        expect(state.promptInfo.promptText).toEqual([sys('M'), usr('<{{slot}}>'), sys('mem{{slot}}')])
        expect(state.promptBodyformatedForChatStore).toBe(state.promptInfo.promptText)
    })

    test('한 설정만 켜져 있으면 저장하지 않는다. 형식이 빈 글이면 건너뛴다', async () => {
        const template: PromptItem[] = [{ type: 'plain', type2: 'main', text: 'M', role: 'system' }]
        const a = setup({ dbOver: { aiModel: 'custom', promptInfoInsideChat: true, promptTextInfoInsideChat: false }, template })
        await assemble(a.state, a.deps)
        expect(a.state.promptInfo.promptText).toBeUndefined()
        expect(a.state.promptBodyformatedForChatStore).toEqual([])
        const b = setup({ dbOver: on, template: [{ type: 'plain', type2: 'main', text: '  ', role: 'system' }] })
        await assemble(b.state, b.deps)
        expect(b.state.promptInfo.promptText).toEqual([])
    })

    test('formated 와 promptText 모두 editRequest 로 Lua 를 거친다(formated 가 먼저)', async () => {
        const calls: [string, unknown][] = []
        const { deps, state } = setup({
            dbOver: { ...on, formatingOrder: ['main'] },
            unformated: { main: [sys('A')] },
            over: {
                runLuaEditTrigger: (async (_c: unknown, mode: string, content: OpenAIChat[]) => {
                    calls.push([mode, content.map((x) => x.content)])
                    return content.map((x) => ({ ...x, content: x.content + '!' }))
                }) as never,
            },
        })
        await assemble(state, deps)
        expect(calls).toEqual([['editRequest', ['A']], ['editRequest', []]])
        expect(pairs(state.formated)).toEqual([['system', 'A!']])
    })

    test('Lua 가 돌려준 글이 토큰 확인에 쓰인다', async () => {
        const { deps, state } = setup({
            dbOver: { aiModel: 'custom', formatingOrder: ['main'] },
            unformated: { main: [sys('A')] },
            over: { runLuaEditTrigger: (async () => [sys('LUA-LONG')]) as never },
        })
        await assemble(state, deps)
        expect(state.inputTokens).toBe(8)
    })
})

describe('assemble: 캐릭터 깊이 프롬프트 (원본 1484-1491)', () => {
    const three = () => ({ main: [sys('a')], chats: [usr('b')], lastChat: [usr('c')] })
    const run = async (depth_prompt: unknown) => {
        const char = makeCharacter({ depth_prompt } as Partial<character>)
        const k = setup({ char, dbOver: { aiModel: 'custom', formatingOrder: ['main', 'chats', 'lastChat'] }, unformated: three() })
        await assemble(k.state, k.deps)
        return k.state.formated.map((c) => c.content)
    }

    test('끝에서 depth 번째 앞에 system 글을 끼운다(CBS 를 거친다)', async () => {
        expect(await run({ depth: 1, prompt: 'DP' })).toEqual(['a', 'b', 'DP', 'c'])
        expect(await run({ depth: 0, prompt: 'DP' })).toEqual(['a', 'b', 'c', 'DP'])
        expect(await run({ depth: 3, prompt: 'DP' })).toEqual(['DP', 'a', 'b', 'c'])
    })

    test('depth 가 글 수보다 크면 splice 의 음수 위치 규칙을 따른다(원본과 같다)', async () => {
        // 3 - 5 = -2 → splice(-2, 0, x) 는 뒤에서 두 번째 자리
        expect(await run({ depth: 5, prompt: 'DP' })).toEqual(['a', 'DP', 'b', 'c'])
    })

    test('prompt 가 비어 있거나 depth_prompt 가 없으면 끼우지 않는다', async () => {
        expect(await run({ depth: 1, prompt: '' })).toEqual(['a', 'b', 'c'])
        expect(await run(undefined)).toEqual(['a', 'b', 'c'])
    })
})

describe('assemble: 토큰 재확인 (원본 1500-1523)', () => {
    const run = async (lists: OpenAIChat[], max: number, extra: Partial<SetupOpts> = {}) => {
        const k = setup({ dbOver: { aiModel: 'custom', formatingOrder: ['chats'] }, unformated: { chats: lists as never }, max, ...extra })
        const out = await assemble(k.state, k.deps)
        return { ...k, out }
    }

    test('한도와 같으면 아무것도 지우지 않는다(초과일 때만 지운다)', async () => {
        const { state, out } = await run([usr('aaaaa', { removable: true }), usr('bbbbb', { removable: true })] as never, 10)
        expect(out).toEqual({ done: false })
        expect(pairs(state.formated)).toEqual([['user', 'aaaaa'], ['user', 'bbbbb']])
        expect(state.inputTokens).toBe(10)
    })

    test('한도를 1 넘으면 앞에서부터 지울 수 있는 글을 비우고, 맞으면 멈춘다', async () => {
        const { state, out } = await run([usr('aaaa', { removable: true }), usr('bbbb', { removable: true }), usr('cccc')] as never, 10)
        // 12 > 10 → 첫 글을 비워 8 → 멈춘다
        expect(out).toEqual({ done: false })
        expect(pairs(state.formated)).toEqual([['user', 'bbbb'], ['user', 'cccc']])
        expect(state.inputTokens).toBe(8)
    })

    test('지울 수 없는 글은 건너뛰고 뒤의 지울 수 있는 글을 비운다', async () => {
        const { state } = await run([usr('aaaa'), usr('bbbb', { removable: true }), usr('cccc')] as never, 10)
        expect(pairs(state.formated)).toEqual([['user', 'aaaa'], ['user', 'cccc']])
        expect(state.inputTokens).toBe(8)
    })

    test('멀티모달이 있는 글은 비워도 남는다', async () => {
        const mm = { type: 'image' as const, base64: 'x' }
        const { state } = await run([usr('aaaa', { removable: true, multimodals: [mm] }), usr('bbbbbbb')] as never, 8)
        // 11 > 8 → 첫 글 content 가 '' 가 되어 7. 멀티모달이 있어 남는다
        expect(state.formated).toEqual([usr('', { removable: true, multimodals: [mm] }), usr('bbbbbbb')])
        expect(state.inputTokens).toBe(7)
    })

    test('끝까지 지워도 한도를 못 맞추면 오류를 알리고 false 로 끝난다. doingChat 은 건드리지 않는다', async () => {
        const again = await run([usr('aaaaaa'), usr('bbbbbbb', { removable: true })] as never, 5, {})
        // 6 + 7 = 13 → 둘째를 비워 6 → 그래도 5 초과 → 끝까지 가서 오류
        expect(again.out).toEqual({ done: true, result: false })
        expect(again.calls.log).toEqual([
            ['alertError', again.deps.language.errors.toomuchtoken + '\n\nAt token rechecking. Required Tokens: 6'],
        ])
        expect(again.stores.doingChat.get()).toBe(false)
        expect(again.state.generationInfo).toBeUndefined()
    })

    test('모두 지울 수 없으면 요구 토큰은 줄지 않은 채로 오류가 난다', async () => {
        const k = await run([usr('aaaaaa'), usr('bbbbbbb')] as never, 5)
        expect(k.out).toEqual({ done: true, result: false })
        expect(k.calls.log[0][1]).toContain('Required Tokens: 13')
    })

    test('글이 하나도 없으면 토큰은 0 이고 한도 확인은 통과한다', async () => {
        const k = await run([], 0)
        expect(k.out).toEqual({ done: false })
        expect(k.state.inputTokens).toBe(0)
    })
})

describe('assemble: 응답 토큰과 생성 정보 (원본 1525-1545)', () => {
    const run = async (input: string, max: number, maxResponse = 300) => {
        const k = setup({
            dbOver: { aiModel: 'gpt-4', maxResponse, formatingOrder: ['main'] }, unformated: { main: [sys(input)] }, max, uuids: ['gen-1'],
        })
        k.state.stageTimings.stage1Duration = 11
        k.state.stageTimings.stage2Duration = 22
        const out = await assemble(k.state, k.deps)
        return { ...k, out }
    }

    test('입력과 응답을 더해 한도를 넘지 않으면 maxResponse 그대로다(같아도 그대로)', async () => {
        const k = await run('x'.repeat(100), 400)
        expect(k.state.inputTokens).toBe(100)
        expect(k.state.outputTokens).toBe(300)
        const e = await run('x'.repeat(100), 399)
        expect(e.state.outputTokens).toBe(299)
    })

    test('넘으면 한도에서 입력을 뺀 값이 응답 토큰이다', async () => {
        const k = await run('x'.repeat(800), 1000)
        expect(k.state.outputTokens).toBe(200)
    })

    test('generationInfo 에 모델 문자열, 새 id, 토큰, 한도, 앞 두 단계의 시간이 들어간다', async () => {
        const k = await run('x'.repeat(100), 1000)
        expect(k.state.generationId).toBe('gen-1')
        expect(k.state.generationInfo).toEqual({
            model: 'model:gpt-4', generationId: 'gen-1', inputTokens: 100, outputTokens: 300, maxContext: 1000,
            stageTiming: { stage1: 11, stage2: 22, stage3: 0, stage4: 0 },
        })
        expect(k.out).toEqual({ done: false })
    })
})
