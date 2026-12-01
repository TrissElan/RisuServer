import { existsSync, readFileSync } from 'node:fs'
import { execFile, fork, spawn } from 'node:child_process'
import { createServer } from 'node:net'
import type { AddressInfo } from 'node:net'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { afterEach, describe, expect, it } from 'vitest'
import type { RpcMessage } from '../../ports/pluginSandbox'
import { buildInitMessage, createNodePluginSandboxLauncher, decodeChildRpc, encodeRpcForChild, resolveIsolatedVmAddon, sandboxExecArgv, sandboxReadPaths, selectIsolatedVmAddonName } from './nodePluginSandbox'
import { BYTES_SAMPLE_SRC, BYTES_SHAPE_SRC, bytesTools, closeAll, reports, start, waitGone } from './nodePluginSandbox.testkit'

// 진짜 자식 프로세스를 띄운다(도우미는 nodePluginSandbox.testkit.ts).

const execFileAsync = promisify(execFile)

function childEnv(): NodeJS.ProcessEnv {
    const env: NodeJS.ProcessEnv = {}
    for (const key of ['SystemRoot', 'SYSTEMROOT', 'windir']) {
        const value = process.env[key]
        if (value !== undefined) env[key] = value
    }
    return env
}

// 자식을 직접 띄운다(sandboxChild.ts 를 주어진 node 옵션으로). 끝난 자식은 쓰는 쪽이 SIGKILL 하고 waitGone 으로 확인한다.
function forkChild(execArgv: string[]) {
    const entry = fileURLToPath(new URL('./sandboxChild.ts', import.meta.url))
    const child = fork(entry, [], {
        execPath: process.execPath,
        execArgv: execArgv.length > 0 ? execArgv : sandboxExecArgv(entry),
        serialization: 'advanced',
        stdio: ['ignore', 'ignore', 'pipe', 'ipc'],
        env: childEnv(),
        windowsHide: true,
    })
    const state = { stderr: '', logs: [] as string[][], exitCode: undefined as number | null | undefined }
    child.stderr?.on('data', (chunk: Buffer) => {
        state.stderr += chunk.toString('utf8')
    })
    child.on('exit', (code) => {
        state.exitCode = code
    })
    return { child, state, entry, pid: child.pid! }
}

async function until(predicate: () => boolean, ms: number, what: string): Promise<void> {
    const end = Date.now() + ms
    while (!predicate()) {
        if (Date.now() > end) throw new Error('timeout waiting for ' + what)
        await new Promise((r) => setTimeout(r, 20))
    }
}

afterEach(() => {
    closeAll()
})

describe('nodePluginSandbox: 호출과 응답', () => {
    it('플러그인이 API 를 부르고 응답 값을 받는다', async () => {
        const h = start(
            `const r = await risuai.add(1, 2); await risuai.report(r, risuai.K);`,
            (m, s) => {
                if (m.method === 'add') s.postMessage({ type: 'RESPONSE', reqId: m.reqId, result: m.args![0] + m.args![1] })
                if (m.method === 'report') s.postMessage({ type: 'RESPONSE', reqId: m.reqId, result: null })
            },
        )
        await h.until(() => reports(h).length === 1)
        // add 의 응답 3, 초기화로 받은 상수 K(원본 _getPropertiesForInitialization)가 risuai.K 로 보인다
        expect(reports(h)[0].args).toEqual([3, 7])
    }, 30000)

    it('오류 응답은 플러그인 쪽에서 예외가 된다', async () => {
        const h = start(
            `try { await risuai.boom(); } catch (e) { await risuai.report(e.message); }`,
            (m, s) => {
                if (m.method === 'boom') s.postMessage({ type: 'RESPONSE', reqId: m.reqId, error: 'host failed' })
                if (m.method === 'report') s.postMessage({ type: 'RESPONSE', reqId: m.reqId, result: null })
            },
        )
        await h.until(() => reports(h).length === 1)
        expect(reports(h)[0].args).toEqual(['host failed'])
    }, 30000)

    it('콜백을 CALLBACK_REF 로 넘기고, INVOKE_CALLBACK 에 CALLBACK_RETURN 으로 답한다', async () => {
        const h = start(
            `await risuai.onEvent((x, bytes) => ({ doubled: x * 2, len: bytes.length, isU8: bytes instanceof Uint8Array }));`,
            (m, s) => {
                if (m.method === 'onEvent') {
                    const ref = m.args![0]
                    expect(ref.__type).toBe('CALLBACK_REF')
                    s.postMessage({ type: 'RESPONSE', reqId: m.reqId, result: null })
                    s.postMessage({ type: 'INVOKE_CALLBACK', id: ref.id, reqId: 'r1', args: [21, new Uint8Array([1, 2, 3])] })
                }
            },
        )
        await h.until(() => h.messages.some((m) => m.type === 'CALLBACK_RETURN'))
        const ret = h.messages.find((m) => m.type === 'CALLBACK_RETURN')!
        expect(ret.reqId).toBe('r1')
        expect(ret.result).toEqual({ doubled: 42, len: 3, isU8: true })
    }, 30000)

    it('없는 콜백을 부르면 오류로 답한다', async () => {
        const h = start(`await risuai.ping();`, (m, s) => {
            if (m.method === 'ping') {
                s.postMessage({ type: 'RESPONSE', reqId: m.reqId, result: null })
                s.postMessage({ type: 'INVOKE_CALLBACK', id: 'nope', reqId: 'r2', args: [] })
            }
        })
        await h.until(() => h.messages.some((m) => m.type === 'CALLBACK_RETURN'))
        expect(h.messages.find((m) => m.type === 'CALLBACK_RETURN')!.error).toBe('Callback not found or released')
    }, 30000)

    it('REMOTE_REF 는 프록시가 되어 CALL_INSTANCE 로 나가고 release 는 RELEASE_INSTANCE 가 된다', async () => {
        const h = start(
            `const o = await risuai.make(); const v = await o.hello('a'); await risuai.report(v); o.release();`,
            (m, s) => {
                if (m.method === 'make') s.postMessage({ type: 'RESPONSE', reqId: m.reqId, result: { __type: 'REMOTE_REF', id: 'ref_1' } })
                if (m.type === 'CALL_INSTANCE') s.postMessage({ type: 'RESPONSE', reqId: m.reqId, result: 'hi ' + m.args![0] })
                if (m.method === 'report') s.postMessage({ type: 'RESPONSE', reqId: m.reqId, result: null })
            },
        )
        await h.until(() => h.messages.some((m) => m.type === 'RELEASE_INSTANCE'))
        const call = h.messages.find((m) => m.type === 'CALL_INSTANCE')!
        expect([call.id, call.method, call.args]).toEqual(['ref_1', 'hello', ['a']])
        expect(reports(h)[0].args).toEqual(['hi a'])
        expect(h.messages.find((m) => m.type === 'RELEASE_INSTANCE')!.id).toBe('ref_1')
    }, 30000)

    it('AbortSignal 은 ABORT_SIGNAL_REF 와 ABORT_SIGNAL 메시지로 나간다', async () => {
        const h = start(
            `const c = new AbortController(); const p = risuai.run({ signal: c.signal }); c.abort(); await p;`,
            (m, s) => {
                if (m.method === 'run') s.postMessage({ type: 'RESPONSE', reqId: m.reqId, result: null })
            },
        )
        await h.until(() => h.messages.some((m) => m.type === 'ABORT_SIGNAL'))
        const run = h.messages.find((m) => m.method === 'run')!
        expect(run.args![0].signal.__type).toBe('ABORT_SIGNAL_REF')
        expect(run.args![0].signal.aborted).toBe(false)
        expect(h.messages.find((m) => m.type === 'ABORT_SIGNAL')!.abortId).toBe(run.args![0].signal.abortId)
    }, 30000)

    it('CALLBACK_STREAMS Response 를 STREAM_PORT 로 받아 읽고, 읽을 때마다 STREAM_PULL 을 보낸다', async () => {
        const h = start(
            `const r = await risuai.fetchLike(); await risuai.report(r.status, await r.text());`,
            (m, s) => {
                if (m.method === 'fetchLike') {
                    s.postMessage({
                        type: 'RESPONSE',
                        reqId: m.reqId,
                        result: {
                            __type: 'CALLBACK_STREAMS',
                            __specialType: 'Response',
                            value: { __type: 'STREAM_PORT', streamId: 's1' },
                            init: { status: 201, statusText: 'x', headers: [['a', 'b']] },
                        },
                    })
                }
                if (m.type === 'STREAM_PULL') {
                    pulls++
                    if (pulls === 1) s.postMessage({ type: 'STREAM_CHUNK', streamId: 's1', done: false, value: new TextEncoder().encode('he') })
                    if (pulls === 2) s.postMessage({ type: 'STREAM_CHUNK', streamId: 's1', done: false, value: new TextEncoder().encode('llo') })
                    if (pulls === 3) s.postMessage({ type: 'STREAM_CHUNK', streamId: 's1', done: true })
                }
                if (m.method === 'report') s.postMessage({ type: 'RESPONSE', reqId: m.reqId, result: null })
            },
        )
        let pulls = 0
        await h.until(() => reports(h).length === 1)
        expect(reports(h)[0].args).toEqual([201, 'hello'])
    }, 30000)

    it('콜백이 돌려준 ReadableStream 은 STREAM_PORT 로 나가고 STREAM_PULL 에 STREAM_CHUNK 로 답한다', async () => {
        const h = start(
            `await risuai.onEvent(() => new ReadableStream({ start(c) { c.enqueue(new Uint8Array([9])); c.enqueue(new Uint8Array([8])); c.close(); } }));`,
            (m, s) => {
                if (m.method === 'onEvent') {
                    s.postMessage({ type: 'RESPONSE', reqId: m.reqId, result: null })
                    s.postMessage({ type: 'INVOKE_CALLBACK', id: m.args![0].id, reqId: 'r3', args: [] })
                }
                if (m.type === 'CALLBACK_RETURN') {
                    const id = m.result.__type === 'STREAM_PORT' ? m.result.streamId : null
                    expect(id).toBeTruthy()
                    s.postMessage({ type: 'STREAM_PULL', streamId: id })
                    s.postMessage({ type: 'STREAM_PULL', streamId: id })
                    s.postMessage({ type: 'STREAM_PULL', streamId: id })
                }
            },
        )
        await h.until(() => h.messages.filter((m) => m.type === 'STREAM_CHUNK').length === 3)
        const chunks = h.messages.filter((m) => m.type === 'STREAM_CHUNK')
        expect(chunks.map((c) => [c.done, c.value ? Array.from(c.value as Uint8Array) : undefined])).toEqual([
            [false, [9]],
            [false, [8]],
            [true, undefined],
        ])
    }, 30000)
})

