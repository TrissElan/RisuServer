import { describe, expect, it, vi } from 'vitest'
import type { Logger } from '../../../ports/logger'
import { SandboxHost } from './sandboxHost'
import { counterIds, FakeSandboxLauncher } from './sandboxHost.testkit'

// 기대값은 reference/src/ts/plugins/apiV3/factory.ts 의 SandboxHost 를 읽고 구했다(줄 번호는 각 테스트 이름 옆).

class Remote {
    __classType = 'REMOTE_REQUIRED' as const
    constructor(public name: string) {}
    hello(who: string) { return `${this.name} hello ${who}` }
    boom() { throw new Error('instance boom') }
    notFn = 5
}

function setup(apiFactory: any = {}, extra: { logger?: Logger; onExit?: (r: string) => void } = {}) {
    const launcher = new FakeSandboxLauncher()
    const host = new SandboxHost(apiFactory, { launcher, ids: counterIds(), ...extra })
    host.run('plugin code')
    const wait = (cond: () => boolean) => vi.waitFor(() => { if (!cond()) throw new Error('not yet') })
    return { launcher, host, wait }
}

// 거부되면 오류 글을, 풀리면 'resolved' 를, 0.5초 안에 끝나지 않으면 'hang' 을 돌려준다.
const settleOrHang = (p: Promise<unknown>): Promise<string> =>
    Promise.race([
        p.then(() => 'resolved', (e: Error) => e.message),
        new Promise<string>((r) => setTimeout(() => r('hang'), 500)),
    ])

const call = (reqId: string, method: string, args: any[] = []) => ({ type: 'CALL_ROOT' as const, reqId, method, args })

describe('SandboxHost 시작', () => {
    it('플러그인 코드를 샌드박스에 싣는다', () => {
        const { launcher } = setup()
        expect(launcher.launched).toBe(1)
        expect(launcher.options.code).toBe('plugin code')
    })

    it('같은 본체로 두 번 실행하지 못한다', () => {
        const { host } = setup()
        expect(() => host.run('x')).toThrow('already used')
    })

    it('run 이 돌려준 함수는 terminate 와 같다 (factory.ts:954-956)', () => {
        const launcher = new FakeSandboxLauncher()
        const host = new SandboxHost({}, { launcher, ids: counterIds() })
        const stop = host.run('c')
        stop()
        expect(launcher.terminateCalls).toBe(1)
    })
})

describe('SandboxHost CALL_ROOT (factory.ts:858-885)', () => {
    it('API 표의 함수를 부르고 RESPONSE 로 답한다', async () => {
        const { launcher, wait } = setup({ add: (a: number, b: number) => a + b })
        launcher.emit(call('r1', 'add', [1, 2]))
        await wait(() => launcher.posted.length === 1)
        expect(launcher.posted[0]).toMatchObject({ type: 'RESPONSE', reqId: 'r1', result: 3 })
        expect(launcher.posted[0].error).toBeUndefined()
    })

    it('async 함수의 결과를 기다린다', async () => {
        const { launcher, wait } = setup({ later: async () => 'ok' })
        launcher.emit(call('r1', 'later'))
        await wait(() => launcher.posted.length === 1)
        expect(launcher.posted[0].result).toBe('ok')
    })

    it('함수는 this 없이 불린다', async () => {
        const api = { self() { return this === undefined } }
        const { launcher, wait } = setup(api)
        launcher.emit(call('r1', 'self'))
        await wait(() => launcher.posted.length === 1)
        expect(launcher.posted[0].result).toBe(true)
    })

    it('없는 메서드와 함수가 아닌 값은 "API method X not found"', async () => {
        const { launcher, wait } = setup({ value: 3 })
        launcher.emit(call('r1', 'nope'))
        launcher.emit(call('r2', 'value'))
        await wait(() => launcher.posted.length === 2)
        const byId = Object.fromEntries(launcher.posted.map((m) => [m.reqId, m]))
        expect(byId.r1.error).toBe('API method nope not found')
        expect('result' in byId.r1).toBe(false)
        expect(byId.r2.error).toBe('API method value not found')
    })

    it('API 가 던진 오류의 message 를 보낸다. message 가 없으면 글자로, 아무것도 없으면 기본 문구', async () => {
        const { launcher, wait } = setup({
            a: () => { throw new Error('bad') },
            b: () => { throw 'text' },
            c: () => { throw undefined },
            d: () => Promise.reject({ message: '' }),
        })
        for (const m of ['a', 'b', 'c', 'd']) launcher.emit(call(m, m))
        await wait(() => launcher.posted.length === 4)
        const byId = Object.fromEntries(launcher.posted.map((m) => [m.reqId, m.error]))
        expect(byId).toEqual({ a: 'bad', b: 'text', c: 'Host execution error', d: '[object Object]' })
    })

    it('호출 기록은 logger 로 남는다(원본 console.log 자리)', async () => {
        const logger: Logger = { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }
        const { launcher, wait } = setup({ f: () => 1 }, { logger })
        launcher.emit(call('r1', 'f'))
        await wait(() => launcher.posted.length === 1)
        expect(logger.debug).toHaveBeenCalledWith('Original request:', call('r1', 'f'))
    })
})

