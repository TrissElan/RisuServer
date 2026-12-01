// 플러그인 샌드박스의 자식 프로세스 진입 파일. nodePluginSandbox.ts 가 `node --permission ...` 로 띄운다(허락하는 것은 sandboxExecArgv).
// 원본의 샌드박스 iframe 안쪽에 해당한다: 손님 쪽 다리 코드(GUEST_BRIDGE_SCRIPT)와 플러그인 코드를 isolated-vm 의 격리(Isolate) 하나 안에서 돌린다.
// isolated-vm 은 Node 에 든 V8 을 메모리째 따로 하나 더 띄워 준다. 엔진이 원본 Chromium 과 같은 V8 이라 문법·내장·오류 글이 원본과 같다.
// 원본: reference/src/ts/plugins/apiV3/factory.ts:925-950 (iframe 안에서 다리 코드를 돌린 뒤 플러그인 코드를 `(async () => { ... })()` 로 돌린다)
//
// 이 파일은 프로젝트의 다른 파일을 가져오지 않는다(Node 가 타입 표기를 지우고 바로 실행하며, tsconfig 가 .ts 확장자 가져오기를 허락하지 않아 형제 파일을 가져올 수 없다).
// 가져오는 것은 node:crypto, node:v8 과 isolated-vm 의 타입뿐이다. 이 진입 파일은 ESM 이라 require, module 이 없다.
// isolated-vm 은 import 하지 않는다. 부모가 찾아 준 네이티브 파일(.node)을 process.dlopen 으로 직접 싣는다(init 메시지의 addon).
// 이유: 패키지를 import 하면 node-gyp-build 가 리눅스에서 /etc/alpine-release 를 existsSync 로 보는데 읽기 권한 밖이면 ERR_ACCESS_DENIED 로 던진다(이 PC 의 Windows 에서
//   같은 호출이 던지는 것을 확인함). 그러면 prebuilds 폴더와 그 밖의 경로까지 읽기를 열어야 한다. dlopen 은 --allow-addons 만 있으면 .node 파일 읽기 권한이 없어도 된다(확인함).
//
// 격리의 원리: 격리(Isolate)는 이 프로세스의 V8 과 힙이 따로다. 격리 안의 코드는 이 프로세스의 객체·함수 참조에 닿지 못한다.
//  - 격리에 내놓는 이 프로세스의 함수는 아래 "서버 쪽 함수 목록"의 7개뿐이다(ivm.Callback. 격리 안의 host 객체에 달린다).
//  - Callback 의 인자와 결과는 구조 복제(원본 postMessage 와 같은 V8 의 직렬화)로 복사된다. 함수·Proxy·Symbol·떼어 낸 ArrayBuffer 는 격리 안에서 TypeError('... could not be cloned') 가 난다.
//    복사된 값은 이 프로세스의 새 객체라 격리 쪽 객체를 가리키지 않는다. 그래도 인자의 모양은 쓰기 전에 검사한다.
//  - 서버 쪽 함수는 어떤 입력에도 던지지 않는다(던지면 오류의 message 와 stack 에 이 프로세스의 파일 경로가 격리 안으로 실려 간다). 실패는 실패 값으로 돌려준다.
//  - isolated-vm 의 객체(Reference, ExternalCopy, Isolate, Context)는 이 파일 안에만 있다. 격리 안의 코드가 손에 쥘 수 있는 자리에 두지 않는다.
//    격리 안의 함수를 이 프로세스에서 부르려고 Reference 를 쓰는 것도 이 파일 안뿐이다.
//  - 부모가 보낸 메시지는 node:v8 의 기본 Serializer 로 만든 바이트다(부모의 nodePluginSandbox.ts). 이 프로세스가 Deserializer 로 풀어 격리 안에 복사해 준다.
//    Node 통신의 'advanced' 직렬화는 형식 있는 배열을 보기의 바이트만 담아 같은 버퍼 공유와 byteOffset 이 깨지므로 쓰지 않는다. 격리가 본체로 보내는 메시지도 같은 Serializer 의 바이트로 부모에게 보낸다.
//    두 방향 모두 같은 버퍼를 가리키는 보기 여럿, byteOffset, 길이 0, DataView, Map, Set, Date, 오류, 순환, BigInt 가 원본의 구조 복제와 같다.
//
// 서버 쪽 함수 목록(격리 안에서 host.<이름> 으로 보인다. 인자와 결과는 구조 복제된 값뿐이다. 잘못된 모양의 인자는 아래 표의 대로 처리한다):
//  | 이름                            | 인자(격리가 주는 것)                          | 결과(격리가 받는 것)                           | 잘못된 인자 |
//  | log(level, argsJson)            | 글자, 글자(글자 배열의 JSON)                  | 없음                                           | 무시 |
//  | call(op, payload)               | 글자, op 마다 정한 값(아래 syncOps)           | {ok:true,v} 또는 {ok:false,name,message}        | 실패 값 |
//  | callAsync(reqId, op, payload)   | 숫자, 글자, subtle 은 {json, bytes}, cs.* 는 {id, b}        | 없음(끝나면 격리의 onAsyncResult(reqId, 결과)를 부른다) | 무시 |
//  | timer(id, delay, repeat)        | 숫자, 숫자, 불리언                            | 없음(울리면 격리의 onTimer 를 부른다)          | 무시 |
//  | clearTimer(id)                  | 숫자                                          | 없음                                           | 무시 |
//  | send(message)                   | 본체로 보낼 메시지(구조 복제 가능한 값)       | null 또는 {name,message}                       | 실패 값 |
//  | bridgeReady()                   | 없음                                          | 없음(이번 일이 끝나면 플러그인을 시작한다)     | - |
// 격리가 내놓는 함수(contextGlobalsScript.ts 가 돌려주는 객체): onTimer(id), onAsyncResult(reqId, result), receive(message), boot(bridgeFunction), run(starter).
//
// 격리 안에서 글을 돌리는 순서(init 메시지를 받은 직후 한 번): 1) eval 막기(EVAL_BLOCK_SCRIPT) 2) 스트림 라이브러리 3) 전역(CONTEXT_GLOBALS_SCRIPT, host 를 넘기고 위 5개 함수를 받는다)
//  4) 손님 쪽 다리 코드(boot). 다리 코드가 준비되면 격리가 host.bridgeReady() 를 부르고, 그 일이 끝나는 대로 플러그인 코드를 시작한다(run). 플러그인은 한 번만 시작한다.
//
// 일의 흐름: 격리 안으로 들어가는 모든 일(셋업, receive, onTimer, onAsyncResult, 플러그인 시작)은 하나의 대기열에 줄을 서서 한 번에 하나씩 돈다.
//  원본 iframe 의 일 대기열(먼저 온 것 먼저, 한 일이 끝나고 밀린 프라미스 작업이 다 돈 뒤 다음 일)과 같다. 밀린 프라미스 작업은 V8 이 한 일이 끝나기 전에 스스로 돌린다.
//  일은 비동기(Reference.apply·Context.eval)로 돌기 때문에 플러그인이 오래 계산해도 이 프로세스의 이벤트 루프가 돌아 부모의 하트비트(ping)에 답한다. 실행 시간 제한은 없다(원본에 없다).
//  반복 타이머가 격리가 바쁜 동안 쌓이지 않도록, 같은 반복 타이머의 울림이 아직 대기열에 있으면 새 울림은 버린다(브라우저도 같다).
//
// V8 이 격리에 맡겨 둔 일(WebAssembly 비동기 컴파일, Atomics.waitAsync)은 격리에 들어갈 때만 돈다. 격리가 한가한 동안 NUDGE_INTERVAL_MS 마다 빈 함수를 불러 들어간다(아래 주석).
//  Atomics.waitAsync 의 시간 제한(timeout)은 이 방법으로도 끝나지 않는다: isolated-vm 은 V8 의 지연 작업 가운데 일부를 돌리지 않는다(notify 로 깨우는 것은 된다. 확인함).
//
// 끝내기: 격리가 메모리 한계(memoryLimit)를 넘으면 그 격리가 버려진다(이 프로세스와 부모는 산다). 이때와 onCatastrophicError 가 불릴 때, 셋업이 실패할 때에는 부모에게 'fatal' 을 알리고 끝낸다.
//  부모는 그것을 샌드박스가 죽은 것으로 보고 플러그인을 내린다(nodePluginSandbox.ts 의 end).
// 처리되지 않은 프라미스 거부는 격리의 onUnhandledRejection 으로 받아 오류 기록으로 보낸다(원본 iframe 의 콘솔에 보이던 것).
import { webcrypto } from 'node:crypto'
import { Deserializer, Serializer, getHeapStatistics } from 'node:v8'
import type Ivm from 'isolated-vm'

