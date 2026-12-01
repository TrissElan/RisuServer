import { describe, expect, it } from 'vitest'
import type { character } from '../../domain/character'
import type { OpenAIChat } from '../../domain/chat'
import { makeChat, runEffects } from './trigger.testkit'
import type { ModelModeExtended, requestDataArgument, requestDataResponse, StreamResponseChunk } from '../contracts/llmRequest'

// 기대값은 원본 reference/src/ts/process/triggers.ts:1038-1056, 1830-1944, 1966-1978, 2119-2159, 2309-2343, 2361-2472, 2622-2639 를 읽고 손으로 구했다.
type Result = Awaited<ReturnType<typeof runEffects>>
const state = (r: Result, key: string) => r.result!.chat.scriptstate?.['$' + key]
const VAL = (value: string) => ({ valueType: 'value' as const, value })
const IDX = (index: string) => ({ indexType: 'value' as const, index })
const messages = (...items: ['user' | 'char', string][]) => makeChat({ message: items.map(([role, data]) => ({ role, data })) })
const display = (extra: Record<string, unknown> = {}) => ({ displayMode: true, tempVars: {} as Record<string, string>, ...extra })

describe('채팅 고치기', () => {
    it('v2CutChat: start, end 로 자른다, NaN 이면 각각 0 과 끝', async () => {
        const chat = () => messages(['user', 'a'], ['char', 'b'], ['user', 'c'], ['char', 'd'])
        const cut = (start: string, end: string) => runEffects([{ type: 'v2CutChat', start, startType: 'value', end, endType: 'value', indent: 0 }], { chat: chat() })
        expect((await cut('1', '3')).result!.chat.message.map((m) => m.data)).toEqual(['b', 'c'])
        expect((await cut('abc', '2')).result!.chat.message.map((m) => m.data)).toEqual(['a', 'b'])
        expect((await cut('2', 'abc')).result!.chat.message.map((m) => m.data)).toEqual(['c', 'd'])
    })
    it('v2ModifyChat: 있는 index 만 data 를 바꾼다', async () => {
        const r = await runEffects([
            { type: 'v2ModifyChat', ...IDX('1'), ...VAL('NEW'), indent: 0 },
            { type: 'v2ModifyChat', ...IDX('9'), ...VAL('LOST'), indent: 0 },
        ], { chat: messages(['user', 'a'], ['char', 'b']) })
        expect(r.result!.chat.message.map((m) => m.data)).toEqual(['a', 'NEW'])
    })
    it('v2SystemPrompt: 위치에 값과 줄바꿈 둘을 덧붙인다', async () => {
        const r = await runEffects([
            { type: 'v2SystemPrompt', location: 'historyend', ...VAL('V'), indent: 0 },
            { type: 'v2SystemPrompt', location: 'historyend', ...VAL('W'), indent: 0 },
        ])
        expect(r.result!.additonalSysPrompt).toEqual({ start: '', historyend: 'V\n\nW\n\n', promptend: '' })
    })
    it('v2Impersonate: user, char 만 넣는다', async () => {
        const r = await runEffects([
            { type: 'v2Impersonate', role: 'user', ...VAL('u'), indent: 0 },
            { type: 'v2Impersonate', role: 'char', ...VAL('c'), indent: 0 },
            { type: 'v2Impersonate', role: 'other' as 'user', ...VAL('x'), indent: 0 },
        ])
        expect(r.result!.chat.message).toEqual([{ role: 'user', data: 'u' }, { role: 'char', data: 'c' }])
    })
    it('v2Command: 값을 processMultiCommand 로 보낸다', async () => {
        const r = await runEffects([{ type: 'v2Command', ...VAL('echo hello'), indent: 0 }])
        expect(r.calls.messages).toEqual([{ kind: 'normal', msg: 'hello' }])
    })
    it('v2SendAIprompt: lowLevelAccess 일 때만', async () => {
        expect((await runEffects([{ type: 'v2SendAIprompt', indent: 0 }])).result!.sendAIprompt).toBe(false)
        expect((await runEffects([{ type: 'v2SendAIprompt', indent: 0 }], { lowLevelAccess: true })).result!.sendAIprompt).toBe(true)
    })
})

