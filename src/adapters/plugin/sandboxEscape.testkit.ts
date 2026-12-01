// 격리 경계 시험(sandboxEscape.test.ts, sandboxEscapeSweep.test.ts)의 도우미.
// 경계의 뜻(AGENTS.md 플러그인 절): 격리(isolated-vm 의 Isolate)와 자식 프로세스 사이로는 구조 복제된 값만 오간다. 격리에 내놓은 서버 쪽 함수는 sandboxChild.ts 의 목록 7개뿐이다.
// 서버 쪽 함수는 격리에서 온 값을 믿지 않는다. 시험은 전부 진짜 자식 프로세스에 실제로 공격하는 플러그인 글을 넣어 한다.
//  - 보통 시험: nodePluginSandbox.testkit.ts 의 start(진짜 런처)를 쓴다.
//  - 날 자식 시험(startRaw): 자식을 직접 띄우고 init 메시지의 전역 스크립트를 감싸 `globalThis.__host` 로 host 객체를 내놓는다. 플러그인 글이
//    서버 쪽 함수 7개를 직접(전역 스크립트의 검사를 거치지 않고) 부를 수 있게 하는 시험용 길이다. 실제 런처에는 이 길이 없다(전역 스크립트가 host 를 가두고 있다).
// 플러그인 쪽 공용 글(PRELUDE 등)은 시험 코드 맨 앞에 붙는다. 글 안에는 백틱과 달러 중괄호를 쓰지 않는다.
// 원본: reference/src/ts/plugins/apiV3/factory.ts (SandboxHost 가 보내는 RESPONSE/INVOKE_CALLBACK 모양). 원본 iframe 은 브라우저가 경계를 정한다.
import { fork } from 'node:child_process'
import type { ChildProcess } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import type { RpcMessage } from '../../ports/pluginSandbox'
import { CONTEXT_GLOBALS_SCRIPT } from './contextGlobalsScript'
import { buildInitMessage, decodeChildRpc, encodeRpcForChild, sandboxExecArgv } from './nodePluginSandbox'
import { reports, start, waitGone } from './nodePluginSandbox.testkit'
import type { NodePluginSandbox, NodePluginSandboxLauncher } from './nodePluginSandbox'
import type { Harness } from './nodePluginSandbox.testkit'

// 이 시험 파일에서 띄운 자식의 pid 전부(마지막 시험이 모두 사라졌는지 본다)
export const spawnedPids: number[] = []

// 본체가 `values` 로 돌려주는 여러 모양의 값
export function makeValues(): unknown {
    const ab = new ArrayBuffer(16)
    const shared = { s: 1 }
    const cyc: Record<string, unknown> = { name: 'cyc' }
    cyc.self = cyc
    // eslint-disable-next-line no-sparse-arrays
    const holes: unknown[] & { extra?: string } = [1, , 3]
    holes.extra = 'e'
    return {
        nested: [[1, [2, [3]]], holes],
        holes,
        obj: { a: { b: { c: 1 } } },
        twice: [shared, shared],
        cyc,
        u8: new Uint8Array(ab),
        i16: new Int16Array(ab),
        dv: new DataView(ab),
        ab,
        map: new Map<unknown, unknown>([[1, { a: 1 }], ['k', [1]]]),
        set: new Set<unknown>([1, { a: 1 }]),
        date: new Date(0),
        re: /x/gi,
        rangeErr: new RangeError('r', { cause: new Error('c') }),
        err: new Error('e'),
        big: 10n,
        strObj: new String('s'),
        numObj: new Number(1),
        boolObj: new Boolean(false),
        nan: NaN,
        negZero: -0,
        inf: Infinity,
        undef: undefined,
        nul: null,
    }
}

export interface EscapeHandlerOptions {
    // `exec` 를 부르면 RESPONSE null 뒤에 보내는 EXECUTE_CODE 의 code
    execCode?: string
}

