// 플러그인 RPC 메시지 규약 교차 확인.
// 원본 SandboxHost(reference/src/ts/plugins/apiV3/factory.ts:462-973)와 이 프로젝트의 SandboxHost(src/engine/plugin/rpc/sandboxHost.ts)에
// 같은 "샌드박스 쪽 메시지 열"(루트 호출, 인스턴스 호출, 콜백 왕복, 해제, 중단, 스트림, 코드 실행, 끝내기)을 넣고,
// 호스트가 샌드박스로 내보내는 메시지의 종류·순서·내용, API 쪽에서 본 일(받은 인자, 콜백 결과), 스트림 조각이 같은지 본다.
// 양쪽 호스트에는 똑같이 만든 API 표를 넘긴다(원본 SandboxHost 는 iframe 과 가짜 contentWindow, 이 프로젝트는 가짜 샌드박스 — helpers/pluginRpcSides.ts).
// 식별자(원본: Math.random, 이 프로젝트: IdGenerator)는 처음 나온 차례 번호로 바꿔 비교한다. 스트림은 메시지가 아니라 샌드박스 쪽에서 본 일로 비교한다(설계가 다르다).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fixMathRandom, normalizeMessages, startOriginalSide, startProjectSide, type GuestMessage, type Side } from './helpers/pluginRpcSides'

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

class Thing {
  __classType = 'REMOTE_REQUIRED' as const
  notFn = 5
  constructor(public n: number) {}
  hello(x: string) {
    return `thing${this.n} says ${x}`
  }
  boom() {
    throw new Error('instance boom')
  }
  child() {
    return new Thing(this.n + 1)
  }
  async later(v: unknown) {
    await sleep(2)
    return v
  }
}

function makeApi() {
  const observed: unknown[] = []
  const api: Record<string, any> = {
    add: (a: number, b: number) => a + b,
    value: 3,
    noop: () => {},
    echo: (...a: unknown[]) => a,
    makeThing: (n: number) => new Thing(n),
    useThing: (t: Thing, x: string) => t.hello(x),
    throwsError: () => {
      throw new Error('root boom')
    },
    throwsString: () => {
      throw 'plain string'
    },
    throwsUndefined: () => {
      throw undefined
    },
    throwsZero: () => {
      throw 0
    },
    throwsObj: () => {
      throw { message: 'obj message' }
    },
    rejects: async () => {
      throw new Error('async boom')
    },
    slow: async (v: unknown) => {
      await sleep(20)
      return v
    },
    fast: (v: unknown) => v,
    callCb: async (cb: Function, ...args: unknown[]) => {
      const r = await cb(...args)
      observed.push(['callCb', r])
      return r
    },
    callCbErr: async (cb: Function) => {
      try {
        return await cb()
      } catch (e: any) {
        observed.push(['cbErr', e.message])
        return 'caught ' + e.message
      }
    },
    sameCb: (a: Function, b: Function) => a === b,
    cbWithThing: async (cb: Function) => cb(new Thing(7)),
    cbWithSignal: async (cb: Function) => {
      const ac = new AbortController()
      const p = cb(ac.signal)
      ac.abort()
      return p
    },
    cbWithAbortedSignal: async (cb: Function) => {
      const ac = new AbortController()
      ac.abort()
      return cb(ac.signal)
    },
    cbWithMixedArgs: async (cb: Function) => cb({ a: 1 }, [1, 2], null, undefined, 'x', new Uint8Array([4, 5])),
    waitAbort: (opts: { signal: AbortSignal }) =>
      new Promise((resolve) => {
        observed.push(['signal aborted at start', opts.signal.aborted])
        if (opts.signal.aborted) return resolve('already')
        opts.signal.addEventListener('abort', () => resolve('aborted later'))
      }),
    twoSignals: (opts: { a: AbortSignal; b: AbortSignal; keep: number }) =>
      new Promise((resolve) => {
        observed.push(['twoSignals', opts.a.aborted, opts.b.aborted, opts.keep])
        opts.b.addEventListener('abort', () => resolve('b aborted'))
      }),
    streamOut: () =>
      new ReadableStream({
        start(c) {
          c.enqueue('a')
          c.enqueue({ n: 2 })
          c.enqueue(3)
          c.close()
        },
      }),
    streamErr: () =>
      new ReadableStream({
        start(c) {
          c.enqueue('x')
        },
        pull(c) {
          c.error(new Error('stream boom'))
        },
      }),
    streamEndless: () => {
      let i = 0
      return new ReadableStream({
        pull(c) {
          c.enqueue(++i)
        },
        cancel() {
          observed.push(['endless cancelled at', i])
        },
      })
    },
    streamInObject: () => ({
      label: 'obj',
      body: new ReadableStream({
        start(c) {
          c.enqueue(1)
          c.close()
        },
      }),
    }),
    streamInArray: () => [
      new ReadableStream({
        start(c) {
          c.close()
        },
      }),
    ],
    responseOut: () => new Response('body text', { status: 201, statusText: 'Created', headers: { 'x-a': 'b', 'content-type': 'text/plain' } }),
    writableOut: () => new WritableStream(),
    transformOut: () => new TransformStream(),
    bytesOut: () => new Uint8Array([1, 2, 3]),
    funcOut: () => () => 1,
    nestedObj: () => ({ a: { b: [1, { c: 2 }] }, d: null, e: undefined }),
    cbReturnsStream: async (cb: Function) => {
      const s: ReadableStream = await cb()
      const reader = s.getReader()
      const out: unknown[] = []
      try {
        for (;;) {
          const { done, value } = await reader.read()
          if (done) break
          out.push(value)
        }
      } catch (e: any) {
        out.push('ERR:' + e.message)
      }
      observed.push(['guestStream', out])
      return out
    },
    cbReturnsStreamCancel: async (cb: Function) => {
      const s: ReadableStream = await cb()
      const reader = s.getReader()
      const first = await reader.read()
      await reader.cancel()
      return first.value
    },
  }
  return { api, observed }
}

