import type { OpenAIChat } from '../../domain/chat'
import type { character } from '../../domain/character'
import type { triggerscript } from '../../domain/script'
import type { simpleCharacterArgument } from '../../domain/simpleCharacter'
import type { LuaRunResult, LuaTargetCharacter } from '../contracts/lua'
import { runScripted, type LuaRuntimeParts } from './runScripted'
import type { LuaCallEnv } from './types'

// 원본: reference/src/ts/process/scriptings.ts:1478-1519
export async function runLuaEditTrigger<T extends string | OpenAIChat[]>(rt: LuaRuntimeParts, char: LuaTargetCharacter, mode: string, content: T, meta: object | undefined, env: LuaCallEnv): Promise<T> {
    switch (mode) {
        case 'editinput':
            mode = 'editInput'
            break
        case 'editoutput':
            mode = 'editOutput'
            break
        case 'editdisplay':
            mode = 'editDisplay'
            break
        case 'editprocess':
            return content
    }

    try {
        let data = content

        let triggers: triggerscript[]
        if (char.type === 'group') {
            triggers = env.getModuleTriggers()
        } else {
            // 원본 결함이지만 그대로: 캐릭터 데이터의 lowLevelAccess 가 영구히 바뀐다
            const own = char.triggerscript!.map((v) => {
                v.lowLevelAccess = false
                return v
            })
            if (char.type !== 'simple') {
                env.onMutated?.('character')
            }
            triggers = own.concat(env.getModuleTriggers())
        }

        for (const trigger of triggers) {
            if (trigger?.effect?.[0]?.type === 'triggerlua') {
                const runResult = await runScripted(rt, (trigger.effect[0] as { code: string }).code, {
                    char: char,
                    lowLevelAccess: false,
                    mode: mode,
                    data,
                    meta,
                }, env)
                data = runResult.res ?? data
            }
        }

        return data
    } catch (error) {
        return content
    }
}

// 원본: reference/src/ts/process/scriptings.ts:1521-1546
export async function runLuaInteractionTrigger(rt: LuaRuntimeParts, type: 'button' | 'form', char: character | simpleCharacterArgument, triggerKey: string, meta: object | undefined, env: LuaCallEnv): Promise<LuaRunResult | undefined> {
    const mode = type === 'button' ? 'onButtonClick' : 'onFormSubmit'

    let runResult: LuaRunResult | undefined
    try {
        const triggers = char.triggerscript!.map<triggerscript>((v) => ({
            ...v,
            lowLevelAccess: char.type !== 'simple' ? char.lowLevelAccess ?? false : false,
        })).concat(env.getModuleTriggers())

        for (const trigger of triggers) {
            if (trigger?.effect?.[0]?.type === 'triggerlua') {
                runResult = await runScripted(rt, (trigger.effect[0] as { code: string }).code, {
                    char,
                    data: triggerKey,
                    lowLevelAccess: trigger.lowLevelAccess,
                    meta,
                    mode,
                }, env)
            }
        }
    } catch (error) {
        throw (error)
    }
    return runResult
}
