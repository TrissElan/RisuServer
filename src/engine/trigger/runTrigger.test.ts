import { describe, expect, it } from 'vitest'
import type { character } from '../../domain/character'
import type { RisuModule } from '../../domain/module'
import type { triggerEffect, triggerscript } from '../../domain/script'
import type { additonalSysPrompt } from '../contracts/trigger'
import { createTriggerRunner, runTrigger } from './runTrigger'
import { makeChat, makeCharacter, makeTestTriggerContext } from './trigger.testkit'

// 기대값은 원본 reference/src/ts/process/triggers.ts:1058-1100, 1235-1346, 2812-2834 를 따라 손으로 구했다.
const trig = (comment: string, type: triggerscript['type'], effect: triggerEffect[], conditions: triggerscript['conditions'] = []): triggerscript =>
    ({ comment, type, conditions, effect })
const say = (data: string): triggerEffect => ({ type: 'impersonate', role: 'char', value: data })

describe('트리거 없음', () => {
    it('null 을 돌려주고 트리거 id 를 되돌린다', async () => {
        const { ctx, calls } = makeTestTriggerContext()
        calls.triggerIdValue.value = 'prev'
        const result = await runTrigger(ctx, makeCharacter(), 'start', { chat: makeChat(), triggerId: 'x' })
        expect(result).toBeNull()
        expect(calls.triggerIdValue.value).toBe('prev')
    })
    it('displayMode 이면 트리거 id 를 건드리지 않는다', async () => {
        const { ctx, calls } = makeTestTriggerContext()
        calls.triggerIdValue.value = 'prev'
        let seen: string | null = 'unset'
        ctx.triggerId.set = (id) => { seen = id }
        await runTrigger(ctx, makeCharacter(), 'start', { chat: makeChat(), displayMode: true, triggerId: 'x' })
        expect(seen).toBe('unset')
    })
})

describe('트리거 고르기', () => {
    it('mode 가 trigger.type 과 같은 것만 실행한다', async () => {
        const { ctx } = makeTestTriggerContext()
        const char = makeCharacter({ triggerscript: [trig('a', 'start', [say('A')]), trig('b', 'output', [say('B')]), trig('c', 'start', [say('C')])] })
        const result = await runTrigger(ctx, char, 'start', { chat: makeChat() })
        expect(result!.chat.message.map((m) => m.data)).toEqual(['A', 'C'])
    })
    it('manualName 이 있으면 comment 가 같은 것만(type 은 보지 않는다)', async () => {
        const { ctx } = makeTestTriggerContext()
        const char = makeCharacter({ triggerscript: [trig('a', 'start', [say('A')]), trig('b', 'output', [say('B')])] })
        const result = await runTrigger(ctx, char, 'manual', { chat: makeChat(), manualName: 'b' })
        expect(result!.chat.message.map((m) => m.data)).toEqual(['B'])
    })
    it('첫 효과가 triggerlua 나 triggercode 이면 모드와 이름을 보지 않는다', async () => {
        const codes: string[] = []
        const { ctx } = makeTestTriggerContext({
            runLua: async (code, arg) => { codes.push(code); return { stopSending: false, chat: arg.chat!, res: undefined } },
        })
        const char = makeCharacter({
            triggerscript: [
                trig('lua', 'output', [{ type: 'triggerlua', code: 'LUA' }]),
                trig('code', 'output', [{ type: 'triggercode', code: 'CODE' }]),
                trig('plain', 'output', [say('P')]),
            ],
        })
        const result = await runTrigger(ctx, char, 'input', { chat: makeChat(), manualName: 'none' })
        expect(codes).toEqual(['LUA'])
        expect(result!.chat.message).toEqual([])
    })
    it('조건이 실패한 트리거는 건너뛴다', async () => {
        const { ctx } = makeTestTriggerContext()
        const char = makeCharacter({
            triggerscript: [
                trig('a', 'start', [say('A')], [{ type: 'value', var: 'x', value: 'y', operator: '=' }]),
                trig('b', 'start', [say('B')], [{ type: 'value', var: 'x', value: 'x', operator: '=' }]),
            ],
        })
        const result = await runTrigger(ctx, char, 'start', { chat: makeChat() })
        expect(result!.chat.message.map((m) => m.data)).toEqual(['B'])
    })
    it('모듈 트리거도 뒤에 이어 붙여 실행한다, lowLevelAccess 는 모듈 값', async () => {
        const mod = { id: 'm', name: 'm', description: '', lowLevelAccess: true, trigger: [trig('mt', 'start', [{ type: 'sendAIprompt' }])] } as RisuModule
        const { ctx } = makeTestTriggerContext({ getModules: () => [null, mod] })
        const char = makeCharacter({ lowLevelAccess: false, triggerscript: [trig('own', 'start', [say('own')])] })
        const result = await runTrigger(ctx, char, 'start', { chat: makeChat() })
        expect(result!.chat.message.map((m) => m.data)).toEqual(['own'])
        expect(result!.sendAIprompt).toBe(true)
    })
    it('캐릭터 트리거의 lowLevelAccess 는 캐릭터 값으로 덮인다', async () => {
        const { ctx } = makeTestTriggerContext()
        const char = makeCharacter({ lowLevelAccess: false, triggerscript: [trig('own', 'start', [{ type: 'sendAIprompt' }])] })
        char.triggerscript[0].lowLevelAccess = true
        const result = await runTrigger(ctx, char, 'start', { chat: makeChat() })
        expect(result!.sendAIprompt).toBe(false)
    })
})

