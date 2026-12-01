// OpenAI 계열 요청(OpenAI, OpenRouter, NanoGPT, Mistral, 역프록시·사용자 지정 주소, Responses API)을 만드는 함수.
import { createRequestOpenAILegacyInstruct } from './legacyInstruct'
import { createRequestHTTPOpenAI } from './requestHttp'
import { createRequestOpenAI } from './requestOpenAI'
import { createRequestOpenAIResponseAPI, createResponsesTestApi } from './responses'
import type { OpenAIRequestDeps } from './types'

export type { OpenAIRequestDeps, OpenAISettings } from './types'
export type { LocalNetworkRequestOptions } from './localNetworkOptions'
export { getLocalNetworkRequestOptions } from './localNetworkOptions'

// 원본: reference/src/ts/process/request/openAI/requests.ts 가 내보내는 것
// (requestOpenAI, requestHTTPOpenAI, requestOpenAILegacyInstruct, requestOpenAIResponseAPI, __testResponsesAPI).
// index.ts 는 앞의 세 함수(requestOpenAI, requestOpenAILegacyInstruct, requestOpenAIResponseAPI)만 다시 내보냈다.
export function createOpenAIRequests(deps: OpenAIRequestDeps) {
    const requestHTTPOpenAI = createRequestHTTPOpenAI(deps)
    return {
        requestOpenAI: createRequestOpenAI(deps, requestHTTPOpenAI),
        requestHTTPOpenAI,
        requestOpenAILegacyInstruct: createRequestOpenAILegacyInstruct(deps),
        requestOpenAIResponseAPI: createRequestOpenAIResponseAPI(deps),
        __testResponsesAPI: createResponsesTestApi(deps),
    }
}
