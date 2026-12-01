import { expect, test } from 'vitest'
import type { triggerscript } from '../../domain/script'
import { createLuaRuntime } from './runtime'
import { createTestDeps, createTestEnv } from './lua.testkit'

// 진짜 Lua 로 트리거 두 함수를 도는 확인
const lua = (code: string): triggerscript => ({ comment: '', type: 'manual', conditions: [], effect: [{ type: 'triggerlua', code }] })

test('runLuaEditTrigger: 모드 이름을 바꾸고 결과를 이어 받는다', async () => {
  const runtime = createLuaRuntime(createTestDeps())
  const { env } = createTestEnv()
  const char = {
    type: 'character',
    triggerscript: [
      lua(`listenEdit('editInput', function(id, v) return v .. '1' end)`),
      lua(`listenEdit('editInput', function(id, v) return v .. '2' end)`),
    ],
  } as never
  expect(await runtime.runLuaEditTrigger(char, 'editinput', 'a', {}, env)).toBe('a12')
})

test('runLuaEditTrigger: 문법 오류가 있으면 content 를 돌려준다', async () => {
  const runtime = createLuaRuntime(createTestDeps())
  const { env } = createTestEnv()
  const char = { type: 'character', triggerscript: [lua('function (')] } as never
  expect(await runtime.runLuaEditTrigger(char, 'editInput', 'a', {}, env)).toBe('a')
})

test('runLuaInteractionTrigger: 버튼과 폼', async () => {
  const runtime = createLuaRuntime(createTestDeps())
  const { env } = createTestEnv({}, [{ type: 'character', chatPage: 0, chats: [{ message: [] }] }])
  const char = {
    type: 'character',
    triggerscript: [lua(`
      function onButtonClick(id, data) return 'button:' .. data end
      function onFormSubmit(id, data, meta) return 'form:' .. data .. ':' .. meta end
    `)],
  } as never
  const button = await runtime.runLuaInteractionTrigger('button', char, 'k', undefined, env)
  expect(button?.res).toBe('button:k')
  const form = await runtime.runLuaInteractionTrigger('form', char, 'k', { a: 1 }, env)
  expect(form?.res).toBe('form:k:{"a":1}')
})
