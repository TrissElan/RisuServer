import type { LuaAccessKeys } from './types'

// 원본: reference/src/ts/process/scriptings.ts:22-24 (ScriptingSafeIds, ScriptingEditDisplayIds, ScriptingLowLevelIds)
// 모든 모드·엔진이 같은 집합을 쓴다. 원본의 모듈 전역을 만드는 함수가 돌려주는 객체 안에 둔다.
export function createLuaAccessKeys(): LuaAccessKeys {
    return { safe: new Set<string>(), editDisplay: new Set<string>(), lowLevel: new Set<string>() }
}
