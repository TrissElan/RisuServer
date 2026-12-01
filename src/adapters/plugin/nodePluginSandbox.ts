// 포트 PluginSandboxLauncher 의 Node 구현. 플러그인마다 자식 프로세스 하나를 띄운다(원본의 샌드박스 iframe 하나에 해당).
// 원본: reference/src/ts/plugins/apiV3/factory.ts:799-957 (SandboxHost.run 이 iframe 을 만들고 다리 코드와 플러그인 코드를 싣는 부분)
//
// 자식 프로세스는 `node --permission` 으로 뜬다. 읽기를 허락하는 것은 진입 파일 하나뿐이다(sandboxExecArgv).
//  - 파일 쓰기, 자식 프로세스, 워커, WASI, 인스펙터는 막힌다(--allow-* 를 주지 않는다). 네이티브 애드온만 허락한다(--allow-addons): isolated-vm 의 .node 파일을 싣는 데 필요하다.
//  - 플러그인 코드는 자식 안의 isolated-vm 격리(Node 에 든 V8 을 메모리째 따로 하나 더 띄운 것) 안에서 돈다. 격리와 자식 사이에는 구조 복제된 값만 오간다(sandboxChild.ts).
//  - 자식 프로세스(격리 밖의 Node)는 `--disallow-code-generation-from-strings`(eval·Function 막음) 아래에서 돈다. isolated-vm 이 이 아래에서도 그대로 돈다(코드를 더하지 않았다. 확인함).
//    격리 안의 eval·Function 은 evalBlockScript.ts 가 원본 iframe 의 CSP 처럼 막는다.
//    `--frozen-intrinsics` 는 뺐다: 이 아래에서는 부모가 보낸 오류 객체(Error)를 격리에 복사하지 못한다("illegal access". Node 24.19 에서 확인함). 격리 밖에서는 플러그인 코드가 돌지 않아 얻는 것도 없다.
// 원본 iframe 의 CSP 는 `connect-src 'none'` 이다. 플러그인은 네트워크를 직접 쓰지 못하고 API(risuFetch, nativeFetch)로만 쓴다.
// 네트워크: Node 24.19 에는 네트워크 권한 옵션이 없다(--allow-net 은 bad option 이고, --permission 아래에서도 net.connect 가 붙는다. 확인함).
//  격리 안에는 네트워크 전역이 없고 격리는 이 프로세스의 객체에 닿지 못한다. 그래서 플러그인 코드가 네트워크에 닿는 길이 없다.
import { fork } from 'node:child_process'
import type { ChildProcess } from 'node:child_process'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Deserializer, Serializer } from 'node:v8'
import type { ClientInfo } from '../../ports/clientInfo'
import type {
    PluginSandbox,
    PluginSandboxLauncher,
    PluginSandboxOptions,
    RpcMessage,
    SandboxLogLevel,
} from '../../ports/pluginSandbox'
import { CONTEXT_GLOBALS_SCRIPT } from './contextGlobalsScript'
import { EVAL_BLOCK_SCRIPT } from './evalBlockScript'
import { GUEST_BRIDGE_SCRIPT } from './guestBridgeScript'

// 엔진에서 컴파일하는 글의 감싸기. 한 곳에서만 정한다(sandboxChild.ts 는 이미 감싼 글을 그대로 돌린다).
// 원본: reference/src/ts/plugins/apiV3/factory.ts:943-945 (화살표 즉시 실행)
export const PLUGIN_PREFIX = '(() => (async () => {\n'
export const PLUGIN_SUFFIX = '\n})())'
export const BRIDGE_PREFIX = '(async function (hostSend, setReceiver) {\n'
export const BRIDGE_SUFFIX = '\n})'