describe('SandboxHost 인스턴스 (factory.ts:538-551, 632-639, 851-855, 877-886)', () => {
    it('REMOTE_REQUIRED 객체는 REMOTE_REF 로 나가고 번호가 ref_1, ref_2 로 늘어난다', async () => {
        const { launcher, wait } = setup({ make: (n: string) => new Remote(n) })
        launcher.emit(call('r1', 'make', ['a']))
        launcher.emit(call('r2', 'make', ['b']))
        await wait(() => launcher.posted.length === 2)
        expect(launcher.posted.map((m) => m.result)).toEqual([
            { __type: 'REMOTE_REF', id: 'ref_1' },
            { __type: 'REMOTE_REF', id: 'ref_2' },
        ])
    })

    it('CALL_INSTANCE 는 그 객체의 메서드를 부른다. 없으면 오류', async () => {
        const { launcher, wait } = setup({ make: (n: string) => new Remote(n) })
        launcher.emit(call('r1', 'make', ['a']))
        await wait(() => launcher.posted.length === 1)
        launcher.emit({ type: 'CALL_INSTANCE', reqId: 'r2', id: 'ref_1', method: 'hello', args: ['you'] })
        launcher.emit({ type: 'CALL_INSTANCE', reqId: 'r3', id: 'ref_1', method: 'missing', args: [] })
        launcher.emit({ type: 'CALL_INSTANCE', reqId: 'r4', id: 'ref_1', method: 'notFn', args: [] })
        launcher.emit({ type: 'CALL_INSTANCE', reqId: 'r5', id: 'ref_1', method: 'boom', args: [] })
        launcher.emit({ type: 'CALL_INSTANCE', reqId: 'r6', id: 'ref_9', method: 'hello', args: [] })
        await wait(() => launcher.posted.length === 6)
        const byId = Object.fromEntries(launcher.posted.map((m) => [m.reqId, m]))
        expect(byId.r2.result).toBe('a hello you')
        expect(byId.r3.error).toBe('Method missing missing on instance')
        expect(byId.r4.error).toBe('Method notFn missing on instance')
        expect(byId.r5.error).toBe('instance boom')
        expect(byId.r6.error).toBe('Instance not found or released')
    })

    it('RELEASE_INSTANCE 는 id 하나와 ids 여러 개를 모두 지운다', async () => {
        const { launcher, wait } = setup({ make: (n: string) => new Remote(n) })
        for (const n of ['a', 'b', 'c']) launcher.emit(call(n, 'make', [n]))
        await wait(() => launcher.posted.length === 3)
        launcher.emit({ type: 'RELEASE_INSTANCE', id: 'ref_1' })
        launcher.emit({ type: 'RELEASE_INSTANCE', ids: ['ref_2', 'ref_3'] })
        for (const id of ['ref_1', 'ref_2', 'ref_3']) {
            launcher.emit({ type: 'CALL_INSTANCE', reqId: 'x' + id, id, method: 'hello', args: [] })
        }
        await wait(() => launcher.posted.length === 6)
        expect(launcher.posted.slice(3).map((m) => m.error)).toEqual(Array(3).fill('Instance not found or released'))
    })

    it('REMOTE_REF 인자는 원래 객체로 돌아온다. 없는 번호는 오류', async () => {
        let seen: any = null
        const { launcher, wait } = setup({
            make: () => new Remote('a'),
            use: (r: any) => { seen = r; return r.hello('x') },
        })
        launcher.emit(call('r1', 'make'))
        await wait(() => launcher.posted.length === 1)
        launcher.emit(call('r2', 'use', [{ __type: 'REMOTE_REF', id: 'ref_1' }]))
        launcher.emit(call('r3', 'use', [{ __type: 'REMOTE_REF', id: 'ref_7' }]))
        await wait(() => launcher.posted.length === 3)
        expect(seen).toBeInstanceOf(Remote)
        const byId = Object.fromEntries(launcher.posted.map((m) => [m.reqId, m]))
        expect(byId.r2.result).toBe('a hello x')
        expect(byId.r3.error).toBe('Instance not found or released')
    })
})