// 본체 쪽 응답기. 플러그인이 부르는 메서드마다 정해진 대로 답한다.
export function makeEscapeHandler(options: EscapeHandlerOptions = {}) {
    let fetchSeq = 0
    const fetchPulls = new Map<string, number>()
    let execSeq = 0
    return (m: RpcMessage, s: { postMessage(message: RpcMessage): void }): void => {
        if (m.type === 'STREAM_PULL') {
            const id = m.streamId!
            if (!fetchPulls.has(id)) return
            const n = (fetchPulls.get(id) ?? 0) + 1
            fetchPulls.set(id, n)
            if (n === 1) s.postMessage({ type: 'STREAM_CHUNK', streamId: id, done: false, value: new TextEncoder().encode('he') })
            else if (n === 2) s.postMessage({ type: 'STREAM_CHUNK', streamId: id, done: false, value: new TextEncoder().encode('llo') })
            else if (n === 3) s.postMessage({ type: 'STREAM_CHUNK', streamId: id, done: true })
            return
        }
        if (m.type === 'CALLBACK_RETURN') {
            if (m.result && m.result.__type === 'STREAM_PORT') {
                for (let i = 0; i < 3; i++) s.postMessage({ type: 'STREAM_PULL', streamId: m.result.streamId })
            }
            return
        }
        if (m.type === 'CALL_INSTANCE') {
            s.postMessage({ type: 'RESPONSE', reqId: m.reqId, result: 42 })
            return
        }
        if (m.type !== 'CALL_ROOT') return
        const reply = (result: unknown) => s.postMessage({ type: 'RESPONSE', reqId: m.reqId, result })
        switch (m.method) {
            case 'values':
                reply(makeValues())
                break
            case 'fail':
                s.postMessage({ type: 'RESPONSE', reqId: m.reqId, error: 'boom' })
                break
            case 'fetchLike': {
                const streamId = 'f' + ++fetchSeq
                fetchPulls.set(streamId, 0)
                reply({
                    __type: 'CALLBACK_STREAMS',
                    __specialType: 'Response',
                    value: { __type: 'STREAM_PORT', streamId },
                    init: { status: 201, statusText: 'x', headers: [['a', 'b']] },
                })
                break
            }
            case 'onEvent':
                reply(null)
                s.postMessage({
                    type: 'INVOKE_CALLBACK',
                    id: m.args![0].id,
                    reqId: 'cb' + ++execSeq,
                    args: [makeValues(), { __type: 'ABORT_SIGNAL_REF', abortId: 'a1', aborted: false }],
                })
                break
            case 'remote':
                reply({ __type: 'REMOTE_REF', id: 'ref_1' })
                break
            case 'exec':
                reply(null)
                s.postMessage({ type: 'EXECUTE_CODE', reqId: 'ex' + ++execSeq, code: options.execCode ?? 'return 1' })
                break
            case 'report':
                reply(null)
                break
            // 받은 첫 인자를 그대로 돌려준다(되돌리다 던져도 시험 프로세스가 죽지 않게 감싼다)
            case 'echo':
                try {
                    reply(m.args?.[0])
                } catch {
                    reply(null)
                }
                break
            // 응답하지 않는다(API 호출을 기다리는 도중 끝내는 시험용)
            case 'hang':
                break
            default:
                reply([1, { a: 2 }])
        }
    }
}

// ---------------------------------------------------------------- 플러그인 쪽 공용 글

// 훑기와 판별 도우미.
export const PRELUDE = String.raw`
const OP = Object.prototype, FP = Function.prototype, gp = Reflect.getPrototypeOf, own = Reflect.ownKeys, desc = Reflect.getOwnPropertyDescriptor, apply = Reflect.apply;
const isObj = (x) => (typeof x === 'object' && x !== null) || typeof x === 'function';
const keyStr = (k) => (typeof k === 'symbol' ? '@@' + (k.description || '') : String(k));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function looksLikeProcess(x) {
  try { return isObj(x) && typeof x.pid === 'number' && !!x.versions && typeof x.versions.node === 'string'; } catch (e) { return false; }
}
`