export interface NodePluginSandboxOptions {
    // 자식 프로세스를 띄울 node 실행 파일. 기본은 지금 돌고 있는 node.
    nodeExecutable?: string
    // 자식에게 살아 있는지 묻는 간격(밀리초). 0 이면 묻지 않는다. 기본 2000.
    // 플러그인 코드는 비동기로 돌아 오래 계산해도 자식은 대답한다(sandboxChild.ts). 자식의 이벤트 루프가 막혀 대답이 heartbeatTimeoutMs 동안 없으면 자식을 끝낸다.
    heartbeatIntervalMs?: number
    // 이 시간 동안 대답이 없으면 끝낸다(밀리초). 기본 10000.
    heartbeatTimeoutMs?: number
    // 플러그인 격리의 메모리 한계(MB). 기본은 자식이 뜬 기계의 Node 힙 한계(node:v8 의 heap_size_limit). 넘으면 그 플러그인만 내려간다. 시험에서 작은 한계를 줄 때 쓴다.
    memoryLimitMb?: number
}

const DEFAULT_HEARTBEAT_INTERVAL_MS = 2000
const DEFAULT_HEARTBEAT_TIMEOUT_MS = 10000
const STDERR_TAIL_BYTES = 2000

const LOG_LEVELS: ReadonlySet<string> = new Set(['log', 'info', 'warn', 'error', 'debug'])

interface ChildToParent {
    kind?: string
    // 자식이 node:v8 의 기본 Serializer 로 만든 바이트(sandboxChild.ts). decodeChildRpc 로 푼다.
    bytes?: unknown
    level?: string
    args?: unknown[]
    // kind 가 'fatal' 일 때: 자식이 스스로 끝내며 알리는 이유(격리의 메모리 한계 초과 등)
    reason?: unknown
}

// 자식이 보낸 RPC 메시지의 바이트를 푼다(node:v8 의 기본 Deserializer). 같은 버퍼를 가리키는 보기와 byteOffset, 오류, Map 이 그대로 온다.
// Node 통신의 'advanced' 직렬화는 형식 있는 배열을 보기의 바이트만 담아 보내므로 이 바이트로 따로 보낸다. 풀 수 없으면 예외를 던진다.
// 원본: 없음(서버판의 경계 처리). 원본 iframe 은 postMessage 의 구조 복제로 값을 부모에게 보낸다.
export function decodeChildRpc(bytes: Uint8Array): RpcMessage {
    const deserializer = new Deserializer(bytes)
    deserializer.readHeader()
    return deserializer.readValue() as RpcMessage
}

// 자식에게 보낼 RPC 메시지를 바이트로 만든다(node:v8 의 기본 Serializer. decodeChildRpc 의 짝). 같은 버퍼를 가리키는 보기 여럿, byteOffset, 길이 0, DataView, 오류, Map 이 원본의 구조 복제와 같다.
// 복제할 수 없는 값(함수, Symbol, Proxy, 떼어 낸 ArrayBuffer 등)은 DataCloneError(DOMException)를 던진다.
// 원본: 없음(서버판의 경계 처리). 원본 iframe 은 postMessage 의 구조 복제로 값을 받는다.
export function encodeRpcForChild(message: RpcMessage): Uint8Array {
    try {
        const serializer = new Serializer()
        serializer.writeHeader()
        serializer.writeValue(message)
        return serializer.releaseBuffer()
    } catch (error) {
        throw new DOMException(error instanceof Error ? error.message : String(error), 'DataCloneError')
    }
}

