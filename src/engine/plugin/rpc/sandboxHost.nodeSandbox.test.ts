import { afterEach, describe, expect, it, vi } from 'vitest'
import { createNodePluginSandboxLauncher } from '../../../adapters/plugin/nodePluginSandbox'
import type { Logger } from '../../../ports/logger'
import { SandboxHost } from './sandboxHost'
import { counterIds } from './sandboxHost.testkit'

// 본체(SandboxHost)와 진짜 자식 프로세스 샌드박스를 이어서 왕복을 시험한다.
// API 표는 원본 v3.svelte.ts 의 _getPropertiesForInitialization(1341), _getAliases(1379) 모양을 따른다.

const hosts: SandboxHost[] = []
afterEach(() => {
    for (const h of hosts.splice(0)) h.terminate()
})

class Counter {
    __classType = 'REMOTE_REQUIRED' as const
    n = 0
    inc(by: number) { this.n += by; return this.n }
}

function launch(code: string, extraApi: Record<string, unknown> = {}, opts: { memoryLimitMb?: number; onExit?: (r: string) => void; logger?: Logger } = {}) {
    const results: unknown[] = []
    const api: Record<string, unknown> = {
        _getPropertiesForInitialization: () => ({ list: ['version'], version: '3.0' }),
        _getAliases: () => ({ store: { get: '_storeGet' } }),
        _storeGet: (k: string) => 'value-of-' + k,
        report: (...a: unknown[]) => { results.push(a.length === 1 ? a[0] : a) },
        ...extraApi,
    }
    const launcher = createNodePluginSandboxLauncher({ heartbeatIntervalMs: 0, memoryLimitMb: opts.memoryLimitMb })
    const host = new SandboxHost(api, { launcher, ids: counterIds(), onExit: opts.onExit, logger: opts.logger })
    hosts.push(host)
    host.run(code)
    const until = (cond: () => boolean) => vi.waitFor(() => { if (!cond()) throw new Error('not yet') }, { timeout: 15000, interval: 20 })
    return { host, results, until }
}