// 쓸 것을 먼저 잡아 둔다.
const processSend = process.send?.bind(process)
const processOn = process.on.bind(process)
const processExit = process.exit.bind(process)

type LogLevel = 'log' | 'info' | 'warn' | 'error' | 'debug'

const LOG_LEVELS: ReadonlySet<string> = new Set(['log', 'info', 'warn', 'error', 'debug'])

const toParent = (message: unknown): void => {
    processSend?.(message)
}

const reportLog = (level: LogLevel, args: string[]): void => {
    try {
        toParent({ kind: 'log', level, args })
    } catch {
        // 부모와 연결이 끊긴 때
    }
}

const describe = (e: unknown): string => {
    try {
        const message = (e as { message?: unknown } | null)?.message
        return typeof message === 'string' && message !== '' ? message : String(e)
    } catch {
        return 'unprintable error'
    }
}

const tagOf = (v: unknown): string => Object.prototype.toString.call(v).slice(8, -1)

// ---------- 서버 쪽 일(host 함수가 하는 것) ----------
// 돌려주는 것은 구조 복제되는 값뿐이고, 예외는 던지지 않고 실패 값으로 알린다.
interface Failure {
    ok: false
    name: string
    message: string
}

const failure = (e: unknown): Failure => {
    try {
        const err = e as { name?: unknown; message?: unknown } | null
        return { ok: false, name: String(err?.name ?? 'Error'), message: String(err?.message ?? '') }
    } catch {
        return { ok: false, name: 'Error', message: '' }
    }
}

const put = (target: object, key: string, value: unknown): void => {
    Object.defineProperty(target, key, { value, writable: true, enumerable: true, configurable: true })
}

const urlParts = (u: URL) => ({
    href: u.href,
    origin: u.origin,
    protocol: u.protocol,
    username: u.username,
    password: u.password,
    host: u.host,
    hostname: u.hostname,
    port: u.port,
    pathname: u.pathname,
    search: u.search,
    hash: u.hash,
})