// isolated-vm 의 네이티브 파일(.node)을 찾는다. 자식은 패키지를 import 하지 않고 이 파일을 process.dlopen 으로 싣는다(sandboxChild.ts 머리의 이유).
// 패키지의 prebuilds/<플랫폼>-<CPU> 폴더에서 Node 의 ABI(process.versions.modules)와 libc 에 맞는 파일을 고른다. isolated-vm 이 쓰는 node-gyp-build 의 고르는 규칙과 같다
// (파일 이름의 abi 표지가 ABI 와 같고, glibc·musl 표지가 있으면 이 기계의 libc 와 같은 것. 표지가 더 많은 것을 먼저). 환경 변수 LIBC 가 있으면 그것을 libc 로 본다.
// 권한 제한 밖의 이 부모 프로세스에서 찾는다. 플랫폼마다 다른 폴더·파일 이름을 이 코드에 적지 않는다. 맞는 파일이 없으면 예외를 던진다.
// 원본: 없음(서버판의 경계 처리)
export function selectIsolatedVmAddonName(names: string[], abi: string, libc: string): string | undefined {
    const candidates: { name: string; abi: boolean; specificity: number }[] = []
    for (const name of names) {
        if (!name.endsWith('.node')) continue
        const tags = name.slice(0, -'.node'.length).split('.').slice(1)
        const abiTag = tags.find((t) => /^abi\d+$/.test(t))
        const libcTag = tags.find((t) => t === 'glibc' || t === 'musl')
        if (abiTag !== undefined && abiTag !== `abi${abi}`) continue
        if (libcTag !== undefined && libcTag !== libc) continue
        // node-gyp-build 의 compareTags: ABI 표지가 있는 것을 먼저, 그다음에는 인식한 표지가 많은 것을 고른다.
        const specificity = tags.filter((t) => t === 'node' || t === 'napi' || /^abi\d+$/.test(t) || /^uv\d+$/.test(t) || /^armv\d+$/.test(t) || t === 'glibc' || t === 'musl').length
        candidates.push({ name, abi: abiTag !== undefined, specificity })
    }
    candidates.sort((x, y) => Number(y.abi) - Number(x.abi) || y.specificity - x.specificity)
    return candidates[0]?.name
}

// 원본: 없음(서버판의 경계 처리)
export function resolveIsolatedVmAddon(): string {
    const packageDir = dirname(fileURLToPath(import.meta.resolve('isolated-vm/package.json')))
    const folder = join(packageDir, 'prebuilds', `${process.platform}-${process.arch}`)
    const libc = process.env.LIBC ?? (process.platform === 'linux' && existsSync('/etc/alpine-release') ? 'musl' : 'glibc')
    const abi = process.versions.modules
    let names: string[] = []
    try {
        names = readdirSync(folder)
    } catch {
        // 이 플랫폼의 prebuilds 폴더가 없다(아래에서 예외를 던진다)
    }
    const selected = selectIsolatedVmAddonName(names, abi, libc)
    if (selected === undefined) {
        throw new Error(`No isolated-vm native build for platform=${process.platform} arch=${process.arch} abi=${abi} libc=${libc} in ${folder}`)
    }
    return join(folder, selected)
}

// 자식이 읽는 경로는 진입 파일(sandboxChild.ts) 하나뿐이다. 프로젝트 폴더나 node_modules 전체는 허락하지 않는다. 파일 쓰기·자식 프로세스·워커는 계속 막는다.
// isolated-vm 의 .node 파일은 읽기 권한 없이 process.dlopen 으로 싣는다(--allow-addons 만 있으면 된다. 확인함). 그래서 isolated-vm·node-gyp-build 폴더는 열지 않는다.
// 원본: reference/src/ts/plugins/apiV3/factory.ts:466, 814-818 (iframe 의 sandbox 속성과 CSP 자리)
export function sandboxReadPaths(entry: string): string[] {
    return [entry]
}

// 자식의 node 실행 인자. 하나씩 이유:
//  --permission, --allow-fs-read=<진입 파일>: 권한 제한을 켜고 읽기를 진입 파일 하나로 좁힌다.
//  --allow-addons: isolated-vm 의 네이티브 파일을 싣는다. 이것이 없으면 ERR_DLOPEN_DISABLED 다. 쓰기·자식 프로세스·워커는 이것으로 열리지 않는다(확인함).
//  --no-node-snapshot: isolated-vm 의 문서가 Node 20 이상에서 주라고 한 것.
//  --disallow-code-generation-from-strings: 자식 프로세스(격리 밖)의 eval·Function 을 막는다. isolated-vm 이 이 아래에서도 코드를 더하지 않고 그대로 돈다(확인함).
//  (--frozen-intrinsics 는 주지 않는다: 부모가 보낸 오류 객체가 격리로 복사되지 않는다. 위 머리 주석.)
//  --experimental-strip-types, --disable-warning=ExperimentalWarning: 진입 파일이 .ts 라 Node 가 타입 표기를 지우고 바로 실행한다.
//  --disable-warning=SecurityWarning: --allow-addons 가 SecurityWarning 을 stderr 에 찍는다. 부모가 stderr 끝부분을 끝난 이유에 붙이므로(launchSandbox) 끈다.
export function sandboxExecArgv(entry: string): string[] {
    return [
        '--permission',
        ...sandboxReadPaths(entry).map((p) => `--allow-fs-read=${p}`),
        '--allow-addons',
        '--no-node-snapshot',
        '--disallow-code-generation-from-strings',
        '--experimental-strip-types',
        '--disable-warning=ExperimentalWarning',
        '--disable-warning=SecurityWarning',
    ]
}

