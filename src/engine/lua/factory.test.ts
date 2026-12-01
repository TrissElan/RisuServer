import { expect, test, vi } from 'vitest'
import type { LuaFactoryLike, LuaFactoryProvider } from '../../ports/luaRuntime'
import { createLuaFactoryHolder } from './factory'
import { createTestDeps } from './lua.testkit'

function fakeProvider(mountFile: LuaFactoryLike['mountFile']) {
  const factory: LuaFactoryLike = { mountFile, createEngine: async () => { throw new Error('unused') } }
  const createFactory = vi.fn(() => factory)
  const provider: LuaFactoryProvider = { createFactory }
  return { provider, createFactory, factory }
}

test('한 번 만들면 그대로 돌려준다', async () => {
  const mount = vi.fn(async () => undefined)
  const { provider, createFactory, factory } = fakeProvider(mount)
  const holder = createLuaFactoryHolder(createTestDeps({ factories: provider }))
  expect(await holder.ensure()).toBe(factory)
  expect(await holder.ensure()).toBe(factory)
  expect(createFactory).toHaveBeenCalledTimes(1)
  expect(mount).toHaveBeenCalledTimes(1)
})

test('동시에 불러도 한 번만 만든다', async () => {
  const { provider, createFactory, factory } = fakeProvider(async () => undefined)
  const holder = createLuaFactoryHolder(createTestDeps({ factories: provider }))
  const [a, b] = await Promise.all([holder.ensure(), holder.ensure()])
  expect(a).toBe(factory)
  expect(b).toBe(factory)
  expect(createFactory).toHaveBeenCalledTimes(1)
})

test('만들기에 실패하면 첫 호출은 reject, 기다리던 호출은 undefined, 다음 호출은 다시 시도한다', async () => {
  let n = 0
  const { provider, createFactory, factory } = fakeProvider(async () => { if (n++ === 0) throw new Error('mount fail') })
  const holder = createLuaFactoryHolder(createTestDeps({ factories: provider }))
  const first = holder.ensure()
  const second = holder.ensure()
  await expect(first).rejects.toThrow('mount fail')
  expect(await second).toBeUndefined()
  expect(await holder.ensure()).toBe(factory)
  expect(createFactory).toHaveBeenCalledTimes(2)
})
