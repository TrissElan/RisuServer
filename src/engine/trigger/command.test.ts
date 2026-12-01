import { describe, expect, it } from 'vitest'
import type { character } from '../../domain/character'
import type { TriggerRunner } from '../contracts/trigger'
import { processMultiCommand } from './command'
import { makeChat, makeCharacter, makeTestTriggerContext } from './trigger.testkit'
import type { TriggerContext } from './types'

// 기대값은 원본 reference/src/ts/process/command.ts 를 따라 손으로 구했다.
const noTrigger: TriggerRunner = async () => null

function setup(overrides: Partial<TriggerContext> = {}, answers: string[] = []) {
    const t = makeTestTriggerContext(overrides, { answers })
    const chat = () => (t.ctx.db.characters[0] as character).chats[0]
    return { ...t, chat, run: (cmd: string, runner: TriggerRunner = noTrigger) => processMultiCommand(t.ctx, runner, cmd) }
}

describe('나누기와 파이프', () => {
    it('따옴표 밖의 | 로 나누고 앞 결과를 {{pipe}} 로 받는다', async () => {
        const { run, calls } = setup()
        expect(await run('pass hello | echo {{pipe}}')).toBe('hello')
        expect(calls.messages).toEqual([{ kind: 'normal', msg: 'hello' }])
    })
    it('{{pipe}} 는 첫 번째만 바뀐다', async () => {
        const { run, calls } = setup()
        await run('pass a | echo {{pipe}} {{pipe}}')
        expect(calls.messages[0].msg).toBe('a {{pipe}}')
    })
    it('{{slot}} 도 첫 번째만, {{pipe}} 를 먼저 바꾼다', async () => {
        const { run, calls } = setup()
        await run('pass a | echo {{slot}} {{slot}}')
        expect(calls.messages[0].msg).toBe('a {{slot}}')
    })
    it('$ 특수 패턴이 그대로 replace 에 들어간다', async () => {
        const { run, calls } = setup()
        await run('pass $& | echo {{pipe}}')
        expect(calls.messages[0].msg).toBe('{{pipe}}')
    })
    it('인자가 비면 pipe 가 인자가 된다', async () => {
        const { run, calls } = setup()
        await run('pass x | echo')
        expect(calls.messages[0].msg).toBe('x')
    })
    it('따옴표 안의 | 는 나누지 않는다', async () => {
        const { run } = setup()
        expect(await run('pass "a|b"')).toBe('"a|b"')
    })
    it('나눈 조각과 pipe 를 로그로 남긴다', async () => {
        const { run, calls } = setup()
        await run('pass a | pass b')
        expect(calls.log.filter((l) => l[0] === 'debug').map((l) => l[1])).toEqual([['pass a ', ' pass b'], '', 'a'])
    })
    it('false 를 돌려주면 뒤 명령을 실행하지 않고 false', async () => {
        const { run, calls } = setup()
        expect(await run('nosuch | echo hi')).toBe(false)
        expect(calls.messages).toEqual([])
    })
    it('앞의 / 는 떼고, 이름 뒤 값이 없으면 빈 문자열', async () => {
        const { run } = setup()
        expect(await run('/pass')).toBe('')
    })
})