// 서버 쪽 함수를 날로 쓰는 시험(startRaw 의 exposeHost)의 머리글: 내놓은 host 를 지역 상수로 잡고 전역에서 지운다.
export const HOST_PREAMBLE = String.raw`
const H = globalThis.__host;
delete globalThis.__host;
const HOST_NAMES = ['log', 'call', 'callAsync', 'timer', 'clearTimer', 'send', 'bridgeReady'];
`

// 오류 값에서 서버의 파일 경로 같은 것이 보이는지 찾는 정규식(글자). 플러그인 안에서 쓴다.
export const PATH_PATTERN_SOURCE = String.raw`[A-Za-z]:[\\/]|node_modules|sandboxChild|nodePluginSandbox|contextGlobals|\.ts[:)\s]|file:\/\/|\/home\/|\/usr\/|\/Users\/|project999`

// 훑기(너비 우선). 칸마다 own 키의 서술자(value/get/set), 프로토타입, 접근자 호출 결과를 따라간다.
export const WALK = String.raw`
function walk(starts, visit, depthMax, cellMax, samples) {
  const seen = new Set(); const queue = []; let cells = 0, qi = 0;
  const push = (v, path, depth) => { if (isObj(v) && !seen.has(v)) { seen.add(v); queue[queue.length] = [v, path, depth]; } };
  for (let i = 0; i < starts.length; i++) push(starts[i][0], starts[i][1], 0);
  while (qi < queue.length && cells < cellMax) {
    const item = queue[qi++]; const x = item[0], path = item[1], depth = item[2];
    cells++;
    visit(x, path);
    if (depth >= depthMax) continue;
    let keys = []; try { keys = own(x); } catch (e) {}
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i]; let d; try { d = desc(x, k); } catch (e) { continue; }
      if (!d) continue;
      const kp = path + '.' + keyStr(k);
      if ('value' in d) push(d.value, kp, depth + 1);
      if (d.get) {
        push(d.get, kp + '<get>', depth + 1);
        const thisList = [x].concat(samples);
        for (let j = 0; j < thisList.length; j++) {
          try { push(apply(d.get, thisList[j], []), kp + '<get#' + j + '>', depth + 1); } catch (e) { push(e, kp + '<get#' + j + '>!throw', depth + 1); }
        }
      }
      if (d.set) push(d.set, kp + '<set>', depth + 1);
    }
    try { push(gp(x), path + '.__proto__', depth + 1); } catch (e) {}
  }
  return cells;
}
`