const URL_SETTABLE = new Set(['href', 'protocol', 'username', 'password', 'host', 'hostname', 'port', 'pathname', 'search', 'hash'])

const invalid = (): never => {
    throw new TypeError('Invalid argument')
}

const asString = (v: unknown): string => (typeof v === 'string' ? v : invalid())
const asBoolean = (v: unknown): boolean => (typeof v === 'boolean' ? v : invalid())
const asInteger = (v: unknown): number => (typeof v === 'number' && Number.isInteger(v) ? v : invalid())
const asBytes = (v: unknown): Uint8Array => (tagOf(v) === 'Uint8Array' ? (v as Uint8Array) : invalid())
const asRecord = (v: unknown): Record<string, unknown> => (v !== null && typeof v === 'object' && tagOf(v) === 'Object' ? (v as Record<string, unknown>) : invalid())
const asList = (v: unknown, length?: number): unknown[] => (Array.isArray(v) && (length === undefined || v.length === length) ? v : invalid())
const asBase = (v: unknown): string | null => (v === null ? null : asString(v))

// 텍스트 디코더와 암호 키에는 개수 한도를 두지 않는다(원본에 없다). 끝없이 쌓으면 이 자식 프로세스의 메모리가 차서 그 플러그인만 내려간다.
// 격리가 풀어 주는 것(td.release, key.release. 격리 안의 FinalizationRegistry 가 부른다)은 표에서 바로 지운다.
const decoders = new Map<number, TextDecoder>()
let decoderSeq = 0
const cryptoKeys = new Map<number, unknown>()
let keySeq = 0

// 브라우저의 값(navigator 와 줄바꿈). init 메시지의 client 가 있으면 그것, 없으면 이 서버(자식 프로세스)의 것이다(AGENTS.md 순수 서버 기반이라서 생기는 차이).
interface ClientValues {
    language: string
    languages: string[]
    userAgent: string
    // Blob 의 endings: 'native' 가 바꾸는 줄바꿈(브라우저가 도는 플랫폼의 것)
    eol: string
}
let clientValues: ClientValues = { language: 'en-US', languages: ['en-US'], userAgent: '', eol: '\n' }

// 압축·풀기 스트림(Node 의 CompressionStream·DecompressionStream)은 이 프로세스가 쥐고 격리에는 번호만 준다. 한 격리가 쥘 수 있는 수에 한도를 둔다(끝나지 않은 스트림이 이 프로세스의 메모리를 잡는다).
interface Compressor {
    writer: WritableStreamDefaultWriter<Uint8Array>
    // 읽어 둔 출력 조각(격리가 다음에 부를 때 가져간다)
    out: Uint8Array[]
    // 읽기를 도는 일. 끝나면(스트림 끝이나 오류) 풀린다.
    pump: Promise<void>
    failure: Failure | null
}
const MAX_COMPRESSORS = 1000
const compressors = new Map<number, Compressor>()
let compressorSeq = 0

interface PatternLike {
    protocol: string
    username: string
    password: string
    hostname: string
    port: string
    pathname: string
    search: string
    hash: string
    hasRegExpGroups: boolean
    test(input: unknown, baseURL?: string): boolean
    exec(input: unknown, baseURL?: string): unknown
}
const MAX_PATTERNS = 10000
const patterns = new Map<number, PatternLike>()
let patternSeq = 0

const PATTERN_KEYS = ['protocol', 'username', 'password', 'hostname', 'port', 'pathname', 'search', 'hash', 'baseURL']
// URLPattern 에 줄 입력: 글자이거나, 알려진 이름의 글자 값만 가진 객체
const asPatternInput = (v: unknown): string | Record<string, string> => {
    if (typeof v === 'string') return v
    const r = asRecord(v)
    const out: Record<string, string> = {}
    for (const k of Object.keys(r)) {
        if (!PATTERN_KEYS.includes(k)) invalid()
        put(out, k, asString(r[k]))
    }
    return out
}

const sharedEncoder = new TextEncoder()