describe('기본 변수', () => {
    it('캐릭터 것이 템플릿보다 앞이다', async () => {
        const { ctx } = makeTestTriggerContext({}, { db: { templateDefaultVariables: 'x=tmpl\ny=t2' } })
        const char = makeCharacter({
            defaultVariables: 'x=char',
            triggerscript: [
                trig('a', 'start', [say('X')], [{ type: 'var', var: 'x', value: 'char', operator: '=' }]),
                trig('b', 'start', [say('Y')], [{ type: 'var', var: 'y', value: 't2', operator: '=' }]),
            ],
        })
        const result = await runTrigger(ctx, char, 'start', { chat: makeChat() })
        expect(result!.chat.message.map((m) => m.data)).toEqual(['X', 'Y'])
    })
})

describe('display, request 모드의 허용 목록', () => {
    it('허용 목록에 없는 효과는 건너뛴다', async () => {
        for (const mode of ['display', 'request'] as const) {
            const { ctx } = makeTestTriggerContext()
            const char = makeCharacter({ triggerscript: [trig('a', mode, [say('A'), { type: 'stop' }])] })
            const result = await runTrigger(ctx, char, mode, { chat: makeChat() })
            expect(result!.chat.message).toEqual([])
            expect(result!.stopSending).toBe(false)
        }
    })
    it('V2 효과도 허용 목록 밖이면 건너뛰고 안이면 실행한다(display)', async () => {
        const { ctx } = makeTestTriggerContext()
        const tempVars: Record<string, string> = {}
        const char = makeCharacter({
            triggerscript: [trig('a', 'display', [
                { type: 'v2Impersonate', role: 'char', valueType: 'value', value: 'NO', indent: 0 },
                { type: 'v2CutChat', start: '0', startType: 'value', end: '0', endType: 'value', indent: 0 },
                { type: 'v2SetVar', operator: '=', var: 'k', valueType: 'value', value: 'yes', indent: 0 },
                { type: 'v2SetDisplayState', valueType: 'value', value: 'shown', indent: 0 },
            ])],
        })
        const chat = makeChat({ message: [{ role: 'user', data: 'u' }] })
        const result = await runTrigger(ctx, char, 'display', { chat, displayMode: true, tempVars })
        expect(result!.chat.message.map((m) => m.data)).toEqual(['u'])
        expect(tempVars).toEqual({ k: 'yes' })
        expect(result!.displayData).toBe('shown')
    })
    it('V2 효과도 허용 목록 밖이면 건너뛰고 안이면 실행한다(request)', async () => {
        const { ctx } = makeTestTriggerContext()
        const tempVars: Record<string, string> = {}
        const char = makeCharacter({
            triggerscript: [trig('a', 'request', [
                { type: 'v2Impersonate', role: 'char', valueType: 'value', value: 'NO', indent: 0 },
                { type: 'v2SetDisplayState', valueType: 'value', value: 'NO', indent: 0 },
                { type: 'v2GetRequestStateLength', outputVar: 'n', indent: 0 },
            ])],
        })
        const result = await runTrigger(ctx, char, 'request', { chat: makeChat(), displayMode: true, tempVars, displayData: '[{"role":"user","content":"x"}]' })
        expect(result!.chat.message).toEqual([])
        expect(result!.displayData).toBe('[{"role":"user","content":"x"}]')
        expect(tempVars).toEqual({ n: '1' })
    })
    it('manual 모드는 거르지 않는다', async () => {
        const { ctx } = makeTestTriggerContext()
        const char = makeCharacter({ triggerscript: [trig('a', 'manual', [say('A')])] })
        const result = await runTrigger(ctx, char, 'manual', { chat: makeChat() })
        expect(result!.chat.message.length).toBe(1)
    })
})

