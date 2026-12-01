import { describe, expect, test } from 'vitest'
import { createLuaRuntime } from '../runtime'
import type { ModelModeExtended, RequestChatData, requestDataArgument, requestDataResponse } from '../../contracts/llmRequest'
import { createTestDeps, createTestEnv } from '../lua.testkit'

// 원본: reference/src/ts/process/scriptings.ts:335-342,535-678,897-1014
function setup(response: requestDataResponse | (() => requestDataResponse) = { type: 'success', result: 'out' }, overrides = {}) {
  const deps = createTestDeps()
  const runtime = createLuaRuntime(deps)
  const calls: { arg: requestDataArgument; mode: ModelModeExtended }[] = []
  const requestChatData: RequestChatData = async (arg, mode) => {
    calls.push({ arg, mode })
    return typeof response === 'function' ? response() : response
  }
  const t = createTestEnv({ requestChatData, ...overrides }, [])
  const run = (code: string, arg: Record<string, unknown> = {}) =>
    runtime.runScripted(code, { char: {} as never, chat: { message: [] } as never, mode: 'start', lowLevelAccess: true, ...arg }, t.env)
  return { deps, calls, run, ...t }
}

const wrap = (body: string) => `onStart = async(function(id) ${body} end)`

function streamOf(chunks: Record<string, string>[], failAfter?: Error): ReadableStream<Record<string, string>> {
  let i = 0
  return new ReadableStream({
    pull(controller) {
      if (i < chunks.length) {
        controller.enqueue(chunks[i++])
      } else if (failAfter) {
        controller.error(failAfter)
      } else {
        controller.close()
      }
    },
  })
}