// call(op, payload) 가 하는 일. payload 는 격리가 구조 복제로 준 값이라 모양을 검사한 뒤 쓴다.
const syncOps: Record<string, (payload: unknown) => unknown> = {
    'perf.now': () => performance.now(),
    'perf.origin': () => performance.timeOrigin,
    'client.info': () => clientValues,
    // TextEncoder, atob, btoa 는 이 프로세스(같은 V8 의 Node)의 구현을 쓴다. 글자는 구조 복제로 널 글자와 짝 없는 서로게이트까지 그대로 오간다.
    'te.encode': (p) => sharedEncoder.encode(asString(p)),
    'te.encodeInto': (p) => {
        const r = asRecord(p)
        const s = asString(r.s)
        const n = asInteger(r.n)
        if (n < 0) invalid()
        // UTF-16 한 칸은 UTF-8 로 3바이트를 넘지 않는다. 격리가 준 큰 길이로 이 프로세스의 메모리를 잡지 않는다.
        const dest = new Uint8Array(Math.min(n, s.length * 3))
        const x = sharedEncoder.encodeInto(s, dest)
        return { read: x.read, written: x.written, b: dest.subarray(0, x.written) }
    },
    atob: (p) => atob(asString(p)),
    btoa: (p) => btoa(asString(p)),
    'cs.new': (p) => {
        const r = asRecord(p)
        if (compressors.size >= MAX_COMPRESSORS) throw new RangeError('Too many compression streams')
        const format = asString(r.format)
        const g = globalThis as unknown as {
            CompressionStream: new (format: string) => { readable: ReadableStream<Uint8Array>; writable: WritableStream<Uint8Array> }
            DecompressionStream: new (format: string) => { readable: ReadableStream<Uint8Array>; writable: WritableStream<Uint8Array> }
        }
        const stream = asBoolean(r.decompress) ? new g.DecompressionStream(format) : new g.CompressionStream(format)
        const reader = stream.readable.getReader()
        const state: Compressor = { writer: stream.writable.getWriter(), out: [], pump: Promise.resolve(), failure: null }
        state.pump = (async () => {
            try {
                for (;;) {
                    const x = await reader.read()
                    if (x.done) break
                    state.out.push(x.value)
                }
            } catch (e) {
                state.failure = failure(e)
            }
        })()
        const id = ++compressorSeq
        compressors.set(id, state)
        return { id }
    },
    'cs.release': (p) => compressors.delete(asInteger(p)),
    'up.new': (p) => {
        const r = asRecord(p)
        if (patterns.size >= MAX_PATTERNS) throw new RangeError('Too many URL patterns')
        const input = asPatternInput(r.input)
        const base = asBase(r.base)
        const options = r.options === null ? null : { ignoreCase: asBoolean(asRecord(r.options).ignoreCase) }
        const Pattern = (globalThis as unknown as { URLPattern: new (...a: unknown[]) => PatternLike }).URLPattern
        let pattern: PatternLike
        if (base !== null) pattern = options === null ? new Pattern(input, base) : new Pattern(input, base, options)
        else pattern = options === null ? new Pattern(input) : new Pattern(input, options)
        const id = ++patternSeq
        patterns.set(id, pattern)
        return {
            id,
            protocol: pattern.protocol,
            username: pattern.username,
            password: pattern.password,
            hostname: pattern.hostname,
            port: pattern.port,
            pathname: pattern.pathname,
            search: pattern.search,
            hash: pattern.hash,
            hasRegExpGroups: pattern.hasRegExpGroups,
        }
    },
    'up.run': (p) => {
        const r = asRecord(p)
        const pattern = patterns.get(asInteger(r.id))
        if (!pattern) throw new TypeError('Invalid URLPattern')
        const input = asPatternInput(r.input)
        const base = asBase(r.base)
        const method = asString(r.method)
        if (method !== 'test' && method !== 'exec') invalid()
        const run = method === 'test' ? pattern.test : pattern.exec
        return base === null ? run.call(pattern, input) : run.call(pattern, input, base)
    },
    'up.release': (p) => patterns.delete(asInteger(p)),
    // structuredClone 전역: 값을 복사해 돌려준다(인자와 결과가 구조 복제로 복사되는 것이 곧 구조 복제다). 최상위 값을 객체로 감싸 받는다.
    clone: (p) => ({ value: asRecord(p).value }),
    'td.new': (p) => {
        const r = asRecord(p)
        const decoder = new TextDecoder(asString(r.label), { fatal: asBoolean(r.fatal), ignoreBOM: asBoolean(r.ignoreBOM) })
        const id = ++decoderSeq
        decoders.set(id, decoder)
        return { id, encoding: decoder.encoding }
    },
    'td.decode': (p) => {
        const r = asRecord(p)
        const decoder = decoders.get(asInteger(r.id))
        if (!decoder) throw new TypeError('Invalid decoder')
        return decoder.decode(asBytes(r.b), { stream: asBoolean(r.stream) })
    },
    'td.release': (p) => decoders.delete(asInteger(p)),
    'url.parse': (p) => {
        const l = asList(p, 2)
        const base = asBase(l[1])
        return urlParts(base === null ? new URL(asString(l[0])) : new URL(asString(l[0]), base))
    },
    'url.canParse': (p) => {
        const l = asList(p, 2)
        const base = asBase(l[1])
        return base === null ? URL.canParse(asString(l[0])) : URL.canParse(asString(l[0]), base)
    },
    'url.set': (p) => {
        const l = asList(p, 3)
        const prop = asString(l[1])
        if (!URL_SETTABLE.has(prop)) throw new TypeError('Invalid URL component')
        const u = new URL(asString(l[0])) as unknown as Record<string, string>
        u[prop] = asString(l[2])
        return urlParts(u as unknown as URL)
    },
    'usp.parse': (p) => Array.from(new URLSearchParams(asString(p))),
    'usp.serialize': (p) =>
        new URLSearchParams(
            asList(p).map((pair) => {
                const l = asList(pair, 2)
                return [asString(l[0]), asString(l[1])] as [string, string]
            }),
        ).toString(),
    'crypto.random': (p) => {
        // 길이는 0~65536 의 정수만 받는다(격리의 getRandomValues 가 65536 을 넘으면 먼저 거절한다). 격리가 준 큰 수로 이 프로세스의 메모리를 잡지 않는다.
        const n = asInteger(p)
        if (n < 0 || n > 65536) throw new RangeError('Invalid length')
        return webcrypto.getRandomValues(new Uint8Array(n))
    },
    'crypto.uuid': () => webcrypto.randomUUID(),
    'key.release': (p) => cryptoKeys.delete(asInteger(p)),
}

const runSync = (op: unknown, payload: unknown): unknown => {
    try {
        const name = asString(op)
        const f = Object.hasOwn(syncOps, name) ? syncOps[name] : undefined
        if (!f) throw new TypeError('Unknown operation')
        return { ok: true, v: f(payload) }
    } catch (e) {
        return failure(e)
    }
}