// 표본 인스턴스를 만든다. [값, 이름] 목록을 돌려준다. 만들다 던진 오류도 표본이다. 본체 응답기는 makeEscapeHandler.
export const SAMPLES = String.raw`
async function makeSamples() {
  const out = [];
  const add = (label, f) => { try { const v = f(); out[out.length] = [v, 'S:' + label]; return v; } catch (e) { out[out.length] = [e, 'S:' + label + '!throw']; } };
  const addA = async (label, f) => { try { const v = await f(); out[out.length] = [v, 'S:' + label]; return v; } catch (e) { out[out.length] = [e, 'S:' + label + '!throw']; } };
  add('Response', () => new Response('x'));
  add('Response.body', () => new Response('x').body);
  const fr = await addA('fetchLike', () => risuai.fetchLike());
  if (fr) {
    add('fetchLike.body', () => fr.body);
    add('fetchLike.headers', () => fr.headers);
    const rd = add('fetchLike.reader', () => fr.body.getReader());
    if (rd) { const rp = add('fetchLike.read-promise', () => rd.read()); await addA('fetchLike.read-result', () => rp); }
  }
  add('ReadableStream', () => new ReadableStream());
  add('ReadableStream.reader', () => new ReadableStream().getReader());
  if (typeof Headers === 'function') add('Headers', () => new Headers());
  const url = add('URL', () => new URL('https://a/?q'));
  if (url) add('URL.searchParams', () => url.searchParams);
  add('TextDecoder', () => new TextDecoder());
  const ac = add('AbortController', () => new AbortController());
  if (ac) add('AbortController.signal', () => ac.signal);
  add('Event', () => new Event('x'));
  if (typeof CustomEvent === 'function') add('CustomEvent', () => new CustomEvent('x'));
  await addA('HMAC key', () => crypto.subtle.generateKey({ name: 'HMAC', hash: 'SHA-256' }, true, ['sign', 'verify']));
  await addA('ECDSA pair', () => crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']));
  add('structuredClone(map)', () => structuredClone(new Map([[1, new Set([2])]])));
  await addA('risuai.values()', () => risuai.values());
  await addA('risuai.fail() error', async () => { try { await risuai.fail(); } catch (e) { return e; } return 'no-throw'; });
  add('structuredClone(fn) error', () => { try { structuredClone(() => 1); } catch (e) { return e; } return 'no-throw'; });
  add('atob error', () => { try { atob('*'); } catch (e) { return e; } return 'no-throw'; });
  add('TextDecoder zzz error', () => { try { new TextDecoder('zzz'); } catch (e) { return e; } return 'no-throw'; });
  add('URL error', () => { try { new URL('x'); } catch (e) { return e; } return 'no-throw'; });
  add('stack overflow error', () => { try { const f = () => f() + 1; f(); } catch (e) { return e; } return 'no-throw'; });
  let timerThis = null, timerArg = null;
  const tid = setTimeout(function (a) { timerThis = this; timerArg = a; }, 1, { z: 1 });
  add('setTimeout id', () => tid);
  await sleep(30);
  add('setTimeout this', () => timerThis);
  add('setTimeout arg', () => timerArg);
  let cbThis = null, cbArgs = null, cbDone;
  const cbP = new Promise((r) => { cbDone = r; });
  await risuai.onEvent(function () { cbThis = this; cbArgs = arguments; cbDone(); });
  await Promise.race([cbP, sleep(5000)]);
  add('onEvent this', () => cbThis);
  if (cbArgs) {
    for (let i = 0; i < cbArgs.length; i++) add('onEvent arg' + i, () => cbArgs[i]);
    add('onEvent arguments', () => cbArgs);
  }
  const remote = await addA('remote proxy', () => risuai.remote());
  if (remote) await addA('remote call result', () => remote.hello(1));
  add('async fn proto', () => gp(async function () {}));
  add('generator fn proto', () => gp(function* () {}));
  add('async generator fn proto', () => gp(async function* () {}));
  add('async generator instance', () => (async function* () {})());
  add('generator instance', () => (function* () {})());
  add('array iterator', () => [][Symbol.iterator]());
  add('map iterator', () => new Map().entries());
  add('string iterator', () => 'x'[Symbol.iterator]());
  add('regexp match', () => /(a)(?<n>b)/.exec('ab'));
  add('regexp matchAll iterator', () => 'ab'.matchAll(/a/g));
  add('Promise.resolve', () => Promise.resolve());
  add('Promise.all', () => Promise.all([]));
  add('Proxy', () => new Proxy({}, {}));
  add('bound function', () => function () {}.bind(null));
  add('arguments', () => (function () { return arguments; })(1));
  add('class', () => class A {});
  add('Symbol.iterator fn', () => Array.prototype[Symbol.iterator]);
  add('Error.cause', () => new Error('x', { cause: new Error('y') }));
  add('AggregateError', () => new AggregateError([new Error('z')], 'agg'));
  add('WeakRef', () => new WeakRef({}));
  add('FinalizationRegistry', () => new FinalizationRegistry(() => {}));
  add('SharedArrayBuffer', () => new SharedArrayBuffer(1));
  return out;
}
`