interface Ctx {
  side: Side
  observed: unknown[]
  extra: unknown[]
  call(reqId: string, method: string, args?: unknown[]): void
  callInstance(reqId: string, id: string, method: string, args?: unknown[]): void
  respond(reqId: string): GuestMessage | undefined
}

type Scenario = (c: Ctx) => Promise<void>

interface Outcome {
  messages: GuestMessage[]
  observed: unknown[]
  extra: unknown[]
}

async function runWith(kind: 'original' | 'project', scenario: Scenario): Promise<Outcome> {
  const { api, observed } = makeApi()
  const side = kind === 'original' ? await startOriginalSide(api) : startProjectSide(api)
  const extra: unknown[] = []
  const ctx: Ctx = {
    side,
    observed,
    extra,
    call: (reqId, method, args) => side.send(args === undefined ? { type: 'CALL_ROOT', reqId, method } : { type: 'CALL_ROOT', reqId, method, args }),
    callInstance: (reqId, id, method, args) => side.send({ type: 'CALL_INSTANCE', reqId, id, method, args }),
    respond: (reqId) => side.received.find((m) => m.type === 'RESPONSE' && m.reqId === reqId),
  }
  await scenario(ctx)
  await side.settle()
  side.terminate()
  return { messages: normalizeMessages(side.received), observed, extra }
}

let rand: { restore(): void }
const logSpies: { mockRestore(): void }[] = []
beforeEach(() => {
  rand = fixMathRandom()
  for (const level of ['log', 'warn', 'error'] as const) logSpies.push(vi.spyOn(console, level).mockImplementation(() => {}))
})
afterEach(() => {
  rand.restore()
  for (const s of logSpies.splice(0)) s.mockRestore()
})

function same(label: string, scenario: Scenario, expectation?: (o: Outcome) => void) {
  it(label, async () => {
    const expected = await runWith('original', scenario)
    const actual = await runWith('project', scenario)
    expect(actual.messages).toStrictEqual(expected.messages)
    expect(actual.observed).toStrictEqual(expected.observed)
    expect(actual.extra).toStrictEqual(expected.extra)
    expect(expected.messages.length, '원본이 보낸 메시지가 있어야 헛되이 같아지지 않는다').toBeGreaterThan(0)
    expectation?.(expected)
  })
}

const resp = (o: Outcome, reqId: string) => o.messages.find((m) => m.type === 'RESPONSE' && m.reqId === reqId)