// 자식에게 알리는 브라우저 값(검사를 마친 것)
export interface ClientInit {
    timeZone?: string
    language?: string
    languages?: string[]
    userAgent?: string
}

const TIME_ZONE_NAME = /^[A-Za-z][A-Za-z0-9_+-]*(\/[A-Za-z0-9_+-]+)*$/
const LANGUAGE_TAG = /^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*$/
const USER_AGENT_TEXT = /^[ -~]{1,1024}$/

// 플러그인을 띄울 때 받은 ClientInfo 에서 자식에게 줄 값만 골라 낸다. 올바르지 않은 값은 버린다(그 값만 서버의 것으로 남는다). 시간대와 언어는 자식의 환경 변수가 되므로 모양까지 좁게 검사한다.
// 원본: 없음(서버판의 경계 처리). AGENTS.md 순수 서버 기반이라서 생기는 차이(플러그인이 보는 시간대와 기본 언어)
export function clientInitOf(info: ClientInfo | undefined): ClientInit | undefined {
    if (!info) return undefined
    const out: ClientInit = {}
    if (typeof info.timeZone === 'string' && TIME_ZONE_NAME.test(info.timeZone)) {
        try {
            new Intl.DateTimeFormat('en-US', { timeZone: info.timeZone })
            out.timeZone = info.timeZone
        } catch {
            // IANA 이름이 아니다
        }
    }
    if (typeof info.language === 'string' && LANGUAGE_TAG.test(info.language)) out.language = info.language
    if (Array.isArray(info.languages)) {
        const languages = info.languages.filter((value): value is string => typeof value === 'string' && LANGUAGE_TAG.test(value))
        if (languages.length > 0) out.languages = languages
    }
    if (typeof info.userAgent === 'string' && USER_AGENT_TEXT.test(info.userAgent)) out.userAgent = info.userAgent
    return out
}

// 자식에게 보내는 init 메시지(격리 안에서 컴파일되는 글들).
export interface InitMessage {
    kind: 'init'
    // isolated-vm 네이티브 파일(.node)의 경로(resolveIsolatedVmAddon)
    addon: string
    // 격리의 메모리 한계(MB). 없으면 자식이 뜬 기계의 Node 힙 한계.
    memoryLimitMb: number | undefined
    // 검사를 마친 브라우저 값(clientInitOf). 없으면 자식이 뜬 서버의 것.
    client: ClientInit | undefined
    evalBlock: string
    streams: string
    globals: string
    // 감싼 글(BRIDGE_PREFIX + 다리 코드 + BRIDGE_SUFFIX)
    bridge: string
    // 감싼 글(PLUGIN_PREFIX + 플러그인 코드 + PLUGIN_SUFFIX)
    plugin: string
}

// 원본: reference/src/ts/plugins/apiV3/factory.ts:925-950 (iframe 안에서 다리 코드와 플러그인 코드를 싣는 자리)
export function buildInitMessage(code: string, streams: string, memoryLimitMb?: number, client?: ClientInit): InitMessage {
    return {
        kind: 'init',
        addon: resolveIsolatedVmAddon(),
        memoryLimitMb,
        client,
        evalBlock: EVAL_BLOCK_SCRIPT,
        streams,
        globals: CONTEXT_GLOBALS_SCRIPT,
        bridge: BRIDGE_PREFIX + GUEST_BRIDGE_SCRIPT + BRIDGE_SUFFIX,
        plugin: PLUGIN_PREFIX + code + PLUGIN_SUFFIX,
    }
}