describe('LLMMain', () => {
  test('권한이 없으면 nil', async () => {
    const { run, calls } = setup()
    const r = await run(wrap(`return LLMMain(id, '[]'):await()`), { lowLevelAccess: false })
    expect(r.res ?? null).toBeNull()
    expect(calls).toEqual([])
  })

  test('권한이 없어도 잘못된 JSON 이면 오류', async () => {
    const { run, deps } = setup()
    await run(wrap(`return LLMMain(id, '{bad'):await()`), { lowLevelAccess: false })
    expect(deps.logger.errors.length).toBe(1)
    expect(String(deps.logger.errors[0][0])).toMatch(/JSON|token/i)
  })

  test('역할 바꾸기와 요청 모양(키 순서 그대로), model 모드', async () => {
    const { run, calls } = setup()
    const prompt = [
      { role: 'system', content: 'a' }, { role: 'sys', content: 'b' }, { role: 'user', content: 'c' },
      { role: 'assistant', content: 'd' }, { role: 'bot', content: 'e' }, { role: 'char', content: 'f' },
      { role: 'whatever', content: 'g' }, { role: 'user' },
    ]
    const r = await run(wrap(`return LLMMain(id, '${JSON.stringify(prompt)}'):await()`))
    expect(r.res).toBe('{"success":true,"result":"out"}')
    expect(calls.length).toBe(1)
    expect(calls[0].mode).toBe('model')
    expect(calls[0].arg.formated.map((m) => m.role)).toEqual(['system', 'system', 'user', 'assistant', 'assistant', 'assistant', 'assistant', 'user'])
    expect(calls[0].arg.formated.map((m) => m.content)).toEqual(['a', 'b', 'c', 'd', 'e', 'f', 'g', ''])
    expect(Object.keys(calls[0].arg)).toEqual(['formated', 'bias', 'useStreaming', 'forceStreaming', 'noMultiGen'])
    expect(calls[0].arg).toMatchObject({ bias: {}, useStreaming: false, forceStreaming: false, noMultiGen: true })
  })

  test('멀티모달: assistant 는 inlayeddata 만, 나머지는 모두. 태그는 지운다', async () => {
    const gets: string[] = []
    const { run, calls } = setup(undefined, {
      inlays: {
        writeFromSource: async () => '', writeFromBytes: async () => '',
        get: async (i: string) => { gets.push(i); return i === 'none' ? null : { type: 'image', data: 'B64-' + i, width: 1, height: 2 } },
      },
    })
    const prompt = [
      { role: 'user', content: 'x{{inlay::u1}}y{{inlayed::u2}}{{inlayeddata::none}}' },
      { role: 'assistant', content: 'p{{inlay::a1}}{{inlayed::a2}}{{inlayeddata::a3}}q' },
      { role: 'user', content: 'plain' },
    ]
    await run(wrap(`return LLMMain(id, '${JSON.stringify(prompt)}', true):await()`))
    const f = calls[0].arg.formated
    expect(f[0].content).toBe('xy')
    expect(f[1].content).toBe('pq')
    expect(gets).toEqual(['u1', 'u2', 'none', 'a3'])
    expect(f[0].multimodals).toEqual([
      { type: 'image', base64: 'B64-u1', width: 1, height: 2 },
      { type: 'image', base64: 'B64-u2', width: 1, height: 2 },
      { type: undefined, base64: undefined, width: undefined, height: undefined },
    ])
    expect(f[1].multimodals).toEqual([{ type: 'image', base64: 'B64-a3', width: 1, height: 2 }])
    expect(f[2].multimodals).toBeUndefined()
  })

  test('useMultimodal 이 아니면 태그를 그대로 둔다', async () => {
    const { run, calls } = setup()
    await run(wrap(`return LLMMain(id, '[{"role":"user","content":"a{{inlay::z}}"}]'):await()`))
    expect(calls[0].arg.formated[0].content).toBe('a{{inlay::z}}')
    expect(calls[0].arg.formated[0].multimodals).toBeUndefined()
  })

  test('streaming 옵션', async () => {
    const { run, calls } = setup({ type: 'streaming', result: streamOf([{ '0': 'a' }, { '0': 'ab' }, { '1': 'x' }, { '0': 'abc' }]) })
    const r = await run(wrap(`return LLMMain(id, '[]', false, '{"streaming":true}'):await()`))
    expect(calls[0].arg.useStreaming).toBe(true)
    expect(calls[0].arg.forceStreaming).toBe(true)
    expect(r.res).toBe('{"success":true,"result":"abc"}')
  })

  test('옵션이 잘못되었거나 객체가 아니면 빈 옵션', async () => {
    for (const opt of ['{bad', '5', 'null']) {
      const { run, calls } = setup()
      await run(wrap(`return LLMMain(id, '[]', false, '${opt}'):await()`))
      expect(calls[0].arg.useStreaming).toBe(false)
    }
  })

  test('fail, multiline, success, streaming 오류', async () => {
    const fail = setup({ type: 'fail', result: 'boom' })
    expect((await fail.run(wrap(`return LLMMain(id, '[]'):await()`))).res).toBe('{"success":false,"result":"Error: boom"}')
    const multi = setup({ type: 'multiline', result: [['user', 'a'], ['char', 'b']] })
    expect((await multi.run(wrap(`return LLMMain(id, '[]'):await()`))).res).toBe('{"success":false,"result":[["user","a"],["char","b"]]}')
    const bad = setup({ type: 'streaming', result: streamOf([{ '0': 'a' }], new Error('cut')) })
    expect((await bad.run(wrap(`return LLMMain(id, '[]', false, '{"streaming":true}'):await()`))).res).toBe('{"success":false,"result":"Error: Error: cut"}')
  })

  test('Lua 의 LLM 은 표로 돌려준다', async () => {
    const { run } = setup()
    const r = await run(wrap(`local v = LLM(id, {{ role = 'user', content = 'hi' }}) return v.success and v.result`))
    expect(r.res).toBe('out')
  })
})