describe('루트 호출 (factory.ts:858-885)', () => {
  same('API 표의 함수를 부르고 RESPONSE 로 답한다', async (c) => {
    c.call('r1', 'add', [1, 2])
    c.call('r2', 'noop', [])
    c.call('r3', 'echo', [1, 'a', null, { x: [1, 2] }])
    c.call('r4', 'nestedObj', [])
    await c.side.settle()
  }, (o) => {
    expect(resp(o, 'r1')?.result).toBe(3)
    expect(resp(o, 'r3')?.result).toEqual([1, 'a', null, { x: [1, 2] }])
  })

  same('args 가 없거나 null 이면 빈 인자로 부른다', async (c) => {
    c.call('r1', 'noop')
    c.side.send({ type: 'CALL_ROOT', reqId: 'r2', method: 'echo', args: null })
    c.side.send({ type: 'CALL_ROOT', reqId: 'r3', args: [] })
    c.side.send({ type: 'CALL_ROOT', method: 'add', args: [1, 1] })
    await c.side.settle()
  })

  same('없는 메서드와 함수가 아닌 값, 객체 기본 메서드 이름', async (c) => {
    c.call('r1', 'nope', [])
    c.call('r2', 'value', [])
    c.call('r3', 'toString', [])
    c.call('r4', 'constructor', [])
    c.call('r5', 'hasOwnProperty', ['add'])
    c.call('r6', '__proto__', [])
    await c.side.settle()
  })

  same('던지는 값마다 error 글이 같다', async (c) => {
    for (const [i, m] of ['throwsError', 'throwsString', 'throwsUndefined', 'throwsZero', 'throwsObj', 'rejects'].entries()) c.call('e' + i, m, [])
    await c.side.settle()
  }, (o) => {
    expect(resp(o, 'e0')?.error).toBe('root boom')
    expect(resp(o, 'e2')?.error).toBe('Host execution error')
  })

  same('두 호출이 겹치면 먼저 끝나는 것이 먼저 답한다', async (c) => {
    c.call('slow', 'slow', ['s'])
    c.call('fast', 'fast', ['f'])
    c.call('slow2', 'slow', ['s2'])
    await c.side.settle()
  }, (o) => {
    expect(o.messages.map((m) => m.reqId)).toEqual(['fast', 'slow', 'slow2'])
  })

  same('복제할 수 없는 결과(함수)는 오류 응답으로 바뀐다', async (c) => {
    c.call('r1', 'funcOut', [])
    c.call('r2', 'add', [1, 1])
    await c.side.settle()
  }, (o) => {
    expect(String(resp(o, 'r1')?.error)).toMatch(/^Failed to post message to iframe: /)
  })

  same('typed array 결과', async (c) => {
    c.call('r1', 'bytesOut', [])
    await c.side.settle()
  })
})

describe('인스턴스 호출과 해제 (factory.ts:538-577, 852-853, 864-870)', () => {
  same('REMOTE_REQUIRED 객체는 참조로 나가고, 참조로 메서드를 부른다', async (c) => {
    c.call('r1', 'makeThing', [5])
    await c.side.settle()
    c.callInstance('i1', 'ref_1', 'hello', ['you'])
    c.callInstance('i2', 'ref_1', 'child', [])
    await c.side.settle()
    c.callInstance('i3', 'ref_2', 'hello', ['kid'])
    c.callInstance('i4', 'ref_1', 'later', [{ v: 1 }])
    await c.side.settle()
  }, (o) => {
    expect(resp(o, 'r1')?.result).toEqual({ __type: 'REMOTE_REF', id: 'ref_1' })
    expect(resp(o, 'i3')?.result).toBe('thing6 says kid')
  })

  same('없는 인스턴스, 없는 메서드, 함수가 아닌 속성, 던지는 메서드', async (c) => {
    c.call('r1', 'makeThing', [1])
    c.callInstance('i1', 'ref_99', 'hello', [])
    c.callInstance('i2', 'ref_1', 'nope', [])
    c.callInstance('i3', 'ref_1', 'notFn', [])
    c.callInstance('i4', 'ref_1', 'boom', [])
    await c.side.settle()
  })

  same('해제: id 하나, ids 여러 개, 해제 뒤 호출은 실패한다', async (c) => {
    c.call('r1', 'makeThing', [1])
    c.call('r2', 'makeThing', [2])
    c.call('r3', 'makeThing', [3])
    await c.side.settle()
    c.side.send({ type: 'RELEASE_INSTANCE', id: 'ref_1' })
    c.side.send({ type: 'RELEASE_INSTANCE', ids: ['ref_2', 'ref_3', 'ref_404'] })
    c.side.send({ type: 'RELEASE_INSTANCE' })
    await c.side.settle()
    c.callInstance('i1', 'ref_1', 'hello', ['x'])
    c.callInstance('i2', 'ref_2', 'hello', ['x'])
    c.callInstance('i3', 'ref_3', 'hello', ['x'])
    c.call('u1', 'useThing', [{ __type: 'REMOTE_REF', id: 'ref_1' }, 'x'])
    await c.side.settle()
  })

  same('인자로 받은 참조는 원래 객체가 되어 API 에 넘어간다. 해제된 참조는 오류', async (c) => {
    c.call('r1', 'makeThing', [4])
    await c.side.settle()
    c.call('u1', 'useThing', [{ __type: 'REMOTE_REF', id: 'ref_1' }, 'hey'])
    c.call('u2', 'useThing', [{ __type: 'REMOTE_REF', id: 'ref_77' }, 'hey'])
    await c.side.settle()
  }, (o) => {
    expect(resp(o, 'u1')?.result).toBe('thing4 says hey')
    expect(resp(o, 'u2')?.error).toBe('Instance not found or released')
  })

  same('같은 객체를 두 번 내보내면 참조 번호가 새로 붙는다', async (c) => {
    c.call('r1', 'makeThing', [1])
    c.call('r2', 'makeThing', [1])
    await c.side.settle()
  }, (o) => {
    expect(resp(o, 'r2')?.result.id).toBe('ref_2')
  })
})