describe('효과 이름이 Object.prototype 의 이름일 때', () => {
    // 원본 triggers.ts:1346 은 switch 라 맞는 case 가 없으면 아무 일도 하지 않는다
    const odd = ['__proto__', 'constructor', 'toString', 'hasOwnProperty', 'valueOf'].map((type) => ({ type }) as unknown as triggerEffect)
    it('건너뛰고 뒤의 효과를 이어서 실행한다', async () => {
        const { ctx, calls } = makeTestTriggerContext()
        const char = makeCharacter({ triggerscript: [trig('a', 'manual', [...odd, { type: 'setvar', operator: '=', var: 'a', value: '1' }])] })
        const result = await runTrigger(ctx, char, 'manual', { chat: makeChat() })
        expect(result!.chat.scriptstate).toEqual({ $a: '1' })
        expect(calls.log.filter((entry) => entry[0] !== 'setvar')).toEqual([])
    })
    it('display 모드에서는 허용 목록에 없어 건너뛴다', async () => {
        const { ctx } = makeTestTriggerContext()
        const char = makeCharacter({ triggerscript: [trig('a', 'display', odd)] })
        const result = await runTrigger(ctx, char, 'display', { chat: makeChat(), displayMode: true })
        expect(result!.chat.message).toEqual([])
    })
})

describe('abort', () => {
    it('displayMode 의 showAlert 는 undefined 로 끝나고 끝 처리를 하지 않는다', async () => {
        let tokenized = 0
        const { ctx, calls } = makeTestTriggerContext({ tokenize: async () => { tokenized++; return 1 } })
        const char = makeCharacter({
            lowLevelAccess: true,
            triggerscript: [trig('a', 'start', [
                { type: 'systemprompt', location: 'start', value: 'S' },
                { type: 'showAlert', alertType: 'normal', value: 'x', inputVar: '' },
            ])],
        })
        const result = await runTrigger(ctx, char, 'start', { chat: makeChat(), displayMode: true })
        expect(result).toBeUndefined()
        expect(tokenized).toBe(0)
        expect(calls.reloadGuiCount.count).toBe(0)
        expect(calls.messages).toEqual([])
    })
})