describe('SandboxHost 콜백 (factory.ts:582-631, 825-839)', () => {
    function cbSetup() {
        let cb: any = null
        const s = setup({
            register: (f: any) => { cb = f },
        })
        return { ...s, getCb: () => cb }
    }

    it('CALLBACK_REF 는 함수가 되고, 부르면 INVOKE_CALLBACK 이 나가며 CALLBACK_RETURN 으로 끝난다', async () => {
        const { launcher, wait, getCb } = cbSetup()
        launcher.emit(call('r1', 'register', [{ __type: 'CALLBACK_REF', id: 'cb_a' }]))
        await wait(() => launcher.posted.length === 1)
        const p = getCb()(1, 'two', new Remote('q'))
        const inv = launcher.find('INVOKE_CALLBACK')[0]
        expect(inv.id).toBe('cb_a')
        expect(inv.reqId).toMatch(/^cb_req_/)
        // 인자는 serialize 를 거친다: REMOTE_REQUIRED 객체는 REMOTE_REF
        expect(inv.args).toEqual([1, 'two', { __type: 'REMOTE_REF', id: 'ref_1' }])
        launcher.emit({ type: 'CALLBACK_RETURN', reqId: inv.reqId, result: { v: 9 } })
        await expect(p).resolves.toEqual({ v: 9 })
    })

    it('오류 반환은 거부되고, 알 수 없는 reqId 는 무시한다', async () => {
        const { launcher, wait, getCb } = cbSetup()
        launcher.emit(call('r1', 'register', [{ __type: 'CALLBACK_REF', id: 'cb_a' }]))
        await wait(() => launcher.posted.length === 1)
        const p = getCb()()
        const inv = launcher.find('INVOKE_CALLBACK')[0]
        launcher.emit({ type: 'CALLBACK_RETURN', reqId: 'unknown', result: 1 })
        launcher.emit({ type: 'CALLBACK_RETURN', reqId: inv.reqId, error: 'guest failed' })
        await expect(p).rejects.toThrow('guest failed')
    })

    it('같은 CALLBACK_REF 는 같은 함수를 돌려준다', async () => {
        const seen: any[] = []
        const { launcher, wait } = setup({ reg: (f: any) => { seen.push(f) } })
        launcher.emit(call('r1', 'reg', [{ __type: 'CALLBACK_REF', id: 'cb_a' }]))
        launcher.emit(call('r2', 'reg', [{ __type: 'CALLBACK_REF', id: 'cb_a' }]))
        await wait(() => seen.length === 2)
        expect(seen[0]).toBe(seen[1])
    })

    it('콜백 인자의 AbortSignal 은 ABORT_SIGNAL_REF 로 가고, 중단되면 ABORT_SIGNAL 메시지가 간다', async () => {
        const { launcher, wait, getCb } = cbSetup()
        launcher.emit(call('r1', 'register', [{ __type: 'CALLBACK_REF', id: 'cb_a' }]))
        await wait(() => launcher.posted.length === 1)
        const ac = new AbortController()
        void getCb()(ac.signal)
        const inv = launcher.find('INVOKE_CALLBACK')[0]
        expect(inv.args![0]).toEqual({ __type: 'ABORT_SIGNAL_REF', abortId: expect.stringMatching(/^abort_/), aborted: false })
        expect(launcher.find('ABORT_SIGNAL')).toHaveLength(0)
        ac.abort()
        expect(launcher.find('ABORT_SIGNAL')[0].abortId).toBe(inv.args![0].abortId)
    })

    it('이미 중단된 AbortSignal 은 aborted:true 로 가고 따로 듣지 않는다', async () => {
        const { launcher, wait, getCb } = cbSetup()
        launcher.emit(call('r1', 'register', [{ __type: 'CALLBACK_REF', id: 'cb_a' }]))
        await wait(() => launcher.posted.length === 1)
        void getCb()(AbortSignal.abort())
        expect(launcher.find('INVOKE_CALLBACK')[0].args![0].aborted).toBe(true)
        expect(launcher.find('ABORT_SIGNAL')).toHaveLength(0)
    })

    it('샌드박스로 보내다 실패하면(복제 불가) 콜백 호출이 거부된다', async () => {
        const { launcher, wait, getCb } = cbSetup()
        launcher.emit(call('r1', 'register', [{ __type: 'CALLBACK_REF', id: 'cb_a' }]))
        await wait(() => launcher.posted.length === 1)
        await expect(getCb()(() => 1)).rejects.toThrow()
    })

    it('콜백이 돌려준 스트림(STREAM_PORT)은 ReadableStream 이 되어 pull, chunk, 끝을 주고받는다 (factory.ts:732-790)', async () => {
        const { launcher, wait, getCb } = cbSetup()
        launcher.emit(call('r1', 'register', [{ __type: 'CALLBACK_REF', id: 'cb_a' }]))
        await wait(() => launcher.posted.length === 1)
        const p = getCb()()
        const inv = launcher.find('INVOKE_CALLBACK')[0]
        launcher.emit({ type: 'CALLBACK_RETURN', reqId: inv.reqId, result: { body: { __type: 'STREAM_PORT', streamId: 's1' }, n: 1 } })
        const result: any = await p
        expect(result.n).toBe(1)
        const reader = (result.body as ReadableStream).getReader()
        const first = reader.read()
        await wait(() => launcher.find('STREAM_PULL').length >= 1)
        expect(launcher.find('STREAM_PULL')[0].streamId).toBe('s1')
        launcher.emit({ type: 'STREAM_CHUNK', streamId: 's1', done: false, value: 'a' })
        await expect(first).resolves.toEqual({ done: false, value: 'a' })
        const second = reader.read()
        launcher.emit({ type: 'STREAM_CHUNK', streamId: 's1', done: true })
        await expect(second).resolves.toEqual({ done: true, value: undefined })
    })

    it('오류로 끝나는 스트림은 오류를 낸다. 취소하면 STREAM_CANCEL', async () => {
        const { launcher, wait, getCb } = cbSetup()
        launcher.emit(call('r1', 'register', [{ __type: 'CALLBACK_REF', id: 'cb_a' }]))
        await wait(() => launcher.posted.length === 1)
        const mk = async (streamId: string) => {
            const p = getCb()()
            const inv = launcher.find('INVOKE_CALLBACK').at(-1)!
            launcher.emit({ type: 'CALLBACK_RETURN', reqId: inv.reqId, result: { __type: 'STREAM_PORT', streamId } })
            return (await p) as ReadableStream
        }
        const bad = await mk('e1')
        const rd = bad.getReader()
        const pending = rd.read()
        await wait(() => launcher.find('STREAM_PULL').length >= 1)
        launcher.emit({ type: 'STREAM_CHUNK', streamId: 'e1', done: true, error: 'upstream died' })
        await expect(pending).rejects.toThrow('upstream died')

        const cancelled = await mk('c1')
        await cancelled.cancel()
        expect(launcher.find('STREAM_CANCEL')[0].streamId).toBe('c1')
        // 취소한 뒤에 온 chunk 는 무시한다
        launcher.emit({ type: 'STREAM_CHUNK', streamId: 'c1', done: false, value: 'late' })
    })
})