describe('콜백 왕복 (factory.ts:582-631, 825-839)', () => {
  const cbRef = (id: string) => ({ __type: 'CALLBACK_REF', id })

  same('API 가 콜백을 부르면 INVOKE_CALLBACK 이 나가고, CALLBACK_RETURN 으로 결과를 받는다', async (c) => {
    c.call('r1', 'callCb', [cbRef('cb1'), 1, 'x', { k: [1] }])
    await c.side.settle()
    c.side.send({ type: 'CALLBACK_RETURN', reqId: (c.side.last('INVOKE_CALLBACK') as any).reqId, result: { ok: true } })
    await c.side.settle()
  }, (o) => {
    expect(o.messages[0]).toMatchObject({ type: 'INVOKE_CALLBACK', id: 'cb1', args: [1, 'x', { k: [1] }] })
    expect(resp(o, 'r1')?.result).toEqual({ ok: true })
  })

  same('콜백이 오류를 돌려주면 API 쪽 호출이 그 오류로 거절된다', async (c) => {
    c.call('r1', 'callCbErr', [cbRef('cb1')])
    await c.side.settle()
    c.side.send({ type: 'CALLBACK_RETURN', reqId: (c.side.last('INVOKE_CALLBACK') as any).reqId, error: 'guest failed' })
    await c.side.settle()
  }, (o) => {
    expect(resp(o, 'r1')?.result).toBe('caught guest failed')
  })

  same('알 수 없는 reqId 의 CALLBACK_RETURN 은 무시한다. 한 번 답한 reqId 를 다시 보내도 무시한다', async (c) => {
    c.call('r1', 'callCb', [cbRef('cb1')])
    await c.side.settle()
    const reqId = (c.side.last('INVOKE_CALLBACK') as any).reqId
    c.side.send({ type: 'CALLBACK_RETURN', reqId: 'cb_req_unknown', result: 1 })
    c.side.send({ type: 'CALLBACK_RETURN', reqId, result: 'first' })
    c.side.send({ type: 'CALLBACK_RETURN', reqId, result: 'second' })
    await c.side.settle()
  }, (o) => {
    expect(resp(o, 'r1')?.result).toBe('first')
  })

  same('같은 콜백 id 는 같은 함수로 넘어간다(감싼 함수를 재사용)', async (c) => {
    c.call('r1', 'sameCb', [cbRef('cbA'), cbRef('cbA')])
    c.call('r2', 'sameCb', [cbRef('cbA'), cbRef('cbB')])
    c.call('r3', 'sameCb', [cbRef('cbA'), cbRef('cbA')])
    await c.side.settle()
  }, (o) => {
    expect(resp(o, 'r1')?.result).toBe(true)
    expect(resp(o, 'r2')?.result).toBe(false)
    expect(resp(o, 'r3')?.result).toBe(true)
  })

  same('콜백에 REMOTE_REQUIRED 객체를 넘기면 참조로 나간다', async (c) => {
    c.call('r1', 'cbWithThing', [cbRef('cb1')])
    await c.side.settle()
    c.side.send({ type: 'CALLBACK_RETURN', reqId: (c.side.last('INVOKE_CALLBACK') as any).reqId, result: 'done' })
    await c.side.settle()
    c.callInstance('i1', 'ref_1', 'hello', ['there'])
    await c.side.settle()
  }, (o) => {
    expect(o.messages[0].args[0]).toEqual({ __type: 'REMOTE_REF', id: 'ref_1' })
  })

  same('콜백에 여러 종류의 값을 넘긴다', async (c) => {
    c.call('r1', 'cbWithMixedArgs', [cbRef('cb1')])
    await c.side.settle()
    c.side.send({ type: 'CALLBACK_RETURN', reqId: (c.side.last('INVOKE_CALLBACK') as any).reqId, result: null })
    await c.side.settle()
  })

  same('콜백에 AbortSignal 을 넘기면 ABORT_SIGNAL_REF 가 나가고, 중단되면 ABORT_SIGNAL 메시지가 나간다', async (c) => {
    c.call('r1', 'cbWithSignal', [cbRef('cb1')])
    await c.side.settle()
    c.side.send({ type: 'CALLBACK_RETURN', reqId: (c.side.last('INVOKE_CALLBACK') as any).reqId, result: 'x' })
    await c.side.settle()
  }, (o) => {
    expect(o.messages.map((m) => m.type)).toEqual(['INVOKE_CALLBACK', 'ABORT_SIGNAL', 'RESPONSE'])
    expect(o.messages[0].args[0]).toMatchObject({ __type: 'ABORT_SIGNAL_REF', aborted: false })
  })

  same('이미 중단된 AbortSignal 은 aborted: true 로 나가고 ABORT_SIGNAL 메시지는 없다', async (c) => {
    c.call('r1', 'cbWithAbortedSignal', [cbRef('cb1')])
    await c.side.settle()
    c.side.send({ type: 'CALLBACK_RETURN', reqId: (c.side.last('INVOKE_CALLBACK') as any).reqId, result: 'x' })
    await c.side.settle()
  }, (o) => {
    expect(o.messages.map((m) => m.type)).toEqual(['INVOKE_CALLBACK', 'RESPONSE'])
    expect(o.messages[0].args[0].aborted).toBe(true)
  })

  same('콜백이 여럿 겹치면 reqId 가 서로 다르다', async (c) => {
    c.call('r1', 'callCb', [cbRef('cb1'), 1])
    c.call('r2', 'callCb', [cbRef('cb1'), 2])
    await c.side.settle()
    const invokes = c.side.received.filter((m) => m.type === 'INVOKE_CALLBACK')
    // 나중 것부터 답한다
    c.side.send({ type: 'CALLBACK_RETURN', reqId: invokes[1].reqId, result: 'second' })
    c.side.send({ type: 'CALLBACK_RETURN', reqId: invokes[0].reqId, result: 'first' })
    await c.side.settle()
  }, (o) => {
    expect(resp(o, 'r1')?.result).toBe('first')
    expect(resp(o, 'r2')?.result).toBe('second')
  })
})

