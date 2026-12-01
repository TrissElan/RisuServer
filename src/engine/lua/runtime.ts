import type { OpenAIChat } from '../../domain/chat'
import type { character } from '../../domain/character'
import type { simpleCharacterArgument } from '../../domain/simpleCharacter'
import type { LuaRunArg, LuaRunResult, LuaTargetCharacter } from '../contracts/lua'
import { createLuaAccessKeys } from './accessKeys'
import { createLuaRequestLimiter } from './api/requestLimiter'
import { createLuaEngineStore } from './engineStore'
import { createLuaFactoryHolder } from './factory'
import { runScripted, type LuaRuntimeParts } from './runScripted'
import { runLuaEditTrigger, runLuaInteractionTrigger } from './triggers'
import type { LuaCallEnv, LuaRuntimeDeps } from './types'

export interface LuaRuntime {
    // 원본: reference/src/ts/process/scriptings.ts:53-1229
    runScripted(code: string, arg: LuaRunArg, env: LuaCallEnv): Promise<LuaRunResult>
    // 원본: reference/src/ts/process/scriptings.ts:1478-1519
    runLuaEditTrigger<T extends string | OpenAIChat[]>(char: LuaTargetCharacter, mode: string, content: T, meta: object | undefined, env: LuaCallEnv): Promise<T>
    // 원본: reference/src/ts/process/scriptings.ts:1521-1546
    runLuaInteractionTrigger(type: 'button' | 'form', char: character | simpleCharacterArgument, triggerKey: string, meta: object | undefined, env: LuaCallEnv): Promise<LuaRunResult | undefined>
}

// 원본: reference/src/ts/process/scriptings.ts:21-26,49-51 (모듈 전역을 이 함수가 돌려주는 객체 안에 둔다)
// 원본의 모듈 전역은 앱에 하나였으므로 연결하는 쪽(main.ts)이 런타임을 하나만 만든다.
export function createLuaRuntime(deps: LuaRuntimeDeps): LuaRuntime {
    const rt: LuaRuntimeParts = {
        deps,
        holder: createLuaFactoryHolder(deps),
        keys: createLuaAccessKeys(),
        store: createLuaEngineStore(),
        limiter: createLuaRequestLimiter(),
    }
    return {
        runScripted: (code, arg, env) => runScripted(rt, code, arg, env),
        runLuaEditTrigger: (char, mode, content, meta, env) => runLuaEditTrigger(rt, char, mode, content, meta, env),
        runLuaInteractionTrigger: (type, char, triggerKey, meta, env) => runLuaInteractionTrigger(rt, type, char, triggerKey, meta, env),
    }
}