const SUBTLE_METHODS = new Set([
    'digest', 'encrypt', 'decrypt', 'sign', 'verify', 'generateKey', 'deriveKey', 'deriveBits', 'importKey', 'exportKey', 'wrapKey', 'unwrapKey',
])

// 격리가 JSON 으로 바꿔 보낸 인자를 되살린다: {$b: 번호} -> 함께 온 바이트 목록의 그 번호(Uint8Array), {$k: 번호} -> CryptoKey, {$u:1} -> undefined
const reviveArg = (v: unknown, bytes: Uint8Array[]): unknown => {
    if (v === null || typeof v !== 'object') return v
    if (Array.isArray(v)) return v.map((x) => reviveArg(x, bytes))
    const o = v as Record<string, unknown>
    if (Object.hasOwn(o, '$u')) return undefined
    if (Object.hasOwn(o, '$b')) {
        const index = asInteger(o.$b)
        return index >= 0 && index < bytes.length ? bytes[index] : invalid()
    }
    if (Object.hasOwn(o, '$k')) {
        const key = cryptoKeys.get(Number(o.$k))
        if (key === undefined) throw new TypeError('Invalid CryptoKey')
        return key
    }
    const out: Record<string, unknown> = {}
    for (const k of Object.keys(o)) put(out, k, reviveArg(o[k], bytes))
    return out
}

interface KeyLike {
    type: string
    extractable: boolean
    algorithm: unknown
    usages: Iterable<string>
}

// subtle 결과에서 CryptoKey 를 {$k, type, extractable, algorithm, usages} 로 바꾼다. 키 객체는 격리에 넘어가지 않고 번호만 간다. 바이트(ArrayBuffer, 보기)는 그대로 복사돼 간다.
// 원본: 없음. CryptoKey 는 브라우저 전역이라 쓰지 않고 표지(Symbol.toStringTag)로 알아본다.
const encodeResult = (v: unknown): unknown => {
    if (v === null || typeof v !== 'object') return v
    const tag = Object.prototype.toString.call(v)
    if (tag === '[object CryptoKey]') {
        const key = v as KeyLike
        const id = ++keySeq
        cryptoKeys.set(id, v)
        return {
            $k: id,
            type: key.type,
            extractable: key.extractable,
            algorithm: encodeResult({ ...(key.algorithm as object) }),
            usages: Array.from(key.usages),
        }
    }
    if (ArrayBuffer.isView(v) || tag === '[object ArrayBuffer]') return v
    if (Array.isArray(v)) return v.map(encodeResult)
    const out: Record<string, unknown> = {}
    for (const k of Object.keys(v)) put(out, k, encodeResult((v as Record<string, unknown>)[k]))
    return out
}

// 압축·풀기 스트림에 쓰는 일(끝나는 데 시간이 걸려 callAsync 로 부른다). 쓰고 나면 그때까지 나온 출력 조각을 모두 돌려준다.
const takeOut = (state: Compressor): Uint8Array[] => state.out.splice(0)
const compressorOf = (r: Record<string, unknown>): { id: number; state: Compressor } => {
    const id = asInteger(r.id)
    const state = compressors.get(id)
    if (!state) throw new TypeError('Invalid compression stream')
    return { id, state }
}
const asyncOps: Record<string, (payload: unknown) => Promise<unknown>> = {
    'cs.write': async (p) => {
        const r = asRecord(p)
        const { id, state } = compressorOf(r)
        try {
            await state.writer.write(asBytes(r.b))
        } catch (e) {
            compressors.delete(id)
            throw e
        }
        return takeOut(state)
    },
    'cs.close': async (p) => {
        const { id, state } = compressorOf(asRecord(p))
        try {
            await state.writer.close()
            await state.pump
            if (state.failure) throw Object.assign(new Error(state.failure.message), { name: state.failure.name })
            return takeOut(state)
        } finally {
            compressors.delete(id)
        }
    },
}

const runAsync = async (op: unknown, payload: unknown): Promise<unknown> => {
    try {
        const name = asString(op)
        if (Object.hasOwn(asyncOps, name)) return { ok: true, v: await asyncOps[name](payload) }
        if (!SUBTLE_METHODS.has(name)) throw new TypeError('Unknown operation')
        const r = asRecord(payload)
        const bytes = asList(r.bytes).map(asBytes)
        const args = (JSON.parse(asString(r.json)) as unknown[]).map((a) => reviveArg(a, bytes))
        const method = (webcrypto.subtle as unknown as Record<string, (...a: unknown[]) => Promise<unknown>>)[name]
        const result = await method.apply(webcrypto.subtle, args)
        return { ok: true, v: encodeResult(result) }
    } catch (e) {
        return failure(e)
    }
}

// ---------- 격리 ----------
// 격리 안에서 부르는 함수(contextGlobalsScript.ts 가 돌려주는 객체의 것)
type ExportName = 'onTimer' | 'onAsyncResult' | 'receive' | 'boot' | 'run'
const EXPORT_NAMES: readonly ExportName[] = ['onTimer', 'onAsyncResult', 'receive', 'boot', 'run']

// 부모가 검사해 보낸 브라우저 값(nodePluginSandbox.ts 의 clientInitOf)
interface ClientInit {
    timeZone?: string
    language?: string
    languages?: string[]
    userAgent?: string
}

