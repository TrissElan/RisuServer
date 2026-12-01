// Anthropic 계열 요청(Anthropic API, 역프록시, AWS Bedrock)을 만드는 함수. 원본이 내보내는 requestClaude 를 돌려준다.
import { createRequestClaude } from './requestClaude'
import type { AnthropicRequestDeps } from './types'

export type { AnthropicRequestDeps, AnthropicSettings } from './types'
export { createClaudeObserver } from './claudeObserver'
export type { ClaudeObserverDeps } from './claudeObserver'

// 원본: reference/src/ts/process/request/anthropic.ts:72 (원본이 내보내는 것은 requestClaude 하나)
export function createAnthropicRequests(deps: AnthropicRequestDeps) {
    return {
        requestClaude: createRequestClaude(deps),
    }
}
