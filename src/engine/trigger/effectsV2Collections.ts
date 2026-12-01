// V2 트리거 효과 중 배열·사전 변수. 값은 JSON 문자열로 변수에 들어 있다.
// 배열 안의 값이 문자열이 아니어도 원본처럼 그대로 setVar 에 넘긴다.
import { parseText, readTyped, type EffectHandlerMap } from './runState'

// 원본: reference/src/ts/process/triggers.ts:2160-2750 중 배열·사전 효과
export const v2CollectionsHandlers: EffectHandlerMap = {
    // 원본: reference/src/ts/process/triggers.ts:2160-2168
    v2MakeArrayVar(run, effect) {
        const varName = parseText(run, effect.var)
        if (varName.startsWith('[') && varName.endsWith(']')) {
            return 'abort'
        }

        run.vars.setVar(varName, '[]')
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:2169-2179
    v2GetArrayVarLength(run, effect) {
        try {
            const varName = parseText(run, effect.var)
            const varValue = run.vars.getVar(varName)
            const arr = JSON.parse(varValue)
            run.vars.setVar(parseText(run, effect.outputVar), arr.length.toString())
        } catch {
            run.vars.setVar(parseText(run, effect.outputVar), '0')
        }
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:2180-2191
    v2GetArrayVar(run, effect) {
        try {
            const varName = parseText(run, effect.var)
            const varValue = run.vars.getVar(varName)
            const arr = JSON.parse(varValue)
            const index = Number(readTyped(run, effect.index, effect.indexType))
            run.vars.setVar(parseText(run, effect.outputVar), arr[index] ?? 'null')
        } catch {
            run.vars.setVar(parseText(run, effect.outputVar), 'null')
        }
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:2192-2205
    v2PushArrayVar(run, effect) {
        try {
            const varName = parseText(run, effect.var)
            const varValue = run.vars.getVar(varName)
            const arr = JSON.parse(varValue)
            const value = readTyped(run, effect.value, effect.valueType)
            arr.push(value)
            run.vars.setVar(varName, JSON.stringify(arr))
        } catch {
            const varName = parseText(run, effect.var)
            run.vars.setVar(varName, '[]')
        }
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:2206-2219 (출력 변수 먼저, 그 다음 배열)
    v2PopArrayVar(run, effect) {
        try {
            const varName = parseText(run, effect.var)
            const varValue = run.vars.getVar(varName)
            const arr = JSON.parse(varValue)
            run.vars.setVar(parseText(run, effect.outputVar), arr.pop() ?? 'null')
            run.vars.setVar(varName, JSON.stringify(arr))
        } catch {
            const varName = parseText(run, effect.var)
            run.vars.setVar(varName, '[]')
            run.vars.setVar(parseText(run, effect.outputVar), 'null')
        }
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:2220-2233
    v2ShiftArrayVar(run, effect) {
        try {
            const varName = parseText(run, effect.var)
            const varValue = run.vars.getVar(varName)
            const arr = JSON.parse(varValue)
            run.vars.setVar(parseText(run, effect.outputVar), arr.shift() ?? 'null')
            run.vars.setVar(varName, JSON.stringify(arr))
        } catch {
            const varName = parseText(run, effect.var)
            run.vars.setVar(varName, '[]')
            run.vars.setVar(parseText(run, effect.outputVar), 'null')
        }
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:2234-2247
    v2UnshiftArrayVar(run, effect) {
        try {
            const varName = parseText(run, effect.var)
            const varValue = run.vars.getVar(varName)
            const arr = JSON.parse(varValue)
            const value = readTyped(run, effect.value, effect.valueType)
            arr.unshift(value)
            run.vars.setVar(varName, JSON.stringify(arr))
        } catch {
            const varName = parseText(run, effect.var)
            run.vars.setVar(varName, '[]')
        }
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:2248-2262
    v2SpliceArrayVar(run, effect) {
        try {
            const varName = parseText(run, effect.var)
            const varValue = run.vars.getVar(varName)
            const arr = JSON.parse(varValue)
            const start = Number(readTyped(run, effect.start, effect.startType))
            const value = readTyped(run, effect.item, effect.itemType)
            arr.splice(start, 0, value)
            run.vars.setVar(varName, JSON.stringify(arr))
        } catch {
            const varName = parseText(run, effect.var)
            run.vars.setVar(varName, '[]')
        }
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:2263-2276
    v2SliceArrayVar(run, effect) {
        try {
            const varName = parseText(run, effect.var)
            const varValue = run.vars.getVar(varName)
            const arr = JSON.parse(varValue)
            const start = Number(readTyped(run, effect.start, effect.startType))
            const end = Number(readTyped(run, effect.end, effect.endType))

            run.vars.setVar(parseText(run, effect.outputVar), JSON.stringify(arr.slice(start, end)))
        } catch {
            run.vars.setVar(parseText(run, effect.outputVar), '[]')
        }
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:2277-2288
    v2GetIndexOfValueInArrayVar(run, effect) {
        try {
            const varName = parseText(run, effect.var)
            const varValue = run.vars.getVar(varName)
            const arr = JSON.parse(varValue)
            const value = readTyped(run, effect.value, effect.valueType)
            run.vars.setVar(parseText(run, effect.outputVar), arr.indexOf(value).toString())
        } catch {
            run.vars.setVar(parseText(run, effect.outputVar), '-1')
        }
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:2289-2302
    v2RemoveIndexFromArrayVar(run, effect) {
        try {
            const varName = parseText(run, effect.var)
            const varValue = run.vars.getVar(varName)
            const arr = JSON.parse(varValue)
            const index = Number(readTyped(run, effect.index, effect.indexType))
            arr.splice(index, 1)
            run.vars.setVar(varName, JSON.stringify(arr))
        } catch {
            const varName = parseText(run, effect.var)
            run.vars.setVar(varName, '[]')
        }
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:2344-2360
    v2SetArrayVar(run, effect) {
        const value = readTyped(run, effect.value, effect.valueType)
        const index = Number(readTyped(run, effect.index, effect.indexType))
        if (Number.isNaN(index)) {
            return 'next'
        }
        try {
            const varName = parseText(run, effect.var)
            const varValue = run.vars.getVar(varName)
            const arr = JSON.parse(varValue)
            arr[index] = value
            run.vars.setVar(varName, JSON.stringify(arr))
        } catch {
            // 원본: 실패는 삼킨다
        }
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:2640-2647 (해석하지 않은 effect.var 를 검사한다)
    v2MakeDictVar(run, effect) {
        if (effect.var.startsWith('{') && effect.var.endsWith('}')) {
            return 'abort'
        }

        run.vars.setVar(parseText(run, effect.var), '{}')
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:2648-2658
    v2GetDictVar(run, effect) {
        try {
            const varValue = readTyped(run, effect.var, effect.varType)
            const dict = JSON.parse(varValue)
            const key = readTyped(run, effect.key, effect.keyType)
            run.vars.setVar(parseText(run, effect.outputVar), dict[key] ?? 'null')
        } catch {
            run.vars.setVar(parseText(run, effect.outputVar), 'null')
        }
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:2659-2682
    v2SetDictVar(run, effect) {
        try {
            const value = readTyped(run, effect.value, effect.valueType)
            const key = readTyped(run, effect.key, effect.keyType)

            if (effect.varType === 'value') {
                return 'next'
            }

            const varValue = run.vars.getVar(parseText(run, effect.var))
            const dict = JSON.parse(varValue)
            dict[key] = value
            run.vars.setVar(parseText(run, effect.var), JSON.stringify(dict))
        } catch {
            if (effect.varType === 'var') {
                const value = readTyped(run, effect.value, effect.valueType)
                const key = readTyped(run, effect.key, effect.keyType)
                const dict: Record<string, string> = {}
                dict[key] = value
                run.vars.setVar(parseText(run, effect.var), JSON.stringify(dict))
            }
        }
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:2683-2700
    v2DeleteDictKey(run, effect) {
        try {
            if (effect.varType === 'value') {
                return 'next'
            }

            const varValue = run.vars.getVar(parseText(run, effect.var))
            const dict = JSON.parse(varValue)
            const key = readTyped(run, effect.key, effect.keyType)
            delete dict[key]
            run.vars.setVar(parseText(run, effect.var), JSON.stringify(dict))
        } catch {
            if (effect.varType === 'var') {
                run.vars.setVar(parseText(run, effect.var), '{}')
            }
        }
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:2701-2711
    v2HasDictKey(run, effect) {
        try {
            const varValue = readTyped(run, effect.var, effect.varType)
            const dict = JSON.parse(varValue)
            const key = readTyped(run, effect.key, effect.keyType)
            run.vars.setVar(parseText(run, effect.outputVar), Object.hasOwn(dict, key) ? '1' : '0')
        } catch {
            run.vars.setVar(parseText(run, effect.outputVar), '0')
        }
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:2712-2718 (해석하지 않은 effect.var 를 검사한다)
    v2ClearDict(run, effect) {
        if (effect.var.startsWith('{') && effect.var.endsWith('}')) {
            return 'abort'
        }
        run.vars.setVar(parseText(run, effect.var), '{}')
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:2719-2728
    v2GetDictSize(run, effect) {
        try {
            const varValue = readTyped(run, effect.var, effect.varType)
            const dict = JSON.parse(varValue)
            run.vars.setVar(parseText(run, effect.outputVar), Object.keys(dict).length.toString())
        } catch {
            run.vars.setVar(parseText(run, effect.outputVar), '0')
        }
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:2729-2739
    v2GetDictKeys(run, effect) {
        try {
            const varValue = readTyped(run, effect.var, effect.varType)
            const dict = JSON.parse(varValue)
            const keys = Object.keys(dict)
            run.vars.setVar(parseText(run, effect.outputVar), JSON.stringify(keys))
        } catch {
            run.vars.setVar(parseText(run, effect.outputVar), '[]')
        }
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:2740-2750
    v2GetDictValues(run, effect) {
        try {
            const varValue = readTyped(run, effect.var, effect.varType)
            const dict = JSON.parse(varValue)
            const values = Object.values(dict)
            run.vars.setVar(parseText(run, effect.outputVar), JSON.stringify(values))
        } catch {
            run.vars.setVar(parseText(run, effect.outputVar), '[]')
        }
        return 'next'
    },
}