describe('채팅 읽기', () => {
    const chat = () => messages(['user', 'u1'], ['char', 'c1'], ['user', 'u2'])
    it('v2GetLastMessage, v2GetMessageAtIndex, v2GetMessageCount', async () => {
        const r = await runEffects([
            { type: 'v2GetLastMessage', outputVar: 'last', indent: 0 },
            { type: 'v2GetMessageAtIndex', ...IDX('1'), outputVar: 'at1', indent: 0 },
            { type: 'v2GetMessageAtIndex', ...IDX('9'), outputVar: 'at9', indent: 0 },
            { type: 'v2GetMessageCount', outputVar: 'n', indent: 0 },
        ], { chat: chat() })
        expect(state(r, 'last')).toBe('u2')
        expect(state(r, 'at1')).toBe('c1')
        expect(state(r, 'at9')).toBe('null')
        expect(state(r, 'n')).toBe('3')
    })
    it('빈 채팅이면 마지막 글은 null', async () => {
        const r = await runEffects([{ type: 'v2GetLastMessage', outputVar: 'last', indent: 0 }])
        expect(state(r, 'last')).toBe('null')
    })
    it('v2GetLastUserMessage, v2GetLastCharMessage: 뒤에서 찾은 role 의 data', async () => {
        const r = await runEffects([
            { type: 'v2GetLastUserMessage', outputVar: 'u', indent: 0 },
            { type: 'v2GetLastCharMessage', outputVar: 'c', indent: 0 },
        ], { chat: chat() })
        expect(state(r, 'u')).toBe('u2')
        expect(state(r, 'c')).toBe('c1')
        const empty = await runEffects([{ type: 'v2GetLastCharMessage', outputVar: 'c', indent: 0 }])
        expect(state(empty, 'c')).toBe('null')
    })
    it('v2GetFirstMessage: fmIndex -1 은 firstMessage, 아니면 alternateGreetings[fmIndex], undefined 면 undefined 가 넘어가 아무것도 안 쓴다', async () => {
        const get = (fmIndex?: number) => runEffects([{ type: 'v2GetFirstMessage', outputVar: 'o', indent: 0 }], {
            chat: makeChat({ fmIndex }),
            charOverrides: { firstMessage: 'FM', alternateGreetings: ['g0', 'g1'] },
        })
        expect(state(await get(-1), 'o')).toBe('FM')
        expect(state(await get(1), 'o')).toBe('g1')
        expect(state(await get(undefined), 'o')).toBeUndefined()
    })
    it('v2QuickSearchChat: strict, loose, regex, depth 가 NaN 이면 0', async () => {
        const search = (value: string, condition: 'strict' | 'loose' | 'regex', depth: string) => runEffects([
            { type: 'v2QuickSearchChat', ...VAL(value), condition, depth, depthType: 'value', outputVar: 'o', indent: 0 },
        ], { chat: messages(['user', 'hello world'], ['char', 'foo bar']) })
        expect(state(await search('foo', 'strict', '1'), 'o')).toBe('1')
        expect(state(await search('fo', 'strict', '1'), 'o')).toBe('0')
        expect(state(await search('world', 'strict', '1'), 'o')).toBe('0')
        expect(state(await search('world', 'strict', '2'), 'o')).toBe('1')
        expect(state(await search('FOO', 'loose', '1'), 'o')).toBe('1')
        expect(state(await search('o+ b', 'regex', '1'), 'o')).toBe('1')
        expect(state(await search('zzz', 'regex', '2'), 'o')).toBe('0')
        expect(state(await search('foo', 'strict', 'abc'), 'o')).toBe('0')
    })
    it('v2Tokenize: ctx.tokenize 의 값', async () => {
        const r = await runEffects([{ type: 'v2Tokenize', ...VAL('abc'), outputVar: 'o', indent: 0 }], { ctx: { tokenize: async (t) => t.length * 2 } })
        expect(state(r, 'o')).toBe('6')
    })
})

