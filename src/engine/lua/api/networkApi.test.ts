import { describe, expect, test } from 'vitest'
import { createLuaRuntime } from '../runtime'
import { createTestDeps, createTestEnv } from '../lua.testkit'

// 원본: reference/src/ts/process/scriptings.ts:344-411
function setup(overrides = {}) {
  const deps = createTestDeps()
  const clock = { t: 1_000_000 }
  deps.clock = { now: () => clock.t }
  const runtime = createLuaRuntime(deps)
  const t = createTestEnv(overrides, [])
  const run = (code: string, arg: Record<string, unknown> = {}) =>
    runtime.runScripted(code, { char: {} as never, chat: { message: [] } as never, mode: 'start', lowLevelAccess: true, ...arg }, t.env)
  return { deps, clock, run, ...t }
}

const req = (url: string) => `onStart = async(function(id) return request(id, '${url}'):await() end)`

describe('request', () => {
  test('권한이 없으면 nil', async () => {
    const { run } = setup()
    const r = await run(req('https://example.com/'), { lowLevelAccess: false })
    expect(r.res ?? null).toBeNull()
  })

  test('정상: status 와 본문(키 순서 status, data)', async () => {
    const urls: string[] = []
    const { run } = setup({ http: { fetchNative: async (u: string) => { urls.push(u); return { status: 201, text: async () => 'body' } as unknown as Response } } })
    const r = await run(req('https://example.com/a'))
    expect(r.res).toBe('{"status":201,"data":"body"}')
    expect(urls).toEqual(['https://example.com/a'])
  })

  test('fetchNative 의 두 번째 인자는 { method: GET }', async () => {
    const args: unknown[] = []
    const { run } = setup({ http: { fetchNative: async (_u: string, a: unknown) => { args.push(a); return { status: 200, text: async () => '' } as unknown as Response } } })
    await run(req('https://example.com/a'))
    expect(args).toEqual([{ method: 'GET' }])
  })

  test('text() 가 reject 해도 internal error', async () => {
    const { run } = setup({ http: { fetchNative: async () => ({ status: 200, text: async () => { throw new Error('body') } }) as unknown as Response } })
    expect((await run(req('https://example.com/'))).res).toBe('{"status":400,"data":"internal error"}')
  })

  test('6번까지 허용하고 7번째는 429 (증가 없이)', async () => {
    const { run } = setup({ http: { fetchNative: async () => ({ status: 200, text: async () => 'ok' }) as unknown as Response } })
    const outs: string[] = []
    for (let i = 0; i < 8; i++) {
      outs.push((await run(req('https://example.com/'))).res)
    }
    expect(outs.slice(0, 6).every((o) => o === '{"status":200,"data":"ok"}')).toBe(true)
    expect(outs[6]).toBe('{"status":429,"data":"Too many requests. you can request 5 times per minute"}')
    expect(outs[7]).toBe(outs[6])
  })

  test('60초가 지나면 초기화된다', async () => {
    const { run, clock } = setup()
    for (let i = 0; i < 7; i++) await run(req('https://example.com/'))
    expect((await run(req('https://example.com/'))).res).toContain('429')
    clock.t += 60000
    expect((await run(req('https://example.com/'))).res).toContain('429')
    clock.t += 1
    expect((await run(req('https://example.com/'))).res).toBe('{"status":200,"data":""}')
  })

  test('120자 초과는 413, 120자는 통과', async () => {
    const { run } = setup()
    const ok = 'https://e.com/' + 'a'.repeat(120 - 14)
    expect(ok.length).toBe(120)
    expect((await run(req(ok))).res).toBe('{"status":200,"data":""}')
    expect((await run(req(ok + 'a'))).res).toBe('{"status":413,"data":"URL to large. max is 120 characters"}')
  })

  test('https 가 아니면 400', async () => {
    const { run } = setup()
    expect((await run(req('http://example.com/'))).res).toBe('{"status":400,"data":"Only https requests are allowed"}')
  })

  test('막힌 주소는 400 과 문구', async () => {
    const { run } = setup()
    for (const url of ['https://realm.risuai.net/x', 'https://risuai.net', 'https://risuai.xyz/a']) {
      expect((await run(req(url))).res).toBe(`{"status":400,"data":"request to ${url} is not allowed"}`)
    }
  })

  test('fetchNative 가 예외를 던지면 internal error', async () => {
    const { run } = setup({ http: { fetchNative: async () => { throw new Error('net') } } })
    expect((await run(req('https://example.com/'))).res).toBe('{"status":400,"data":"internal error"}')
  })

  test('주소 검사에 걸려도 횟수는 센다', async () => {
    const urls: string[] = []
    const { run } = setup({ http: { fetchNative: async (u: string) => { urls.push(u); return { status: 200, text: async () => '' } as unknown as Response } } })
    for (let i = 0; i < 6; i++) await run(req('http://bad.example/'))
    const r = await run(req('https://example.com/'))
    expect(r.res).toContain('429')
    expect(urls).toEqual([])
  })

  test('권한이 없는 호출은 횟수를 세지 않는다', async () => {
    const { run } = setup()
    for (let i = 0; i < 10; i++) await run(req('https://example.com/'), { lowLevelAccess: false })
    expect((await run(req('https://example.com/'))).res).toBe('{"status":200,"data":""}')
  })
})