describe('axLLMMain', () => {
  test('권한이 없으면 nil, 잘못된 JSON 이면 오류', async () => {
    const a = setup()
    expect((await a.run(wrap(`return axLLMMain(id, '[]'):await()`), { lowLevelAccess: false })).res ?? null).toBeNull()
    await a.run(wrap(`return axLLMMain(id, '{bad'):await()`), { lowLevelAccess: false })
    expect(a.deps.logger.errors.length).toBe(1)
  })

  test('mode 기본값은 otherAx', async () => {
    const { run, calls } = setup()
    const r = await run(wrap(`return axLLMMain(id, '[{"role":"user","content":"q"}]'):await()`))
    expect(r.res).toBe('{"success":true,"result":"out"}')
    expect(calls[0].mode).toBe('otherAx')
    expect(calls[0].arg.formated).toEqual([{ content: 'q', role: 'user' }])
  })

  test.each(['emotion', 'memory', 'otherAx', 'submodel', 'translate'])('mode %s 를 그대로 넘긴다', async (mode) => {
    const { run, calls } = setup()
    await run(wrap(`return axLLMMain(id, '[]', false, '{"mode":"${mode}"}'):await()`))
    expect(calls[0].mode).toBe(mode)
  })

  test('잘못된 mode 는 요청 없이 오류(키 순서 result, success)', async () => {
    const { run, calls } = setup()
    const r = await run(wrap(`return axLLMMain(id, '[]', false, '{"mode":"model"}'):await()`))
    expect(r.res).toBe('{"result":"Error: Invalid axLLM mode: model","success":false}')
    expect(calls).toEqual([])
  })

  test('streaming, fail, 멀티모달', async () => {
    const s = setup({ type: 'streaming', result: streamOf([{ '0': 'x' }]) })
    expect((await s.run(wrap(`return axLLMMain(id, '[]', false, '{"streaming":true}'):await()`))).res).toBe('{"success":true,"result":"x"}')
    expect(s.calls[0].arg.forceStreaming).toBe(true)
    const f = setup({ type: 'fail', result: 'no' })
    expect((await f.run(wrap(`return axLLMMain(id, '[]'):await()`))).res).toBe('{"success":false,"result":"Error: no"}')
    const m = setup(undefined, { inlays: { writeFromSource: async () => '', writeFromBytes: async () => '', get: async () => ({ type: 'image', data: 'D' }) } })
    await m.run(wrap(`return axLLMMain(id, '[{"role":"user","content":"a{{inlay::i}}"}]', true):await()`))
    expect(m.calls[0].arg.formated[0].content).toBe('a')
    expect(m.calls[0].arg.formated[0].multimodals).toEqual([{ type: 'image', base64: 'D', width: undefined, height: undefined }])
  })
})

describe('simpleLLM', () => {
  test('권한이 없으면 nil', async () => {
    const { run, calls } = setup()
    const r = await run(wrap(`return simpleLLM(id, 'hi'):await()`), { lowLevelAccess: false })
    expect(r.res ?? null).toBeNull()
    expect(calls).toEqual([])
  })

  test('success 는 Lua 표, 요청 모양에 forceStreaming 이 없다', async () => {
    const { run, calls } = setup()
    const r = await run(wrap(`local v = simpleLLM(id, 'hi'):await() return { s = v.success, r = v.result }`))
    expect(r.res).toEqual({ s: true, r: 'out' })
    expect(calls[0].mode).toBe('model')
    expect(calls[0].arg).toEqual({ formated: [{ role: 'user', content: 'hi' }], bias: {}, useStreaming: false, noMultiGen: true })
    expect('forceStreaming' in calls[0].arg).toBe(false)
  })

  test('fail 은 Error: 를 붙이고, multiline 은 success false 에 result 그대로', async () => {
    const f = setup({ type: 'fail', result: 'boom' })
    expect((await f.run(wrap(`local v = simpleLLM(id, 'x'):await() return { s = v.success, r = v.result }`))).res).toEqual({ s: false, r: 'Error: boom' })
    const m = setup({ type: 'multiline', result: [['user', 'a']] })
    const r = await m.run(wrap(`local v = simpleLLM(id, 'x'):await() return { s = v.success, r = v.result[1][2] }`))
    expect(r.res).toEqual({ s: false, r: 'a' })
  })
})

describe('similarity', () => {
  test('권한이 없으면 nil', async () => {
    const { run } = setup()
    const r = await run(wrap(`return similarity(id, 'q', {'a'}):await()`), { lowLevelAccess: false })
    expect(r.res ?? null).toBeNull()
  })

  test('색인을 만들고 검색 결과를 그대로 돌려준다', async () => {
    const made: unknown[] = []
    const queries: string[] = []
    const { run } = setup(undefined, {
      createSimilarityIndex: async (values: string[]) => {
        made.push(values)
        return { similaritySearch: async (q: string) => { queries.push(q); return ['b', 'a'] } }
      },
    })
    const r = await run(wrap(`local v = similarity(id, 'q', {'a', 'b'}):await() return { v[1], v[2] }`))
    expect(r.res).toEqual(['b', 'a'])
    expect(made.length).toBe(1)
    expect(Array.from(made[0] as string[])).toEqual(['a', 'b'])
    expect(queries).toEqual(['q'])
  })
})