describe('캐릭터·페르소나·노트', () => {
    it('v2GetCharacterDesc', async () => {
        const r = await runEffects([{ type: 'v2GetCharacterDesc', outputVar: 'o', indent: 0 }], { charOverrides: { desc: 'DESC' } })
        expect(state(r, 'o')).toBe('DESC')
    })
    it('v2SetCharacterDesc: 복사본 char 와 DB 캐릭터에 쓰고, DB 에는 복사본을 넣는다(같은 객체가 아니다)', async () => {
        let seen: unknown
        const r = await runEffects([{ type: 'v2SetCharacterDesc', ...VAL('NEW'), indent: 0 }], {
            charOverrides: { desc: 'OLD' },
            ctx: { parseCbs: (t, o) => { seen = o?.chara; return t } },
        })
        const dbChar = r.ctx.db.characters[0] as character
        expect(dbChar.desc).toBe('NEW')
        expect((seen as character).desc).toBe('NEW')
        expect(dbChar).not.toBe(seen)
        expect(dbChar).not.toBe(r.char)
        ;(seen as character).desc = 'CHANGED'
        expect(dbChar.desc).toBe('NEW')
    })
    it('v2SetCharacterDesc: displayMode 에서는 복사하지 않는다(같은 객체)', async () => {
        const r = await runEffects([{ type: 'v2SetCharacterDesc', ...VAL('NEW'), indent: 0 }], { arg: display() })
        expect(r.ctx.db.characters[0]).toBe(r.char)
        expect(r.char.desc).toBe('NEW')
    })
    it('v2GetPersonaDesc: db.personaPrompt 가 비면 선택된 페르소나의 것', async () => {
        const get = (personaPrompt: string) => runEffects([{ type: 'v2GetPersonaDesc', outputVar: 'o', indent: 0 }], {
            db: { personas: [{ personaPrompt: 'saved' } as never], selectedPersona: 0, personaPrompt },
        })
        expect(state(await get(''), 'o')).toBe('saved')
        expect(state(await get('cur'), 'o')).toBe('cur')
    })
    it('v2GetPersonaDesc: 선택된 페르소나가 없으면 빈 글자', async () => {
        const r = await runEffects([{ type: 'v2GetPersonaDesc', outputVar: 'o', indent: 0 }], { db: { personas: [], selectedPersona: 0, personaPrompt: '' } })
        expect(state(r, 'o')).toBe('')
    })
    it('v2SetPersonaDesc: 선택된 페르소나가 있을 때만 쓴다', async () => {
        const db = { personas: [{ personaPrompt: 'saved' } as never], selectedPersona: 0, personaPrompt: '' }
        const r = await runEffects([{ type: 'v2SetPersonaDesc', ...VAL('NEW'), indent: 0 }], { db })
        expect(r.ctx.db.personas[0].personaPrompt).toBe('NEW')
        expect(r.ctx.db.personaPrompt).toBe('NEW')
        const none = await runEffects([{ type: 'v2SetPersonaDesc', ...VAL('NEW'), indent: 0 }], { db: { personas: [], selectedPersona: 0, personaPrompt: 'keep' } })
        expect(none.ctx.db.personaPrompt).toBe('keep')
    })
    it('v2GetReplaceGlobalNote, v2SetReplaceGlobalNote', async () => {
        const get = await runEffects([{ type: 'v2GetReplaceGlobalNote', outputVar: 'o', indent: 0 }], { charOverrides: { replaceGlobalNote: 'RGN' } })
        expect(state(get, 'o')).toBe('RGN')
        const unset = await runEffects([{ type: 'v2GetReplaceGlobalNote', outputVar: 'o', indent: 0 }])
        expect(state(unset, 'o')).toBe('')
        const set = await runEffects([{ type: 'v2SetReplaceGlobalNote', ...VAL('NEW'), indent: 0 }])
        expect((set.ctx.db.characters[0] as character).replaceGlobalNote).toBe('NEW')
        expect(set.ctx.db.characters[0]).not.toBe(set.char)
    })
    it('v2GetAuthorNote', async () => {
        const r = await runEffects([{ type: 'v2GetAuthorNote', outputVar: 'o', indent: 0 }], { chat: makeChat({ note: 'NOTE' }) })
        expect(state(r, 'o')).toBe('NOTE')
    })
    it('v2SetAuthorNote: 일반 모드에서는 chat 과 DB 채팅에 쓰고 DB 캐릭터를 바꿔 끼우지 않는다', async () => {
        const r = await runEffects([{ type: 'v2SetAuthorNote', ...VAL('N'), indent: 0 }], { charOverrides: { chats: [makeChat({ note: 'db' })] } })
        expect(r.result!.chat.note).toBe('N')
        expect((r.ctx.db.characters[0] as character).chats[0].note).toBe('N')
        expect(r.ctx.db.characters[0]).toBe(r.char)
    })
    it('v2SetAuthorNote: displayMode 에서는 chat 에만 쓴다', async () => {
        const dbChat = makeChat({ note: 'db' })
        const r = await runEffects([{ type: 'v2SetAuthorNote', ...VAL('N'), indent: 0 }], {
            chat: makeChat({ note: '' }),
            charOverrides: { chats: [dbChat] },
            arg: display(),
        })
        expect(r.result!.chat.note).toBe('N')
        expect(dbChat.note).toBe('db')
    })
})