describe('중단 신호 (factory.ts:587-591, 625-655, 841-848)', () => {
  const sig = (abortId: string, aborted = false) => ({ __type: 'ABORT_SIGNAL_REF', abortId, aborted })

  same('호출 인자 안의 신호: 나중에 ABORT_SIGNAL 이 오면 중단된다', async (c) => {
    c.call('r1', 'waitAbort', [{ signal: sig('a1') }])
    await c.side.settle()
    c.side.send({ type: 'ABORT_SIGNAL', abortId: 'a1' })
    await c.side.settle()
  }, (o) => {
    expect(resp(o, 'r1')?.result).toBe('aborted later')
  })

  same('이미 중단된 신호는 처음부터 중단 상태다', async (c) => {
    c.call('r1', 'waitAbort', [{ signal: sig('a1', true) }])
    await c.side.settle()
  }, (o) => {
    expect(resp(o, 'r1')?.result).toBe('already')
  })

  same('알 수 없는 id 의 ABORT_SIGNAL 은 무시한다. 호출이 끝난 뒤의 신호도 무시한다', async (c) => {
    c.side.send({ type: 'ABORT_SIGNAL', abortId: 'zzz' })
    c.call('r1', 'waitAbort', [{ signal: sig('a1') }])
    await c.side.settle()
    c.side.send({ type: 'ABORT_SIGNAL', abortId: 'a1' })
    await c.side.settle()
    // 같은 id 를 다시 보내도 이미 지워졌다
    c.call('r2', 'waitAbort', [{ signal: sig('a1') }])
    await c.side.settle()
    c.side.send({ type: 'ABORT_SIGNAL', abortId: 'a1' })
    await c.side.settle()
  })

  same('호출이 끝나면 그 호출의 신호 등록이 지워져, 나중의 ABORT_SIGNAL 은 아무 일도 하지 않는다', async (c) => {
    c.call('r1', 'twoSignals', [{ a: sig('a1', true), b: sig('b1'), keep: 7 }])
    await c.side.settle()
    c.side.send({ type: 'ABORT_SIGNAL', abortId: 'b1' })
    await c.side.settle()
  }, (o) => {
    expect(resp(o, 'r1')?.result).toBe('b aborted')
    expect(o.observed).toEqual([['twoSignals', true, false, 7]])
  })

  same('인자 객체가 아니라 중첩된 신호는 바꾸지 않는다', async (c) => {
    c.call('r1', 'echo', [{ nested: { signal: sig('a1') } }, [sig('a2')], sig('a3')])
    await c.side.settle()
  })
})