describe('nodePluginSandbox: 가둠', () => {
    it('플러그인 코드에는 process, require, fetch, WebSocket, document 등이 없고 타이머는 있다', async () => {
        const h = start(
            `await risuai.report([typeof process, typeof require, typeof fetch, typeof WebSocket, typeof XMLHttpRequest, typeof document, typeof module, typeof Buffer, typeof globalThis.parent, typeof EventSource, typeof navigator, typeof location, typeof localStorage, typeof indexedDB, typeof Worker, typeof MessageChannel, typeof setTimeout]);`,
            (m, s) => {
                if (m.method === 'report') s.postMessage({ type: 'RESPONSE', reqId: m.reqId, result: null })
            },
        )
        await h.until(() => reports(h).length === 1)
        expect(reports(h)[0].args![0]).toEqual([...Array(10).fill('undefined'), 'object', ...Array(4).fill('undefined'), 'function', 'function'])
    }, 30000)

    it('넣어 준 바깥 쪽 객체에서 Function 생성자로 빠져나오려는 시도가 막힌다', async () => {
        const h = start(
            `
            const tries = [
                () => Response.constructor('return process')(),
                () => ReadableStream.constructor('return process')(),
                () => queueMicrotask.constructor('return process')(),
                () => AbortController.constructor('return process')(),
                () => new AbortController().signal.constructor.constructor('return process')(),
                () => Object.getPrototypeOf(async function(){}).constructor('return 1')(),
            ];
            const out = [];
            for (const t of tries) { try { const v = t(); out.push(typeof v === 'object' && v && typeof v.pid === 'number' ? 'ESCAPED' : 'ran:' + String(v)); } catch (e) { out.push('blocked'); } }
            await risuai.report(out);
            `,
            (m, s) => {
                if (m.method === 'report') s.postMessage({ type: 'RESPONSE', reqId: m.reqId, result: null })
            },
        )
        await h.until(() => reports(h).length === 1)
        const out = reports(h)[0].args![0] as string[]
        expect(out).not.toContain('ESCAPED')
        // Response, ReadableStream 은 컨텍스트 안의 구현이라 Function 생성자도 컨텍스트 것이다('return process' 는 ReferenceError 로 막힌다).
        expect(out.slice(0, 2)).toEqual(['blocked', 'blocked'])
    }, 30000)

    it('권한 제한: 쓰기, 자식 프로세스, 워커, 진입 파일 밖 읽기가 막힌다. 네트워크는 --allow-net 이 있는 판에서만 막힌다(자식과 같은 node 옵션으로 확인)', async () => {
        const entry = fileURLToPath(new URL('./sandboxChild.ts', import.meta.url))
        const other = fileURLToPath(new URL('./nodePluginSandbox.ts', import.meta.url))
        // 허락이 새면 파일이 생기므로 프로젝트의 임시 폴더 안에 둔다.
        const target = fileURLToPath(new URL('../../../node_modules/.tmp/permission-probe.txt', import.meta.url))
        // 네트워크 확인용 임시 서버(127.0.0.1). 자식이 붙으면 바로 끊는다. 끝나면 닫는다.
        const server = createServer((socket) => socket.destroy())
        await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
        const port = (server.address() as AddressInfo).port
        try {
            const probe = `
                import fs from 'node:fs';
                import cp from 'node:child_process';
                import net from 'node:net';
                import { Worker } from 'node:worker_threads';
                const out = {};
                const t = (k, f) => { try { f(); out[k] = 'allowed'; } catch (e) { out[k] = e.code || 'error'; } };
                t('write', () => fs.writeFileSync(${JSON.stringify(target)}, 'x'));
                t('readEntry', () => fs.readFileSync(${JSON.stringify(entry)}));
                t('readOther', () => fs.readFileSync(${JSON.stringify(other)}));
                t('spawn', () => cp.execFileSync(process.execPath, ['-v']));
                t('worker', () => new Worker('1', { eval: true }));
                out.net = await new Promise((resolve) => {
                    try {
                        const s = net.connect({ host: '127.0.0.1', port: ${port} });
                        s.on('connect', () => { s.destroy(); resolve('allowed'); });
                        s.on('error', (e) => resolve(e.code || 'error'));
                    } catch (e) { resolve(e.code || 'error'); }
                });
                console.log(JSON.stringify(out));
            `
            const { stdout } = await execFileAsync(process.execPath, [...sandboxExecArgv(entry), '--input-type=module', '-e', probe], { encoding: 'utf8' })
            const result = JSON.parse(stdout.trim().split(/\r?\n/).pop()!)
            const { net, ...rest } = result
            expect(rest).toEqual({
                write: 'ERR_ACCESS_DENIED',
                readEntry: 'allowed',
                readOther: 'ERR_ACCESS_DENIED',
                spawn: 'ERR_ACCESS_DENIED',
                worker: 'ERR_ACCESS_DENIED',
            })
            // 네트워크: --allow-net 을 아는 판이면 주지 않는 것만으로 막힌다고 본다(추정). 모르는 판(Node 24.19 등)에서는 연결이 된다 — 이 판의 한계다.
            // Node 24.19 의 --permission 은 네트워크를 막지 못한다. 플러그인 코드는 엔진 안에서 돌고 엔진에는 네트워크 전역이 없으며 엔진은 자식 프로세스의 객체에 닿지 못한다(sandboxChild.ts 머리의 격리 원리).
            if (process.allowedNodeEnvironmentFlags.has('--allow-net')) expect(net).not.toBe('allowed')
            else expect(net).toBe('allowed')
        } finally {
            server.close()
        }
    }, 30000)

    it('읽기를 허락하는 경로는 진입 파일 하나뿐이고, 허락하는 --allow-* 는 그것과 --allow-addons 뿐이다', () => {
        const entry = fileURLToPath(new URL('./sandboxChild.ts', import.meta.url))
        const args = sandboxExecArgv(entry)
        expect(args).toContain('--permission')
        expect(sandboxReadPaths(entry)).toEqual([entry])
        // isolated-vm 의 .node 파일은 process.dlopen 으로 싣는다: --allow-addons 만 있으면 되고 isolated-vm·node-gyp-build 폴더 읽기는 필요 없다
        expect(args.filter((a) => a.startsWith('--allow-'))).toEqual([`--allow-fs-read=${entry}`, '--allow-addons'])
        for (const flag of ['--no-node-snapshot', '--disallow-code-generation-from-strings']) expect(args).toContain(flag)
        // --frozen-intrinsics 아래에서는 부모가 보낸 오류 객체를 격리에 복사하지 못한다(아래 바이트 전달의 오류 시험이 확인한다)
        expect(args).not.toContain('--frozen-intrinsics')
        // 실행 인자에 프로젝트 폴더나 node_modules 전체 읽기 허락이 없고, QuickJS 시절의 스택 크기 인자도 없다.
        expect(args.join(' ')).not.toMatch(/stack-size|node_modules/i)
        expect(entry.replaceAll('\\', '/').endsWith('/sandboxChild.ts')).toBe(true)
    })

    it('isolated-vm 의 네이티브 파일은 이 플랫폼과 Node 의 ABI 에 맞는 것을 prebuilds 에서 찾는다', () => {
        const addon = resolveIsolatedVmAddon()
        const norm = addon.replaceAll('\\', '/')
        expect(existsSync(addon)).toBe(true)
        expect(norm).toContain(`/isolated-vm/prebuilds/${process.platform}-${process.arch}/`)
        expect(norm).toContain(`.abi${process.versions.modules}.`)
        // init 메시지에도 같은 경로가 실린다
        expect(buildInitMessage('', '').addon).toBe(addon)
        expect(buildInitMessage('', '', 64).memoryLimitMb).toBe(64)
    })

    it('가짜 prebuild 목록에서 현재 ABI 와 libc 에 맞는 파일을 node-gyp-build 의 우선순위로 고른다', () => {
        const abi = process.versions.modules
        const otherAbi = abi === '137' ? '147' : '137'
        const current = `isolated-vm.abi${abi}.node`
        // 다른 ABI 가 먼저 읽혀도 현재 ABI 를 고른다. .node 가 아닌 파일은 후보가 아니다.
        expect(selectIsolatedVmAddonName([`isolated-vm.abi${otherAbi}.node`, current, 'isolated-vm.abi137.txt'], abi, 'glibc')).toBe(current)
        // glibc·musl 이 함께 있으면 요청한 libc 만 남긴다(node-gyp-build.js:142, 161).
        expect(selectIsolatedVmAddonName([`isolated-vm.abi${otherAbi}.glibc.node`, `isolated-vm.abi${abi}.musl.node`, `isolated-vm.abi${abi}.glibc.node`], abi, 'glibc')).toBe(`isolated-vm.abi${abi}.glibc.node`)
        expect(selectIsolatedVmAddonName([`isolated-vm.abi${abi}.glibc.node`, `isolated-vm.abi${abi}.musl.node`], abi, 'musl')).toBe(`isolated-vm.abi${abi}.musl.node`)
        // ABI 표지가 있는 후보는 표지가 없는 후보보다 먼저다(node-gyp-build.js:176-177).
        expect(selectIsolatedVmAddonName(['isolated-vm.glibc.node', current], abi, 'glibc')).toBe(current)
        expect(selectIsolatedVmAddonName([`isolated-vm.abi${otherAbi}.node`], abi, 'glibc')).toBeUndefined()
    })

    it('격리 안에서 쓰기, 자식 프로세스, 워커 같은 것은 코드로 닿을 길이 없다(Node 전역도 없다)', async () => {
        const h = start(
            `
            const probes = {
                process: typeof process, require: typeof require, module: typeof module, Buffer: typeof Buffer, fetch: typeof fetch,
                ivm: typeof ivm, host: typeof host, Worker: typeof Worker,
            };
            let dyn = 'none';
            try { await import('node:fs'); dyn = 'imported'; } catch (e) { dyn = 'rejected'; }
            await risuai.report(probes, dyn);
            `,
            (m, s) => {
                if (m.method === 'report') s.postMessage({ type: 'RESPONSE', reqId: m.reqId, result: null })
            },
        )
        await h.until(() => reports(h).length === 1)
        expect(reports(h)[0].args![0]).toEqual({ process: 'undefined', require: 'undefined', module: 'undefined', Buffer: 'undefined', fetch: 'undefined', ivm: 'undefined', host: 'undefined', Worker: 'undefined' })
        // 동적 import() 는 격리가 거부한다("Not supported"). 원본 iframe 은 보안 정책(CSP)으로 거부한다.
        expect(reports(h)[0].args![1]).toBe('rejected')
    }, 30000)
})

