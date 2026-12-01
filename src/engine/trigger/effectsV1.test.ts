import { describe, expect, it } from 'vitest'
import type { character } from '../../domain/character'
import type { triggerEffect, triggerscript } from '../../domain/script'
import { v1EffectHandlers } from './effectsV1'
import { runTrigger } from './runTrigger'
import type { TriggerRunState } from './runState'
import { makeChat, makeCharacter, makeTestRun, makeTestTriggerContext } from './trigger.testkit'
import type { TriggerContext } from './types'

// 기대값은 원본 reference/src/ts/process/triggers.ts:1347-1574 를 따라 손으로 구했다.
async function apply(run: TriggerRunState, effect: triggerEffect, lowLevelAccess = false) {
    const trigger: triggerscript = { comment: '', type: 'manual', conditions: [], effect: [effect], lowLevelAccess }
    const handler = v1EffectHandlers[effect.type] as ((r: TriggerRunState, e: triggerEffect, t: triggerscript) => unknown) | undefined
    if (!handler) {
        return undefined
    }
    return await handler(run, effect, trigger)
}

function setup(overrides: Partial<TriggerContext> = {}, answers: string[] = []) {
    const t = makeTestTriggerContext(overrides, { answers })
    const run = makeTestRun(t.ctx)
    return { ...t, run }
}

describe('setvar', () => {
    it('= 는 해석한 문자열 그대로, 연산은 숫자로 계산한다', async () => {
        const { run } = setup()
        await apply(run, { type: 'setvar', operator: '=', var: 'a', value: 'text' })
        expect(run.vars.getVar('a')).toBe('text')
        await apply(run, { type: 'setvar', operator: '=', var: 'n', value: '10' })
        await apply(run, { type: 'setvar', operator: '+=', var: 'n', value: '5' })
        expect(run.vars.getVar('n')).toBe('15')
        await apply(run, { type: 'setvar', operator: '-=', var: 'n', value: '3' })
        expect(run.vars.getVar('n')).toBe('12')
        await apply(run, { type: 'setvar', operator: '*=', var: 'n', value: '2' })
        expect(run.vars.getVar('n')).toBe('24')
        await apply(run, { type: 'setvar', operator: '/=', var: 'n', value: '5' })
        expect(run.vars.getVar('n')).toBe('4.8')
    })
    it('원래 값이 숫자가 아니면 0 으로 본다', async () => {
        const { run } = setup()
        await apply(run, { type: 'setvar', operator: '=', var: 's', value: 'abc' })
        await apply(run, { type: 'setvar', operator: '+=', var: 's', value: '2' })
        expect(run.vars.getVar('s')).toBe('2')
        await apply(run, { type: 'setvar', operator: '+=', var: 'unset', value: '4' })
        expect(run.vars.getVar('unset')).toBe('4')
    })
    it('값과 변수 이름을 CBS 로 해석한다(값 먼저)', async () => {
        const { run, calls } = setup()
        await apply(run, { type: 'setvar', operator: '=', var: 'KEY', value: 'VAL' })
        expect(calls.parsed).toEqual(['VAL', 'KEY'])
    })
})

