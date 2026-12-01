import type { OpenAIChat } from '../../../domain/chat'
import type { LuaTargetCharacter } from '../../contracts/lua'
import type { LuaAccessKeys, LuaEngineState, LuaRuntimeDeps } from '../types'
import type { LuaRequestLimiter } from './requestLimiter'

export type { LuaRequestLimiter }

// 원본: reference/src/ts/process/scriptings.ts:86-86 (declareAPI = engine.global.set)
export type LuaDeclare = (name: string, fn: Function) => void

// API 선언 함수들이 붙잡는 것. creation 은 엔진을 만든 호출의 값이다(원본 클로저: char, data, stopSending).
// chat, setVar, getVar, env 는 state 의 현재 값을 읽는다.
export interface LuaApiScope {
    state: LuaEngineState
    keys: LuaAccessKeys
    creation: { char: LuaTargetCharacter; data: string | OpenAIChat[]; flags: { stopSending: boolean } }
    deps: LuaRuntimeDeps
    limiter: LuaRequestLimiter
}
