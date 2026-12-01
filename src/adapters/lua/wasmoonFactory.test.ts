import { expect, test } from 'vitest'
import { createWasmoonFactoryProvider } from './wasmoonFactory'

const options = { injectObjects: true, enableProxy: false }

test('엔진을 만들어 Lua 코드를 실행한다', async () => {
  const engine = await createWasmoonFactoryProvider().createFactory().createEngine(options)
  expect(await engine.doString('return 1+2')).toBe(3)
  engine.global.close()
})

test('mountFile 한 파일을 require 할 수 있다', async () => {
  const factory = createWasmoonFactoryProvider().createFactory()
  await factory.mountFile('mod.lua', 'return { x = 5 }')
  const engine = await factory.createEngine(options)
  expect(await engine.doString("return require('mod').x")).toBe(5)
  engine.global.close()
})

test('global.set 한 JS 함수를 Lua 에서 부를 수 있고 global.get 으로 Lua 값을 읽는다', async () => {
  const engine = await createWasmoonFactoryProvider().createFactory().createEngine(options)
  engine.global.set('double', (a: number) => a * 2)
  expect(await engine.doString('return double(4)')).toBe(8)
  await engine.doString('function hello(n) return "hi " .. n end')
  const hello = engine.global.get('hello') as (n: string) => string
  expect(hello('a')).toBe('hi a')
  expect(engine.global.get('nothing')).toBeNull()
  engine.global.close()
})

test('close 뒤에는 코드를 실행할 수 없다', async () => {
  const engine = await createWasmoonFactoryProvider().createFactory().createEngine(options)
  engine.global.close()
  await expect(engine.doString('return 1')).rejects.toBeDefined()
})
