import type { RequestDeps } from '../deps'
import type { RequestDataArgumentExtended, requestDataResponse } from '../types'

export type EchoDeps = Pick<RequestDeps, 'getSettings' | 'sleep'>

// 원본: reference/src/ts/process/request/request.ts:950-963
export async function requestEcho(deps: EchoDeps, arg:RequestDataArgumentExtended):Promise<requestDataResponse> {
    const db = deps.getSettings()
    const delay = db.echoDelay ?? 0
    const message = db.echoMessage ?? "Echo Message"

    if(delay > 0){
        await deps.sleep(delay * 1000)
    }

    return {
        type: 'success',
        result: message
    }
}