describe('systemprompt, impersonate, stop, cutchat, modifychat', () => {
    it('systemprompt 는 위치별로 값과 빈 줄 둘을 덧붙인다', async () => {
        const { run } = setup()
        await apply(run, { type: 'systemprompt', location: 'start', value: 'A' })
        await apply(run, { type: 'systemprompt', location: 'start', value: 'B' })
        await apply(run, { type: 'systemprompt', location: 'promptend', value: 'C' })
        expect(run.additonalSysPrompt).toEqual({ start: 'A\n\nB\n\n', historyend: '', promptend: 'C\n\n' })
    })
    it('impersonate 는 user 와 char 만 메시지로 넣는다', async () => {
        const { run } = setup()
        await apply(run, { type: 'impersonate', role: 'user', value: 'u' })
        await apply(run, { type: 'impersonate', role: 'char', value: 'c' })
        await apply(run, { type: 'impersonate', role: 'other' as never, value: 'x' })
        expect(run.chat.message).toEqual([{ role: 'user', data: 'u' }, { role: 'char', data: 'c' }])
    })
    it('stop 과 v2StopPromptSending 은 stopSending 을 참으로', async () => {
        const a = setup().run
        await apply(a, { type: 'stop' })
        expect(a.stopSending).toBe(true)
        const b = setup().run
        await apply(b, { type: 'v2StopPromptSending', indent: 0 })
        expect(b.stopSending).toBe(true)
    })
    it('cutchat 은 해석한 숫자로 자른다', async () => {
        const { run } = setup()
        run.chat.message = [1, 2, 3, 4].map((n) => ({ role: 'user' as const, data: String(n) }))
        await apply(run, { type: 'cutchat', start: '1', end: '3' })
        expect(run.chat.message.map((m) => m.data)).toEqual(['2', '3'])
    })
    it('modifychat 은 그 위치에 메시지가 있을 때만 data 를 바꾼다', async () => {
        const { run } = setup()
        run.chat.message = [{ role: 'user', data: 'a' }]
        await apply(run, { type: 'modifychat', index: '0', value: 'new' })
        await apply(run, { type: 'modifychat', index: '5', value: 'ignored' })
        expect(run.chat.message).toEqual([{ role: 'user', data: 'new' }])
    })
})

describe('command', () => {
    it('해석한 값으로 processMultiCommand 를 실행한다', async () => {
        const { run, calls } = setup()
        await apply(run, { type: 'command', value: 'echo hi' })
        expect(calls.messages).toEqual([{ kind: 'normal', msg: 'hi' }])
    })
})

describe('runtrigger', () => {
    function chainChar(lowLevelAccess: boolean): character {
        const triggers: triggerscript[] = []
        for (let i = 0; i <= 12; i++) {
            triggers.push({
                comment: 'T' + i,
                type: 'manual',
                conditions: [],
                effect: i < 12 ? [{ type: 'runtrigger', value: 'T' + (i + 1) }] : [{ type: 'impersonate', role: 'char', value: 'reached' }],
            })
        }
        return makeCharacter({ triggerscript: triggers, lowLevelAccess })
    }
    it('lowLevelAccess 가 없으면 재귀 10번에서 멈춘다', async () => {
        const { ctx } = makeTestTriggerContext()
        const char = chainChar(false)
        const result = await runTrigger(ctx, char, 'manual', { chat: makeChat(), manualName: 'T0' })
        expect(result!.chat.message).toEqual([])
    })
    it('lowLevelAccess 가 있으면 제한 없이 끝까지 간다', async () => {
        const { ctx } = makeTestTriggerContext()
        const char = chainChar(true)
        const result = await runTrigger(ctx, char, 'manual', { chat: makeChat(), manualName: 'T0' })
        expect(result!.chat.message).toEqual([{ role: 'char', data: 'reached' }])
    })
    it('중첩 실행의 chat, stopSending, additonalSysPrompt 를 받는다', async () => {
        const { ctx } = makeTestTriggerContext()
        const char = makeCharacter({
            triggerscript: [
                { comment: 'outer', type: 'manual', conditions: [], effect: [{ type: 'runtrigger', value: 'inner' }] },
                { comment: 'inner', type: 'manual', conditions: [], effect: [
                    { type: 'stop' }, { type: 'impersonate', role: 'user', value: 'in' }, { type: 'systemprompt', location: 'historyend', value: 'H' },
                ] },
            ],
        })
        const result = await runTrigger(ctx, char, 'manual', { chat: makeChat(), manualName: 'outer' })
        expect(result!.stopSending).toBe(true)
        expect(result!.chat.message).toEqual([{ role: 'user', data: 'in' }])
        expect(result!.additonalSysPrompt.historyend).toBe('H\n\n')
    })
})

