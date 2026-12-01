// 플러그인 RPC 교차 확인의 양쪽 틀. 같은 "샌드박스 쪽 메시지 열"을 양쪽 호스트에 넣고, 호스트가 샌드박스로 내보낸 메시지 열을 모은다.
//
// 원본 쪽: 원본 SandboxHost(reference/src/ts/plugins/apiV3/factory.ts:462-973)를 그대로 쓴다.
//   원본은 iframe 을 만들어 srcdoc 으로 샌드박스 코드를 싣는데, parity 환경(happy-dom)의 iframe 은 srcdoc 의 스크립트를 실행하지 않는다(pluginApi.test.ts 가 확인한다).
//   그래서 샌드박스 쪽은 가짜 contentWindow(바깥 세계 가짜)가 대신한다: 호스트가 contentWindow.postMessage 로 보내는 것을 받아 적고,
//   샌드박스가 보낸 것처럼 window 에 'message' 이벤트(source = 그 contentWindow)를 일으켜 호스트의 messageHandler 를 부른다.
// 이 프로젝트 쪽: src/engine/plugin/rpc/sandboxHost.ts 의 SandboxHost 와 PluginSandboxLauncher 가짜.
//
// 스트림은 설계가 다르다. 원본은 MessageChannel 포트를 넘기고, 이 프로젝트는 STREAM_PULL/STREAM_CANCEL/STREAM_CHUNK 메시지를 쓴다(src/ports/pluginSandbox.ts).
// 그래서 스트림 조각의 주고받음은 메시지가 아니라 "샌드박스 쪽에서 본 일"(받은 조각, 오류, 끝)로 비교한다.
import { vi } from 'vitest'
import type { PluginSandbox, PluginSandboxLauncher, PluginSandboxOptions, RpcMessage } from '../../src/ports/pluginSandbox'
import { SandboxHost as ProjectSandboxHost } from '../../src/engine/plugin/rpc/sandboxHost'

export type GuestMessage = Record<string, any>

export interface GuestStreamEvent {
  done: boolean
  value?: unknown
  error?: string
}

export interface Side {
  readonly kind: 'original' | 'project'
  // 호스트가 샌드박스로 보낸 메시지(스트림 조각 메시지는 뺀다). 구조화 복제한 값이다.
  readonly received: GuestMessage[]
  // 샌드박스가 보낸 것처럼 호스트에 메시지를 넣는다.
  send(message: GuestMessage, ports?: unknown[]): void
  // 호스트가 방금 보낸 가장 마지막 type 메시지의 원래 값(정규화 전)
  last(type: string): GuestMessage | undefined
  // 호스트가 보낸 메시지가 더 나오지 않을 때까지 기다린다.
  settle(): Promise<void>
  terminate(): void
  executeInIframe(code: string): Promise<any>
  // 호스트가 보낸 스트림(응답 안의 STREAM_PORT 표시)을 샌드박스 쪽에서 읽는 도구
  openHostStream(ref: GuestMessage): HostStreamReader
  // 샌드박스가 내보내는 스트림(콜백의 반환값)을 만든다. 돌려주는 ref 를 CALLBACK_RETURN 의 result 에 넣고 ports 를 send 의 두 번째 인자로 넘긴다.
  makeGuestStream(id: string, chunks: unknown[], options?: { errorMessage?: string }): { ref: GuestMessage; ports: unknown[]; events: string[] }
}

export interface HostStreamReader {
  events: GuestStreamEvent[]
  pull(): void
  cancel(): void
}

// 난수를 고정한다(원본 호스트는 콜백 호출 번호 등에 Math.random 을 쓴다).
export function fixMathRandom(): { restore(): void } {
  let n = 0
  const spy = vi.spyOn(Math, 'random').mockImplementation(() => ++n / 997)
  return { restore: () => spy.mockRestore() }
}

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

async function settleUntilStable(count: () => number): Promise<void> {
  let prev = -1
  for (let i = 0; i < 100; i++) {
    await wait(8)
    const now = count()
    if (now === prev) {
      await wait(8)
      if (count() === now) return
    }
    prev = now
  }
}

// ---------------------------------------------------------------- 원본 쪽

let iframePatched = false
const fakeWindows = new WeakMap<object, unknown>()
function patchIframe(): void {
  if (iframePatched) return
  iframePatched = true
  const proto = HTMLIFrameElement.prototype
  let desc: PropertyDescriptor | undefined
  for (let p: any = proto; p && !desc; p = Object.getPrototypeOf(p)) desc = Object.getOwnPropertyDescriptor(p, 'contentWindow')
  Object.defineProperty(proto, 'contentWindow', {
    configurable: true,
    get(this: object) {
      return fakeWindows.has(this) ? fakeWindows.get(this) : desc?.get?.call(this)
    },
  })
}

// 호스트의 postMessage 가 넘기는 전송 목록 중 구조화 복제에 같이 넘길 수 있는 것
function isTransferable(x: unknown): boolean {
  return x instanceof ArrayBuffer || x instanceof WritableStream || x instanceof TransformStream || x instanceof ReadableStream
}