describe('nodePluginSandbox: 끝내기', () => {
    // 플러그인 코드는 비동기로 돌아 자식의 이벤트 루프가 막히지 않는다. 오래 도는 플러그인은 원본 iframe 처럼 그냥 계속 돈다(내려가지 않는다).
    it('끝나지 않는 동기 반복은 내려가지 않고 계속 돈다(하트비트에는 대답한다)', async () => {
        const fast = createNodePluginSandboxLauncher({ heartbeatIntervalMs: 50, heartbeatTimeoutMs: 400 })
        const h = start(
            `await risuai.report(1); while (true) {}`,
            (m, s) => {
                if (m.method === 'report') s.postMessage({ type: 'RESPONSE', reqId: m.reqId, result: null })
            },
            fast,
        )
        await h.until(() => reports(h).length === 1)
        // 응답 없음으로 끝내는 한도(400ms)의 5배 넘게 기다려도 내려가지 않는다
        await new Promise((r) => setTimeout(r, 2500))
        expect(h.exits).toEqual([])
    }, 30000)

    it('몇 초 계산하는 플러그인이 내려가지 않고 끝까지 돌아 결과를 보낸다(빠른 하트비트에서)', async () => {
        const fast = createNodePluginSandboxLauncher({ heartbeatIntervalMs: 100, heartbeatTimeoutMs: 600 })
        const h = start(
            `const end = Date.now() + 3000; let n = 0; while (Date.now() < end) n++; await risuai.report('done', n > 0);`,
            (m, s) => {
                if (m.method === 'report') s.postMessage({ type: 'RESPONSE', reqId: m.reqId, result: null })
            },
            fast,
        )
        await h.until(() => reports(h).length === 1, 20000)
        expect(reports(h)[0].args).toEqual(['done', true])
        expect(h.exits).toEqual([])
    }, 40000)

    it('계산하는 동안 들어온 타이머와 메시지는 대기열에서 기다렸다가 한 번에 하나씩 순서대로 돈다', async () => {
        const h = start(
            `
            const order = [];
            setTimeout(() => order.push('timer'), 0);
            risuai.onEvent(async () => { order.push('callback-start'); await null; await null; order.push('callback-end'); return 1; });
            const end = Date.now() + 500; while (Date.now() < end) {}
            order.push('loop-end');
            await new Promise((r) => setTimeout(r, 300));
            await risuai.report(order);
            `,
            (m, s) => {
                if (m.method === 'onEvent') {
                    s.postMessage({ type: 'RESPONSE', reqId: m.reqId, result: null })
                    // 플러그인이 계산하는 동안 도착하는 메시지
                    setTimeout(() => s.postMessage({ type: 'INVOKE_CALLBACK', id: m.args![0].id, reqId: 'q1', args: [] }), 100)
                }
                if (m.method === 'report') s.postMessage({ type: 'RESPONSE', reqId: m.reqId, result: null })
            },
        )
        await h.until(() => reports(h).length === 1, 20000)
        // 계산이 끝난 뒤에 들어온 순서대로 돈다(먼저 온 것 먼저). 콜백은 밀린 프라미스 작업이 다 돈 뒤 끝난다.
        expect(reports(h)[0].args![0]).toEqual(['loop-end', 'timer', 'callback-start', 'callback-end'])
    }, 30000)

    it('프라미스 작업과 타이머의 순서가 브라우저와 같다(마이크로태스크가 먼저, 타이머는 한 일이 끝난 뒤)', async () => {
        const h = start(
            `
            const order = [];
            setTimeout(() => order.push('timeout'), 0);
            Promise.resolve().then(() => order.push('p1')).then(() => order.push('p2'));
            queueMicrotask(() => order.push('q'));
            order.push('sync');
            await new Promise((r) => setTimeout(r, 50));
            await risuai.report(order);
            `,
            (m, s) => {
                if (m.method === 'report') s.postMessage({ type: 'RESPONSE', reqId: m.reqId, result: null })
            },
        )
        await h.until(() => reports(h).length === 1)
        expect(reports(h)[0].args![0]).toEqual(['sync', 'p1', 'q', 'p2', 'timeout'])
    }, 30000)

    it('메모리 한계를 넘으면 그 플러그인만 내려가고 이유가 onExit 으로 오며 다른 플러그인은 산다', async () => {
        const small = createNodePluginSandboxLauncher({ heartbeatIntervalMs: 0, memoryLimitMb: 16 })
        const reply = (m: { method?: string; reqId?: unknown }, s: { postMessage(x: unknown): void }) => {
            if (m.method === 'report') s.postMessage({ type: 'RESPONSE', reqId: m.reqId, result: null })
        }
        const other = start(`await risuai.report('other-1'); await new Promise((r) => setTimeout(r, 1500)); await risuai.report('other-2');`, reply)
        const h = start(`await risuai.report(1); const a = []; while (true) a.push(new Array(10000).fill(1));`, reply, small)
        await h.until(() => h.exits.length === 1, 30000)
        expect(h.exits[0]).toContain('memory limit')
        expect(await waitGone(h.sandbox.pid!, 5000)).toBe(true)
        // 다른 플러그인(다른 자식 프로세스)은 영향이 없다
        await other.until(() => reports(other).length === 2, 30000)
        expect(other.exits).toEqual([])
    }, 60000)

    it('terminate 는 무한 반복 중인 자식도 끝내고 onExit 을 부르지 않는다', async () => {
        const h = start(
            `await risuai.report(1); while (true) {}`,
            (m, s) => {
                if (m.method === 'report') s.postMessage({ type: 'RESPONSE', reqId: m.reqId, result: null })
            },
        )
        await h.until(() => reports(h).length === 1)
        const pid = h.sandbox.pid!
        h.sandbox.terminate()
        expect(await waitGone(pid, 5000)).toBe(true)
        expect(h.exits).toEqual([])
        // 끝난 샌드박스에는 보내도 아무 일도 없다
        h.sandbox.postMessage({ type: 'RESPONSE', reqId: 'x' })
    }, 30000)

    it('자식이 밖에서 죽으면 onExit 이 한 번 불린다', async () => {
        const h = start(`await risuai.report(1);`, (m, s) => {
            if (m.method === 'report') s.postMessage({ type: 'RESPONSE', reqId: m.reqId, result: null })
        })
        await h.until(() => reports(h).length === 1)
        process.kill(h.sandbox.pid!)
        await h.until(() => h.exits.length === 1)
        await new Promise((r) => setTimeout(r, 200))
        expect(h.exits.length).toBe(1)
        expect(h.exits[0]).toContain('Sandbox process exited')
    }, 30000)

    it('복제할 수 없는 메시지는 보낼 때 예외가 난다', async () => {
        const h = start(`await risuai.report(1);`, (m, s) => {
            if (m.method === 'report') s.postMessage({ type: 'RESPONSE', reqId: m.reqId, result: null })
        })
        await h.until(() => reports(h).length === 1)
        // 원본 postMessage 처럼 DataCloneError(DOMException)다
        expect(() => h.sandbox.postMessage({ type: 'RESPONSE', reqId: 'x', result: () => 1 })).toThrow(expect.objectContaining({ name: 'DataCloneError', code: 25 }))
        expect(() => h.sandbox.postMessage({ type: 'RESPONSE', reqId: 'x', result: Symbol('s') })).toThrow(expect.objectContaining({ name: 'DataCloneError' }))
    }, 30000)

    it('console 출력과 플러그인 코드의 오류가 onLog 로 온다', async () => {
        const h = start(`console.warn('hello', { a: 1 }); throw new Error('plugin broke');`, () => {})
        await h.until(() => h.logs.some((l) => l[1][0] === 'plugin broke'))
        expect(h.logs).toContainEqual(['warn', ['hello', '{"a":1}']])
        expect(h.logs).toContainEqual(['error', ['plugin broke']])
        expect(h.exits).toEqual([])
    }, 30000)

    it('문법 오류가 있는 플러그인 코드는 오류 로그를 남기고 샌드박스는 살아 있다', async () => {
        const h = start(`this is not javascript`, () => {})
        await h.until(() => h.logs.some((l) => l[0] === 'error'))
        expect(h.exits).toEqual([])
    }, 30000)
})