describe('끝 처리', () => {
    it('tokens 는 비어 있지 않은 세 위치를 차례로 센 합', async () => {
        const seen: string[] = []
        const { ctx } = makeTestTriggerContext({ tokenize: async (t) => { seen.push(t); return t.length } })
        const char = makeCharacter({
            triggerscript: [trig('a', 'start', [
                { type: 'systemprompt', location: 'promptend', value: 'CCC' },
                { type: 'systemprompt', location: 'start', value: 'A' },
                { type: 'systemprompt', location: 'historyend', value: 'BB' },
            ])],
        })
        const result = await runTrigger(ctx, char, 'start', { chat: makeChat() })
        expect(seen).toEqual(['A\n\n', 'BB\n\n', 'CCC\n\n'])
        expect(result!.tokens).toBe(3 + 4 + 5)
    })
    it('위치가 모두 비어 있으면 tokenize 를 부르지 않고 0', async () => {
        let called = 0
        const { ctx } = makeTestTriggerContext({ tokenize: async () => { called++; return 1 } })
        const char = makeCharacter({ triggerscript: [trig('a', 'start', [say('A')])] })
        const result = await runTrigger(ctx, char, 'start', { chat: makeChat() })
        expect(called).toBe(0)
        expect(result!.tokens).toBe(0)
    })
    it('변수가 바뀌었으면 DB 채팅의 scriptstate 를 복사해 넣고 화면을 다시 그린다', async () => {
        const { ctx, calls } = makeTestTriggerContext()
        const char = ctx.db.characters[0] as character
        char.triggerscript = [trig('a', 'start', [{ type: 'setvar', operator: '=', var: 'k', value: 'v' }])]
        const result = await runTrigger(ctx, char, 'start', { chat: makeChat() })
        expect(char.chats[0].scriptstate).toEqual({ $k: 'v' })
        expect(char.chats[0].scriptstate).not.toBe(result!.chat.scriptstate)
        expect(calls.reloadGuiCount.count).toBe(1)
    })
    it('변수가 바뀌지 않았으면 화면을 다시 그리지 않는다', async () => {
        const { ctx, calls } = makeTestTriggerContext()
        const char = makeCharacter({ triggerscript: [trig('a', 'start', [say('A')])] })
        await runTrigger(ctx, char, 'start', { chat: makeChat() })
        expect(calls.reloadGuiCount.count).toBe(0)
    })
    it('manual 이 아니면 트리거 id 를 이전 값으로 되돌린다', async () => {
        const { ctx, calls } = makeTestTriggerContext()
        calls.triggerIdValue.value = 'prev'
        let during: string | null = null
        ctx.parseCbs = (t) => { during = calls.triggerIdValue.value; return t }
        const char = makeCharacter({ triggerscript: [trig('a', 'start', [say('A')])] })
        await runTrigger(ctx, char, 'start', { chat: makeChat(), triggerId: 'T' })
        expect(during).toBe('T')
        expect(calls.triggerIdValue.value).toBe('prev')
    })
    it('manual 이면 되돌리지 않는다(중첩 runtrigger 뒤 id 가 null 로 남는다)', async () => {
        const { ctx, calls } = makeTestTriggerContext()
        calls.triggerIdValue.value = 'prev'
        const char = makeCharacter({
            triggerscript: [
                trig('outer', 'manual', [{ type: 'runtrigger', value: 'inner' }]),
                trig('inner', 'manual', [say('in')]),
            ],
        })
        await runTrigger(ctx, char, 'manual', { chat: makeChat(), manualName: 'outer', triggerId: 'T' })
        expect(calls.triggerIdValue.value).toBeNull()
    })
    it('결과는 원본의 필드 그대로', async () => {
        const { ctx } = makeTestTriggerContext()
        const char = makeCharacter({ triggerscript: [trig('a', 'start', [{ type: 'stop' }, { type: 'sendAIprompt' }])], lowLevelAccess: true })
        const temp = { a: 'b' }
        const result = await runTrigger(ctx, char, 'start', { chat: makeChat(), displayData: 'dd', tempVars: temp })
        expect(result).toEqual({
            additonalSysPrompt: { start: '', historyend: '', promptend: '' },
            chat: expect.anything(),
            tokens: 0,
            stopSending: true,
            sendAIprompt: true,
            displayData: 'dd',
            tempVars: temp,
        })
        expect(result!.tempVars).toBe(temp)
    })
})