export async function startOriginalSide(apiFactory: object, code = '/* plugin code */'): Promise<Side & { host: any; iframe: HTMLIFrameElement }> {
  patchIframe()
  const { SandboxHost } = await import('src/ts/plugins/apiV3/factory')
  const iframe = document.createElement('iframe')
  document.body.appendChild(iframe)
  const side = attachOriginalSide(iframe)
  const host = new SandboxHost(apiFactory as any)
  host.run(iframe, code)
  side.host = host
  return side
}

// 이미 만들어진 호스트(원본 executePluginV3 가 만든 것)의 iframe 에 가짜 contentWindow 를 붙인다.
export function attachOriginalSide(iframe: HTMLIFrameElement): Side & { host: any; iframe: HTMLIFrameElement } {
  patchIframe()
  let host: any = null
  const received: GuestMessage[] = []
  const rawLast = new Map<string, GuestMessage>()
  const portsOf: unknown[][] = []
  const fakeWindow = {
    postMessage(data: GuestMessage, _origin: string, transfer: unknown[] = []) {
      // 실제 postMessage 처럼 구조화 복제한다(복제할 수 없으면 DataCloneError). 포트는 같은 스레드라 그대로 넘기고, 나머지 전송 대상은 전송한다.
      const toTransfer = transfer.filter(isTransferable)
      const cloned = structuredClone(data, { transfer: toTransfer as any })
      received.push(cloned)
      portsOf.push(transfer.filter((t) => !isTransferable(t) && typeof (t as any)?.postMessage === 'function'))
      rawLast.set(data.type, cloned)
    },
  }
  fakeWindows.set(iframe, fakeWindow)
  const side: Side & { host: any; iframe: HTMLIFrameElement } = {
    kind: 'original',
    get host() {
      return host
    },
    set host(h: any) {
      host = h
    },
    iframe,
    received,
    send(message, ports = []) {
      const ev: any = new Event('message')
      Object.defineProperty(ev, 'data', { value: message })
      Object.defineProperty(ev, 'source', { value: fakeWindow })
      Object.defineProperty(ev, 'ports', { value: ports })
      window.dispatchEvent(ev)
    },
    last: (type) => rawLast.get(type),
    settle: () => settleUntilStable(() => received.length),
    terminate: () => host.terminate(),
    executeInIframe: (c) => host.executeInIframe(c),
    openHostStream(ref) {
      // 가장 마지막으로 받은 STREAM_PORT 표시가 든 메시지의 포트를 portIndex 로 고른다.
      let ports: unknown[] = []
      for (let i = received.length - 1; i >= 0; i--) {
        if (JSON.stringify(received[i]).includes('"STREAM_PORT"')) {
          ports = portsOf[i]
          break
        }
      }
      const port = ports[ref.portIndex] as MessagePort
      if (!port) throw new Error('포트가 없다: ' + JSON.stringify(ref))
      const events: GuestStreamEvent[] = []
      port.onmessage = (e: MessageEvent) => {
        events.push(e.data)
      }
      return {
        events,
        pull: () => port.postMessage({ pull: true }),
        cancel: () => port.postMessage({ cancel: true }),
      }
    },
    makeGuestStream(_id, chunks, options = {}) {
      const ch = new MessageChannel()
      const events: string[] = []
      let i = 0
      ch.port1.onmessage = (e: MessageEvent) => {
        if (e.data?.cancel) {
          events.push('cancel')
        } else if (e.data?.pull) {
          events.push('pull')
          setTimeout(() => {
            try {
              if (i < chunks.length) ch.port1.postMessage({ done: false, value: chunks[i++] })
              else ch.port1.postMessage(options.errorMessage ? { done: true, error: options.errorMessage } : { done: true })
            } catch {
              // 포트가 이미 닫혔다
            }
          }, options.delayMs ?? 0)
        }
      }
      return { ref: { __type: 'STREAM_PORT', portIndex: 0 }, ports: [ch.port2], events }
    },
  }
  return side
}

// ---------------------------------------------------------------- 이 프로젝트 쪽

interface SandboxEntry {
  options: PluginSandboxOptions
  posted: RpcMessage[]
  listeners: ((m: RpcMessage) => void)[]
  terminated: number
}

// 샌드박스를 띄울 때마다 기록 하나를 만든다. 플러그인이 여럿이면 띄운 차례(또는 코드 글)로 찾는다.
export class HookedLauncher implements PluginSandboxLauncher {
  entries: SandboxEntry[] = []
  launch(options: PluginSandboxOptions): PluginSandbox {
    const entry: SandboxEntry = { options, posted: [], listeners: [], terminated: 0 }
    this.entries.push(entry)
    return {
      postMessage: (message) => {
        const cloned = structuredClone(message)
        entry.posted.push(cloned)
        for (const l of entry.listeners) l(cloned)
      },
      terminate: () => {
        entry.terminated++
      },
    }
  }
  // 마지막으로 띄운 것 중 코드 글이 같은 것
  byCode(code: string): SandboxEntry {
    for (let i = this.entries.length - 1; i >= 0; i--) if (this.entries[i].options.code === code) return this.entries[i]
    throw new Error('그 코드로 띄운 샌드박스가 없다')
  }
}