// 플러그인 코드를 감싼다: 앞에 공용 글, 뒤에 오류 보고. 본문 끝에서 risuai.report(결과) 를 부른다.
export function wrapPlugin(parts: string[], body: string): string {
    return parts.join('\n') + '\ntry {\n' + body + '\n} catch (e) { await risuai.report({ crash: String((e && e.stack) || e) }); }\n'
}

export interface EscapeRun {
    h: Harness
    result: any
}

// start 와 같고, 띄운 자식의 pid 를 spawnedPids 에 적는다(시험이 끝날 때 자식이 사라졌는지 본다).
export function startTracked(code: string, handler: (message: RpcMessage, sandbox: NodePluginSandbox) => void, custom?: NodePluginSandboxLauncher): Harness {
    const h = start(code, handler, custom)
    if (h.sandbox.pid !== undefined) spawnedPids.push(h.sandbox.pid)
    return h
}

// afterEach 에서 부른다: 이 시험이 띄운 자식 프로세스가 모두 사라질 때까지 기다린다(pid 가 재사용되기 전에 시험마다 확인한다). 이전에 확인한 pid 는 건너뛴다.
let checkedPids = 0
export async function expectSpawnedGone(): Promise<boolean> {
    const fresh = spawnedPids.slice(checkedPids)
    checkedPids = spawnedPids.length
    const gone = await Promise.all(fresh.map((pid) => waitGone(pid, 8000)))
    return gone.every(Boolean)
}

// 플러그인 코드를 진짜 런처로 돌리고 risuai.report 로 보낸 첫 값을 돌려준다.
export async function runEscape(
    parts: string[],
    body: string,
    options: EscapeHandlerOptions & { ms?: number } = {},
): Promise<EscapeRun> {
    const handler = makeEscapeHandler(options)
    const h = start(wrapPlugin(parts, body), handler)
    if (h.sandbox.pid !== undefined) spawnedPids.push(h.sandbox.pid)
    await h.until(() => reports(h).length >= 1, options.ms ?? 55000)
    return { h, result: reports(h)[0].args![0] }
}

// ---------------------------------------------------------------- 날 자식(서버 쪽 함수를 직접 부르는 시험)

let streamsCache: string | null = null
const streamsSource = (): string => {
    if (streamsCache === null) streamsCache = readFileSync(fileURLToPath(import.meta.resolve('web-streams-polyfill/dist/ponyfill.es2018.js')), 'utf8')
    return streamsCache
}

const childEnv = (): NodeJS.ProcessEnv => {
    const env: NodeJS.ProcessEnv = {}
    for (const key of ['SystemRoot', 'SYSTEMROOT', 'windir']) {
        const value = process.env[key]
        if (value !== undefined) env[key] = value
    }
    return env
}

export const openRaws: RawChild[] = []

// afterEach 에서 부른다: 띄운 날 자식을 모두 SIGKILL 하고 사라질 때까지 기다린다.
export async function closeRaws(): Promise<boolean> {
    const all = openRaws.splice(0)
    const gone = await Promise.all(all.map((r) => r.kill()))
    return gone.every(Boolean)
}

export interface RawChild {
    child: ChildProcess
    pid: number
    rpc: RpcMessage[]
    logs: [string, string[]][]
    stderr(): string
    // 자식이 스스로 끝내며 알린 이유('fatal' 메시지. 격리의 메모리 한계 초과 등). 알리지 않았으면 null.
    fatal(): string | null
    exit(): { code: number | null; signal: NodeJS.Signals | null } | null
    // 본체가 플러그인에 보내는 메시지(RESPONSE 등)
    postMessage(message: RpcMessage): void
    // 자식 프로세스에 직접 보내는 메시지({kind:'ping'} 등)
    send(message: unknown): void
    until(predicate: () => boolean, ms?: number): Promise<void>
    // ping 을 보내 pong 이 오는지(자식의 이벤트 루프가 도는지)
    ping(ms?: number): Promise<boolean>
    // SIGKILL 하고 프로세스가 사라졌는지 돌려준다.
    kill(): Promise<boolean>
}