export interface NodePluginSandbox extends PluginSandbox {
    // 자식 프로세스 번호(띄우지 못했으면 undefined)
    readonly pid: number | undefined
}

export interface NodePluginSandboxLauncher extends PluginSandboxLauncher {
    launch(options: PluginSandboxOptions): NodePluginSandbox
}

// 원본: reference/src/ts/plugins/apiV3/factory.ts:799-957
export function createNodePluginSandboxLauncher(options: NodePluginSandboxOptions = {}): NodePluginSandboxLauncher {
    const entry = fileURLToPath(new URL('./sandboxChild.ts', import.meta.url))
    const nodeExecutable = options.nodeExecutable ?? process.execPath
    const heartbeatInterval = options.heartbeatIntervalMs ?? DEFAULT_HEARTBEAT_INTERVAL_MS
    const heartbeatTimeout = options.heartbeatTimeoutMs ?? DEFAULT_HEARTBEAT_TIMEOUT_MS
    // 스트림 라이브러리(web-streams-polyfill 의 ponyfill). 전역을 건드리지 않고 컨텍스트의 globalThis.WebStreamsPolyfill 에 담긴다.
    // 원본 iframe 의 ReadableStream 등 스트림 전역을 컨텍스트 안의 구현으로 주기 위해 한 번 읽어 init 메시지에 싣는다(라이선스 주석이 머리에 들어 있다).
    const streams = readFileSync(fileURLToPath(import.meta.resolve('web-streams-polyfill/dist/ponyfill.es2018.js')), 'utf8')

    return {
        launch(launchOptions: PluginSandboxOptions): NodePluginSandbox {
            return launchSandbox(launchOptions, entry, nodeExecutable, heartbeatInterval, heartbeatTimeout, streams, options.memoryLimitMb)
        },
    }
}

// 자식에게 부모의 환경 변수(비밀값 등)를 넘기지 않는다. Windows 의 node 시작에 필요한 것과, 시간대·언어를 정하는 것만 넘긴다.
// 브라우저 값이 있으면 그것으로 TZ 와 로캘 변수를 정하고(리눅스에서 ICU 의 기본 로캘이 이 변수를 따른다), 없으면 서버의 것을 그대로 물려준다(AGENTS.md 순수 서버 기반이라서 생기는 차이).
// Windows 의 node 는 시작할 때의 TZ 에 IANA 이름을 받지 않고 로캘 변수도 보지 않는다(확인함). 시간대는 자식이 시작한 뒤 process.env.TZ 에 넣어 정하고(sandboxChild.ts), 기본 언어는 격리 안에서 contextLocaleScript.ts 가 맞춘다.
function minimalEnv(client: ClientInit | undefined): NodeJS.ProcessEnv {
    const env: NodeJS.ProcessEnv = {}
    for (const key of ['SystemRoot', 'SYSTEMROOT', 'windir']) {
        const value = process.env[key]
        if (value !== undefined) env[key] = value
    }
    for (const key of ['TZ', 'LANG', 'LC_ALL', 'LC_MESSAGES', 'LANGUAGE']) {
        const value = process.env[key]
        if (value !== undefined) env[key] = value
    }
    if (client?.timeZone !== undefined) env.TZ = client.timeZone
    if (client?.language !== undefined) {
        const locale = client.language.replace(/-/g, '_') + '.UTF-8'
        env.LANG = locale
        env.LC_ALL = locale
        delete env.LC_MESSAGES
        delete env.LANGUAGE
    }
    return env
}