describe('표시 상태, 요청 상태', () => {
    it('표시 상태 효과는 displayMode 가 아니면 abort', async () => {
        for (const effect of [
            { type: 'v2GetDisplayState', outputVar: 'o', indent: 0 },
            { type: 'v2SetDisplayState', ...VAL('x'), indent: 0 },
        ] as const) {
            expect((await runEffects([effect])).result).toBeUndefined()
        }
    })
    it('v2GetDisplayState, v2SetDisplayState', async () => {
        const arg = display({ displayData: 'DD' })
        const r = await runEffects([
            { type: 'v2GetDisplayState', outputVar: 'o', indent: 0 },
            { type: 'v2SetDisplayState', ...VAL('NEW'), indent: 0 },
        ], { mode: 'display', arg })
        expect(r.arg.tempVars!.o).toBe('DD')
        expect(r.result!.displayData).toBe('NEW')
        const none = await runEffects([{ type: 'v2GetDisplayState', outputVar: 'o', indent: 0 }], { mode: 'display', arg: display() })
        expect(none.arg.tempVars!.o).toBe('null')
    })

    const requestData = JSON.stringify([{ role: 'user', content: 'hi' }, { role: 'system', content: 's' }] satisfies OpenAIChat[])
    const req = (effects: Parameters<typeof runEffects>[0]) => runEffects(effects, { mode: 'request', arg: display({ displayData: requestData }) })
    it('요청 상태 효과는 displayMode 가 아니면 abort', async () => {
        for (const effect of [
            { type: 'v2GetRequestState', ...IDX('0'), outputVar: 'o', indent: 0 },
            { type: 'v2SetRequestState', ...IDX('0'), ...VAL('x'), indent: 0 },
            { type: 'v2GetRequestStateRole', ...IDX('0'), outputVar: 'o', indent: 0 },
            { type: 'v2SetRequestStateRole', ...IDX('0'), ...VAL('user'), indent: 0 },
            { type: 'v2GetRequestStateLength', outputVar: 'o', indent: 0 },
        ] as const) {
            expect((await runEffects([effect], { mode: 'manual', arg: { displayData: requestData } })).result).toBeUndefined()
        }
    })
    it('v2GetRequestState, v2GetRequestStateRole, v2GetRequestStateLength', async () => {
        const r = await req([
            { type: 'v2GetRequestState', ...IDX('1'), outputVar: 'c1', indent: 0 },
            { type: 'v2GetRequestState', ...IDX('9'), outputVar: 'c9', indent: 0 },
            { type: 'v2GetRequestStateRole', ...IDX('0'), outputVar: 'r0', indent: 0 },
            { type: 'v2GetRequestStateRole', ...IDX('9'), outputVar: 'r9', indent: 0 },
            { type: 'v2GetRequestStateLength', outputVar: 'n', indent: 0 },
        ])
        expect(r.arg.tempVars).toEqual({ c1: 's', c9: 'null', r0: 'user', r9: 'null', n: '2' })
    })
    it('v2SetRequestState: displayData 를 고쳐 다시 JSON 으로 쓴다', async () => {
        const r = await req([{ type: 'v2SetRequestState', ...IDX('0'), ...VAL('NEW'), indent: 0 }])
        expect(JSON.parse(r.result!.displayData!)).toEqual([{ role: 'user', content: 'NEW' }, { role: 'system', content: 's' }])
    })
    it('v2SetRequestState: 없는 index 는 TypeError 가 그대로 나간다', async () => {
        await expect(req([{ type: 'v2SetRequestState', ...IDX('9'), ...VAL('x'), indent: 0 }])).rejects.toThrow(TypeError)
    })
    it('v2SetRequestStateRole: user, assistant, system 일 때만 바꾼다', async () => {
        const r = await req([
            { type: 'v2SetRequestStateRole', ...IDX('0'), ...VAL('assistant'), indent: 0 },
            { type: 'v2SetRequestStateRole', ...IDX('1'), ...VAL('bogus'), indent: 0 },
        ])
        expect(JSON.parse(r.result!.displayData!)).toEqual([{ role: 'assistant', content: 'hi' }, { role: 'system', content: 's' }])
        await expect(req([{ type: 'v2SetRequestStateRole', ...IDX('9'), ...VAL('user'), indent: 0 }])).rejects.toThrow(TypeError)
    })
    it('displayData 가 JSON 이 아니면 SyntaxError 가 그대로 나간다', async () => {
        await expect(runEffects([{ type: 'v2GetRequestStateLength', outputVar: 'o', indent: 0 }], { mode: 'request', arg: display({ displayData: 'nope' }) })).rejects.toThrow(SyntaxError)
    })
})