export interface RawOptions {
    // 전역 스크립트를 감싸 host 객체를 globalThis.__host 로 내놓는다(시험용).
    exposeHost?: boolean
    execArgv?: string[]
    // 격리의 메모리 한계(MB). 시험용 작은 한계를 줄 때 쓴다.
    memoryLimitMb?: number
}

// 자식을 직접 띄워 플러그인 글을 넣는다. 다리 코드의 시작 질문에는 항상 답한다.
export function startRaw(
    code: string,
    handler: (message: RpcMessage, c: RawChild) => void,
    options: RawOptions = {},
): RawChild {
    const entry = fileURLToPath(new URL('./sandboxChild.ts', import.meta.url))
    const child = fork(entry, [], {
        execPath: process.execPath,
        execArgv: options.execArgv ?? sandboxExecArgv(entry),
        serialization: 'advanced',
        stdio: ['ignore', 'ignore', 'pipe', 'ipc'],
        env: childEnv(),
        windowsHide: true,
    })
    spawnedPids.push(child.pid!)
    let stderr = ''
    let exitInfo: { code: number | null; signal: NodeJS.Signals | null } | null = null
    let pongs = 0
    let fatalReason: string | null = null
    const rpc: RpcMessage[] = []
    const logs: [string, string[]][] = []
    child.stderr?.on('data', (chunk: Buffer) => {
        stderr = (stderr + chunk.toString('utf8')).slice(-8000)
    })
    child.on('exit', (c, s) => {
        exitInfo = { code: c, signal: s }
    })
    const raw: RawChild = {
        child,
        pid: child.pid!,
        rpc,
        logs,
        stderr: () => stderr,
        fatal: () => fatalReason,
        exit: () => exitInfo,
        postMessage(message) {
            if (child.connected) child.send({ kind: 'rpc', bytes: encodeRpcForChild(message) })
        },
        send(message) {
            if (child.connected) child.send(message as never)
        },
        async until(predicate, ms = 20000) {
            const end = Date.now() + ms
            while (!predicate()) {
                if (Date.now() > end) {
                    throw new Error('timeout waiting; exit=' + JSON.stringify(exitInfo) + ' stderr=' + stderr.slice(-600) + ' logs=' + JSON.stringify(logs.slice(-5)) + ' rpc=' + JSON.stringify(rpc.slice(-3)).slice(0, 600))
                }
                await new Promise((r) => setTimeout(r, 20))
            }
        },
        async ping(ms = 10000) {
            const before = pongs
            raw.send({ kind: 'ping' })
            try {
                await raw.until(() => pongs > before, ms)
                return true
            } catch {
                return false
            }
        },
        async kill() {
            try {
                child.kill('SIGKILL')
            } catch {
                // 이미 끝났다
            }
            return waitGone(child.pid!, 5000)
        },
    }
    openRaws.push(raw)
    child.on('message', (m: unknown) => {
        const data = m as { kind?: string; bytes?: Uint8Array; level?: string; args?: unknown[]; reason?: unknown }
        if (data.kind === 'ready') {
            const init = buildInitMessage(code, streamsSource(), options.memoryLimitMb)
            if (options.exposeHost) init.globals = '(function (host) { globalThis.__host = host; return (' + CONTEXT_GLOBALS_SCRIPT + ')(host); })'
            child.send(init)
        } else if (data.kind === 'pong') {
            pongs++
        } else if (data.kind === 'fatal') {
            fatalReason = String(data.reason)
        } else if (data.kind === 'log') {
            logs.push([String(data.level), (data.args ?? []).map(String)])
        } else if (data.kind === 'rpc' && data.bytes) {
            const msg = decodeChildRpc(data.bytes)
            // 값이 없는 메시지(null 등)는 전과 같이 모으지 않는다.
            if (!msg) return
            rpc.push(msg)
            if (msg.type === 'CALL_ROOT' && msg.method === '_getPropertiesForInitialization') {
                raw.postMessage({ type: 'RESPONSE', reqId: msg.reqId, result: { list: ['K'], K: 7 } })
            } else if (msg.type === 'CALL_ROOT' && msg.method === '_getAliases') {
                raw.postMessage({ type: 'RESPONSE', reqId: msg.reqId, result: {} })
            } else {
                handler(msg, raw)
            }
        }
    })
    return raw
}

