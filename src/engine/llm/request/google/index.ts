// Google 계열 요청(Gemini API, Vertex AI)을 만드는 함수. 원본이 내보내는 requestGoogleCloudVertex 를 돌려준다.
import { createRequestGoogleCloudVertex } from './requestVertex'
import type { GoogleRequestDeps } from './types'

export type { GoogleRequestDeps } from './types'

// 원본: reference/src/ts/process/request/google.ts:44 (원본이 내보내는 것은 requestGoogleCloudVertex 하나)
export function createGoogleRequests(deps: GoogleRequestDeps) {
    return {
        requestGoogleCloudVertex: createRequestGoogleCloudVertex(deps),
    }
}
