import { beforeEach, describe, expect, test, vi } from 'vitest'
import type { triggerscript } from '../../domain/script'
import type { LuaRuntimeParts } from './runScripted'
import { runLuaEditTrigger, runLuaInteractionTrigger } from './triggers'
import { createTestEnv } from './lua.testkit'

// runScripted 를 가짜로 바꿔 넘겨 받은 인자를 확인한다(Lua 를 실제로 도는 확인은 triggersLua.test.ts).
const runScriptedMock = vi.hoisted(() => vi.fn())
vi.mock('./runScripted', () => ({ runScripted: runScriptedMock }))

const rt = {} as LuaRuntimeParts
const lua = (code: string, lowLevelAccess?: boolean): triggerscript => ({
  comment: '', type: 'manual', conditions: [], effect: [{ type: 'triggerlua', code }], lowLevelAccess,
})
const other: triggerscript = { comment: '', type: 'manual', conditions: [], effect: [{ type: 'triggercode', code: 'x' }] }
const empty: triggerscript = { comment: '', type: 'manual', conditions: [], effect: [] }

beforeEach(() => {
  runScriptedMock.mockReset()
})

describe('runLuaEditTrigger (원본 scriptings.ts:1478-1519)', () => {
  test('모드 이름을 바꿔 넘긴다', async () => {
    runScriptedMock.mockResolvedValue({ res: undefined })
    const { env } = createTestEnv()
    const char = { type: 'character', triggerscript: [lua('c')] } as never
    await runLuaEditTrigger(rt, char, 'editinput', 'a', undefined, env)
    await runLuaEditTrigger(rt, char, 'editoutput', 'a', undefined, env)
    await runLuaEditTrigger(rt, char, 'editdisplay', 'a', undefined, env)
    await runLuaEditTrigger(rt, char, 'editRequest', 'a', undefined, env)
    expect(runScriptedMock.mock.calls.map((c) => c[2].mode)).toEqual(['editInput', 'editOutput', 'editDisplay', 'editRequest'])
  })

  test('editprocess 는 content 를 그대로 돌려주고 Lua 를 부르지 않는다', async () => {
    const { env } = createTestEnv()
    const content = [{ role: 'user', content: 'x' }] as never
    const char = { type: 'character', triggerscript: [lua('c')] } as never
    expect(await runLuaEditTrigger(rt, char, 'editprocess', content, undefined, env)).toBe(content)
    expect(runScriptedMock).not.toHaveBeenCalled()
  })

  test('그룹은 모듈 트리거만 쓰고, 캐릭터는 자기 트리거 뒤에 모듈 트리거를 잇는다', async () => {
    runScriptedMock.mockResolvedValue({ res: undefined })
    const { env } = createTestEnv({ getModuleTriggers: () => [lua('module')] })
    await runLuaEditTrigger(rt, { type: 'group', triggerscript: [lua('own')] } as never, 'editInput', 'a', undefined, env)
    expect(runScriptedMock.mock.calls.map((c) => c[1])).toEqual(['module'])
    runScriptedMock.mockClear()
    await runLuaEditTrigger(rt, { type: 'character', triggerscript: [lua('own'), other, empty] } as never, 'editInput', 'a', undefined, env)
    expect(runScriptedMock.mock.calls.map((c) => c[1])).toEqual(['own', 'module'])
  })

  test('char.triggerscript 의 lowLevelAccess 가 제자리에서 false 로 바뀌고, 모듈 트리거는 건드리지 않는다', async () => {
    runScriptedMock.mockResolvedValue({ res: undefined })
    const moduleTrigger = lua('module', true)
    const { env, mutated } = createTestEnv({ getModuleTriggers: () => [moduleTrigger] })
    const own = lua('own', true)
    const char = { type: 'character', triggerscript: [own] } as never
    await runLuaEditTrigger(rt, char, 'editInput', 'a', undefined, env)
    expect(own.lowLevelAccess).toBe(false)
    expect(moduleTrigger.lowLevelAccess).toBe(true)
    expect(mutated).toEqual(['character'])
  })

  test('runScripted 에 char, lowLevelAccess false, mode, data, meta, env 를 넘긴다', async () => {
    runScriptedMock.mockResolvedValue({ res: undefined })
    const { env } = createTestEnv()
    const char = { type: 'character', triggerscript: [lua('own')] } as never
    await runLuaEditTrigger(rt, char, 'editInput', 'a', { m: 1 }, env)
    expect(runScriptedMock).toHaveBeenCalledWith(rt, 'own', { char, lowLevelAccess: false, mode: 'editInput', data: 'a', meta: { m: 1 } }, env)
  })

  test('결과가 있으면 다음 트리거가 이어 받고 null, undefined 이면 이전 값을 유지한다', async () => {
    const { env } = createTestEnv()
    const char = { type: 'character', triggerscript: [lua('1'), lua('2'), lua('3'), lua('4')] } as never
    runScriptedMock
      .mockResolvedValueOnce({ res: 'a1' })
      .mockResolvedValueOnce({ res: null })
      .mockResolvedValueOnce({ res: undefined })
      .mockResolvedValueOnce({ res: 'a4' })
    expect(await runLuaEditTrigger(rt, char, 'editInput', 'a', undefined, env)).toBe('a4')
    expect(runScriptedMock.mock.calls.map((c) => c[2].data)).toEqual(['a', 'a1', 'a1', 'a1'])
  })

  test('오류가 나면 content 를 돌려준다', async () => {
    runScriptedMock.mockRejectedValue(new Error('x'))
    const { env } = createTestEnv()
    const char = { type: 'character', triggerscript: [lua('1')] } as never
    expect(await runLuaEditTrigger(rt, char, 'editInput', 'orig', undefined, env)).toBe('orig')
  })

  test('triggerscript 가 없는 simple 캐릭터는 오류로 삼켜져 content 를 돌려준다', async () => {
    const { env } = createTestEnv()
    const char = { type: 'simple', customscript: [], chaId: 'x' } as never
    expect(await runLuaEditTrigger(rt, char, 'editInput', 'orig', undefined, env)).toBe('orig')
    expect(runScriptedMock).not.toHaveBeenCalled()
  })
})