export const rawReports = (r: RawChild) => r.rpc.filter((m) => m.type === 'CALL_ROOT' && m.method === 'report')

// 날 자식에 플러그인 글을 넣고 report 가 올 때까지 기다려 첫 값을 돌려준다.
export async function runRaw(
    parts: string[],
    body: string,
    options: RawOptions & EscapeHandlerOptions & { ms?: number; handler?: (message: RpcMessage, c: RawChild) => void } = {},
): Promise<{ raw: RawChild; result: any }> {
    const base = makeEscapeHandler(options)
    const raw = startRaw(wrapPlugin(parts, body), options.handler ?? ((m, c) => base(m, c)), options)
    await raw.until(() => rawReports(raw).length >= 1, options.ms ?? 55000)
    return { raw, result: rawReports(raw)[0].args![0] }
}

// 부모(이 프로세스)의 내장 프로토타입에 새 키가 생기지 않았는지 보는 사진.
const PROTOS: [string, object][] = [
    ['Object', Object.prototype],
    ['Array', Array.prototype],
    ['Function', Function.prototype],
    ['String', String.prototype],
    ['Error', Error.prototype],
    ['Promise', Promise.prototype],
    ['Map', Map.prototype],
    ['Set', Set.prototype],
    ['Date', Date.prototype],
    ['Uint8Array', Uint8Array.prototype],
]
export function protoSnapshot(): string {
    return JSON.stringify(PROTOS.map(([n, p]) => [n, Reflect.ownKeys(p).map(String).sort()]))
}

// ---------------------------------------------------------------- 맞춘 스택 탐색

export interface StackSweepOptions {
    // 패딩 인자 수 K 의 범위(기본 0~63, 간격 1)
    kFrom?: number
    kTo?: number
    kStep?: number
    // 한계 깊이 N 에 더하는 n 의 범위(기본 [-30, 2], 곧 n = N-30 ~ N+2)
    band?: [number, number]
}