interface InitData {
    // 부모가 찾아 준 isolated-vm 네이티브 파일(.node)의 경로
    addon: string
    // 격리의 메모리 한계(MB). 없으면 이 기계의 Node 힙 한계와 같게 둔다.
    memoryLimitMb: number | undefined
    // 플러그인을 띄운 때의 브라우저 값(가장 최근에 쓰인 세션의 ClientInfo). 없으면 이 서버의 것을 쓴다.
    client: ClientInit | undefined
    // 문자열로 코드를 만드는 길을 막는 스크립트(맨 먼저)
    evalBlock: string
    streams: string
    globals: string
    // 감싼 글(BRIDGE_PREFIX + 다리 코드 + BRIDGE_SUFFIX)
    bridge: string
    // 감싼 글(PLUGIN_PREFIX + 플러그인 코드 + PLUGIN_SUFFIX)
    plugin: string
}

// 원본: 없음(서버판의 경계 처리). isolated-vm 은 .node 파일을 싣는 것만 하고 import 하지 않는다(머리 주석).
const loadIvm = (addon: string): typeof Ivm => {
    const holder: { exports: { ivm?: typeof Ivm } } = { exports: {} }
    process.dlopen(holder as unknown as NodeJS.Module, addon)
    return holder.exports.ivm ?? invalid()
}

// 격리의 메모리 한계(MB): 이 기계의 Node 힙 한계와 같게 둔다. isolated-vm 의 최솟값은 8 이다.
// 원본: AGENTS.md 순수 서버 기반이라서 생기는 차이(브라우저의 iframe 은 탭의 메모리 한계를 따른다)
const defaultMemoryLimitMb = (): number => Math.max(8, Math.floor(getHeapStatistics().heap_size_limit / 1048576))

const timers = new Map<number, ReturnType<typeof setTimeout>>()
// 울림이 아직 대기열에 있는 반복 타이머
const firing = new Set<number>()

let isolate: Ivm.Isolate | null = null
let context: Ivm.Context | null = null
const exportRefs: Partial<Record<ExportName, Ivm.Reference>> = {}
let pluginCode = ''
// bridgeReady 가 이미 불렸는지(플러그인 글을 두 번 돌리지 않는다)
let pluginStarted = false
// bridgeReady 가 불려 플러그인을 시작할 차례인지
let startRequested = false
let dead = false

type Task = () => Promise<void>
const queue: Task[] = []
let pumping = false

// V8 이 격리에 맡겨 둔 일(WebAssembly 비동기 컴파일의 끝, Atomics.waitAsync 의 마감)은 격리에 들어갈 때에만 돈다. isolated-vm 은 그런 일이 쌓여도 격리를 깨우지 않는다
// (src/isolate/holder.cc 의 PostTaskImpl 주석 "this will just run the next time the isolate is doing something". 같은 격리를 안 건드리고 1.5초 두면 WebAssembly.instantiate 가
// 끝나지 않다가 다음에 격리를 건드릴 때 끝나는 것을 확인함). 그래서 격리가 한가할 때 NUDGE_INTERVAL_MS 마다 빈 함수를 불러 들어간다.
// 원본 iframe 은 브라우저가 알아서 돈다. 값은 비동기 컴파일이 끝났다는 알림이 늦어도 사람이 못 느낄 만큼으로 정했다(근거 있는 계산은 아니다).
const NUDGE_INTERVAL_MS = 20
let nudgeTimer: ReturnType<typeof setInterval> | null = null
let nudgeRef: Ivm.Reference | null = null

const clearAllTimers = (): void => {
    if (nudgeTimer !== null) {
        clearInterval(nudgeTimer)
        nudgeTimer = null
    }
    for (const t of timers.values()) {
        clearTimeout(t)
        clearInterval(t)
    }
    timers.clear()
}

// 부모에게 알리고 끝낸다. 부모는 이것을 샌드박스가 죽은 것으로 보고 플러그인을 내린다.
const fatal = (reason: string): void => {
    if (dead) return
    dead = true
    clearAllTimers()
    queue.length = 0
    const exit = (): void => processExit(1)
    try {
        if (processSend) processSend({ kind: 'fatal', reason }, undefined, undefined, exit)
        else exit()
    } catch {
        exit()
    }
    // 알림이 끝나지 않아도 끝낸다
    setTimeout(exit, 2000)
}

// 격리 안의 함수를 부른다. 인자는 구조 복제로 복사돼 들어간다(최상위 형식 있는 배열은 isolated-vm 이 따로 복사해 Float16Array 를 모르므로 인자는 객체나 원시 값이다).
const callExport = async (name: ExportName, ...args: unknown[]): Promise<void> => {
    const fn = exportRefs[name]
    if (!fn) return
    await fn.apply(undefined, args as never[], { arguments: { copy: true } })
}

// 일 하나를 돌린다. 오류는 기록으로 보낸다. 격리가 버려졌으면(메모리 한계) 끝낸다.
const runTask = async (task: Task): Promise<void> => {
    try {
        await task()
    } catch (error) {
        if (isolate?.isDisposed) fatal('The plugin engine was stopped: ' + describe(error))
        else reportLog('error', [describe(error)])
    }
}

