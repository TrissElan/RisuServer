import { Mutex } from '../../shared/mutex'
import type { LuaEngineState } from './types'

// 원본: reference/src/ts/process/scriptings.ts:49-51 (ScriptingEngines, pendingEngineCreations)
export interface LuaEngineStore {
    // 원본: reference/src/ts/process/scriptings.ts:1271-1300 (모드 이름마다 하나. async 함수라서 부르는 쪽이 기다리는 양보 횟수가 원본과 같아야 한다)
    getOrCreate(mode: string): Promise<LuaEngineState>
}

// 원본: reference/src/ts/process/scriptings.ts:49-51,1271-1300
export function createLuaEngineStore(): LuaEngineStore {
    const engines = new Map<string, LuaEngineState>()
    const pendingEngineCreations = new Map<string, Promise<LuaEngineState>>()

    async function getOrCreateEngineState(mode: string): Promise<LuaEngineState> {
        const engineState = engines.get(mode)
        if (engineState) {
            return engineState
        }

        const pendingCreation = pendingEngineCreations.get(mode)
        if (pendingCreation) {
            return pendingCreation
        }

        // 원본 순서 그대로: 표에 넣고, '만드는 중' 표에서 지운 뒤 Promise.resolve(state) 를 돌려주고, 그 약속을 '만드는 중' 표에 넣는다.
        const creationPromise = (() => {
            const state: LuaEngineState = { mutex: new Mutex() }
            engines.set(mode, state)
            pendingEngineCreations.delete(mode)
            return Promise.resolve(state)
        })()
        pendingEngineCreations.set(mode, creationPromise)

        return creationPromise
    }

    return { getOrCreate: getOrCreateEngineState }
}
