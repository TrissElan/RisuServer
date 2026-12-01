// 네트워크 요청 횟수 제한의 상태. 원본의 모듈 전역을 만드는 함수가 돌려주는 객체 안에 둔다.
// 원본: reference/src/ts/process/scriptings.ts:25-26 (lastRequestResetTime, lastRequestsCount)
export interface LuaRequestLimiter { resetTime: number; count: number }

// 원본: reference/src/ts/process/scriptings.ts:25-26
export function createLuaRequestLimiter(): LuaRequestLimiter {
    return { resetTime: 0, count: 0 }
}