describe('알림, 입력, 화면', () => {
    it('v2ShowAlert: 알림을 띄우고 displayMode 면 abort', async () => {
        const r = await runEffects([{ type: 'v2ShowAlert', ...VAL('hey'), indent: 0 }])
        expect(r.calls.messages).toEqual([{ kind: 'normal', msg: 'hey' }])
        const d = await runEffects([{ type: 'v2ShowAlert', ...VAL('hey'), indent: 0 }], { arg: display() })
        expect(d.result).toBeUndefined()
        expect(d.calls.messages).toEqual([])
    })
    it('v2GetAlertInput: 답을 변수에 넣고 displayMode 면 abort', async () => {
        const r = await runEffects([{ type: 'v2GetAlertInput', display: 'dv', displayType: 'var', outputVar: 'o', indent: 0 }], {
            answers: ['typed'],
            chat: makeChat({ scriptstate: { $dv: 'Q?' } }),
        })
        expect(state(r, 'o')).toBe('typed')
        expect(r.calls.log.filter((l) => l[0] === 'input')).toEqual([['input', 'Q?']])
        const d = await runEffects([{ type: 'v2GetAlertInput', display: 'Q', displayType: 'value', outputVar: 'o', indent: 0 }], { arg: display() })
        expect(d.result).toBeUndefined()
        expect(d.calls.log.filter((l) => l[0] === 'input')).toEqual([])
    })
    it('v2GetAlertSelect: | 로 나눈 항목과 안내 글을 넘기고 고른 번호를 변수에 넣는다', async () => {
        const r = await runEffects([{ type: 'v2GetAlertSelect', display: 'pick', displayType: 'value', ...VAL('a|b|c'), outputVar: 'o', indent: 0 }], { answers: ['2'] })
        expect(state(r, 'o')).toBe('2')
        expect(r.calls.log.filter((l) => l[0] === 'select')).toEqual([['select', ['a', 'b', 'c'], 'pick']])
        const d = await runEffects([{ type: 'v2GetAlertSelect', display: 'pick', displayType: 'value', ...VAL('a|b'), outputVar: 'o', indent: 0 }], { arg: display() })
        expect(d.result).toBeUndefined()
    })
    it('v2UpdateGUI', async () => {
        const r = await runEffects([{ type: 'v2UpdateGUI', indent: 0 }])
        expect(r.calls.reloadGuiCount.count).toBe(1)
    })
    it('v2UpdateChatAt: 해석하지 않은 index 그대로 넘긴다', async () => {
        const r = await runEffects([{ type: 'v2UpdateChatAt', index: 'RAW', indent: 0 }])
        expect(r.calls.log.filter((l) => l[0] === 'reloadChatAt')).toEqual([['reloadChatAt', 'RAW']])
        expect(r.calls.parsed).not.toContain('RAW')
    })
})

