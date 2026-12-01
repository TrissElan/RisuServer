// 플러그인 샌드박스(원본의 샌드박스 iframe 자리). 구현은 src/adapters/plugin 에 있다.
// 플러그인 코드는 샌드박스 안에서 돌고, 본체와 RPC 메시지로만 주고받는다.
// 원본은 postMessage 로 주고받았다. 서버판은 별도 프로세스와 메시지를 주고받는다.
import type { ClientInfo } from './clientInfo'

// 원본: reference/src/ts/plugins/apiV3/factory.ts:1-8 (MsgType) + 손님 쪽 코드가 쓰는 EXECUTE_CODE/EXEC_RESULT(factory.ts:321-330, 485-511)
// STREAM_* 는 원본이 MessageChannel 포트로 하던 스트림 전달(factory.ts:164-274, 660-790)을 프로세스 사이에서 같은 뜻으로 옮긴 메시지다.
//  STREAM_PULL: 받는 쪽이 다음 조각을 달라고 한다(원본 port.postMessage({ pull: true })).
//  STREAM_CANCEL: 받는 쪽이 스트림을 취소한다(원본 { cancel: true }).
//  STREAM_CHUNK: 보내는 쪽이 조각(done:false, value)이나 끝(done:true, error 가 있으면 오류 끝)을 알린다(원본 { done, value, error }).
export type RpcMsgType =
    | 'CALL_ROOT'
    | 'CALL_INSTANCE'
    | 'INVOKE_CALLBACK'
    | 'CALLBACK_RETURN'
    | 'RESPONSE'
    | 'RELEASE_INSTANCE'
    | 'ABORT_SIGNAL'
    | 'EXECUTE_CODE'
    | 'EXEC_RESULT'
    | 'STREAM_PULL'
    | 'STREAM_CANCEL'
    | 'STREAM_CHUNK'

// 원본: reference/src/ts/plugins/apiV3/factory.ts:10-20 (RpcMessage). 아래 code, streamId, done, value 는 위 메시지를 위해 더한 필드다.
export interface RpcMessage {
    type: RpcMsgType
    reqId?: string
    id?: string
    ids?: string[]
    method?: string
    args?: any[]
    result?: any
    error?: string
    abortId?: string
    code?: string
    streamId?: string
    done?: boolean
    value?: any
}

export type SandboxLogLevel = 'log' | 'info' | 'warn' | 'error' | 'debug'

export interface PluginSandboxOptions {
    // 샌드박스 안에서 실행할 플러그인 코드. 이미 변환(transpile)된 것이다.
    code: string
    // 플러그인을 띄울 때의 브라우저 값(가장 최근에 쓰인 세션의 것). 플러그인이 보는 날짜의 시간대와 navigator 의 언어·User-Agent 가 된다. 없으면 서버의 것을 쓴다.
    // 원본: 원본 iframe 은 사용자 브라우저의 시간대와 언어를 쓴다(AGENTS.md 순수 서버 기반이라서 생기는 차이).
    clientInfo?: ClientInfo
    // 샌드박스가 본체로 보낸 메시지
    onMessage(message: RpcMessage): void
    // 샌드박스가 끝났을 때(죽었거나, 응답이 없어 끝냈거나, 시작하지 못했을 때, 플러그인이 메모리 한계를 넘어 격리가 버려졌을 때).
    // 오래 도는 플러그인은 원본 iframe 처럼 그냥 계속 돈다(그것만으로는 끝나지 않는다). terminate() 를 부른 경우에는 부르지 않는다. 한 번만 부른다.
    onExit(reason: string): void
    // 샌드박스 안의 console 출력과, 플러그인 코드의 처리되지 않은 오류(원본에서는 iframe 의 콘솔에 찍히던 것)
    onLog?(level: SandboxLogLevel, args: string[]): void
}

export interface PluginSandbox {
    // 샌드박스로 메시지를 보낸다. 끝난 샌드박스에는 아무 일도 하지 않는다. 메시지를 복제할 수 없으면 예외를 던진다(원본 postMessage 의 DataCloneError 자리).
    postMessage(message: RpcMessage): void
    // 샌드박스를 끝낸다(원본 iframe.remove() 자리). 여러 번 불러도 된다.
    terminate(): void
}

export interface PluginSandboxLauncher {
    // 샌드박스 하나를 띄우고 플러그인 코드를 실행하기 시작한다.
    launch(options: PluginSandboxOptions): PluginSandbox
}