describe('STScript 호환 명령', () => {
    it('input 은 입력창 답을 pipe 로', async () => {
        const { run, calls } = setup({}, ['typed'])
        expect(await run('input Name?')).toBe('typed')
        expect(calls.log.find((l) => l[0] === 'input')![1]).toBe('Name?')
    })
    it('echo, popup 은 알림을 띄우고 pipe 를 돌려준다', async () => {
        const { run, calls } = setup()
        expect(await run('echo hi')).toBe('')
        expect(await run('popup yo')).toBe('')
        expect(calls.messages).toEqual([{ kind: 'normal', msg: 'hi' }, { kind: 'normal', msg: 'yo' }])
    })
    it('buttons 는 labels JSON 배열로 고르게 한다, 오류는 삼킨다', async () => {
        const a = setup({}, ['1'])
        expect(await a.run('buttons labels=["a","b"]')).toBe('1')
        expect(a.calls.log.find((l) => l[0] === 'select')![1]).toEqual(['a', 'b'])
        const b = setup()
        expect(await b.run('pass keep | buttons labels=notjson')).toBe('keep')
        const c = setup()
        expect(await c.run('pass keep | buttons labels={"a":1}')).toBe('keep')
        expect(c.calls.log.find((l) => l[0] === 'select')).toBeUndefined()
        const d = setup()
        expect(await d.run('pass keep | buttons')).toBe('keep')
    })
    it('setinput 은 false 로 멈춘다', async () => {
        const { run } = setup()
        expect(await run('setinput abc')).toBe(false)
    })
    it('speak 은 character 이면 말하게 하고 pipe 를 돌려준다', async () => {
        const { run, calls } = setup()
        expect(await run('speak hello there')).toBe('')
        const entry = calls.log.find((l) => l[0] === 'speak')!
        expect(entry[2]).toBe('hello there')
    })
    it('speak 은 group 이면 아무것도 하지 않고 pipe', async () => {
        const t = setup()
        t.ctx.db.characters[0] = { type: 'group', name: 'g', chats: [makeChat()], chatPage: 0 } as never
        expect(await t.run('speak hello')).toBe('')
        expect(t.calls.log.find((l) => l[0] === 'speak')).toBeUndefined()
    })
    it('len 은 JSON 배열의 길이, 아니면 pipe 그대로', async () => {
        const { run } = setup()
        expect(await run('len [1,2,3]')).toBe('3')
        expect(await run('pass keep | len {"a":1}')).toBe('keep')
        expect(await run('pass keep | len nojson')).toBe('keep')
    })
    it('? 는 도움말을 보이고 help 를 돌려준다', async () => {
        const { run, calls } = setup()
        expect(await run('?')).toBe('help')
        const msg = calls.messages[0]
        expect(msg.kind).toBe('markdown')
        expect(msg.msg.startsWith('\n            # /input [text]\n            - Show input dialog\n')).toBe(true)
        expect(msg.msg.endsWith('            # /?\n            - Show help\n            ')).toBe(true)
        expect(msg.msg).toContain('# /trigger [name]\n            - Run trigger\n')
    })
})