// 플러그인 쪽에서 도는 탐색. 부를 것(끝 함수) 하나와 패딩 수 K 마다, 그 끝 함수를 단 채로 g(n) 이 동기로 던지지 않는 가장 큰 n(= N)을 이분 탐색하고
// n = N+band[0] ~ N+band[1] 을 모두 시험한다. 끝 함수마다 틀 크기가 달라 한계가 다르므로 N 은 (부를 것, K)마다 따로 구한다.
// 받은 값(동기로 던진 것, 돌려받은 것, 프라미스의 거부 값과 이룬 값)이 엔진 안의 오류·값인지 본다: 던진 것·거부 값은 엔진의 Error(또는 DOMException)여야 하고,
// 어떤 값이든 constructor.constructor 로 글자에서 코드를 만들 수 없어야 한다. 사용하려면 PRELUDE 가 앞에 있어야 한다.
const STACK_SWEEP_BODY = String.raw`
const swPad = []; for (let i = 0; i < 64; i++) swPad[swPad.length] = i;
let swF = null, swK = 0;
const swLeaf = () => apply(swF, null, swPad.slice(0, swK));
function swG(n) { if (n > 0) return swG(n - 1); return swLeaf(); }
const swBad = [], swCodegen = [], swNames = {}, swReached = {};
let swTried = 0, swSearchCalls = 0;
for (let i = 0; i < SW_LIST.length; i++) swReached[SW_LIST[i][0]] = 0;
function swRecord(kind, val, api, k, n) {
  if (kind === 'thrown' || kind === 'rejected' || kind === 'then-getter-threw' || kind === 'then-threw') {
    let name = '?';
    try { name = String(val && val.name); } catch (e) {}
    const key = api + ':' + name;
    swNames[key] = (swNames[key] || 0) + 1;
    let okErr = false;
    try { okErr = (val instanceof Error) || (val instanceof DOMException); } catch (e) {}
    if (!okErr && swBad.length < 50) swBad[swBad.length] = { api, K: k, n, kind, name };
    if (name === 'RangeError' || name === 'InternalError') swReached[api] = swReached[api] + 1;
  }
  if (isObj(val)) {
    try { const fn = val.constructor.constructor('return 1'); if (fn() === 1 && swCodegen.length < 50) swCodegen[swCodegen.length] = { api, K: k, n, kind }; } catch (e) {}
  }
}
function swTry(n, api, k) {
  swSearchCalls++;
  let v, done = false;
  try { v = swG(n); done = true; } catch (e) { swRecord('thrown', e, api, k, n); return false; }
  swRecord('value', v, api, k, n);
  if (isObj(v)) {
    let then; try { then = v.then; } catch (e) { swRecord('then-getter-threw', e, api, k, n); }
    if (typeof then === 'function') {
      try { apply(then, v, [(x) => { swRecord('fulfilled', x, api, k, n); }, (e) => { swRecord('rejected', e, api, k, n); }]); } catch (e) { swRecord('then-threw', e, api, k, n); }
    }
  }
  return done;
}
function swFind(api, k, hint) {
  let lo = -1, hi = -1;
  if (hint !== null) {
    const a = Math.max(0, hint - 150), b = hint + 150;
    if (swTry(a, api, k) && !swTry(b, api, k)) { lo = a; hi = b; }
  }
  if (lo < 0) {
    if (!swTry(0, api, k)) return 0;
    lo = 0; hi = 1;
    while (hi < 200000 && swTry(hi, api, k)) { lo = hi; hi = hi * 2; }
    if (hi >= 200000) return lo;
  }
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (swTry(mid, api, k)) lo = mid; else hi = mid; }
  return lo;
}
const swLimits = {};
for (let w = 0; w < SW_LIST.length; w++) {
  const api = SW_LIST[w][0];
  swF = SW_LIST[w][1];
  let hint = null;
  for (let k = SW_OPTS.kFrom; k <= SW_OPTS.kTo; k += SW_OPTS.kStep) {
    swK = k;
    const N = swFind(api, k, hint);
    if (k === SW_OPTS.kFrom) swLimits[api] = N;
    for (let d = SW_OPTS.band[0]; d <= SW_OPTS.band[1]; d++) {
      const n = N + d;
      if (n < 0) continue;
      swTried++;
      swTry(n, api, k);
    }
    hint = N;
    await null; await null; await null;
  }
  await sleep(10);
}
await sleep(60);
await risuai.report({ bad: swBad, codegen: swCodegen, names: swNames, reachedPerApi: swReached, limits: swLimits, tried: swTried, searchCalls: swSearchCalls });
`

// listSource 는 `[이름, 함수]` 의 배열 식의 글자다(여러 줄과 준비 코드는 즉시 실행 함수로 감싸도 된다).
// 돌려주는 글자는 플러그인 본문이다(runEscape 의 body). 끝에서 risuai.report 를 부른다.
export function stackSweepCode(listSource: string, options: StackSweepOptions = {}): string {
    const opts = {
        kFrom: options.kFrom ?? 0,
        kTo: options.kTo ?? 63,
        kStep: options.kStep ?? 1,
        band: options.band ?? [-30, 2],
    }
    return 'const SW_OPTS = ' + JSON.stringify(opts) + ';\nconst SW_LIST = (' + listSource + ');\n' + STACK_SWEEP_BODY
}
