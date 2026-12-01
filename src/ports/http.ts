// 바깥으로 나가는 HTTP 요청의 인터페이스(구현 없음). Node 구현은 src/adapters/http/nodeHttpClient.ts.
// 메서드 이름·인자·반환은 원본 reference/src/ts/globalApi.svelte.ts 의 globalFetch, fetchNative 와 같다.

// 원본: reference/src/ts/globalApi.svelte.ts:764-777
export interface GlobalFetchArgs {
    plainFetchForce?: boolean;
    plainFetchDeforce?: boolean;
    body?: any;
    headers?: { [key: string]: string };
    rawResponse?: boolean;
    method?: 'POST' | 'GET';
    abortSignal?: AbortSignal;
    useRisuToken?: boolean;
    chatId?: string;
    interceptor?: string;
    requestTimeoutMs?: number;
    networkRoute?: 'auto' | 'local_network';
}

// 원본: reference/src/ts/globalApi.svelte.ts:787-792
export interface GlobalFetchResult {
    ok: boolean;
    data: any;
    headers: { [key: string]: string };
    status: number;
}

// 원본: reference/src/ts/globalApi.svelte.ts:1879-1890 (fetchNative 의 두 번째 인자)
export interface FetchNativeArgs {
    body?: string | Uint8Array | ArrayBuffer,
    headers?: { [key: string]: string },
    method?: "POST" | "GET" | "PUT" | "DELETE",
    signal?: AbortSignal,
    useRisuTk?: boolean,
    chatId?: string
    interceptor?: string
    logFetch?: boolean
    requestTimeoutMs?: number
    networkRoute?: 'auto' | 'local_network'
}

export interface HttpClient {
    // 원본: reference/src/ts/globalApi.svelte.ts:838-897
    // 실패해도 던지지 않고 { ok: false, data: 오류 글, headers: {}, status: 400 } 으로 돌려준다.
    globalFetch(url: string, arg?: GlobalFetchArgs): Promise<GlobalFetchResult>
    // 원본: reference/src/ts/globalApi.svelte.ts:1879-2173
    // 본문 검사·네트워크 실패는 던진다(원본 그대로).
    fetchNative(url: string, arg: FetchNativeArgs): Promise<Response>
}

// 원본: reference/src/ts/globalApi.svelte.ts:55-65 (fetchLog 한 줄)
export interface FetchLogEntry {
    body: string
    header: string
    response: string
    success: boolean,
    date: string
    url: string
    responseType?: string
    chatId?: string
    status?: number
}

// 원본: reference/src/ts/globalApi.svelte.ts:807-816 (addFetchLog 의 인자)
export interface AddFetchLogArg {
    body: any,
    headers?: { [key: string]: string },
    response: any,
    success: boolean,
    url: string,
    resType?: string,
    chatId?: string,
    status?: number
}

// 요청 기록을 받는 곳. 원본은 모듈 전역 배열 fetchLog 였다. 이 기록을 보관하고 보여 주는 쪽이 구현한다.
export interface FetchLogRecorder {
    // 원본: reference/src/ts/globalApi.svelte.ts:807-829
    // 돌려주는 값은 그 줄의 핸들이다(setFetchLogResponse 에 넘긴다). 원본은 위치(늘 0)를 돌려주지만, 스트림이 끝나기 전에 다른 기록이 앞에 끼어들면 위치가 밀린다.
    addFetchLog(arg: AddFetchLogArg): number
    // 원본: reference/src/ts/globalApi.svelte.ts:907-936 (addFetchLogInGlobalFetch. 20줄을 넘으면 오래된 것을 버린다)
    addFetchLogInGlobalFetch(response: any, success: boolean, url: string, arg: GlobalFetchArgs, status?: number): void
    // 원본: reference/src/ts/globalApi.svelte.ts:1669-1679 (pipeFetchLog 의 fetchLog[index].response = text)
    // addFetchLog 가 준 핸들의 줄에 스트림 응답 글을 채운다. 핸들 하나에 한 번만 부른다(채운 뒤 그 핸들은 끝난다). 이미 버려진 줄의 핸들이면 아무 일도 없다.
    setFetchLogResponse(handle: number, response: string): void
}

// 원본: reference/src/ts/stores.svelte.ts:145-148 (bodyIntercepterStore 의 한 칸. 플러그인이 등록한다)
export interface BodyInterceptor {
    id: string,
    callback: (body: any, type: string) => Promise<any>
}

// HttpClient 를 만들 때 받는 선택 인자(요청 기록, 본문 가로채기).
export interface HttpClientHooks {
    fetchLog?: FetchLogRecorder
    // 호출할 때마다 현재 등록된 목록을 돌려준다.
    bodyInterceptors?: () => readonly BodyInterceptor[]
}
