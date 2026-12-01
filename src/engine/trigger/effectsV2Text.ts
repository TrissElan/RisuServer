// V2 트리거 효과 중 문자열·정규식·계산·난수.
// setVar(parse(outputVar), 값식) 의 인자 평가 순서(출력 변수 이름을 먼저 해석)를 원본 그대로 지키려고 값식을 setVar 호출 안에 둔다.
import { parseText, readTyped, type EffectHandlerMap } from './runState'

// 원본: reference/src/ts/process/triggers.ts:1945-2804 중 문자열·정규식·계산·난수 효과
export const v2TextHandlers: EffectHandlerMap = {
    // 원본: reference/src/ts/process/triggers.ts:1945-1965
    v2ExtractRegex(run, effect) {
        const value = readTyped(run, effect.value, effect.valueType)
        const regexValue = readTyped(run, effect.regex, effect.regexType)
        const flagsValue = readTyped(run, effect.flags, effect.flagsType)
        const regex = new RegExp(regexValue, flagsValue)
        const regexResult = regex.exec(value)
        const resultValue = readTyped(run, effect.result, effect.resultType)

        let result = ''
        if (regexResult !== null) {
            result = resultValue.replace(/\$[0-9]+/g, (match) => {
                const index = Number(match.slice(1))
                return regexResult[index] || ''
            }).replace(/\$&/g, regexResult[0] || '').replace(/\$\$/g, '$')
        } else {
            result = resultValue.replace(/\$[0-9]+/g, '').replace(/\$&/g, '').replace(/\$\$/g, '$')
        }

        run.vars.setVar(parseText(run, effect.outputVar), result)
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:2036-2043 (Math.random -> ctx.random.random)
    v2Random(run, effect) {
        const min = Number(readTyped(run, effect.min, effect.minType))
        const max = Number(readTyped(run, effect.max, effect.maxType))

        const output = Math.floor(run.ctx.random.random() * (max - min + 1) + min)
        run.vars.setVar(parseText(run, effect.outputVar), output.toString())
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:2044-2049
    v2GetCharAt(run, effect) {
        const source = readTyped(run, effect.source, effect.sourceType)
        const index = Number(readTyped(run, effect.index, effect.indexType))
        run.vars.setVar(parseText(run, effect.outputVar), source[index] ?? 'null')
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:2050-2054
    v2GetCharCount(run, effect) {
        const source = readTyped(run, effect.source, effect.sourceType)
        run.vars.setVar(parseText(run, effect.outputVar), source.length.toString())
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:2055-2059
    v2ToLowerCase(run, effect) {
        const source = readTyped(run, effect.source, effect.sourceType)
        run.vars.setVar(parseText(run, effect.outputVar), source.toLowerCase())
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:2060-2064
    v2ToUpperCase(run, effect) {
        const source = readTyped(run, effect.source, effect.sourceType)
        run.vars.setVar(parseText(run, effect.outputVar), source.toUpperCase())
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:2065-2073
    v2SetCharAt(run, effect) {
        const source = readTyped(run, effect.source, effect.sourceType)
        const index = Number(readTyped(run, effect.index, effect.indexType))
        const value = readTyped(run, effect.value, effect.valueType)
        const source2 = [...source]
        source2[index] = value
        run.vars.setVar(parseText(run, effect.outputVar), source2.join(''))
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:2074-2107
    v2SplitString(run, effect) {
        const source = readTyped(run, effect.source, effect.sourceType)
        let delimiter: string

        if (effect.delimiterType === 'value') {
            delimiter = parseText(run, effect.delimiter)
        } else if (effect.delimiterType === 'var') {
            delimiter = run.vars.getVar(parseText(run, effect.delimiter))
        } else {
            delimiter = parseText(run, effect.delimiter)
        }

        let result: string[]
        if (effect.delimiterType === 'regex') {
            try {
                const regexMatch = delimiter.match(/^\/(.+)\/([gimuy]*)$/)
                if (regexMatch) {
                    const [, pattern, flags] = regexMatch
                    const regex = new RegExp(pattern, flags)
                    result = source.split(regex)
                } else {
                    const regex = new RegExp(delimiter)
                    result = source.split(regex)
                }
            } catch {
                result = [source]
            }
        } else {
            result = source.split(delimiter)
        }

        run.vars.setVar(parseText(run, effect.outputVar), JSON.stringify(result))
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:2108-2118
    v2JoinArrayVar(run, effect) {
        try {
            const varValue = readTyped(run, effect.var, effect.varType)
            const arr = JSON.parse(varValue)
            const delimiter = readTyped(run, effect.delimiter, effect.delimiterType)
            run.vars.setVar(parseText(run, effect.outputVar), arr.join(delimiter))
        } catch {
            run.vars.setVar(parseText(run, effect.outputVar), '')
        }
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:2303-2308
    v2ConcatString(run, effect) {
        const source1 = readTyped(run, effect.source1, effect.source1Type)
        const source2 = readTyped(run, effect.source2, effect.source2Type)
        run.vars.setVar(parseText(run, effect.outputVar), source1 + source2)
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:2609-2621
    v2RegexTest(run, effect) {
        try {
            const value = readTyped(run, effect.value, effect.valueType)
            const regexPattern = readTyped(run, effect.regex, effect.regexType)
            const flags = readTyped(run, effect.flags, effect.flagsType)
            const regex = new RegExp(regexPattern, flags)
            const result = regex.test(value)
            run.vars.setVar(parseText(run, effect.outputVar), result ? '1' : '0')
        } catch {
            run.vars.setVar(parseText(run, effect.outputVar), '0')
        }
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:2751-2766 (calcString -> ctx.calcString)
    v2Calculate(run, effect) {
        try {
            let expression = readTyped(run, effect.expression, effect.expressionType)
            expression = expression.replace(/\$([a-zA-Z0-9_]+)/g, (_, varName) => {
                const varValue = run.vars.getVar(varName)
                const parsed = parseFloat(varValue)
                return isNaN(parsed) ? '0' : parsed.toString()
            })

            const result = run.ctx.calcString(expression)
            run.vars.setVar(parseText(run, effect.outputVar), result.toString())
        } catch {
            run.vars.setVar(parseText(run, effect.outputVar), '0')
        }
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:2767-2804
    v2ReplaceString(run, effect) {
        try {
            const source = readTyped(run, effect.source, effect.sourceType)
            const regexPattern = readTyped(run, effect.regex, effect.regexType)
            const resultFormat = readTyped(run, effect.result, effect.resultType)
            const replacement = readTyped(run, effect.replacement, effect.replacementType)
            const flags = readTyped(run, effect.flags, effect.flagsType)

            const regex = new RegExp(regexPattern, flags)
            const result = source.replace(regex, (...args: any[]) => {
                const match = args[0]
                const groups = args.slice(1, -2)

                const targetGroupMatch = resultFormat.match(/^\$(\d+)$/)
                if (targetGroupMatch) {
                    const targetIndex = Number(targetGroupMatch[1])
                    if (targetIndex === 0) {
                        return replacement
                    } else {
                        const targetGroup = groups[targetIndex - 1]
                        if (targetGroup) {
                            return match.replace(targetGroup, replacement)
                        }
                    }
                }

                return resultFormat.replace(/\$[0-9]+/g, (placeholder) => {
                    const index = Number(placeholder.slice(1))
                    return index === 0 ? match : (groups[index - 1] || '')
                }).replace(/\$&/g, match).replace(/\$\$/g, '$')
            })
            run.vars.setVar(parseText(run, effect.outputVar), result)
        } catch {
            const source = readTyped(run, effect.source, effect.sourceType)
            run.vars.setVar(parseText(run, effect.outputVar), source)
        }
        return 'next'
    },
}
