import { UnsupportedFeatureError } from '../../../../shared/unsupportedFeature'
import type { RequestDataArgumentExtended, requestDataResponse } from '../types'

// 원본: reference/src/ts/process/request/request.ts:1469-1503
// AGENTS.md '제외하는 기능': 브라우저 안에서 모델을 실행하는 기능(web-llm, hf::: 로컬 모델)은 옮기지 않는다.
// 모델 판별 분기(LLMFormat.WebLLM)는 남기고, 미리보기 요청은 원본대로 안내를 돌려주며, 실제 요청은 UnsupportedFeatureError 를 던진다(원본도 이 자리의 예외를 잡지 않는다: request.ts:1498, 268).
export async function requestWebLLM(arg:RequestDataArgumentExtended):Promise<requestDataResponse> {
    if(arg.previewBody){
        return {
            type: 'success',
            result: JSON.stringify({
                error: "Preview body is not supported for WebLLM"
            })
        }
    }

    throw new UnsupportedFeatureError('webLLM', '지원하지 않는 기능: 브라우저 안에서 모델을 실행하는 WebLLM(hf::: 로컬 모델)은 서버판에서 쓸 수 없습니다. 다른 모델을 고르세요.')
}