describe('SandboxHost + 자식 프로세스', () => {
    it('초기화 값과 별칭이 risuai 에 붙고, API 를 부르면 값이 돌아온다', async () => {
        const { results, until } = launch(
            `await risuai.report(risuai.version, await risuai.store.get('k'), await risuai.twice(4));`,
            { twice: (n: number) => n * 2 },
        )
        await until(() => results.length === 1)
        expect(results[0]).toEqual(['3.0', 'value-of-k', 8])
    }, 30000)

    it('원격 참조: 본체의 객체를 플러그인이 메서드로 부르고 release 한다', async () => {
        const made: Counter[] = []
        const { results, until } = launch(
            `const c = await risuai.makeCounter(); await c.inc(2); const n = await c.inc(5); c.release(); await risuai.report(n);`,
            { makeCounter: () => { const c = new Counter(); made.push(c); return c } },
        )
        await until(() => results.length === 1)
        expect(results[0]).toBe(7)
        expect(made[0].n).toBe(7)
    }, 30000)

    it('플러그인이 원격 참조를 인자로 되돌려 보내면 같은 객체가 온다', async () => {
        let same = false
        const made: Counter[] = []
        const { results, until } = launch(
            `const c = await risuai.makeCounter(); await risuai.check(c); await risuai.report('done');`,
            { makeCounter: () => { const c = new Counter(); made.push(c); return c }, check: (c: unknown) => { same = c === made[0] } },
        )
        await until(() => results.length === 1)
        expect(same).toBe(true)
    }, 30000)

    it('콜백 왕복: 본체가 플러그인 콜백을 부르고 반환값을 받는다', async () => {
        let registered: ((...a: unknown[]) => Promise<unknown>) | null = null
        const { results, until } = launch(
            `await risuai.onMessage(async (text, data) => ({ upper: text.toUpperCase(), sum: data.reduce((a, b) => a + b, 0) }));`,
            { onMessage: (f: (...a: unknown[]) => Promise<unknown>) => { registered = f } },
        )
        await until(() => registered !== null)
        const out = await registered!('abc', new Uint8Array([1, 2, 3]))
        expect(out).toEqual({ upper: 'ABC', sum: 6 })
        void results
    }, 30000)

    it('콜백이 던진 오류는 본체에서 거부로 보인다', async () => {
        let registered: (() => Promise<unknown>) | null = null
        const { until } = launch(
            `await risuai.onMessage(() => { throw new Error('plugin said no'); });`,
            { onMessage: (f: () => Promise<unknown>) => { registered = f } },
        )
        await until(() => registered !== null)
        await expect(registered!()).rejects.toThrow('plugin said no')
    }, 30000)

    it('AbortSignal: 플러그인이 중단하면 본체의 API 가 받은 신호가 중단된다', async () => {
        let signal: AbortSignal | null = null
        const { results, until } = launch(
            `const c = new AbortController(); risuai.hold({ signal: c.signal }); await risuai.report('sent'); c.abort();`,
            { hold: (o: { signal: AbortSignal }) => { signal = o.signal; return new Promise(() => {}) } },
        )
        await until(() => signal !== null && results.length === 1)
        await until(() => signal!.aborted)
    }, 30000)

    it('본체의 Response 를 플러그인이 Response 로 읽는다(스트림 왕복)', async () => {
        const { results, until } = launch(
            `const r = await risuai.get(); const t = await r.text(); await risuai.report(r.status, r.headers.get('x-a'), t);`,
            { get: () => new Response('line1\nline2', { status: 202, headers: { 'x-a': 'yes' } }) },
        )
        await until(() => results.length === 1)
        expect(results[0]).toEqual([202, 'yes', 'line1\nline2'])
    }, 30000)

    it('플러그인 콜백이 돌려준 스트림을 본체가 읽는다', async () => {
        let registered: (() => Promise<{ body: ReadableStream }>) | null = null
        const { until } = launch(
            `await risuai.onStream(() => ({ body: new ReadableStream({ start(c) { c.enqueue(new Uint8Array([1,2])); c.enqueue(new Uint8Array([3])); c.close(); } }) }));`,
            { onStream: (f: () => Promise<{ body: ReadableStream }>) => { registered = f } },
        )
        await until(() => registered !== null)
        const { body } = await registered!()
        const reader = body.getReader()
        const got: number[] = []
        for (;;) {
            const { done, value } = await reader.read()
            if (done) break
            got.push(...(value as Uint8Array))
        }
        expect(got).toEqual([1, 2, 3])
    }, 30000)

    it('API 오류는 플러그인에서 예외가 된다', async () => {
        const { results, until } = launch(
            `try { await risuai.fail(); } catch (e) { await risuai.report(e.message); }`,
            { fail: () => { throw new Error('host side failure') } },
        )
        await until(() => results.length === 1)
        expect(results[0]).toBe('host side failure')
    }, 30000)

    it('플러그인의 console 이 logger 로 온다', async () => {
        const logger: Logger = { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }
        const { until } = launch(`console.info('from plugin');`, {}, { logger })
        await until(() => (logger.info as ReturnType<typeof vi.fn>).mock.calls.some((c) => c[1] === 'from plugin'))
    }, 30000)

    // 플러그인 코드는 비동기로 돌아 오래 도는 것만으로는 내려가지 않는다(원본처럼 계속 돈다). 스스로 끝나는 길은 메모리 한계 초과다(자식이 'fatal' 을 알리고 끝난다).
    it('메모리 한계를 넘는 플러그인은 끝나고, 걸려 있던 콜백 호출이 오류로 끝난다', async () => {
        let registered: (() => Promise<unknown>) | null = null
        const onExit = vi.fn()
        const { until } = launch(
            `await risuai.onMessage(() => { const a = []; while (true) a.push(new Array(10000).fill(1)); });`,
            { onMessage: (f: () => Promise<unknown>) => { registered = f } },
            { memoryLimitMb: 16, onExit },
        )
        await until(() => registered !== null)
        // 콜백이 메모리를 다 쓰는 동안 답이 오지 않다가 샌드박스가 끝난다
        const pending = registered!()
        const message = await pending.then(() => 'resolved', (e: Error) => e.message)
        expect(message).toContain('Sandbox exited: Sandbox process stopped')
        expect(message).toContain('memory limit')
        expect(onExit).toHaveBeenCalledTimes(1)
    }, 30000)

    it('terminate 하면 걸려 있던 콜백 호출이 "Sandbox terminated" 로 끝난다', async () => {
        let registered: (() => Promise<unknown>) | null = null
        const { host, until } = launch(
            `await risuai.onMessage(() => new Promise(() => {}));`,
            { onMessage: (f: () => Promise<unknown>) => { registered = f } },
        )
        await until(() => registered !== null)
        const pending = registered!().then(() => 'resolved', (e: Error) => e.message)
        host.terminate()
        await expect(pending).resolves.toBe('Sandbox terminated')
    }, 30000)
})
