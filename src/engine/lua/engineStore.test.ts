import { expect, test } from 'vitest'
import { createLuaEngineStore } from './engineStore'

test('모드 이름마다 상태 하나', async () => {
  const store = createLuaEngineStore()
  const a = await store.getOrCreate('start')
  expect(await store.getOrCreate('start')).toBe(a)
  const b = await store.getOrCreate('input')
  expect(b).not.toBe(a)
  expect(b.mutex).not.toBe(a.mutex)
  expect(a.code).toBeUndefined()
  expect(await createLuaEngineStore().getOrCreate('start')).not.toBe(a)
})

// 원본 reference/src/ts/process/scriptings.ts:1271-1300: 이미 있으면 1번, 처음 만들 때는 Promise.resolve(state) 를 돌려주므로 3번 양보한다.
async function ticksUntilSettled(p: Promise<unknown>): Promise<number> {
  let settled = false
  void p.then(() => { settled = true })
  let ticks = 0
  while (!settled) {
    await Promise.resolve()
    ticks += 1
  }
  return ticks
}

test('이미 있는 모드는 1번, 처음 만드는 모드는 3번 양보한다', async () => {
  const store = createLuaEngineStore()
  const first = await ticksUntilSettled(store.getOrCreate('start'))
  const again = await ticksUntilSettled(store.getOrCreate('start'))
  // ticksUntilSettled 자신의 `await Promise.resolve()` 가 한 번씩 더 들어가므로 원본 양보 횟수와 같은 차이만 비교한다.
  expect(first - again).toBe(2)
})

test('같은 시점에 새 모드에 들어온 두 호출은 나중 호출이 먼저 상태를 받는다', async () => {
  const store = createLuaEngineStore()
  const order: string[] = []
  const a = store.getOrCreate('start').then(() => { order.push('A') })
  const b = store.getOrCreate('start').then(() => { order.push('B') })
  await Promise.all([a, b])
  expect(order).toEqual(['B', 'A'])
})
