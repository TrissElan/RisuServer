// 샌드박스와 주고받는 참조 값의 모양.
// 원본: reference/src/ts/plugins/apiV3/factory.ts:22-36
export interface RemoteRef {
    __type: 'REMOTE_REF'
    id: string
}

export interface CallbackRef {
    __type: 'CALLBACK_REF'
    id: string
}

export interface AbortSignalRef {
    __type: 'ABORT_SIGNAL_REF'
    abortId: string
    aborted: boolean
}

// 원본의 STREAM_PORT { portIndex } 자리. 포트가 없으므로 스트림 번호로 가리킨다(src/ports/pluginSandbox.ts 의 STREAM_* 메시지 참고).
export interface StreamRef {
    __type: 'STREAM_PORT'
    streamId: string
}