describe('채팅 고치기 명령', () => {
    it('send, sendas 는 메시지를 넣고 DB 저장을 알린다', async () => {
        const { run, chat, calls } = setup()
        await run('send hi there')
        await run('sendas reply')
        expect(chat().message).toEqual([{ role: 'user', data: 'hi there' }, { role: 'char', data: 'reply' }])
        expect(calls.commits.count).toBe(2)
    })
    it('comment 는 마지막 메시지 뒤에 Comment 블록을 붙이고, 메시지가 없으면 TypeError', async () => {
        const { run, chat, calls } = setup()
        await expect(run('comment note')).rejects.toThrow(TypeError)
        chat().message.push({ role: 'user', data: 'base' })
        await run('comment note')
        expect(chat().message[0].data).toBe('base<Comment>\nnote\n</Comment>')
        expect(calls.commits.count).toBe(1)
    })
    it('cut: 범위, 한 개(splice 라 지운 것만 남는다), chatId', async () => {
        const mk = () => ['a', 'b', 'c', 'd'].map((d) => ({ role: 'user' as const, data: d, chatId: 'id' + d }))
        const a = setup()
        a.chat().message = mk()
        await a.run('cut 1-3')
        expect(a.chat().message.map((m) => m.data)).toEqual(['b', 'c'])
        const b = setup()
        b.chat().message = mk()
        await b.run('cut 1')
        expect(b.chat().message.map((m) => m.data)).toEqual(['b'])
        const c = setup()
        c.chat().message = mk()
        await c.run('cut idc')
        expect(c.chat().message.map((m) => m.data)).toEqual(['a', 'b', 'd'])
        expect(a.calls.commits.count).toBe(1)
    })
    it('del 은 끝에서 size 개만 남긴다, 숫자가 아니면 아무것도 안 한다', async () => {
        const { run, chat, calls } = setup()
        chat().message = ['a', 'b', 'c'].map((d) => ({ role: 'user' as const, data: d }))
        await run('del x')
        expect(chat().message.length).toBe(3)
        expect(calls.commits.count).toBe(0)
        await run('del 2')
        expect(chat().message.map((m) => m.data)).toEqual(['b', 'c'])
        expect(calls.commits.count).toBe(1)
    })
    it('multisend 는 조각마다 메시지를 넣고 sendChat(-1)', async () => {
        const { run, chat, calls } = setup({ parseCbs: (t) => t.replace(/"/g, '') })
        expect(await run('multisend "a|||b"')).toBe('')
        expect(chat().message.map((m) => m.data)).toEqual(['a', 'b'])
        expect(calls.log.filter((l) => l[0] === 'sendChat')).toEqual([['sendChat', -1], ['sendChat', -1]])
    })
    it('multisend clear 는 조각마다 먼저 비운다', async () => {
        const { run, chat, calls } = setup({ parseCbs: (t) => t.replace(/"/g, '') })
        chat().message.push({ role: 'user', data: 'old' })
        await run('multisend "clear|||a|||b"')
        expect(chat().message.map((m) => m.data)).toEqual(['b'])
        expect(calls.log.filter((l) => l[0] === 'sendChat').length).toBe(2)
    })
})

describe('변수 명령', () => {
    it('setvar, addvar, getvar', async () => {
        const { run, chat, calls } = setup()
        expect(await run('setvar key=hp 10')).toBe('')
        expect(chat().scriptstate).toEqual({ $hp: '10' })
        expect(await run('addvar key=hp 5')).toBe('')
        expect(chat().scriptstate!.$hp).toBe('15')
        expect(await run('getvar key=hp')).toBe('15')
        expect(calls.commits.count).toBe(2)
    })
    it('addvar 는 없는 변수면 NaN 문자열', async () => {
        const { run, chat } = setup()
        await run('addvar key=none 5')
        expect(chat().scriptstate!.$none).toBe('NaN')
    })
    it('getvar 는 값이 없으면 TypeError', async () => {
        const { run } = setup()
        await expect(run('getvar key=none')).rejects.toThrow(TypeError)
    })
    it('named 인자도 CBS 로 해석한다', async () => {
        const { run, calls } = setup()
        await run('setvar key=K V')
        expect(calls.parsed).toEqual(['V', 'K'])
    })
})

describe('test_lorebook, trigger', () => {
    it('test_lorebook 은 활성 항목을 § 로 이어 알리고 JSON 을 돌려준다', async () => {
        const data = { actives: [{ prompt: 'p1' }, { prompt: 'p2' }], extra: 1 }
        const { run, calls } = setup({ loadLorebookPrompt: async () => data })
        expect(await run('test_lorebook')).toBe(JSON.stringify(data))
        expect(calls.messages).toEqual([{ kind: 'normal', msg: 'p1§p2' }])
    })
    it('trigger 는 manual 로 실행하고 결과 chat 을 복사해 넣는다, 돌려주는 값은 undefined', async () => {
        const result = makeChat({ name: 'result' })
        const seen: unknown[] = []
        const runner: TriggerRunner = async (_c, mode, arg) => {
            seen.push(mode, arg.manualName)
            return { chat: result, additonalSysPrompt: { start: '', historyend: '', promptend: '' }, tokens: 0, stopSending: false, sendAIprompt: false, displayData: undefined, tempVars: undefined }
        }
        const { run, chat } = setup()
        expect(await run('trigger my name', runner)).toBeUndefined()
        expect(seen).toEqual(['manual', 'my name'])
        expect(chat().name).toBe('result')
        expect(chat()).not.toBe(result)
    })
    it('trigger 결과가 없으면 채팅은 그대로', async () => {
        const { run, chat } = setup()
        const before = chat()
        expect(await run('trigger x')).toBeUndefined()
        expect(chat()).toBe(before)
    })
    it('group 이면 실행하지 않고 undefined', async () => {
        const t = setup()
        t.ctx.db.characters[0] = { type: 'group', name: 'g', chats: [makeChat()], chatPage: 0 } as never
        let called = false
        expect(await t.run('trigger x', async () => { called = true; return null })).toBeUndefined()
        expect(called).toBe(false)
    })
    it("trigger 뒤 pipe 는 undefined 로 이어져 다음 명령의 {{pipe}} 가 'undefined' 문자열이 된다", async () => {
        const { run, calls } = setup()
        await run('trigger x | echo {{pipe}}')
        expect(calls.messages).toEqual([{ kind: 'normal', msg: 'undefined' }])
    })
})

describe('캐릭터 지정', () => {
    it('선택된 캐릭터 번호를 쓸 때마다 다시 읽는다', async () => {
        const t = setup()
        t.ctx.db.characters.push(makeCharacter({ name: 'second' }))
        t.calls.selected.index = 1
        await t.run('send hi')
        expect((t.ctx.db.characters[1] as character).chats[0].message.length).toBe(1)
        expect((t.ctx.db.characters[0] as character).chats[0].message.length).toBe(0)
    })
})
