import { describe, expect, test } from 'vitest'
import { createLuaRuntime } from '../runtime'
import { createTestDeps, createTestEnv } from '../lua.testkit'

// 원본: reference/src/ts/process/scriptings.ts:413-431
function setup(characters: unknown[], overrides = {}) {
  const deps = createTestDeps()
  const runtime = createLuaRuntime(deps)
  const t = createTestEnv(overrides, characters)
  const run = (code: string, arg: Record<string, unknown> = {}) =>
    runtime.runScripted(code, { char: characters[0] as never, chat: { message: [] } as never, mode: 'start', ...arg }, t.env)
  return { deps, runtime, run, ...t }
}

const person = () => ({ type: 'character', name: 'N', desc: 'D', firstMessage: 'F', backgroundHTML: 'B', image: '', chats: [], chatPage: 0 })

describe('generateImage', () => {
  const wrap = (body: string) => `onStart = async(function(id) ${body} end)`

  test('권한이 없으면 nil', async () => {
    const { run } = setup([person()])
    const r = await run(wrap(`return generateImage(id, 'p'):await()`))
    expect(r.res ?? null).toBeNull()
  })

  test('orientation 오류', async () => {
    const { run } = setup([person()])
    const r = await run(wrap(`return generateImage(id, 'p', '', { orientation = 'square' }):await()`), { lowLevelAccess: true })
    expect(r.res).toBe('Error: Image orientation must be landscape or portrait, received square')
  })

  test('생성 실패', async () => {
    const { run } = setup([person()])
    const r = await run(wrap(`return generateImage(id, 'p'):await()`), { lowLevelAccess: true })
    expect(r.res).toBe('Error: Image generation failed')
  })

  test('성공: name 과 options 통째로, 엔진을 만든 호출의 char 를 넘긴다', async () => {
    const calls: unknown[][] = []
    const writes: unknown[] = []
    const other = { type: 'character', name: 'creator' }
    const { run } = setup([person()], {
      generateAIImage: async (...args: unknown[]) => { calls.push(args); return 'data:image/png;base64,AA' },
      inlays: { get: async () => null, writeFromBytes: async () => '', writeFromSource: async (src: string, a: unknown) => { writes.push([src, a]); return 'IMG' } },
    })
    const code = wrap(`return generateImage(id, 'prompt', 'neg', { orientation = 'portrait', name = 'nm' }):await()`)
    const r = await run(code, { lowLevelAccess: true, char: other })
    expect(r.res).toBe('{{inlay::IMG}}')
    expect(calls[0][0]).toBe('prompt')
    expect(calls[0][1]).toBe(other)
    expect(calls[0][2]).toBe('neg')
    expect(calls[0][3]).toBe('inlay')
    expect(calls[0][4]).toEqual({ orientation: 'portrait', name: 'nm' })
    expect(writes).toEqual([['data:image/png;base64,AA', { name: 'nm' }]])
    // 두 번째 호출에 다른 char 를 넘겨도 엔진을 만든 호출의 char
    await run(code, { lowLevelAccess: true, char: { type: 'character', name: 'second' } })
    expect(calls[1][1]).toBe(other)
  })

  test('name 이 비어 있으면 undefined', async () => {
    const writes: unknown[] = []
    const { run } = setup([person()], {
      generateAIImage: async () => 'src',
      inlays: { get: async () => null, writeFromBytes: async () => '', writeFromSource: async (_s: string, a: unknown) => { writes.push(a); return 'I' } },
    })
    await run(wrap(`return generateImage(id, 'p', '', { name = '' }):await()`), { lowLevelAccess: true })
    expect(writes).toEqual([{ name: undefined }])
  })
})
