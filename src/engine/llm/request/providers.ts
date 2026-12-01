// 다른 파일에 있는 공급자 요청 함수들(원본 이름·인자·반환 그대로)을 모은 인터페이스.
// 원본 request.ts 는 이 함수들을 직접 import 했다. 여기서는 연결하는 쪽이 한 객체로 넘긴다.
import type { RequestDataArgumentExtended, requestDataResponse } from './types'

export interface RequestProviders {
    // 원본: reference/src/ts/process/request/openAI/requests.ts:35
    requestOpenAI(arg: RequestDataArgumentExtended): Promise<requestDataResponse>
    // 원본: reference/src/ts/process/request/openAI/requests.ts:900
    requestOpenAILegacyInstruct(arg: RequestDataArgumentExtended): Promise<requestDataResponse>
    // 원본: reference/src/ts/process/request/openAI/responses.ts:800 (requests.ts:21 이 다시 내보낸다)
    requestOpenAIResponseAPI(arg: RequestDataArgumentExtended): Promise<requestDataResponse>
    // 원본: reference/src/ts/process/request/anthropic.ts:72
    requestClaude(arg: RequestDataArgumentExtended): Promise<requestDataResponse>
    // 원본: reference/src/ts/process/request/google.ts:44
    requestGoogleCloudVertex(arg: RequestDataArgumentExtended): Promise<requestDataResponse>
}