describe('runLuaInteractionTrigger (원본 scriptings.ts:1521-1546)', () => {
  test('button 은 onButtonClick, form 은 onFormSubmit 으로 부르고 triggerKey 를 data 로 넘긴다', async () => {
    runScriptedMock.mockResolvedValue({ res: 1 })
    const { env } = createTestEnv()
    const char = { type: 'character', triggerscript: [lua('c')] } as never
    await runLuaInteractionTrigger(rt, 'button', char, 'key', { a: 1 }, env)
    await runLuaInteractionTrigger(rt, 'form', char, 'key', undefined, env)
    expect(runScriptedMock.mock.calls[0][2]).toEqual({ char, data: 'key', lowLevelAccess: false, meta: { a: 1 }, mode: 'onButtonClick' })
    expect(runScriptedMock.mock.calls[1][2].mode).toBe('onFormSubmit')
  })

  test('마지막 결과를 돌려주고, 트리거가 없으면 undefined', async () => {
    const { env } = createTestEnv()
    const char = { type: 'character', triggerscript: [lua('1'), other, lua('2')] } as never
    runScriptedMock.mockResolvedValueOnce({ res: 'one' }).mockResolvedValueOnce({ res: 'two' })
    expect(await runLuaInteractionTrigger(rt, 'button', char, 'k', undefined, env)).toEqual({ res: 'two' })
    expect(await runLuaInteractionTrigger(rt, 'button', { type: 'character', triggerscript: [] } as never, 'k', undefined, env)).toBeUndefined()
  })

  test('캐릭터의 lowLevelAccess 를 자기 트리거에 반영하고 저장된 트리거는 바꾸지 않는다', async () => {
    runScriptedMock.mockResolvedValue({ res: 1 })
    const { env } = createTestEnv()
    const own = lua('own')
    await runLuaInteractionTrigger(rt, 'button', { type: 'character', lowLevelAccess: true, triggerscript: [own] } as never, 'k', undefined, env)
    await runLuaInteractionTrigger(rt, 'button', { type: 'character', triggerscript: [own] } as never, 'k', undefined, env)
    await runLuaInteractionTrigger(rt, 'button', { type: 'simple', triggerscript: [own] } as never, 'k', undefined, env)
    expect(runScriptedMock.mock.calls.map((c) => c[2].lowLevelAccess)).toEqual([true, false, false])
    expect(own.lowLevelAccess).toBeUndefined()
  })

  test('모듈 트리거의 lowLevelAccess 는 값 그대로', async () => {
    runScriptedMock.mockResolvedValue({ res: 1 })
    const { env } = createTestEnv({ getModuleTriggers: () => [lua('m1', true), lua('m2')] })
    await runLuaInteractionTrigger(rt, 'button', { type: 'character', lowLevelAccess: false, triggerscript: [] } as never, 'k', undefined, env)
    expect(runScriptedMock.mock.calls.map((c) => c[2].lowLevelAccess)).toEqual([true, undefined])
  })

  test('오류는 다시 던진다', async () => {
    runScriptedMock.mockRejectedValue(new Error('boom'))
    const { env } = createTestEnv()
    const char = { type: 'character', triggerscript: [lua('1')] } as never
    await expect(runLuaInteractionTrigger(rt, 'button', char, 'k', undefined, env)).rejects.toThrow('boom')
  })

  test('triggerscript 가 없으면 TypeError', async () => {
    const { env } = createTestEnv()
    const char = { type: 'simple', customscript: [], chaId: 'x' } as never
    await expect(runLuaInteractionTrigger(rt, 'button', char, 'k', undefined, env)).rejects.toBeInstanceOf(TypeError)
  })
})