describe('showAlert', () => {
    it('lowLevelAccess 가 없으면 아무 일도 없다', async () => {
        const { run, calls } = setup()
        await apply(run, { type: 'showAlert', alertType: 'normal', value: 'x', inputVar: '' }, false)
        expect(calls.messages).toEqual([])
    })
    it('displayMode 이면 abort', async () => {
        const t = makeTestTriggerContext()
        const run = makeTestRun(t.ctx, { arg: { displayMode: true } })
        expect(await apply(run, { type: 'showAlert', alertType: 'normal', value: 'x', inputVar: '' }, true)).toBe('abort')
        expect(t.calls.messages).toEqual([])
    })
    it('normal, error 는 알림, input 과 select 는 답을 변수에 넣는다', async () => {
        const { run, calls } = setup({}, ['typed', '1'])
        await apply(run, { type: 'showAlert', alertType: 'normal', value: 'n', inputVar: '' }, true)
        await apply(run, { type: 'showAlert', alertType: 'error', value: 'e', inputVar: '' }, true)
        expect(calls.messages).toEqual([{ kind: 'normal', msg: 'n' }, { kind: 'error', msg: 'e' }])
        await apply(run, { type: 'showAlert', alertType: 'input', value: 'q', inputVar: 'v1' }, true)
        expect(run.vars.getVar('v1')).toBe('typed')
        await apply(run, { type: 'showAlert', alertType: 'select', value: 'a§b§c', inputVar: 'v2' }, true)
        expect(run.vars.getVar('v2')).toBe('1')
        expect(calls.log.find((l) => l[0] === 'select')![1]).toEqual(['a', 'b', 'c'])
    })
})

describe('sendAIprompt', () => {
    it('lowLevelAccess 가 있을 때만 참', async () => {
        const a = setup().run
        await apply(a, { type: 'sendAIprompt' }, false)
        expect(a.sendAIprompt).toBe(false)
        const b = setup().run
        await apply(b, { type: 'sendAIprompt' }, true)
        expect(b.sendAIprompt).toBe(true)
    })
})

describe('runLLM', () => {
    it('lowLevelAccess 가 없으면 요청하지 않는다', async () => {
        const { run, calls } = setup()
        await apply(run, { type: 'runLLM', value: 'hi', inputVar: 'out' }, false)
        expect(calls.log).toEqual([])
    })
    it('ChatML 이 아니면 user 메시지 하나로 보내고 성공 결과를 변수에 넣는다', async () => {
        const { run, calls } = setup({ requestChatData: async () => ({ type: 'success', result: 'answer' }) })
        await apply(run, { type: 'runLLM', value: 'hi', inputVar: 'out' }, true)
        expect(run.vars.getVar('out')).toBe('answer')
        expect(calls.parsed).toEqual(['hi'])
    })
    it('요청 인자는 원본 그대로', async () => {
        let seen: unknown
        let seenModel: unknown
        const { run } = setup({
            requestChatData: async (arg, model) => { seen = arg; seenModel = model; return { type: 'success', result: 'r' } },
        })
        await apply(run, { type: 'runLLM', value: 'hi', inputVar: 'out' }, true)
        expect(seen).toEqual({ formated: [{ role: 'user', content: 'hi' }], bias: {}, useStreaming: false, noMultiGen: true })
        expect(seenModel).toBe('model')
    })
    it('parseChatML 결과가 있으면 그것을 보낸다', async () => {
        let seen: unknown
        const { run } = setup({
            parseChatML: () => [{ role: 'system', content: 's' }],
            requestChatData: async (arg) => { seen = arg.formated; return { type: 'success', result: 'r' } },
        })
        await apply(run, { type: 'runLLM', value: 'x', inputVar: 'out' }, true)
        expect(seen).toEqual([{ role: 'system', content: 's' }])
    })
    it('fail, streaming, multiline 은 Error: 뒤에 문자열 연결한 값을 넣는다', async () => {
        const fail = setup({ requestChatData: async () => ({ type: 'fail', result: 'boom' }) }).run
        await apply(fail, { type: 'runLLM', value: 'x', inputVar: 'o' }, true)
        expect(fail.vars.getVar('o')).toBe('Error: boom')
        const stream = setup({ requestChatData: async () => ({ type: 'streaming', result: { getReader: () => ({ read: async () => ({ done: true }) }) } as unknown as ReadableStream }) }).run
        await apply(stream, { type: 'runLLM', value: 'x', inputVar: 'o' }, true)
        expect(stream.vars.getVar('o')).toBe('Error: [object Object]')
        const multi = setup({ requestChatData: async () => ({ type: 'multiline', result: [['user', 'a'], ['char', 'b']] }) }).run
        await apply(multi, { type: 'runLLM', value: 'x', inputVar: 'o' }, true)
        expect(multi.vars.getVar('o')).toBe('Error: user,a,char,b')
    })
    it('inputVar 는 해석하지 않는다', async () => {
        const { run, calls } = setup({ requestChatData: async () => ({ type: 'success', result: 'r' }) })
        await apply(run, { type: 'runLLM', value: 'v', inputVar: 'VARNAME' }, true)
        expect(calls.parsed).toEqual(['v'])
    })
})