describe('스트림 (factory.ts:164-274, 660-797)', () => {
  async function readAll(c: Ctx, reqId: string, pick: (result: any) => any = (r) => r, pulls = 5) {
    await c.side.settle()
    const res = c.side.last('RESPONSE') as any
    const reader = c.side.openHostStream(pick(res.result))
    for (let i = 0; i < pulls; i++) {
      reader.pull()
      await c.side.settle()
    }
    c.extra.push(reader.events)
    void reqId
  }

  same('스트림 결과: 당길 때마다 조각이 오고 끝이 온다', async (c) => {
    c.call('r1', 'streamOut', [])
    await readAll(c, 'r1')
  }, (o) => {
    expect(o.extra[0]).toEqual([
      { done: false, value: 'a' }, { done: false, value: { n: 2 } }, { done: false, value: 3 }, { done: true },
    ])
  })

  same('여러 번 미리 당겨 놓아도 순서대로 온다', async (c) => {
    c.call('r1', 'streamOut', [])
    await c.side.settle()
    const reader = c.side.openHostStream((c.side.last('RESPONSE') as any).result)
    reader.pull()
    reader.pull()
    reader.pull()
    await c.side.settle()
    reader.pull()
    await c.side.settle()
    c.extra.push(reader.events)
  })

  same('스트림이 오류로 끝나면 오류 글이 간다', async (c) => {
    c.call('r1', 'streamErr', [])
    await readAll(c, 'r1', (r) => r, 4)
  }, (o) => {
    expect(JSON.stringify(o.extra[0])).toContain('stream boom')
  })

  same('도중에 취소하면 원래 스트림도 취소된다', async (c) => {
    c.call('r1', 'streamEndless', [])
    await c.side.settle()
    const reader = c.side.openHostStream((c.side.last('RESPONSE') as any).result)
    reader.pull()
    await c.side.settle()
    reader.pull()
    await c.side.settle()
    reader.cancel()
    await c.side.settle()
    reader.pull()
    await c.side.settle()
    c.extra.push(reader.events)
  })

  same('객체 안의 스트림도 바뀐다', async (c) => {
    c.call('r1', 'streamInObject', [])
    await readAll(c, 'r1', (r) => r.body)
  }, (o) => {
    expect(o.extra[0]).toEqual([{ done: false, value: 1 }, { done: true }])
  })

  same('배열 안의 스트림은 바뀌지 않아 복제할 수 없다(오류 응답)', async (c) => {
    c.call('r1', 'streamInArray', [])
    await c.side.settle()
  }, (o) => {
    expect(String(resp(o, 'r1')?.error)).toMatch(/^Failed to post message to iframe: /)
  })

  same('Response 결과: 상태, 헤더, 본문 스트림', async (c) => {
    c.call('r1', 'responseOut', [])
    await readAll(c, 'r1', (r) => r.value)
  }, (o) => {
    expect(resp(o, 'r1')?.result).toMatchObject({ __type: 'CALLBACK_STREAMS', __specialType: 'Response', init: { status: 201, statusText: 'Created' } })
  })

  // 알려진 차이: 원본은 WritableStream, TransformStream 을 postMessage 의 전송 목록으로 넘긴다(factory.ts:243-244, 550-577).
  // 이 프로젝트는 샌드박스가 다른 프로세스라 이 두 가지는 넘길 수 없어 오류 응답이 된다. v3 API 표에는 이것을 돌려주는 함수가 없다(원본 apiV3 에서 두 이름이 쓰이는 곳은 factory.ts 의 이 처리뿐).
  it('WritableStream, TransformStream: 원본은 표시를 보내고, 이 프로젝트는 넘길 수 없다는 오류 응답이다(알려진 차이)', async () => {
    const scenario: Scenario = async (c) => {
      c.call('r1', 'writableOut', [])
      c.call('r2', 'transformOut', [])
      await c.side.settle()
    }
    const expected = await runWith('original', scenario)
    const actual = await runWith('project', scenario)
    expect(expected.messages.map((m) => m.result?.__type)).toEqual(['CALLBACK_STREAMS', 'CALLBACK_STREAMS'])
    expect(expected.messages.map((m) => m.result?.__specialType)).toEqual(['none', 'none'])
    expect(actual.messages.map((m) => m.reqId)).toEqual(['r1', 'r2'])
    for (const m of actual.messages) expect(String(m.error)).toMatch(/^Failed to post message to iframe: /)
  })

  it('샌드박스가 내보내는 스트림: 콜백이 스트림을 돌려주면 API 가 끝까지 읽는다', async () => {
    const scenario: Scenario = async (c) => {
      c.call('r1', 'cbReturnsStream', [{ __type: 'CALLBACK_REF', id: 'cb1' }])
      await c.side.settle()
      const g = c.side.makeGuestStream('g1', ['p', { q: 1 }, 3])
      c.side.send({ type: 'CALLBACK_RETURN', reqId: (c.side.last('INVOKE_CALLBACK') as any).reqId, result: g.ref }, g.ports)
      await c.side.settle()
      await sleep(30)
      await c.side.settle()
      c.extra.push(g.events)
    }
    const expected = await runWith('original', scenario)
    const actual = await runWith('project', scenario)
    expect(actual.observed).toStrictEqual(expected.observed)
    expect(actual.extra).toStrictEqual(expected.extra)
    expect(actual.messages).toStrictEqual(expected.messages)
    expect(expected.observed).toEqual([['guestStream', ['p', { q: 1 }, 3]]])
  })

  it('샌드박스가 내보내는 스트림이 오류로 끝나면 API 쪽 읽기가 그 오류로 끝난다', async () => {
    const scenario: Scenario = async (c) => {
      c.call('r1', 'cbReturnsStream', [{ __type: 'CALLBACK_REF', id: 'cb1' }])
      await c.side.settle()
      const g = c.side.makeGuestStream('g1', ['p'], { errorMessage: 'guest stream failed' })
      c.side.send({ type: 'CALLBACK_RETURN', reqId: (c.side.last('INVOKE_CALLBACK') as any).reqId, result: g.ref }, g.ports)
      await sleep(40)
      await c.side.settle()
      c.extra.push(g.events)
    }
    const expected = await runWith('original', scenario)
    const actual = await runWith('project', scenario)
    expect(actual.observed).toStrictEqual(expected.observed)
    expect(actual.extra).toStrictEqual(expected.extra)
    expect(JSON.stringify(expected.observed)).toContain('ERR:guest stream failed')
  })

  it('샌드박스가 내보내는 스트림을 API 가 취소하면 샌드박스 쪽에 취소가 간다', async () => {
    const scenario: Scenario = async (c) => {
      c.call('r1', 'cbReturnsStreamCancel', [{ __type: 'CALLBACK_REF', id: 'cb1' }])
      await c.side.settle()
      const g = c.side.makeGuestStream('g1', ['first', 'second'])
      c.side.send({ type: 'CALLBACK_RETURN', reqId: (c.side.last('INVOKE_CALLBACK') as any).reqId, result: g.ref }, g.ports)
      await sleep(40)
      await c.side.settle()
      c.extra.push(g.events)
    }
    const expected = await runWith('original', scenario)
    const actual = await runWith('project', scenario)
    expect(actual.extra).toStrictEqual(expected.extra)
    expect(actual.messages).toStrictEqual(expected.messages)
    expect(JSON.stringify(expected.extra)).toContain('cancel')
  })
})