describe('SandboxHost 중단 신호 인자 (factory.ts:640-655, 841-848, 900)', () => {
    it('객체 안의 ABORT_SIGNAL_REF 가 AbortSignal 이 되고 ABORT_SIGNAL 메시지로 중단된다', async () => {
        let signal: AbortSignal | null = null
        let release!: () => void
        const gate = new Promise<void>((r) => { release = r })
        const { launcher, wait } = setup({
            run: async (o: any) => { signal = o.signal; await gate; return o.keep },
        })
        launcher.emit(call('r1', 'run', [{ keep: 5, signal: { __type: 'ABORT_SIGNAL_REF', abortId: 'ab1', aborted: false } }]))
        await wait(() => signal !== null)
        expect(signal!.aborted).toBe(false)
        launcher.emit({ type: 'ABORT_SIGNAL', abortId: 'ab1' })
        expect(signal!.aborted).toBe(true)
        release()
        await wait(() => launcher.posted.length === 1)
        expect(launcher.posted[0].result).toBe(5)
    })

    it('aborted:true 로 오면 이미 중단된 신호다', async () => {
        let signal: AbortSignal | null = null
        const { launcher, wait } = setup({ run: (o: any) => { signal = o.signal } })
        launcher.emit(call('r1', 'run', [{ signal: { __type: 'ABORT_SIGNAL_REF', abortId: 'ab1', aborted: true } }]))
        await wait(() => launcher.posted.length === 1)
        expect(signal!.aborted).toBe(true)
    })

    it('호출이 끝난 뒤 온 ABORT_SIGNAL 은 아무것도 하지 않는다(등록을 지웠다)', async () => {
        let signal: AbortSignal | null = null
        const { launcher, wait } = setup({ run: (o: any) => { signal = o.signal } })
        launcher.emit(call('r1', 'run', [{ signal: { __type: 'ABORT_SIGNAL_REF', abortId: 'ab1', aborted: false } }]))
        await wait(() => launcher.posted.length === 1)
        launcher.emit({ type: 'ABORT_SIGNAL', abortId: 'ab1' })
        expect(signal!.aborted).toBe(false)
    })
})