describe('checkSimilarity', () => {
    it('lowLevelAccess 가 없으면 아무 일도 없다', async () => {
        const { run, calls } = setup()
        await apply(run, { type: 'checkSimilarity', source: 's', value: 'a§b', inputVar: 'o' }, false)
        expect(calls.log).toEqual([])
    })
    it('value 를 먼저, source 를 다음에 해석하고, 후보를 § 로 나눠 찾은 결과를 § 로 잇는다', async () => {
        const { run, calls } = setup({
            createSimilarityIndex: async (c) => {
                calls.log.push(['createSimilarityIndex', c])
                return { similaritySearch: async (q) => { calls.log.push(['similaritySearch', q]); return ['x', 'y'] } }
            },
        })
        await apply(run, { type: 'checkSimilarity', source: 'SOURCE', value: 'a§b§c', inputVar: 'RAWVAR' }, true)
        expect(calls.parsed).toEqual(['a§b§c', 'SOURCE'])
        expect(calls.log).toEqual([['createSimilarityIndex', ['a', 'b', 'c']], ['similaritySearch', 'SOURCE']])
        expect(run.vars.getVar('RAWVAR')).toBe('x§y')
    })
})

describe('extractRegex', () => {
    it('lowLevelAccess 가 없으면 아무 일도 없다', async () => {
        const { run } = setup()
        await apply(run, { type: 'extractRegex', value: 'abc', regex: '(b)', flags: '', result: '$1', inputVar: 'o' }, false)
        expect(run.vars.getVar('o')).toBe('null')
    })
    it('$숫자, $&, $$ 를 바꾼다', async () => {
        const { run } = setup()
        await apply(run, { type: 'extractRegex', value: 'abc123', regex: '([a-z]+)(\\d+)', flags: '', result: '$2-$1-$&-$$', inputVar: 'o' }, true)
        expect(run.vars.getVar('o')).toBe('123-abc-abc123-$')
    })
    it('regex, flags, result 는 해석하지 않는다', async () => {
        const { run, calls } = setup()
        await apply(run, { type: 'extractRegex', value: 'ABC', regex: 'b', flags: 'i', result: 'R', inputVar: 'o' }, true)
        expect(calls.parsed).toEqual(['ABC'])
        expect(run.vars.getVar('o')).toBe('R')
    })
    it('맞는 것이 없으면 TypeError', async () => {
        const { run } = setup()
        await expect(apply(run, { type: 'extractRegex', value: 'abc', regex: 'zzz', flags: '', result: 'x', inputVar: 'o' }, true)).rejects.toThrow(TypeError)
    })
})