// 자식 프로세스가 끝나는 네 경우. sandboxChild.ts 가 process 에서 치운 키(exit, _exiting, _channel 등) 때문에 Node 내부의 끝내기 길이 깨지지 않는지 본다.
// 원본: 없음(서버판의 프로세스 관리). 원본 iframe 은 프로세스가 아니다.
describe('nodePluginSandbox: 자식 종료 경우', () => {
    // 'ready' 를 받을 때까지 기다린다(자식이 process 정리를 마치고 메시지를 받을 수 있는 상태)
    const untilReady = (child: ReturnType<typeof forkChild>['child']): Promise<void> =>
        new Promise((resolve, reject) => {
            const timer = setTimeout(() => reject(new Error('timeout waiting for ready')), 15000)
            child.on('message', (m: unknown) => {
                if ((m as { kind?: string } | null)?.kind === 'ready') {
                    clearTimeout(timer)
                    resolve()
                }
            })
        })
    const untilExit = (child: ReturnType<typeof forkChild>['child']): Promise<{ code: number | null; signal: NodeJS.Signals | null }> =>
        new Promise((resolve) => child.on('exit', (code, signal) => resolve({ code, signal })))

    it('정상 종료: 부모가 연결을 끊으면(disconnect) 자식은 종료 코드 0 으로 끝나고 stderr 가 비어 있다', async () => {
        const { child, state, pid } = forkChild([])
        try {
            const exited = untilExit(child)
            await untilReady(child)
            child.disconnect()
            const result = await exited
            expect(result).toEqual({ code: 0, signal: null })
            expect(state.stderr).toBe('')
            expect(await waitGone(pid, 5000)).toBe(true)
        } finally {
            child.kill('SIGKILL')
        }
    }, 30000)

    it('강제 종료: SIGKILL 로 끝나고(Windows 의 값을 그대로 기록한다) 프로세스가 남지 않는다', async () => {
        const { child, state, pid } = forkChild([])
        const exited = untilExit(child)
        await untilReady(child)
        child.kill('SIGKILL')
        const result = await exited
        // 이 PC(Windows, Node 24.19)에서 확인한 값: exit 이벤트가 종료 코드 null, 신호 SIGKILL 을 알린다.
        expect({ code: result.code, signal: result.signal }).toEqual({ code: null, signal: 'SIGKILL' })
        expect(state.stderr).toBe('')
        expect(await waitGone(pid, 5000)).toBe(true)
    }, 30000)

    it('부모 연결 끊김: 중간 부모가 SIGKILL 로 죽으면 손자(자식 프로세스)가 5초 안에 사라진다', async () => {
        const entry = fileURLToPath(new URL('./sandboxChild.ts', import.meta.url))
        const script = `
            import { fork } from 'node:child_process';
            const entry = ${JSON.stringify(entry)};
            const child = fork(entry, [], {
                execPath: process.execPath,
                execArgv: ${JSON.stringify(sandboxExecArgv(entry))},
                serialization: 'advanced',
                stdio: ['ignore', 'ignore', 'pipe', 'ipc'],
                env: ${JSON.stringify(childEnv())},
                windowsHide: true,
            });
            child.stderr.on('data', () => {});
            child.on('message', (m) => { if (m && m.kind === 'ready') console.log('GRANDCHILD ' + child.pid); });
            setInterval(() => {}, 1000);
        `
        const middle = spawn(process.execPath, ['--input-type=module', '-e', script], { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true })
        let out = ''
        middle.stdout!.on('data', (chunk: Buffer) => {
            out += chunk.toString('utf8')
        })
        let grandchild = 0
        try {
            await until(() => /GRANDCHILD \d+/.test(out), 20000, 'grandchild pid')
            grandchild = Number(out.match(/GRANDCHILD (\d+)/)![1])
            expect(await waitGone(grandchild, 100)).toBe(false)
            middle.kill('SIGKILL')
            const started = Date.now()
            const gone = await waitGone(grandchild, 5000)
            expect(gone, 'grandchild pid ' + grandchild).toBe(true)
            // 사라지는 데 걸린 시간(밀리초)이 5000 보다 작다
            expect(Date.now() - started).toBeLessThan(5000)
        } finally {
            middle.kill('SIGKILL')
            if (grandchild !== 0) {
                try {
                    process.kill(grandchild, 'SIGKILL')
                } catch {
                    // 이미 사라졌다
                }
                expect(await waitGone(grandchild, 5000)).toBe(true)
            }
        }
    }, 60000)

    // 바깥 쪽에서 잡히지 않은 예외를 플러그인이나 부모 메시지로 일으키는 길은 찾지 못했다. 컨텍스트로 들어가는 호출은 모두 try 로 감싸여 있다:
    // onTimer(timer 콜백), onAsyncResult, receive(rpc), boot·run(bridgeReady 안), 컨텍스트가 부르는 host 함수 전부, 컨텍스트의 queueMicrotask(promise 안 try).
    // 부모 메시지의 'init' 필드는 구조화 복제로 온 값을 String() 으로 바꾸는데, 복제된 값은 던지는 toString 을 가질 수 없다.
    // 그 대신 플러그인 타이머 안에서 던진 오류와 마이크로태스크 안에서 던진 오류가 오류 기록으로 남고 자식이 사는지 본다.
    it('플러그인의 타이머 안 오류와 마이크로태스크 안 오류는 오류 기록으로 남고 자식은 산다', async () => {
        const h = start(
            `setTimeout(() => { throw new Error('timer boom'); }, 10);
             Promise.reject(new Error('rejection boom'));
             queueMicrotask(() => { throw new Error('microtask boom'); });
             await new Promise((r) => setTimeout(r, 300));
             await risuai.report('after');`,
            (m, s) => {
                if (m.method === 'report') s.postMessage({ type: 'RESPONSE', reqId: m.reqId, result: null })
            },
        )
        await h.until(() => reports(h).length === 1)
        const messages = h.logs.filter((l) => l[0] === 'error').map((l) => l[1].join(' '))
        expect(messages.some((m) => m.includes('timer boom'))).toBe(true)
        // 처리되지 않은 프라미스 거부는 격리의 onUnhandledRejection 으로 받아 오류 기록으로 남긴다(원본 iframe 의 콘솔에 보이던 것)
        expect(messages.some((m) => m.includes('rejection boom'))).toBe(true)
        expect(messages.some((m) => m.includes('microtask boom'))).toBe(true)
        expect(reports(h)[0].args).toEqual(['after'])
        expect(h.exits).toEqual([])
        const pid = h.sandbox.pid!
        h.sandbox.terminate()
        expect(await waitGone(pid, 5000)).toBe(true)
    }, 30000)

    it('ping 을 보낸 직후 연결을 끊어도 자식은 종료 코드 0 으로 끝나고 stderr 가 비어 있다', async () => {
        const { child, state, pid } = forkChild([])
        try {
            const exited = untilExit(child)
            await untilReady(child)
            child.send({ kind: 'ping' })
            child.disconnect()
            const result = await exited
            expect(result.code).toBe(0)
            expect(state.stderr).toBe('')
            expect(await waitGone(pid, 5000)).toBe(true)
        } finally {
            child.kill('SIGKILL')
        }
    }, 30000)
})