// 플러그인 코드를 시작한다(다리 코드가 준비된 뒤). 원본: factory.ts:943-945
const startPlugin: Task = async () => {
    const ctx = context
    const run = exportRefs.run
    if (ctx === null || !run) return
    let starter: Ivm.Reference
    try {
        // 문법 오류는 여기서 난다: 오류 기록을 남기고 샌드박스는 산다.
        starter = await ctx.eval(pluginCode, { reference: true, filename: 'plugin' })
    } catch (error) {
        reportLog('error', [describe(error)])
        return
    }
    try {
        await run.apply(undefined, [starter.derefInto()])
    } finally {
        starter.release()
    }
}

const pump = async (): Promise<void> => {
    if (pumping) return
    pumping = true
    try {
        while (!dead && queue.length > 0) {
            await runTask(queue.shift() as Task)
            // 다리 코드가 준비됐다고 알렸으면 다른 일보다 먼저 플러그인을 시작한다(원본은 같은 프라미스 작업 흐름 안에서 이어서 시작한다)
            if (startRequested && !dead) {
                startRequested = false
                await runTask(startPlugin)
            }
        }
    } finally {
        pumping = false
    }
}

const enqueue = (task: Task): void => {
    if (dead) return
    queue.push(task)
    void pump()
}

// 격리 안의 host 객체에 서버 쪽 함수 7개를 단다(위 표).
const makeHost = (ivm: typeof Ivm): Record<string, Ivm.Callback> => {
    const fn = (impl: (...args: unknown[]) => unknown): Ivm.Callback =>
        new ivm.Callback((...args: unknown[]) => {
            try {
                return impl(...args)
            } catch (e) {
                // 던지지 않는다. 호출한 쪽이 결과를 쓰는 함수(call, send)는 자기 안에서 실패 값을 만든다.
                reportLog('error', [describe(e)])
                return undefined
            }
        })
    return {
        log: fn((level, argsJson) => {
            if (typeof argsJson !== 'string') return
            try {
                const parsed: unknown = JSON.parse(argsJson)
                if (!Array.isArray(parsed)) return
                reportLog(typeof level === 'string' && LOG_LEVELS.has(level) ? (level as LogLevel) : 'log', parsed.map(String))
            } catch {
                // 로그를 남기지 못해도 일은 계속한다
            }
        }),
        call: fn((op, payload) => runSync(op, payload)),
        callAsync: fn((reqId, op, payload) => {
            if (typeof reqId !== 'number' || !Number.isFinite(reqId)) return
            void runAsync(op, payload).then((result) => {
                enqueue(() => callExport('onAsyncResult', reqId, result))
            })
        }),
        timer: fn((id, delay, repeat) => {
            if (typeof id !== 'number' || !Number.isFinite(id) || typeof delay !== 'number' || !Number.isFinite(delay) || typeof repeat !== 'boolean') return
            const fire = (): void => {
                if (!repeat) timers.delete(id)
                else if (firing.has(id)) return
                else firing.add(id)
                enqueue(() => {
                    firing.delete(id)
                    return callExport('onTimer', id)
                })
            }
            // 같은 번호가 다시 오면 먼저 것을 지운다(지우지 못하는 타이머를 남기지 않는다). 대기 시간은 Node 가 받는 범위(0~2^31-1)로 맞춘다.
            const previous = timers.get(id)
            if (previous !== undefined) {
                clearTimeout(previous)
                clearInterval(previous)
            }
            const wait = Math.min(Math.max(Math.trunc(delay), 0), 2147483647)
            timers.set(id, repeat ? setInterval(fire, wait) : setTimeout(fire, wait))
        }),
        clearTimer: fn((id) => {
            if (typeof id !== 'number') return
            const t = timers.get(id)
            if (t !== undefined) {
                clearTimeout(t)
                clearInterval(t)
                timers.delete(id)
            }
        }),
        send: fn((message) => {
            try {
                const serializer = new Serializer()
                serializer.writeHeader()
                serializer.writeValue(message)
                toParent({ kind: 'rpc', bytes: serializer.releaseBuffer() })
                return null
            } catch (e) {
                return failure(e)
            }
        }),
        bridgeReady: fn(() => {
            // 플러그인은 한 번만 시작한다(두 번째부터는 무시한다)
            if (pluginStarted) return
            pluginStarted = true
            startRequested = true
        }),
    }
}

// 브라우저 값을 정한다. 격리 안 Date 의 시간대는 격리를 만들 때의 이 프로세스의 TZ 를 따르므로(확인함) 격리를 만들기 전에 정한다.
// 원본: 없음(서버판의 경계 처리). 원본 iframe 은 사용자 브라우저의 시간대와 언어를 쓴다(AGENTS.md 순수 서버 기반이라서 생기는 차이).
const applyClient = (client: ClientInit | undefined): void => {
    if (client?.timeZone !== undefined) process.env.TZ = client.timeZone
    // 브라우저 값이 없으면 이 서버(Node)의 것이다: 언어는 Intl 의 기본 로캘(Node 의 navigator.language 와 같다), User-Agent 는 Node 의 navigator.userAgent 와 같은 모양('Node.js/주 버전')이다.
    const serverLanguage = new Intl.DateTimeFormat().resolvedOptions().locale
    const serverLanguages = [serverLanguage]
    const language = client?.language ?? serverLanguage
    const userAgent = client?.userAgent ?? `Node.js/${process.versions.node.split('.')[0]}`
    clientValues = {
        language,
        languages: client?.languages !== undefined && client.languages.length > 0 ? [...client.languages] : client?.language !== undefined ? [language] : serverLanguages,
        userAgent,
        eol: (client?.userAgent !== undefined ? userAgent.includes('Windows') : process.platform === 'win32') ? '\r\n' : '\n',
    }
}

