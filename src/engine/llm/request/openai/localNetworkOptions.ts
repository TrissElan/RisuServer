// 사용자가 켠 로컬 네트워크 모드에서, 로컬 주소로 가는 요청에 붙일 길과 시간 제한을 정한다.
import { isLocalNetworkUrl } from '../../../../shared/net/localNetwork'
import type { OpenAISettings } from './types'

// 원본: reference/src/ts/process/request/openAI/shared.ts:4-7
export interface LocalNetworkRequestOptions {
    networkRoute?: 'auto' | 'local_network'
    requestTimeoutMs?: number
}

// 원본: reference/src/ts/process/request/openAI/shared.ts:9-22 (db 기본값 getDatabase() 는 인자로 받는다)
export function getLocalNetworkRequestOptions(
    url: string,
    db: Pick<OpenAISettings, 'localNetworkMode' | 'localNetworkTimeoutSec'>,
    useStreaming = false,
): LocalNetworkRequestOptions {
    if (!db.localNetworkMode || !isLocalNetworkUrl(url)) {
        return {}
    }

    const timeoutSec = Number.isFinite(db.localNetworkTimeoutSec) && db.localNetworkTimeoutSec > 0
        ? db.localNetworkTimeoutSec
        : 600

    return {
        networkRoute: 'local_network',
        requestTimeoutMs: useStreaming ? Math.max(1, Math.floor(timeoutSec * 1000)) : undefined
    }
}