describe('AI', () => {
    const llm = (response: requestDataResponse, seen: { arg?: requestDataArgument; model?: string } = {}) => ({
        requestChatData: async (arg: requestDataArgument, model: ModelModeExtended): Promise<requestDataResponse> => { seen.arg = arg; seen.model = model; return response },
    })
    const stream = (chunks: StreamResponseChunk[], last?: StreamResponseChunk) => ({
        getReader: () => {
            let i = 0
            return { read: async () => i < chunks.length ? { done: false, value: chunks[i++] } : { done: true, value: last } }
        },
    }) as unknown as ReadableStream<StreamResponseChunk>
    const run = (ctx: ReturnType<typeof llm>, extra: { streaming?: boolean; model?: 'model' | 'submodel' } = {}, lowLevelAccess = true) => runEffects(
        [{ type: 'v2RunLLM', ...VAL('prompt'), model: extra.model ?? 'model', streaming: extra.streaming, outputVar: 'o', indent: 0 }],
        { ctx, lowLevelAccess },
    )
    it('lowLevelAccess 가 없으면 아무것도 하지 않는다', async () => {
        const seen: { arg?: requestDataArgument } = {}
        const r = await run(llm({ type: 'success', result: 'x' }, seen), {}, false)
        expect(seen.arg).toBeUndefined()
        expect(state(r, 'o')).toBeUndefined()
    })
    it('성공하면 result, 요청은 user 한 줄과 model 이름, streaming 기본 false', async () => {
        const seen: { arg?: requestDataArgument; model?: string } = {}
        const r = await run(llm({ type: 'success', result: 'ANSWER' }, seen), { model: 'submodel' })
        expect(state(r, 'o')).toBe('ANSWER')
        expect(seen.model).toBe('submodel')
        expect(seen.arg).toEqual({ formated: [{ role: 'user', content: 'prompt' }], bias: {}, useStreaming: false, noMultiGen: true })
    })
    it('parseChatML 이 돌려주면 그것을 쓰고 effect.streaming 을 넘긴다', async () => {
        const seen: { arg?: requestDataArgument } = {}
        const chatml: OpenAIChat[] = [{ role: 'system', content: 's' }]
        await runEffects([{ type: 'v2RunLLM', ...VAL('p'), model: 'model', streaming: true, outputVar: 'o', indent: 0 }], {
            ctx: { ...llm({ type: 'success', result: '' }, seen), parseChatML: () => chatml },
            lowLevelAccess: true,
        })
        expect(seen.arg!.formated).toBe(chatml)
        expect(seen.arg!.useStreaming).toBe(true)
    })
    it('fail 과 multiline 은 null', async () => {
        expect(state(await run(llm({ type: 'fail', result: 'err' })), 'o')).toBe('null')
        expect(state(await run(llm({ type: 'multiline', result: [['user', 'a']] })), 'o')).toBe('null')
    })
    it('streaming 은 마지막 조각의 첫 키 값(빈 조각은 건너뛴다)', async () => {
        const r = await run(llm({ type: 'streaming', result: stream([{ a: '1' }, {}, { b: '2' }]) }), { streaming: true })
        expect(state(r, 'o')).toBe('2')
    })
    it('streaming: 끝난다는 답에 딸린 값도 마지막 조각으로 읽는다', async () => {
        const r = await run(llm({ type: 'streaming', result: stream([{ a: '1' }], { c: '3' }) }), { streaming: true })
        expect(state(r, 'o')).toBe('3')
    })
    it('streaming: 조각이 하나도 없으면 빈 글자', async () => {
        const r = await run(llm({ type: 'streaming', result: stream([]) }), { streaming: true })
        expect(state(r, 'o')).toBe('')
    })

    it('v2ImgGen: lowLevelAccess 가 없으면 부르지 않는다', async () => {
        const r = await runEffects([{ type: 'v2ImgGen', ...VAL('p'), negValue: 'n', negValueType: 'value', outputVar: 'o', indent: 0 }])
        expect(r.calls.log.filter((l) => l[0] === 'generateAIImage')).toEqual([])
    })
    it('v2ImgGen: 실패하면 null, 성공하면 인레이 표시', async () => {
        const effect = { type: 'v2ImgGen', ...VAL('p'), negValue: 'n', negValueType: 'value', outputVar: 'o', indent: 0 } as const
        const failed = await runEffects([effect], { lowLevelAccess: true })
        expect(state(failed, 'o')).toBe('null')
        expect(failed.calls.log.filter((l) => l[0] === 'writeInlayImage')).toEqual([])
        const ok = await runEffects([effect], { lowLevelAccess: true, ctx: { generateAIImage: async () => 'data:image/png;base64,AAAA' } })
        expect(state(ok, 'o')).toBe('{{inlay::inlay-id}}')
        expect(ok.calls.log.filter((l) => l[0] === 'writeInlayImage')).toEqual([['writeInlayImage', 'data:image/png;base64,AAAA']])
    })
    it('v2ImgGen: 인레이 쓰기가 reject 하면 그대로 던진다', async () => {
        const effect = { type: 'v2ImgGen', ...VAL('p'), negValue: 'n', negValueType: 'value', outputVar: 'o', indent: 0 } as const
        await expect(runEffects([effect], { lowLevelAccess: true, ctx: { generateAIImage: async () => 'x', writeInlayImage: async () => { throw new Error('cannot draw') } } })).rejects.toThrow('cannot draw')
    })
    it('v2CheckSimilarity: source 를 먼저 읽고, value 를 § 로 나눠 색인을 만든 뒤 검색 결과를 § 로 잇는다', async () => {
        const seen: { candidates?: string[]; query?: string } = {}
        const r = await runEffects([{ type: 'v2CheckSimilarity', source: 'SRC', sourceType: 'value', ...VAL('a§b'), outputVar: 'o', indent: 0 }], {
            lowLevelAccess: true,
            ctx: {
                createSimilarityIndex: async (candidates) => {
                    seen.candidates = candidates
                    return { similaritySearch: async (query) => { seen.query = query; return ['x', 'y'] } }
                },
            },
        })
        expect(state(r, 'o')).toBe('x§y')
        expect(seen).toEqual({ candidates: ['a', 'b'], query: 'SRC' })
        expect(r.calls.parsed.slice(0, 2)).toEqual(['SRC', 'a§b'])
    })
    it('v2CheckSimilarity: lowLevelAccess 가 없으면 아무것도 하지 않는다', async () => {
        const r = await runEffects([{ type: 'v2CheckSimilarity', source: 'SRC', sourceType: 'value', ...VAL('a'), outputVar: 'o', indent: 0 }])
        expect(r.calls.log.filter((l) => l[0] === 'createSimilarityIndex')).toEqual([])
    })
})

