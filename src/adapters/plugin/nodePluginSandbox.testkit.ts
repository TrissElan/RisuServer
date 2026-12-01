// 진짜 자식 프로세스를 띄우는 시험 도우미. nodePluginSandbox.test.ts 와 sandboxGlobals.test.ts 가 함께 쓴다.
// 본체 쪽은 시험이 손으로 흉내 낸다(RPC 본체 로직은 src/engine/plugin/rpc 가 맡는다).
// 응답 모양은 원본 factory.ts 의 SandboxHost 가 보내는 것(RESPONSE/INVOKE_CALLBACK)을 따른다.
import type { RpcMessage, SandboxLogLevel } from '../../ports/pluginSandbox'
import { createNodePluginSandboxLauncher } from './nodePluginSandbox'
import type { NodePluginSandbox, NodePluginSandboxLauncher } from './nodePluginSandbox'

export const launcher = createNodePluginSandboxLauncher({ heartbeatIntervalMs: 0 })
export const open: NodePluginSandbox[] = []

// afterEach 에서 부른다.
export function closeAll(): void {
    for (const s of open.splice(0)) s.terminate()
}

export interface Harness {
    sandbox: NodePluginSandbox
    messages: RpcMessage[]
    logs: [SandboxLogLevel, string[]][]
    exits: string[]
    // 조건이 될 때까지 기다린다.
    until(predicate: () => boolean, ms?: number): Promise<void>
}

export function start(
    code: string,
    handler: (message: RpcMessage, sandbox: NodePluginSandbox) => void,
    custom: NodePluginSandboxLauncher = launcher,
): Harness {
    const messages: RpcMessage[] = []
    const logs: [SandboxLogLevel, string[]][] = []
    const exits: string[] = []
    let sandbox!: NodePluginSandbox
    sandbox = custom.launch({
        code,
        onMessage: (m) => {
            messages.push(m)
            // 다리 코드의 시작 질문에는 항상 답한다.
            if (m.type === 'CALL_ROOT' && m.method === '_getPropertiesForInitialization') {
                sandbox.postMessage({ type: 'RESPONSE', reqId: m.reqId, result: { list: ['K'], K: 7 } })
            } else if (m.type === 'CALL_ROOT' && m.method === '_getAliases') {
                sandbox.postMessage({ type: 'RESPONSE', reqId: m.reqId, result: {} })
            } else {
                handler(m, sandbox)
            }
        },
        onExit: (reason) => exits.push(reason),
        onLog: (level, args) => logs.push([level, args]),
    })
    open.push(sandbox)
    const until = async (predicate: () => boolean, ms = 15000) => {
        const end = Date.now() + ms
        while (!predicate()) {
            if (Date.now() > end) throw new Error('timeout waiting; messages=' + JSON.stringify(messages) + ' logs=' + JSON.stringify(logs) + ' exits=' + JSON.stringify(exits))
            await new Promise((r) => setTimeout(r, 20))
        }
    }
    return { sandbox, messages, logs, exits, until }
}

export const reports = (h: Harness) => h.messages.filter((m) => m.type === 'CALL_ROOT' && m.method === 'report')

// 플러그인 코드를 돌리고 risuai.report 로 보낸 첫 값 목록(args)을 돌려준다. report 에는 항상 응답한다.
export async function runPlugin(code: string, ms = 20000): Promise<{ h: Harness; args: any[] }> {
    const h = start(code, (m, s) => {
        if (m.method === 'report') s.postMessage({ type: 'RESPONSE', reqId: m.reqId, result: null })
    })
    await h.until(() => reports(h).length >= 1, ms)
    return { h, args: reports(h)[0].args as any[] }
}

// 같은 pid 가 없어질 때까지 기다린다(밀리초). 없어졌으면 true.
export async function waitGone(pid: number, ms = 3000): Promise<boolean> {
    const end = Date.now() + ms
    while (Date.now() < end) {
        try {
            process.kill(pid, 0)
        } catch {
            return true
        }
        await new Promise((r) => setTimeout(r, 50))
    }
    return false
}

// ---------------------------------------------------------------- 바이트(ArrayBuffer 와 보기) 전달 시험용
// 같은 글을 시험 프로세스(Node 의 structuredClone: 원본 Chromium 과 같은 V8)와 플러그인 안에서 함께 돌려 기대값을 시험 프로세스 쪽에서 구한다.
// 함수 본문 글: 같은 버퍼 위에 byteOffset 이 0 이 아닌 보기를 여러 종류 만들고, 길이 0 인 것도 담은 객체를 돌려준다.
export const BYTES_SAMPLE_SRC = String.raw`
const b = new ArrayBuffer(48);
const bytes = new Uint8Array(b);
for (let i = 0; i < bytes.length; i++) bytes[i] = (i * 37 + 11) & 255;
return {
  b,
  x: new Uint16Array(b, 2, 3), y: new DataView(b, 4, 6),
  i8: new Int8Array(b, 1, 5), u8: new Uint8Array(b, 3, 4), u8c: new Uint8ClampedArray(b, 2, 6),
  i16: new Int16Array(b, 2, 4), u16: new Uint16Array(b, 4, 3), i32: new Int32Array(b, 4, 3), u32: new Uint32Array(b, 8, 2),
  f16: new Float16Array(b, 2, 5), f32: new Float32Array(b, 4, 3), f64: new Float64Array(b, 8, 2),
  bi64: new BigInt64Array(b, 8, 2), bu64: new BigUint64Array(b, 16, 2),
  dv: new DataView(b, 6, 10),
  empty8: new Uint8Array(0), emptyBuf: new ArrayBuffer(0), emptyAt: new Uint8Array(new ArrayBuffer(4), 4, 0),
};
`

// 모양을 알아보는 함수 글. shape(객체): 키마다 [종류, (보기면 byteOffset, 길이, buffer.byteLength), 바이트, 값(글자)]. sameBuf(객체): 키 b 와 같은 버퍼를 보는 보기의 키 목록.
export const BYTES_SHAPE_SRC = String.raw`
const tagOf = (v) => Object.prototype.toString.call(v).slice(8, -1);
const shape = (o) => {
  const out = {};
  for (const k of Object.keys(o)) {
    const v = o[k];
    const tag = tagOf(v);
    if (tag === 'ArrayBuffer') out[k] = [tag, v.byteLength, Array.from(new Uint8Array(v))];
    else if (ArrayBuffer.isView(v)) {
      out[k] = [tag, v.byteOffset, tag === 'DataView' ? v.byteLength : v.length, v.buffer.byteLength,
        Array.from(new Uint8Array(v.buffer, v.byteOffset, v.byteLength)), tag === 'DataView' ? null : Array.from(v, String)];
    } else out[k] = [tag];
  }
  return out;
};
const sameBuf = (o) => Object.keys(o).filter((k) => ArrayBuffer.isView(o[k]) && o[k].buffer === o.b);
`

export interface BytesTools {
    sample(): Record<string, any>
    shape(o: Record<string, any>): unknown
    sameBuf(o: Record<string, any>): string[]
}

export function bytesTools(): BytesTools {
    const sample = new Function(BYTES_SAMPLE_SRC) as () => Record<string, any>
    const tools = new Function(BYTES_SHAPE_SRC + '\nreturn { shape, sameBuf };')() as Pick<BytesTools, 'shape' | 'sameBuf'>
    return { sample, shape: tools.shape, sameBuf: tools.sameBuf }
}