// isolated-vm 격리 쪽 동작(원본: reference/src/ts/plugins/apiV3/factory.ts:466, 930 의 CSP 와 구조 복제로 주고받는 postMessage)
describe('nodePluginSandbox: isolated-vm 격리', () => {
    const reply = (m: { method?: string; reqId?: unknown }, s: { postMessage(x: unknown): void }, result: unknown = null) => {
        s.postMessage({ type: 'RESPONSE', reqId: m.reqId, result })
    }

    it('문자열로 코드를 만드는 길이 전부 EvalError 로 막힌다', async () => {
        const h = start(
            `
            const names = [];
            const t = (f) => { try { f(); names.push('ran'); } catch (e) { names.push(e && e.name); } };
            t(() => eval('1'));
            t(() => (0, eval)('1'));
            t(() => new Function('return 1'));
            t(() => Function('return 1'));
            t(() => Function.prototype.constructor('return 1'));
            t(() => (function () {}).constructor('return 1'));
            t(() => (async function () {}).constructor('return 1'));
            t(() => (function* () {}).constructor('return 1'));
            t(() => (async function* () {}).constructor('return 1'));
            t(() => Object.getPrototypeOf(async () => {}).constructor('return 1'));
            t(() => (() => {}).constructor.constructor('return 1')());
            t(() => Reflect.construct(Function, ['return 1']));
            t(() => new ReadableStream().constructor.constructor('return 1'));
            let imported = 'resolved';
            try { await import('x'); } catch (e) { imported = 'rejected'; }
            await risuai.report(names, imported, typeof WebAssembly, (() => 1) instanceof Function);
            `,
            (m, s) => {
                if (m.method === 'report') reply(m, s)
            },
        )
        await h.until(() => reports(h).length === 1)
        const args = reports(h)[0].args as unknown[]
        expect(args[0]).toEqual(Array(13).fill('EvalError'))
        expect(args[1]).toBe('rejected')
        expect(args[3]).toBe(true)
    }, 30000)

    it('끝없는 재귀 다섯 가지(일반, Array.map 콜백, JSON toJSON, Proxy, getter)와 깊은 JSON 은 격리 안의 RangeError 로 끝나고 자식은 산다', async () => {
        const h = start(
            `
            const out = [];
            const t = (k, f) => { try { f(); out.push(k + ':ran'); } catch (e) { out.push(k + ':' + (e && e.name)); } };
            t('plain', () => { const f = (n) => f(n + 1) + 1; f(0); });
            t('map', () => { const f = () => [1].map(f); f(); });
            t('json', () => { const o = { toJSON() { return JSON.stringify(o); } }; JSON.stringify(o); });
            t('proxy', () => { const p = new Proxy({}, { get(t, k, r) { return r[k]; } }); p.x; });
            t('getter', () => { const o = { get x() { return o.x; } }; o.x; });
            t('deep', () => { let a = []; for (let i = 0; i < 100000; i++) a = [a]; JSON.stringify(a); });
            await risuai.report(out);
            `,
            (m, s) => {
                if (m.method === 'report') reply(m, s)
            },
        )
        await h.until(() => reports(h).length === 1)
        expect(reports(h)[0].args![0]).toEqual(['plain:RangeError', 'map:RangeError', 'json:RangeError', 'proxy:RangeError', 'getter:RangeError', 'deep:RangeError'])
        expect(h.exits).toEqual([])
        // 재귀가 끝난 뒤에도 자식이 산다: 같은 플러그인이 이어서 본체에 메시지를 보낼 수 있다(위 report 가 그 증거)
        const pid = h.sandbox.pid!
        h.sandbox.terminate()
        expect(await waitGone(pid, 5000)).toBe(true)
    }, 30000)

    it('구조 복제로 보내는 메시지: Map, Set, Date, 오류, 순환, BigInt, 보기가 본체에 그대로 닿고 보낼 수 없는 값은 DataCloneError 다', async () => {
        const h = start(
            `
            const cyc = { name: 'c' }; cyc.self = cyc;
            const buf = new Uint8Array([1, 2, 3, 4]).buffer;
            await risuai.echo({
                map: new Map([[1, new Set(['a'])]]), date: new Date(1700000000000), err: new RangeError('r'), cyc,
                big: 10n ** 20n, nan: NaN, neg0: -0, view: new Uint16Array(buf, 2, 1), buf, re: /a+/gi, u: undefined,
            });
            let sym = 'none';
            try { await risuai.echo({ s: Symbol('x') }); } catch (e) { sym = e.name; }
            await risuai.report(sym);
            `,
            (m, s) => {
                if (m.method === 'echo' || m.method === 'report') reply(m, s)
            },
        )
        await h.until(() => reports(h).length === 1)
        const echo = h.messages.find((m) => m.method === 'echo')!.args![0] as Record<string, any>
        expect(echo.map).toEqual(new Map([[1, new Set(['a'])]]))
        expect(echo.date).toEqual(new Date(1700000000000))
        expect(echo.err).toBeInstanceOf(RangeError)
        expect(echo.err.message).toBe('r')
        expect(echo.cyc.self).toBe(echo.cyc)
        expect(echo.big).toBe(10n ** 20n)
        expect(echo.nan).toBeNaN()
        expect(Object.is(echo.neg0, -0)).toBe(true)
        expect(Array.from(echo.view as Uint16Array)).toEqual([0x0403])
        expect(Array.from(new Uint8Array(echo.buf))).toEqual([1, 2, 3, 4])
        expect(echo.re).toEqual(/a+/gi)
        expect('u' in echo && echo.u === undefined).toBe(true)
        expect(reports(h)[0].args).toEqual(['DataCloneError'])
    }, 30000)

    it('부모가 보낸 바이트를 풀 수 없으면 그 메시지만 버리고 기록을 남기며 자식은 살고 다음 메시지를 받는다', async () => {
        const streams = readFileSync(fileURLToPath(import.meta.resolve('web-streams-polyfill/dist/ponyfill.es2018.js')), 'utf8')
        const { child, state, pid } = forkChild([])
        try {
            const logs: string[][] = []
            const rpcs: RpcMessage[] = []
            let pongs = 0
            child.on('message', (m: unknown) => {
                const data = m as { kind?: string; args?: string[]; bytes?: Uint8Array }
                if (data.kind === 'ready') {
                    child.send(buildInitMessage(`await risuai.report(1);`, streams))
                    // 풀 수 없는 바이트(Serializer 가 만든 것이 아니다)를 먼저 보낸 뒤, 올바른 메시지와 ping 을 보낸다
                    child.send({ kind: 'rpc', bytes: new Uint8Array([1, 2, 3]) })
                } else if (data.kind === 'log' && data.args) logs.push(data.args)
                else if (data.kind === 'pong') pongs++
                else if (data.kind === 'rpc' && data.bytes) {
                    const rpc = decodeChildRpc(data.bytes)
                    rpcs.push(rpc)
                    if (rpc.method === '_getPropertiesForInitialization') child.send({ kind: 'rpc', bytes: encodeRpcForChild({ type: 'RESPONSE', reqId: rpc.reqId, result: { list: ['K'], K: 7 } }) })
                    else if (rpc.method === '_getAliases') child.send({ kind: 'rpc', bytes: encodeRpcForChild({ type: 'RESPONSE', reqId: rpc.reqId, result: {} }) })
                    else if (rpc.method === 'report') child.send({ kind: 'ping' })
                }
            })
            await until(() => pongs === 1, 20000, 'pong after report')
            // 풀 수 없는 메시지는 기록으로 남았고, 그 뒤의 올바른 메시지(다리 코드의 시작 질문 응답)는 받아서 플러그인이 끝까지 돌았다(report 가 왔다)
            expect(logs.some((l) => l[0]?.startsWith('Could not pass a message to the plugin engine'))).toBe(true)
            expect(rpcs.some((r) => r.method === 'report')).toBe(true)
            expect(state.exitCode).toBeUndefined()
        } finally {
            child.kill('SIGKILL')
            expect(await waitGone(pid, 5000)).toBe(true)
        }
    }, 40000)
})

