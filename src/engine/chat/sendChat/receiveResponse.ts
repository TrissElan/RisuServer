// 응답 받기 단계. 원본 reference/src/ts/process/index.svelte.ts:1591-1883
// 응답 종류가 스트리밍이면 스트리밍 갈래로, 그 밖(success, multiline)이면 한 번에 받는 갈래로 보낸다.
import { receiveMessages } from './receiveMessages'
import { receiveStreaming } from './receiveStreaming'
import type { Stage } from './stage'

// 원본: reference/src/ts/process/index.svelte.ts:1591-1883
export const receiveResponse: Stage = async (state, deps) => {
    const req = state.req!
    if(req.type === 'streaming'){
        return await receiveStreaming(state, deps, req)
    }
    return await receiveMessages(state, deps, req)
}