describe('SandboxHost 응답 스트림 (factory.ts:553-575, 660-730, 889-917)', () => {
    it('Response 는 CALLBACK_STREAMS 로 가고 본문은 STREAM_PORT 가 된다. pull 마다 chunk 가 간다', async () => {
        const enc = new TextEncoder()
        const { launcher, wait } = setup({
            get: () => new Response('hello', { status: 201, statusText: 'Made', headers: { a: 'b' } }),
        })
        launcher.emit(call('r1', 'get'))
        await wait(() => launcher.posted.length === 1)
        const result = launcher.posted[0].result
        expect(result.__type).toBe('CALLBACK_STREAMS')
        expect(result.__specialType).toBe('Response')
        expect(result.init.status).toBe(201)
        expect(result.init.statusText).toBe('Made')
        expect(result.init.headers).toContainEqual(['a', 'b'])
        expect(result.value.__type).toBe('STREAM_PORT')
        const streamId = result.value.streamId

        launcher.emit({ type: 'STREAM_PULL', streamId })
        await wait(() => launcher.find('STREAM_CHUNK').length === 1)
        const chunk = launcher.find('STREAM_CHUNK')[0]
        expect([chunk.done, new TextDecoder().decode(chunk.value)]).toEqual([false, 'hello'])
        void enc
        launcher.emit({ type: 'STREAM_PULL', streamId })
        await wait(() => launcher.find('STREAM_CHUNK').length === 2)
        expect(launcher.find('STREAM_CHUNK')[1]).toMatchObject({ streamId, done: true })
        // 끝난 스트림에 더 와도 아무 일 없다
        launcher.emit({ type: 'STREAM_PULL', streamId })
    })

    it('ReadableStream 결과 자체도 STREAM_PORT 가 된다. 한 번에 한 조각씩만(pull 한 번에 한 조각)', async () => {
        const { launcher, wait } = setup({
            s: () => new ReadableStream({ start(c) { c.enqueue('x'); c.enqueue('y'); c.close() } }),
        })
        launcher.emit(call('r1', 's'))
        await wait(() => launcher.posted.length === 1)
        const { streamId } = launcher.posted[0].result
        expect(launcher.posted[0].result.__type).toBe('STREAM_PORT')
        launcher.emit({ type: 'STREAM_PULL', streamId })
        await wait(() => launcher.find('STREAM_CHUNK').length === 1)
        expect(launcher.find('STREAM_CHUNK')).toHaveLength(1)
        launcher.emit({ type: 'STREAM_PULL', streamId })
        launcher.emit({ type: 'STREAM_PULL', streamId })
        await wait(() => launcher.find('STREAM_CHUNK').length === 3)
        expect(launcher.find('STREAM_CHUNK').map((c) => [c.done, c.value])).toEqual([[false, 'x'], [false, 'y'], [true, undefined]])
    })

    it('샌드박스가 취소하면 원래 스트림도 취소된다', async () => {
        const cancel = vi.fn()
        const { launcher, wait } = setup({ s: () => new ReadableStream({ cancel }) })
        launcher.emit(call('r1', 's'))
        await wait(() => launcher.posted.length === 1)
        launcher.emit({ type: 'STREAM_CANCEL', streamId: launcher.posted[0].result.streamId })
        await wait(() => cancel.mock.calls.length === 1)
    })

    it('읽다가 오류가 나면 done:true 와 error 를 보낸다', async () => {
        const { launcher, wait } = setup({
            s: () => new ReadableStream({ pull() { throw new Error('read failed') } }),
        })
        launcher.emit(call('r1', 's'))
        await wait(() => launcher.posted.length === 1)
        launcher.emit({ type: 'STREAM_PULL', streamId: launcher.posted[0].result.streamId })
        await wait(() => launcher.find('STREAM_CHUNK').length === 1)
        expect(launcher.find('STREAM_CHUNK')[0]).toMatchObject({ done: true, error: 'read failed' })
    })

    it('조각을 복제할 수 없으면 오류로 끝낸다(원본 postMessage 실패와 같은 자리)', async () => {
        const { launcher, wait } = setup({
            s: () => new ReadableStream({ start(c) { c.enqueue(() => 1) } }),
        })
        launcher.emit(call('r1', 's'))
        await wait(() => launcher.posted.length === 1)
        launcher.emit({ type: 'STREAM_PULL', streamId: launcher.posted[0].result.streamId })
        await wait(() => launcher.find('STREAM_CHUNK').length === 1)
        expect(launcher.find('STREAM_CHUNK')[0].done).toBe(true)
        expect(launcher.find('STREAM_CHUNK')[0].error).toBeTruthy()
    })

    it('응답을 보내지 못하면 스트림을 되돌리고 "Failed to post message to iframe" 오류를 보낸다', async () => {
        const cancel = vi.fn()
        const logger: Logger = { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }
        const { launcher, wait } = setup({ s: () => new ReadableStream({ cancel }) }, { logger })
        launcher.failNextPost = new Error('clone failed')
        launcher.emit(call('r1', 's'))
        await wait(() => launcher.posted.length === 1)
        expect(launcher.posted[0]).toMatchObject({ type: 'RESPONSE', reqId: 'r1', error: 'Failed to post message to iframe: clone failed' })
        await wait(() => cancel.mock.calls.length === 1)
        expect(logger.error).toHaveBeenCalled()
    })

    it('WritableStream 은 그대로 실어 보낸다(원본 모양). 프로세스 사이로는 복제되지 않아 오류 응답이 된다', async () => {
        const { launcher, wait } = setup({ w: () => new WritableStream() })
        launcher.emit(call('r1', 'w'))
        await wait(() => launcher.posted.length === 1)
        expect(launcher.posted[0].error).toMatch(/^Failed to post message to iframe: /)
    })
})