describe('runImgGen', () => {
    it('lowLevelAccess 가 없으면 아무 일도 없다', async () => {
        const { run, calls } = setup()
        await apply(run, { type: 'runImgGen', value: 'p', negValue: 'n', inputVar: 'o' }, false)
        expect(calls.log).toEqual([])
    })
    it('실패(빈 문자열, false)는 오류 문자열', async () => {
        for (const fail of ['', false] as const) {
            const { run } = setup({ generateAIImage: async () => fail })
            await apply(run, { type: 'runImgGen', value: 'p', negValue: 'n', inputVar: 'o' }, true)
            expect(run.vars.getVar('o')).toBe('Error: Image generation failed')
        }
    })
    it('성공하면 {{inlay::id}} 를 넣는다', async () => {
        const { run, calls } = setup({ generateAIImage: async () => 'data:image/png;base64,AAAA' })
        await apply(run, { type: 'runImgGen', value: 'P', negValue: 'N', inputVar: 'o' }, true)
        expect(run.vars.getVar('o')).toBe('{{inlay::inlay-id}}')
        expect(calls.log).toEqual([['writeInlayImage', 'data:image/png;base64,AAAA']])
        expect(calls.parsed).toEqual(['P', 'N'])
    })
    it('writeInlayImage 가 reject 하면 runTrigger 도 reject 한다', async () => {
        const { ctx } = makeTestTriggerContext({
            generateAIImage: async () => 'data:broken',
            writeInlayImage: async () => { throw new Error('cannot draw') },
        })
        const char = makeCharacter({
            lowLevelAccess: true,
            triggerscript: [{ comment: 'img', type: 'manual', conditions: [], effect: [{ type: 'runImgGen', value: 'p', negValue: '', inputVar: 'o' }] }],
        })
        await expect(runTrigger(ctx, char, 'manual', { chat: makeChat(), manualName: 'img' })).rejects.toThrow('cannot draw')
    })
})

describe('triggerlua', () => {
    it('Lua 결과의 chat 을 받고, stopSending 이면 멈춤 표시를 한다. manual 모드의 mode 는 manualName', async () => {
        const newChat = makeChat({ name: 'from-lua' })
        const seen: unknown[] = []
        const t = makeTestTriggerContext({
            runLua: async (code, arg) => { seen.push(code, arg.mode, arg.lowLevelAccess); return { stopSending: true, chat: newChat, res: undefined } },
        })
        const run = makeTestRun(t.ctx, { mode: 'manual', arg: { manualName: 'nm' } })
        await apply(run, { type: 'triggerlua', code: 'CODE' }, true)
        expect(seen).toEqual(['CODE', 'nm', true])
        expect(run.stopSending).toBe(true)
        expect(run.chat).toBe(newChat)
    })
    it('manual 이 아니면 mode 를 그대로 넘기고, stopSending 이 거짓이면 그대로', async () => {
        const seen: unknown[] = []
        const t = makeTestTriggerContext({
            runLua: async (_c, arg) => { seen.push(arg.mode); return { stopSending: false, chat: arg.chat!, res: undefined } },
        })
        const run = makeTestRun(t.ctx, { mode: 'input' })
        await apply(run, { type: 'triggerlua', code: 'x' }, false)
        expect(seen).toEqual(['input'])
        expect(run.stopSending).toBe(false)
    })
    it('Lua 가 setVar 를 부르면 변수에 쓰인다', async () => {
        const t = makeTestTriggerContext({
            runLua: async (_c, arg) => { arg.setVar!('luaKey', 'luaVal'); return { stopSending: false, chat: arg.chat!, res: undefined } },
        })
        const run = makeTestRun(t.ctx)
        await apply(run, { type: 'triggerlua', code: 'x' })
        expect(run.vars.getVar('luaKey')).toBe('luaVal')
    })
})

describe('처리기가 없는 효과', () => {
    it('triggercode, runAxLLM 은 처리기가 없다', () => {
        expect(v1EffectHandlers.triggercode).toBeUndefined()
        expect(v1EffectHandlers.runAxLLM).toBeUndefined()
    })
})