describe('끝내기와 코드 실행', () => {
  it('끝낸 뒤에는 어떤 메시지에도 답하지 않는다(참조도 비워진다)', async () => {
    const run = async (kind: 'original' | 'project') => {
      const { api } = makeApi()
      const side = kind === 'original' ? await startOriginalSide(api) : startProjectSide(api)
      side.send({ type: 'CALL_ROOT', reqId: 'r1', method: 'makeThing', args: [1] })
      await side.settle()
      side.terminate()
      const before = side.received.length
      side.send({ type: 'CALL_ROOT', reqId: 'r2', method: 'add', args: [1, 2] })
      side.send({ type: 'CALL_INSTANCE', reqId: 'r3', id: 'ref_1', method: 'hello', args: ['x'] })
      await side.settle()
      return { messages: normalizeMessages(side.received), added: side.received.length - before }
    }
    const expected = await run('original')
    const actual = await run('project')
    expect(actual).toStrictEqual(expected)
    expect(expected.added).toBe(0)
  })

  it('끝내기를 두 번 불러도 괜찮다', async () => {
    for (const kind of ['original', 'project'] as const) {
      const { api } = makeApi()
      const side = kind === 'original' ? await startOriginalSide(api) : startProjectSide(api)
      side.terminate()
      expect(() => side.terminate()).not.toThrow()
    }
  })

  it('끝낼 때 열려 있던 스트림은 오류로 끝난다', async () => {
    const run = async (kind: 'original' | 'project') => {
      const { api, observed } = makeApi()
      const side = kind === 'original' ? await startOriginalSide(api) : startProjectSide(api)
      side.send({ type: 'CALL_ROOT', reqId: 'r1', method: 'cbReturnsStream', args: [{ __type: 'CALLBACK_REF', id: 'cb1' }] })
      await side.settle()
      const g = side.makeGuestStream('g1', ['a', 'b', 'c'], { delayMs: 60 })
      side.send({ type: 'CALLBACK_RETURN', reqId: (side.last('INVOKE_CALLBACK') as any).reqId, result: g.ref }, g.ports)
      await sleep(10)
      side.terminate()
      await sleep(120)
      return { observed: JSON.stringify(observed) }
    }
    const expected = await run('original')
    const actual = await run('project')
    expect(actual).toStrictEqual(expected)
    expect(expected.observed).toContain('Sandbox terminated')
  })

  it('executeInIframe: EXECUTE_CODE 를 보내고 EXEC_RESULT 의 결과나 오류로 끝난다', async () => {
    const run = async (kind: 'original' | 'project') => {
      const { api } = makeApi()
      const side = kind === 'original' ? await startOriginalSide(api) : startProjectSide(api)
      const results: unknown[] = []
      const p1 = side.executeInIframe('return 1 + 1').then((v) => results.push({ ok: v }), (e) => results.push({ err: e.message }))
      const p2 = side.executeInIframe('throw new Error("x")').then((v) => results.push({ ok: v }), (e) => results.push({ err: e.message }))
      await side.settle()
      const execs = side.received.filter((m) => m.type === 'EXECUTE_CODE')
      // 나중 것부터 답한다
      side.send({ type: 'EXEC_RESULT', reqId: 'unknown', result: 'ignored' })
      side.send({ type: 'EXEC_RESULT', reqId: execs[1].reqId, error: 'exec failed' })
      side.send({ type: 'EXEC_RESULT', reqId: execs[0].reqId, result: { v: 2 } })
      await Promise.all([p1, p2])
      return { messages: normalizeMessages(side.received), results }
    }
    const expected = await run('original')
    const actual = await run('project')
    expect(actual).toStrictEqual(expected)
    expect(expected.results).toEqual([{ err: 'exec failed' }, { ok: { v: 2 } }])
  })
})

describe('알 수 없거나 모자란 메시지', () => {
  same('모르는 종류와 빈 값은 무시한다', async (c) => {
    c.side.send({ type: 'UNKNOWN_KIND', reqId: 'x' })
    c.side.send({ type: 'RESPONSE', reqId: 'x', result: 1 })
    c.side.send({ type: 'INVOKE_CALLBACK', id: 'cb', reqId: 'x' })
    c.side.send({})
    c.call('r1', 'add', [2, 2])
    await c.side.settle()
  }, (o) => {
    expect(o.messages).toHaveLength(1)
  })
})