describe('SandboxHost executeInIframe (factory.ts:485-511)', () => {
    it('결과와 오류를 돌려준다', async () => {
        const launcher = new FakeSandboxLauncher()
        const host = new SandboxHost({}, { launcher, ids: counterIds() })
        host.run('c')
        const ok = host.executeInIframe('return 2')
        const bad = host.executeInIframe('throw 1')
        const [a, b] = launcher.find('EXECUTE_CODE')
        expect(a.code).toBe('return 2')
        expect(a.reqId).toMatch(/^exec_/)
        launcher.emit({ type: 'EXEC_RESULT', reqId: b.reqId, error: 'oops' })
        launcher.emit({ type: 'EXEC_RESULT', reqId: a.reqId, result: 2 })
        await expect(ok).resolves.toBe(2)
        await expect(bad).rejects.toThrow('oops')
    })

    it('실행하기 전에는 거부된다', async () => {
        const host = new SandboxHost({}, { launcher: new FakeSandboxLauncher(), ids: counterIds() })
        await expect(host.executeInIframe('x')).rejects.toThrow('not running')
    })
})

describe('SandboxHost 끝내기 (factory.ts:959-972)', () => {
    it('terminate 는 샌드박스를 끝내고, 걸려 있던 콜백과 실행을 오류로 끝낸다', async () => {
        let cb: any
        const { launcher, host, wait } = setup({ reg: (f: any) => { cb = f } })
        launcher.emit(call('r1', 'reg', [{ __type: 'CALLBACK_REF', id: 'cb_a' }]))
        await wait(() => launcher.posted.length === 1)
        const pendingCb = cb()
        const pendingExec = host.executeInIframe('x')
        const caught = Promise.allSettled([pendingCb, pendingExec])
        host.terminate()
        expect(launcher.terminateCalls).toBe(1)
        const [a, b] = await caught
        expect(a).toMatchObject({ status: 'rejected' })
        expect((a as any).reason.message).toBe('Sandbox terminated')
        expect((b as any).reason.message).toBe('Sandbox terminated')
    })

    it('terminate 는 받던 스트림을 오류로 끝낸다 (closeActiveStreams)', async () => {
        let cb: any
        const { launcher, host, wait } = setup({ reg: (f: any) => { cb = f } })
        launcher.emit(call('r1', 'reg', [{ __type: 'CALLBACK_REF', id: 'cb_a' }]))
        await wait(() => launcher.posted.length === 1)
        const p = cb()
        launcher.emit({ type: 'CALLBACK_RETURN', reqId: launcher.find('INVOKE_CALLBACK')[0].reqId, result: { __type: 'STREAM_PORT', streamId: 's1' } })
        const stream = (await p) as ReadableStream
        const reading = stream.getReader().read()
        host.terminate()
        await expect(reading).rejects.toThrow('Sandbox terminated')
    })

    it('terminate 뒤에는 샌드박스가 보낸 메시지를 처리하지 않는다. 인스턴스도 지워진다', async () => {
        const fn = vi.fn()
        const { launcher, host } = setup({ f: fn })
        host.terminate()
        launcher.emit(call('r1', 'f'))
        await Promise.resolve()
        expect(fn).not.toHaveBeenCalled()
        expect(launcher.posted).toEqual([])
    })

    it('terminate 를 여러 번 불러도 샌드박스는 한 번만 끝낸다', () => {
        const { launcher, host } = setup()
        host.terminate()
        host.terminate()
        expect(launcher.terminateCalls).toBe(1)
    })

    it('API 가 끝나기 전에 terminate 하면 응답은 보내지 않는다', async () => {
        let release!: () => void
        const gate = new Promise<void>((r) => { release = r })
        const { launcher, host } = setup({ slow: async () => { await gate; return 1 } })
        launcher.emit(call('r1', 'slow'))
        host.terminate()
        release()
        await new Promise((r) => setTimeout(r, 10))
        expect(launcher.posted).toEqual([])
    })
})