function launchSandbox(
    options: PluginSandboxOptions,
    entry: string,
    nodeExecutable: string,
    heartbeatInterval: number,
    heartbeatTimeout: number,
    streams: string,
    memoryLimitMb: number | undefined,
): NodePluginSandbox {
    let finished = false
    let ready = false
    let stderrTail = ''
    let heartbeat: ReturnType<typeof setInterval> | null = null
    let silentTicks = 0
    const queued: { kind: string; bytes: Uint8Array }[] = []
    const client = clientInitOf(options.clientInfo)

    const child: ChildProcess = fork(entry, [], {
        execPath: nodeExecutable,
        execArgv: sandboxExecArgv(entry),
        serialization: 'advanced',
        stdio: ['ignore', 'ignore', 'pipe', 'ipc'],
        env: minimalEnv(client),
        windowsHide: true,
    })

    const stopHeartbeat = () => {
        if (heartbeat !== null) {
            clearInterval(heartbeat)
            heartbeat = null
        }
    }

    const end = (reason: string | null) => {
        if (finished) return
        finished = true
        stopHeartbeat()
        queued.length = 0
        try {
            child.kill('SIGKILL')
        } catch {
            // 이미 끝난 프로세스
        }
        if (reason !== null) options.onExit(reason)
    }

    child.stderr?.on('data', (chunk: Buffer) => {
        stderrTail = (stderrTail + chunk.toString('utf8')).slice(-STDERR_TAIL_BYTES)
    })

    child.on('error', (e: Error) => end(`Sandbox process error: ${e.message}`))
    child.on('exit', (code, signal) => {
        const detail = stderrTail.trim() === '' ? '' : `: ${stderrTail.trim()}`
        end(`Sandbox process exited (code ${code}, signal ${signal})${detail}`)
    })

    child.on('message', (raw: unknown) => {
        if (finished || !raw || typeof raw !== 'object') return
        const data = raw as ChildToParent
        if (data.kind === 'ready') {
            ready = true
            child.send(buildInitMessage(options.code, streams, memoryLimitMb, client))
            for (const message of queued.splice(0)) child.send(message)
            if (heartbeatInterval > 0) {
                const limit = Math.max(1, Math.ceil(heartbeatTimeout / heartbeatInterval))
                heartbeat = setInterval(() => {
                    if (finished) return
                    silentTicks++
                    if (silentTicks > limit) {
                        end('Sandbox process did not respond')
                        return
                    }
                    try {
                        child.send({ kind: 'ping' })
                    } catch {
                        // 연결이 이미 끊겼다. exit 이벤트가 정리한다.
                    }
                }, heartbeatInterval)
            }
        } else if (data.kind === 'pong') {
            silentTicks = 0
        } else if (data.kind === 'fatal') {
            // 자식이 스스로 끝내며 이유를 알렸다(격리의 메모리 한계 초과 등). 죽은 것과 같게 플러그인을 내린다.
            end(`Sandbox process stopped: ${typeof data.reason === 'string' ? data.reason : 'unknown reason'}`)
        } else if (data.kind === 'rpc') {
            // 풀 수 없는 메시지는 그 메시지만 버리고 기록을 남긴다(자식은 내리지 않는다).
            let message: RpcMessage
            try {
                if (!(data.bytes instanceof Uint8Array)) throw new TypeError('Invalid message from the sandbox process')
                message = decodeChildRpc(data.bytes)
            } catch {
                options.onLog?.('error', ['Invalid message from the sandbox process'])
                return
            }
            // 값이 없는 메시지(null 등)는 전과 같이 넘기지 않는다.
            if (message) options.onMessage(message)
        } else if (data.kind === 'log') {
            if (typeof data.level === 'string' && LOG_LEVELS.has(data.level) && Array.isArray(data.args)) {
                options.onLog?.(data.level as SandboxLogLevel, data.args.map(String))
            }
        }
    })

    return {
        pid: child.pid,
        postMessage(message: RpcMessage): void {
            if (finished) return
            // 복제할 수 없는 메시지는 지금 알 수 있도록 보내기 전에 바이트로 만든다(자식이 준비되기 전에도 같다).
            const envelope = { kind: 'rpc', bytes: encodeRpcForChild(message) }
            if (!ready) {
                queued.push(envelope)
                return
            }
            if (!child.connected) return
            child.send(envelope)
        },
        terminate(): void {
            end(null)
        },
    }
}