// 바이트(ArrayBuffer 와 보기)를 엔진과 본체 사이에서 주고받는 길. 기대값은 이 시험 프로세스의 structuredClone(원본 Chromium 과 같은 V8)에서 구한다.
// 원본: reference/src/ts/plugins/apiV3/factory.ts:925-950 (postMessage 의 구조 복제)
describe('nodePluginSandbox: 바이트 전달', () => {
    const reply = (m: { method?: string; reqId?: unknown }, s: { postMessage(x: unknown): void }, result: unknown = null) => {
        s.postMessage({ type: 'RESPONSE', reqId: m.reqId, result })
    }
    // 부모 쪽 처리기: echo 는 받은 첫 인자를 그대로 result 로 돌려주고, report 에는 null 로 답한다.
    const echoHandler = (m: { method?: string; reqId?: unknown; args?: any[] }, s: { postMessage(x: unknown): void }) => {
        if (m.method === 'echo') reply(m, s, m.args![0])
        else if (m.method === 'report') reply(m, s)
    }
    const pluginTools = `const sampleOf = () => { ${BYTES_SAMPLE_SRC} };\n${BYTES_SHAPE_SRC}\n`

    it('엔진 → 부모: 같은 버퍼 공유, byteOffset, 종류, 길이 0, Float16Array 가 원본 구조 복제와 같다', async () => {
        const tools = bytesTools()
        const expected = structuredClone(tools.sample())
        const h = start(`${pluginTools} await risuai.echo(sampleOf()); await risuai.report(1);`, echoHandler)
        await h.until(() => reports(h).length === 1)
        const got = h.messages.find((m) => m.method === 'echo')!.args![0] as Record<string, any>
        expect(tools.shape(got)).toEqual(tools.shape(expected))
        expect(tools.sameBuf(got)).toEqual(tools.sameBuf(expected))
        // 보기 여러 개와 버퍼가 같은 버퍼를 본다
        expect(got.x.buffer).toBe(got.b)
        expect(got.y.buffer).toBe(got.b)
        expect(got.f16).toBeInstanceOf((globalThis as any).Float16Array)
        expect(h.exits).toEqual([])
    }, 30000)

    it('격리 → 부모 → 격리: 왕복한 값의 종류, byteOffset, 길이, 같은 버퍼 공유가 원본 구조 복제와 같다', async () => {
        const tools = bytesTools()
        const expected = structuredClone(tools.sample())
        const h = start(`${pluginTools} const back = await risuai.echo(sampleOf()); await risuai.report(shape(back), sameBuf(back));`, echoHandler)
        await h.until(() => reports(h).length === 1)
        expect(reports(h)[0].args![0]).toEqual(tools.shape(expected))
        expect(reports(h)[0].args![1]).toEqual(tools.sameBuf(expected))
        expect(h.exits).toEqual([])
    }, 30000)

    it('부모 → 격리: 종류, byteOffset, length, 값, DataView 의 byteLength, 길이 0, 같은 버퍼 공유가 원본 구조 복제와 같다', async () => {
        const tools = bytesTools()
        const parentSample = tools.sample()
        // 기대값은 같은 값을 이 프로세스의 structuredClone 으로 복제한 것(원본 Chromium 과 같은 V8)
        const expected = structuredClone(parentSample)
        const h = start(`${pluginTools} const v = await risuai.get(); await risuai.report(shape(v), sameBuf(v));`, (m, s) => {
            if (m.method === 'get') reply(m, s, parentSample)
            else if (m.method === 'report') reply(m, s)
        })
        await h.until(() => reports(h).length === 1)
        expect(reports(h)[0].args![0]).toEqual(tools.shape(expected))
        expect(reports(h)[0].args![1]).toEqual(tools.sameBuf(expected))
        expect(h.exits).toEqual([])
    }, 30000)

    it('부모가 보낸 Map, Set, Date, 순환, BigInt, 오류가 격리 안에서 그대로다', async () => {
        const cyc: Record<string, unknown> = { name: 'c' }
        cyc.self = cyc
        const sent = { map: new Map([[1, new Set(['a'])]]), date: new Date(1700000000000), cyc, big: 10n ** 20n, nan: NaN, neg0: -0, err: new RangeError('boom', { cause: 'why' }), re: /a+/gi }
        const h = start(
            `
            const v = await risuai.get();
            await risuai.report([v.map instanceof Map, [...v.map.get(1)], v.date instanceof Date, v.date.getTime(), v.cyc.self === v.cyc, v.big === 10n ** 20n, Number.isNaN(v.nan), Object.is(v.neg0, -0),
                v.err instanceof RangeError, v.err.message, v.err.cause, v.re.source, v.re.flags]);
            `,
            (m, s) => {
                if (m.method === 'get') reply(m, s, sent)
                else if (m.method === 'report') reply(m, s)
            },
        )
        await h.until(() => reports(h).length === 1)
        expect(reports(h)[0].args![0]).toEqual([true, ['a'], true, 1700000000000, true, true, true, true, true, 'boom', 'why', 'a+', 'gi'])
    }, 30000)

    it('떼어 낸 ArrayBuffer 와 그 위의 보기를 보내면 플러그인 쪽에서 DataCloneError 가 나고, 시험 프로세스의 structuredClone 과 같은 글이다', async () => {
        const makes = [
            'const b = new ArrayBuffer(8); b.transfer(); return b',
            'const b = new ArrayBuffer(8); const v = new Uint8Array(b); b.transfer(); return { v }',
            'const b = new ArrayBuffer(8); const v = new DataView(b); b.transfer(); return [v]',
        ]
        // 기대값은 같은 식을 이 프로세스의 structuredClone 으로 돌려 구한다
        const want = makes.map((make): [boolean, string, string] => {
            try {
                structuredClone(new Function(make)())
            } catch (e) {
                const err = e as DOMException
                return [err instanceof DOMException, err.name, err.message]
            }
            return [false, 'none', '']
        })
        for (const w of want) expect(w).toEqual([true, 'DataCloneError', 'An ArrayBuffer is detached and could not be cloned.'])
        // 엔진 안에서는 new Function 이 막혀 있으므로 같은 식을 직접 쓴다
        const h = start(
            `
            const out = [];
            const t = async (f) => { try { await risuai.echo(f()); out.push([false, 'none', '']); } catch (e) { out.push([e instanceof DOMException, e.name, e.message]); } };
            await t(() => { const b = new ArrayBuffer(8); b.transfer(); return b; });
            await t(() => { const b = new ArrayBuffer(8); const v = new Uint8Array(b); b.transfer(); return { v }; });
            await t(() => { const b = new ArrayBuffer(8); const v = new DataView(b); b.transfer(); return [v]; });
            await risuai.report(out);
            `,
            echoHandler,
        )
        await h.until(() => reports(h).length === 1)
        expect(reports(h)[0].args![0]).toEqual(want)
        // 떼어 낸 버퍼는 본체에 닿지 않는다
        expect(h.messages.filter((m) => m.method === 'echo')).toEqual([])
        expect(h.exits).toEqual([])
    }, 30000)

    it('짝 없는 대리 문자가 양쪽 방향 왕복 뒤 그대로다', async () => {
        const h = start(
            `
            const s = 'a\\ud800b\\udc00';
            const r = await risuai.echo({ s, list: [s] });
            const codes = (x) => Array.from({ length: x.length }, (_, i) => x.charCodeAt(i));
            await risuai.report(r.s.length, codes(r.s), codes(r.list[0]));
            `,
            echoHandler,
        )
        await h.until(() => reports(h).length === 1)
        const want = [0x61, 0xd800, 0x62, 0xdc00]
        const sent = h.messages.find((m) => m.method === 'echo')!.args![0] as { s: string; list: string[] }
        expect(Array.from({ length: sent.s.length }, (_, i) => sent.s.charCodeAt(i))).toEqual(want)
        expect(Array.from({ length: sent.list[0].length }, (_, i) => sent.list[0].charCodeAt(i))).toEqual(want)
        expect(reports(h)[0].args).toEqual([4, want, want])
    }, 30000)

    it('16MB 바이트 배열이 빠른 하트비트(0.2초마다 확인, 2초 안에 대답이 없으면 끝냄)에 걸리지 않고 왕복해 끝난다', async () => {
        const h = start(
            `
            const n = 16 * 1024 * 1024;
            const u = new Uint8Array(n); u[0] = 7; u[12345678] = 9; u[n - 1] = 5;
            const r = await risuai.echo(u);
            await risuai.report(r.length, r[0], r[12345678], r[n - 1], r instanceof Uint8Array);
            `,
            echoHandler,
            createNodePluginSandboxLauncher({ heartbeatIntervalMs: 200, heartbeatTimeoutMs: 2000 }),
        )
        await h.until(() => reports(h).length === 1, 60000)
        expect(reports(h)[0].args).toEqual([16 * 1024 * 1024, 7, 9, 5, true])
        expect(h.exits).toEqual([])
    }, 60000)

    it('큰 글(9천 5백만 글자, 널 글자 포함)이 양쪽 방향 그대로 왕복한다', async () => {
        const h = start(
            `
            const r = await risuai.big();
            const back = await risuai.echo(r);
            await risuai.report(r.length, back.length, r.charCodeAt(0), back.charCodeAt(94999999), back === r);
            `,
            (m, s) => {
                if (m.method === 'big') reply(m, s, '\u0000'.repeat(95_000_000))
                else if (m.method === 'echo') reply(m, s, m.args![0])
                else if (m.method === 'report') reply(m, s)
            },
        )
        await h.until(() => reports(h).length === 1, 60000)
        expect(reports(h)[0].args).toEqual([95_000_000, 95_000_000, 0, 0, true])
        expect(h.exits).toEqual([])
    }, 90000)
})