describe('SandboxHost 샌드박스가 스스로 끝났을 때', () => {
    it('걸려 있던 호출을 "Sandbox exited" 오류로 끝내고 onExit 을 한 번 부른다', async () => {
        let cb: any
        const onExit = vi.fn()
        const { launcher, host, wait } = setup({ reg: (f: any) => { cb = f } }, { onExit })
        launcher.emit(call('r1', 'reg', [{ __type: 'CALLBACK_REF', id: 'cb_a' }]))
        await wait(() => launcher.posted.length === 1)
        const pending = cb()
        const caught = pending.catch((e: Error) => e.message)
        launcher.options.onExit('Sandbox process did not respond')
        launcher.options.onExit('again')
        await expect(caught).resolves.toBe('Sandbox exited: Sandbox process did not respond')
        expect(onExit).toHaveBeenCalledTimes(1)
        expect(onExit).toHaveBeenCalledWith('Sandbox process did not respond')
        // 끝난 샌드박스에는 terminate 가 와도 (이미 끝났으므로) 다시 끝내지 않는다
        host.terminate()
        expect(launcher.terminateCalls).toBe(0)
        await expect(host.executeInIframe('x')).rejects.toThrow('not running')
    })

    it('terminate 로 끝낸 뒤에는 onExit 을 부르지 않는다', () => {
        const onExit = vi.fn()
        const { launcher, host } = setup({}, { onExit })
        host.terminate()
        launcher.options.onExit('late')
        expect(onExit).not.toHaveBeenCalled()
    })

    it('끝난 샌드박스의 콜백 감싸개를 부르면 보내지 않고 바로 거부한다(스스로 끝남)', async () => {
        let cb: any
        const { launcher, wait } = setup({ reg: (f: any) => { cb = f } })
        launcher.emit(call('r1', 'reg', [{ __type: 'CALLBACK_REF', id: 'cb_a' }]))
        await wait(() => launcher.posted.length === 1)
        launcher.options.onExit('boom')
        const sent = launcher.posted.length
        expect(await settleOrHang(cb())).toBe('Sandbox exited: boom')
        expect(launcher.find('INVOKE_CALLBACK')).toHaveLength(0)
        expect(launcher.posted).toHaveLength(sent)
    })

    it('끝난 샌드박스의 콜백 감싸개를 부르면 보내지 않고 바로 거부한다(terminate)', async () => {
        let cb: any
        const { launcher, host, wait } = setup({ reg: (f: any) => { cb = f } })
        launcher.emit(call('r1', 'reg', [{ __type: 'CALLBACK_REF', id: 'cb_a' }]))
        await wait(() => launcher.posted.length === 1)
        host.terminate()
        const sent = launcher.posted.length
        expect(await settleOrHang(cb())).toBe('Sandbox terminated')
        expect(launcher.find('INVOKE_CALLBACK')).toHaveLength(0)
        expect(launcher.posted).toHaveLength(sent)
    })

    it('끝난 뒤 AbortSignal 인자를 넣고 불러도 바로 거부되고 ABORT_SIGNAL 은 나가지 않는다', async () => {
        let cb: any
        const { launcher, wait } = setup({ reg: (f: any) => { cb = f } })
        launcher.emit(call('r1', 'reg', [{ __type: 'CALLBACK_REF', id: 'cb_a' }]))
        await wait(() => launcher.posted.length === 1)
        launcher.options.onExit('boom')
        const ac = new AbortController()
        expect(await settleOrHang(cb(ac.signal))).toBe('Sandbox exited: boom')
        ac.abort()
        expect(launcher.find('ABORT_SIGNAL')).toHaveLength(0)
        expect(launcher.find('INVOKE_CALLBACK')).toHaveLength(0)
    })

    it('끝난 뒤에 처음 받은 CALLBACK_REF 의 감싸개도 바로 거부한다', async () => {
        const { launcher, host } = setup()
        host.terminate()
        // 끝난 뒤에는 샌드박스 메시지를 처리하지 않으므로 감싸개는 본체 안에서 만든다
        const wrapper = (host as any).callbacks.wrapperFor({ __type: 'CALLBACK_REF', id: 'late' })
        expect(await settleOrHang(wrapper())).toBe('Sandbox terminated')
        expect(launcher.find('INVOKE_CALLBACK')).toHaveLength(0)
    })

    it('콜백이 돌려준 스트림은 읽는 도중 샌드박스가 스스로 끝나면 "Sandbox exited" 로 거부된다', async () => {
        let cb: any
        const { launcher, wait } = setup({ reg: (f: any) => { cb = f } })
        launcher.emit(call('r1', 'reg', [{ __type: 'CALLBACK_REF', id: 'cb_a' }]))
        await wait(() => launcher.posted.length === 1)
        const p = cb()
        launcher.emit({ type: 'CALLBACK_RETURN', reqId: launcher.find('INVOKE_CALLBACK')[0].reqId, result: { __type: 'STREAM_PORT', streamId: 's1' } })
        const reader = ((await p) as ReadableStream).getReader()
        const first = reader.read()
        await wait(() => launcher.find('STREAM_PULL').length >= 1)
        launcher.emit({ type: 'STREAM_CHUNK', streamId: 's1', done: false, value: 'a' })
        await expect(first).resolves.toEqual({ done: false, value: 'a' })
        const next = reader.read()
        launcher.options.onExit('boom')
        expect(await settleOrHang(next)).toBe('Sandbox exited: boom')
    })

    it('executeInIframe 은 끝난 뒤(스스로 끝남, terminate)에 바로 "Sandbox is not running" 으로 거부한다', async () => {
        const a = setup()
        a.launcher.options.onExit('boom')
        expect(await settleOrHang(a.host.executeInIframe('x'))).toBe('Sandbox is not running')
        const b = setup()
        b.host.terminate()
        expect(await settleOrHang(b.host.executeInIframe('x'))).toBe('Sandbox is not running')
    })

    it('샌드박스 안의 console 출력은 logger 로 간다', () => {
        const logger: Logger = { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }
        const { launcher } = setup({}, { logger })
        launcher.options.onLog!('log', ['a'])
        launcher.options.onLog!('error', ['b'])
        expect(logger.info).toHaveBeenCalledWith('[plugin]', 'a')
        expect(logger.error).toHaveBeenCalledWith('[plugin]', 'b')
    })
})
