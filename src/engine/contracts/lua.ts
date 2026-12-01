// Lua 실행을 다른 영역(트리거, 정규식, 채팅 처리, 화면)에 내주는 함수 타입.
// 이 타입들은 환경(LuaCallEnv)을 이미 묶은 함수다. 연결하는 쪽이 `(code, arg) => runtime.runScripted(code, arg, env)` 처럼 묶어 넘긴다.
import type { Chat, OpenAIChat } from '../../domain/chat'
import type { character, groupChat } from '../../domain/character'
import type { simpleCharacterArgument } from '../../domain/simpleCharacter'

// 원본: reference/src/ts/process/scriptings.ts:54-54
export type LuaTargetCharacter = character | groupChat | simpleCharacterArgument

// 원본: reference/src/ts/process/scriptings.ts:53-63 (lua 갈래만. type 없음)
export interface LuaRunArg {
    char?: LuaTargetCharacter
    chat?: Chat
    data?: string | OpenAIChat[]
    setVar?: (key: string, value: string) => boolean | void
    getVar?: (key: string) => string
    lowLevelAccess?: boolean
    meta?: object
    mode?: string
}

// 원본: reference/src/ts/process/scriptings.ts:1225-1227
export interface LuaRunResult { stopSending: boolean; chat: Chat; res: any }

// 원본: reference/src/ts/process/scriptings.ts:53-1229
export type RunLuaScript = (code: string, arg: LuaRunArg) => Promise<LuaRunResult>

// 원본: reference/src/ts/process/scriptings.ts:1478-1519
export type RunLuaEditTrigger = <T extends string | OpenAIChat[]>(char: LuaTargetCharacter, mode: string, content: T, meta?: object) => Promise<T>

// 원본: reference/src/ts/process/scriptings.ts:1521-1546
export type RunLuaInteractionTrigger = (type: 'button' | 'form', char: character | simpleCharacterArgument, triggerKey: string, meta?: object) => Promise<LuaRunResult | undefined>
