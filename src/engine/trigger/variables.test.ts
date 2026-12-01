import { describe, expect, it } from 'vitest'
import { makeChat, makeTestRun, makeTestTriggerContext } from './trigger.testkit'

// 기대값은 원본 reference/src/ts/process/triggers.ts:1102-1232 를 따라 손으로 구했다.
describe('getVar 우선순위', () => {
    it('지역 변수 → scriptstate → defaultVariables(앞의 것 우선) → null', () => {
        const { ctx } = makeTestTriggerContext()
        const chat = makeChat({ scriptstate: { $a: 'state', $n: 3, $b: true, $z: 0 } })
        const run = makeTestRun(ctx, { chat, defaultVariables: [['d', 'first'], ['d', 'second'], ['a', 'def']] })
        // scriptstate 가 defaultVariables 보다 앞
        expect(run.vars.getVar('a')).toBe('state')
        // 숫자·참거짓·0 은 toString
        expect(run.vars.getVar('n')).toBe('3')
        expect(run.vars.getVar('b')).toBe('true')
        expect(run.vars.getVar('z')).toBe('0')
        // defaultVariables 에서 처음 맞는 키(캐릭터 것이 템플릿보다 앞에 오도록 이어 붙이는 것은 runTrigger 가 한다)
        expect(run.vars.getVar('d')).toBe('first')
        expect(run.vars.getVar('none')).toBe('null')
        // 지역 변수가 가장 앞
        run.vars.declareLocalVar('a', 'local', 0)
        expect(run.vars.getVar('a')).toBe('local')
    })
    it('displayMode 에서는 defaultVariables 다음에 tempVars, 그 다음 null', () => {
        const { ctx } = makeTestTriggerContext()
        const run = makeTestRun(ctx, { arg: { displayMode: true }, tempVars: { t: 'temp', d: 'tempd' }, defaultVariables: [['d', 'def']] })
        expect(run.vars.getVar('t')).toBe('temp')
        expect(run.vars.getVar('d')).toBe('def')
        expect(run.vars.getVar('x')).toBe('null')
    })
    it('displayMode 가 아니면 tempVars 를 보지 않는다', () => {
        const { ctx } = makeTestTriggerContext()
        const run = makeTestRun(ctx, { tempVars: { t: 'temp' } })
        expect(run.vars.getVar('t')).toBe('null')
    })
})

describe('지역 변수', () => {
    it('안쪽 indent 에서 쓰면 바깥 indent 에 이미 있는 곳에 쓰고, 같은 값이면 false', () => {
        const { ctx } = makeTestTriggerContext()
        const run = makeTestRun(ctx)
        run.vars.setCurrentIndent(0)
        run.vars.declareLocalVar('v', 'outer', 0)
        run.vars.setCurrentIndent(2)
        expect(run.vars.getVar('v')).toBe('outer')
        expect(run.vars.setVar('v', 'changed')).toBe(true)
        expect(run.vars.setVar('v', 'changed')).toBe(false)
        run.vars.clearLocalVarsAtIndent(2)
        // indent 0 에 쓰였으므로 지워지지 않는다
        expect(run.vars.getVar('v')).toBe('changed')
        run.vars.clearLocalVarsAtIndent(0)
        expect(run.vars.getVar('v')).toBe('null')
    })
    it('clearLocalVarsAtIndent 는 그 indent 이상만 지운다', () => {
        const { ctx } = makeTestTriggerContext()
        const run = makeTestRun(ctx)
        run.vars.declareLocalVar('a', '1', 0)
        run.vars.declareLocalVar('b', '2', 1)
        run.vars.declareLocalVar('c', '3', 3)
        run.vars.setCurrentIndent(5)
        run.vars.clearLocalVarsAtIndent(2)
        expect(run.vars.getVar('a')).toBe('1')
        expect(run.vars.getVar('b')).toBe('2')
        expect(run.vars.getVar('c')).toBe('null')
    })
    it("값이 null 이면 'null' 로 대체한다", () => {
        const { ctx } = makeTestTriggerContext()
        const run = makeTestRun(ctx)
        run.vars.declareLocalVar('a', null as unknown as string, 0)
        expect(run.vars.getVar('a')).toBe('null')
    })
})

describe('setVar', () => {
    it('displayMode 에서는 tempVars 에만 쓰고 같은 값이면 false', () => {
        const { ctx } = makeTestTriggerContext()
        const temp: Record<string, string> = {}
        const chat = makeChat()
        const run = makeTestRun(ctx, { chat, arg: { displayMode: true, tempVars: temp } })
        expect(run.vars.setVar('k', 'v')).toBe(true)
        expect(run.vars.setVar('k', 'v')).toBe(false)
        expect(temp.k).toBe('v')
        expect(chat.scriptstate).toBeUndefined()
        expect(run.vars.varChanged).toBe(false)
    })
    it('일반 setVar 는 chat.scriptstate 와 DB 세 자리에 서로 다른 복사본으로 들어가고 varChanged 가 참', () => {
        const { ctx } = makeTestTriggerContext()
        const dbChat = ctx.db.characters[0].chats[0]
        const chat = makeChat()
        const run = makeTestRun(ctx, { chat })
        expect(run.vars.varChanged).toBe(false)
        expect(run.vars.setVar('k', 'v')).toBe(true)
        expect(run.vars.varChanged).toBe(true)
        expect(chat.scriptstate).toEqual({ $k: 'v' })
        expect(dbChat.scriptstate).toEqual({ $k: 'v' })
        // DB 쪽에 쓴 값은 실행 중 복사본에 가지 않는다
        expect(dbChat.scriptstate).not.toBe(chat.scriptstate)
        dbChat.scriptstate!.other = 'x'
        expect(chat.scriptstate).toEqual({ $k: 'v' })
    })
    it('같은 값이면 false 이고 varChanged 는 그대로', () => {
        const { ctx } = makeTestTriggerContext()
        const run = makeTestRun(ctx, { chat: makeChat({ scriptstate: { $k: 'v' } }) })
        expect(run.vars.setVar('k', 'v')).toBe(false)
        expect(run.vars.varChanged).toBe(false)
    })
    it('DB 에 채팅이 없으면 원본처럼 TypeError', () => {
        const { ctx } = makeTestTriggerContext()
        const run = makeTestRun(ctx)
        ctx.db.characters[0].chats[0] = undefined as never
        expect(() => run.vars.setVar('k', 'v')).toThrow(TypeError)
    })
})