// 격리를 만들고 다리 코드를 돌린다. 플러그인 코드는 다리 코드가 준비됐다고 알릴 때(bridgeReady) 시작한다.
const setup = async (init: InitData): Promise<void> => {
    const ivm = loadIvm(init.addon)
    pluginCode = init.plugin
    applyClient(init.client)
    const iso = new ivm.Isolate({
        memoryLimit: init.memoryLimitMb ?? defaultMemoryLimitMb(),
        onCatastrophicError: (message: string) => fatal('The plugin engine failed: ' + message),
        // 거부의 값은 격리 밖으로 복사돼 온 것이다(오류면 message, 아니면 글자로 바꾼다)
        onUnhandledRejection: (value: unknown) => reportLog('error', [describe(value)]),
    })
    isolate = iso
    const ctx = await iso.createContext()
    context = ctx
    // (0) 문자열로 코드를 만드는 길을 막는다
    await ctx.eval(init.evalBlock + '()', { filename: 'sandbox-eval-block' })
    // (1) 스트림 라이브러리(ponyfill: 전역을 건드리지 않고 격리의 globalThis.WebStreamsPolyfill 에 담긴다)
    await ctx.eval(init.streams, { filename: 'web-streams-polyfill' })
    // (2) 전역. host 객체(Callback 7개)를 구조 복제로 넘기고, 돌려받는 객체의 함수를 Reference 로 쥔다.
    const setupFn = await ctx.eval(init.globals, { reference: true, filename: 'sandbox-globals' })
    const exportsObject = (await setupFn.apply(undefined, [makeHost(ivm)], { arguments: { copy: true }, result: { reference: true } })) as unknown as Ivm.Reference<Record<string, unknown>>
    for (const name of EXPORT_NAMES) exportRefs[name] = (await exportsObject.get(name, { reference: true })) as unknown as Ivm.Reference
    exportsObject.release()
    setupFn.release()
    // (3) 다리 코드(이미 감싼 글). 끝나면 격리가 bridgeReady 를 불러 플러그인 코드를 시작하게 한다.
    const bridge = await ctx.eval(init.bridge, { reference: true, filename: 'guest-bridge' })
    try {
        await callExportWithReference('boot', bridge)
    } finally {
        bridge.release()
    }
    // (4) 격리가 한가할 때 들어가서 V8 이 맡겨 둔 일이 돌게 한다(위 NUDGE_INTERVAL_MS 의 주석).
    nudgeRef = (await ctx.eval('(function nudge() {})', { reference: true, filename: 'sandbox-nudge' })) as unknown as Ivm.Reference
    nudgeTimer = setInterval(() => {
        if (dead || pumping || queue.length > 0 || nudgeRef === null) return
        const ref = nudgeRef
        enqueue(async () => {
            await ref.apply(undefined, [])
        })
    }, NUDGE_INTERVAL_MS)
}

const callExportWithReference = async (name: ExportName, ref: Ivm.Reference): Promise<void> => {
    const fn = exportRefs[name]
    if (fn) await fn.apply(undefined, [ref.derefInto()])
}

const start = (init: InitData): void => {
    enqueue(async () => {
        try {
            await setup(init)
        } catch (error) {
            fatal('Could not start the plugin engine: ' + describe(error))
        }
    })
}

// 부모가 보낸 메시지의 바이트를 푼다(node:v8 의 기본 Deserializer). 풀 수 없으면 예외를 던진다.
// 원본: 없음(서버판의 경계 처리). 원본 iframe 은 같은 영역 안에서 값을 그대로 받는다.
const decodeFromParent = (bytes: unknown): unknown => {
    if (!(bytes instanceof Uint8Array)) throw new TypeError('Invalid message from the parent process')
    const deserializer = new Deserializer(bytes)
    deserializer.readHeader()
    return deserializer.readValue()
}

processOn('uncaughtException', (e: unknown) => reportLog('error', [describe(e)]))
processOn('unhandledRejection', (e: unknown) => reportLog('error', [describe(e)]))

// 부모와 연결이 끊기면 남은 타이머를 모두 지우고 끝낸다(격리는 프로세스와 함께 사라진다).
processOn('disconnect', () => {
    clearAllTimers()
    processExit(0)
})

processOn('message', (m: unknown) => {
    if (!m || typeof m !== 'object') return
    const data = m as { kind?: string; bytes?: unknown } & Partial<InitData>
    if (data.kind === 'ping') {
        toParent({ kind: 'pong' })
    } else if (data.kind === 'init') {
        start({
            addon: String(data.addon),
            memoryLimitMb: typeof data.memoryLimitMb === 'number' ? data.memoryLimitMb : undefined,
            client: data.client !== null && typeof data.client === 'object' ? data.client : undefined,
            evalBlock: String(data.evalBlock),
            streams: String(data.streams),
            globals: String(data.globals),
            bridge: String(data.bridge),
            plugin: String(data.plugin),
        })
    } else if (data.kind === 'rpc') {
        // 풀 수 없는 메시지는 그 메시지만 버리고 기록을 남긴다. 격리는 건드리지 않는다.
        let message: unknown
        try {
            message = decodeFromParent(data.bytes)
        } catch (error) {
            reportLog('error', ['Could not pass a message to the plugin engine: ' + describe(error)])
            return
        }
        enqueue(() => callExport('receive', message))
    }
})

toParent({ kind: 'ready' })
