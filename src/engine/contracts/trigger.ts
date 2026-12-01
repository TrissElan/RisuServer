// 트리거 처리를 다른 영역(Lua, 채팅 처리 등)에 내주는 타입.
import type { Chat } from '../../domain/chat'
import type { character } from '../../domain/character'

// 원본: reference/src/ts/process/triggers.ts:107-107
export type TriggerMode = 'start'|'manual'|'output'|'input'|'display'|'request'

// 원본: reference/src/ts/process/triggers.ts:170-174 (원본 철자 그대로)
export type additonalSysPrompt = {
    start: string
    historyend: string
    promptend: string
}

// 원본: reference/src/ts/process/triggers.ts:1058-1068
export interface TriggerRunArg {
    chat: Chat
    recursiveCount?: number
    additonalSysPrompt?: additonalSysPrompt
    stopSending?: boolean
    manualName?: string
    triggerId?: string
    displayMode?: boolean
    displayData?: string
    tempVars?: Record<string, string>
}

// 원본: reference/src/ts/process/triggers.ts:2832-2832
export interface TriggerRunResult {
    additonalSysPrompt: additonalSysPrompt
    chat: Chat
    tokens: number
    stopSending: boolean
    sendAIprompt: boolean
    displayData: string | undefined
    tempVars: Record<string, string> | undefined
}

// 원본: reference/src/ts/process/triggers.ts:1058-2834
// null: 트리거가 하나도 없을 때(1095-1100), undefined: 효과 도중 원본의 맨 `return`
export type TriggerRunner = (char: character, mode: TriggerMode, arg: TriggerRunArg) => Promise<TriggerRunResult | null | undefined>

// 원본: reference/src/ts/process/command.ts:11-39
export type MultiCommandRunner = (command: string) => Promise<string | false | undefined>