describe('받은 객체의 다룸', () => {
    it('arg.recursiveCount 를 0 으로 채운다', async () => {
        const { ctx } = makeTestTriggerContext()
        const arg = { chat: makeChat() }
        await runTrigger(ctx, makeCharacter({ triggerscript: [trig('a', 'start', [])] }), 'start', arg)
        expect((arg as { recursiveCount?: number }).recursiveCount).toBe(0)
    })
    it('additonalSysPrompt 를 넘기면 같은 객체에 덧붙인다', async () => {
        const { ctx } = makeTestTriggerContext()
        const prompt: additonalSysPrompt = { start: 'pre', historyend: '', promptend: '' }
        const char = makeCharacter({ triggerscript: [trig('a', 'start', [{ type: 'systemprompt', location: 'start', value: 'X' }])] })
        const result = await runTrigger(ctx, char, 'start', { chat: makeChat(), additonalSysPrompt: prompt })
        expect(result!.additonalSysPrompt).toBe(prompt)
        expect(prompt.start).toBe('preX\n\n')
    })
    it('일반 모드에서는 char 와 chat 을 복사해서 쓴다', async () => {
        const { ctx } = makeTestTriggerContext()
        const char = makeCharacter({ triggerscript: [trig('a', 'start', [say('A')])] })
        const chat = makeChat()
        const result = await runTrigger(ctx, char, 'start', { chat })
        expect(result!.chat).not.toBe(chat)
        expect(chat.message).toEqual([])
        expect(char.triggerscript[0].lowLevelAccess).toBeUndefined()
    })
    it('displayMode 에서는 char 와 chat 을 복사하지 않는다', async () => {
        const { ctx } = makeTestTriggerContext()
        const char = makeCharacter({ lowLevelAccess: true, triggerscript: [trig('a', 'start', [say('A')])] })
        const chat = makeChat()
        const result = await runTrigger(ctx, char, 'start', { chat, displayMode: true })
        expect(result!.chat).toBe(chat)
        expect(chat.message.length).toBe(1)
        expect(char.triggerscript[0].lowLevelAccess).toBe(true)
    })
    it('chat 을 안 넘기면 char 의 현재 채팅을 복사해 쓴다', async () => {
        const { ctx } = makeTestTriggerContext()
        const char = makeCharacter({ triggerscript: [trig('a', 'start', [say('A')])] })
        char.chats[0].message.push({ role: 'user', data: 'u' })
        const result = await runTrigger(ctx, char, 'start', { chat: undefined as never })
        expect(result!.chat.message.map((m) => m.data)).toEqual(['u', 'A'])
        expect(char.chats[0].message.length).toBe(1)
    })
})

describe('createTriggerRunner', () => {
    it('같은 ctx 로 묶은 runTrigger 와 processMultiCommand 를 준다', async () => {
        const { ctx, calls } = makeTestTriggerContext()
        const char = ctx.db.characters[0] as character
        char.triggerscript = [trig('named', 'manual', [say('from-command')])]
        const runner = createTriggerRunner(ctx)
        // trigger 명령은 runTrigger 를 manual 로 부르고 결과 채팅을 DB 에 넣는다
        expect(await runner.processMultiCommand('trigger named')).toBeUndefined()
        expect(char.chats[0].message.map((m) => m.data)).toEqual(['from-command'])
        const result = await runner.runTrigger(char, 'manual', { chat: makeChat(), manualName: 'named' })
        expect(result!.chat.message.length).toBe(1)
        expect(calls.commits.count).toBe(0)
    })
})