export function projectSideFromEntry<H>(entry: SandboxEntry, host: H & { terminate(): void; executeInIframe(code: string): Promise<any> }): Side & { host: H } {
  const isStream = (m: RpcMessage) => m.type === 'STREAM_CHUNK' || m.type === 'STREAM_PULL' || m.type === 'STREAM_CANCEL'
  const received: GuestMessage[] = []
  for (const m of entry.posted) if (!isStream(m)) received.push(m)
  entry.listeners.push((m) => {
    if (!isStream(m)) received.push(m)
  })
  return {
    kind: 'project',
    host,
    received,
    send(message) {
      entry.options.onMessage(message as RpcMessage)
    },
    last(type) {
      for (let i = entry.posted.length - 1; i >= 0; i--) if (entry.posted[i].type === type) return entry.posted[i]
      return undefined
    },
    settle: () => settleUntilStable(() => entry.posted.length),
    terminate: () => host.terminate(),
    executeInIframe: (c) => host.executeInIframe(c),
    openHostStream(ref) {
      const streamId = ref.streamId as string
      const events: GuestStreamEvent[] = []
      entry.listeners.push((m) => {
        if (m.type === 'STREAM_CHUNK' && m.streamId === streamId) {
          const ev: GuestStreamEvent = { done: !!m.done }
          if ('value' in m) ev.value = m.value
          if (m.error !== undefined) ev.error = m.error
          events.push(ev)
        }
      })
      return {
        events,
        pull: () => entry.options.onMessage({ type: 'STREAM_PULL', streamId }),
        cancel: () => entry.options.onMessage({ type: 'STREAM_CANCEL', streamId }),
      }
    },
    makeGuestStream(id, chunks, options = {}) {
      const events: string[] = []
      let i = 0
      entry.listeners.push((m) => {
        if (m.streamId !== id) return
        if (m.type === 'STREAM_CANCEL') {
          events.push('cancel')
        } else if (m.type === 'STREAM_PULL') {
          events.push('pull')
          // 원본 포트는 비동기로 답한다. 같은 모양으로 미룬다.
          setTimeout(() => {
            if (i < chunks.length) entry.options.onMessage({ type: 'STREAM_CHUNK', streamId: id, done: false, value: chunks[i++] })
            else entry.options.onMessage(options.errorMessage ? { type: 'STREAM_CHUNK', streamId: id, done: true, error: options.errorMessage } : { type: 'STREAM_CHUNK', streamId: id, done: true })
          }, options.delayMs ?? 0)
        }
      })
      return { ref: { __type: 'STREAM_PORT', streamId: id }, ports: [], events }
    },
  }
}

export function startProjectSide(apiFactory: object, code = '/* plugin code */'): Side & { host: ProjectSandboxHost } {
  const launcher = new HookedLauncher()
  let n = 0
  const host = new ProjectSandboxHost(apiFactory, { launcher, ids: { uuid: () => `u${++n}` } })
  host.run(code)
  return projectSideFromEntry(launcher.entries[0], host)
}


// ---------------------------------------------------------------- 정규화

// 양쪽이 다르게 만드는 식별자(원본은 Math.random, 이 프로젝트는 IdGenerator)를 처음 나온 차례 번호로 바꾼다.
export function normalizeMessages(messages: GuestMessage[]): GuestMessage[] {
  const maps = new Map<string, Map<string, number>>()
  const rank = (kind: string, id: string) => {
    let m = maps.get(kind)
    if (!m) maps.set(kind, (m = new Map()))
    if (!m.has(id)) m.set(id, m.size + 1)
    return `${kind}#${m.get(id)}`
  }
  let msgIndex = 0
  const walk = (v: any): any => {
    if (Array.isArray(v)) return v.map(walk)
    if (v && typeof v === 'object' && (v.constructor === Object || Object.getPrototypeOf(v) === null)) {
      const out: any = {}
      for (const [k, val] of Object.entries(v)) {
        if (k === 'abortId' && typeof val === 'string') out[k] = rank('abort', val)
        else out[k] = walk(val)
      }
      if (out.__type === 'STREAM_PORT') {
        // 원본은 메시지마다 포트 번호가 0부터 다시 시작한다. 메시지 번호와 같이 봐야 서로 다른 스트림이다.
        const sid = v.streamId ?? `m${msgIndex}p${v.portIndex}`
        return { __type: 'STREAM_PORT', stream: rank('stream', String(sid)) }
      }
      return out
    }
    return v
  }
  return messages.map((m, i) => {
    msgIndex = i
    const out: any = walk(m)
    if (typeof m.reqId === 'string' && /^cb_req_/.test(m.reqId)) out.reqId = rank('cb_req', m.reqId)
    if (typeof m.reqId === 'string' && /^exec_/.test(m.reqId)) out.reqId = rank('exec', m.reqId)
    return out
  })
}
