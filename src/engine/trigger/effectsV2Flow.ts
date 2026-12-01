// V2 트리거 효과 중 흐름·변수(if/else/loop, 변수 쓰기, 다른 트리거 부르기, 기다리기).
// run.index 를 옮기는 효과는 원본의 지역 `index` 를 옮기는 것과 같다. 옮긴 뒤 runTrigger 의 for 가 index++ 한다.
import type { triggerEffect, triggerscript, triggerV2IfAdvanced, triggerV2IfVar } from '../../domain/script'
import { localeLowerCase } from '../../shared/locale'
import { parseText, readTyped, type EffectHandlerMap, type EffectSignal, type TriggerRunState } from './runState'

// 원본: reference/src/ts/process/triggers.ts:1625-1738 (v2If, v2IfAdvanced 가 같은 case)
function runIf(run: TriggerRunState, effect: triggerV2IfVar | triggerV2IfAdvanced, trigger: triggerscript): EffectSignal {
    const sourceValue = (effect.type === 'v2If' || effect.sourceType === 'var') ? run.vars.getVar(parseText(run, effect.source)) : parseText(run, effect.source)
    const targetValue = effect.targetType === 'value' ? parseText(run, effect.target) : run.vars.getVar(parseText(run, effect.target))
    let pass = false
    switch (effect.condition) {
        case '=': {
            if (!isNaN(Number(sourceValue)) && !isNaN(Number(targetValue))) { //to check like 1.0 = 1
                pass = Number(sourceValue) === Number(targetValue)
            }
            else {
                pass = sourceValue === targetValue
            }
            break
        }
        case '!=': {
            if (!isNaN(Number(sourceValue)) && !isNaN(Number(targetValue))) { //to check like 1.0 = 1
                pass = Number(sourceValue) !== Number(targetValue)
            }
            else {
                pass = sourceValue !== targetValue
            }
            break
        }
        case '>': {
            pass = Number(sourceValue) > Number(targetValue)
            break
        }
        case '<': {
            pass = Number(sourceValue) < Number(targetValue)
            break
        }
        case '>=': {
            pass = Number(sourceValue) >= Number(targetValue)
            break
        }
        case '<=': {
            pass = Number(sourceValue) <= Number(targetValue)
            break
        }
        case '∈': {
            try {
                pass = JSON.parse(targetValue).includes(sourceValue)
            } catch {
                pass = false
            }
            break
        }
        case '∋': {
            try {
                pass = JSON.parse(sourceValue).includes(targetValue)
            } catch {
                pass = false
            }
            break
        }
        case '∉': {
            try {
                pass = !JSON.parse(targetValue).includes(sourceValue)
            } catch {
                pass = true
            }
            break
        }
        case '∌': {
            try {
                pass = !JSON.parse(sourceValue).includes(targetValue)
            } catch {
                pass = true
            }
            break
        }
        case '≒': {
            const num1 = Number(sourceValue)
            const num2 = Number(targetValue)
            if (Number.isNaN(num1) || Number.isNaN(num2)) {
                // 원본의 toLocaleLowerCase() 는 브라우저 언어를 따른다(AGENTS.md: locale.ts 한 곳)
                const language = run.ctx.clientInfo.language
                pass = localeLowerCase(sourceValue, language).replace(/ /g, '') === localeLowerCase(targetValue, language).replace(/ /g, '')
            }
            else {
                pass = Math.abs(num1 - num2) < 0.0001
            }
            break
        }
        case '≡': {
            if (targetValue === 'true') {
                pass = sourceValue === 'true' || sourceValue === '1'
            }
            else if (targetValue === 'false') {
                pass = !(sourceValue === 'true' || sourceValue === '1')
            }
            else {
                pass = sourceValue === targetValue
            }
        }
    }

    if (!pass) {
        let indent = effect.indent + 1
        for (; run.index < trigger.effect.length; run.index++) {
            const ef = trigger.effect[run.index]
            if (ef.type === 'v2EndIndent' && indent === ef.indent) {
                const nextEf = trigger.effect[run.index + 1] as triggerEffect | undefined
                indent--
                if (nextEf?.type === 'v2Else' && nextEf?.indent === indent) {
                    run.index++
                }

                break
            }
        }
    }
    return 'next'
}

// 원본: reference/src/ts/process/triggers.ts:1577-2807 중 흐름·변수 효과
export const v2FlowHandlers: EffectHandlerMap = {
    // 원본: reference/src/ts/process/triggers.ts:1577-1580
    v2Header() {
        //Header for V2 triggers to identify the start of a new trigger
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:1581-1617
    v2SetVar(run, effect) {
        const effectValue = readTyped(run, effect.value, effect.valueType)
        const varKey = parseText(run, effect.var)
        let originalVar = Number(run.vars.getVar(varKey))
        if (Number.isNaN(originalVar)) {
            originalVar = 0
        }
        let resultValue = ''
        switch (effect.operator) {
            case '=': {
                resultValue = effectValue
                break
            }
            case '+=': {
                resultValue = (originalVar + Number(effectValue)).toString()
                break
            }
            case '-=': {
                resultValue = (originalVar - Number(effectValue)).toString()
                break
            }
            case '*=': {
                resultValue = (originalVar * Number(effectValue)).toString()
                break
            }
            case '/=': {
                resultValue = (originalVar / Number(effectValue)).toString()
                break
            }
            case '%=': {
                resultValue = (originalVar % Number(effectValue)).toString()
                break
            }
        }
        run.vars.setVar(varKey, resultValue)
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:1618-1624
    v2DeclareLocalVar(run, effect) {
        const effectValue = readTyped(run, effect.value, effect.valueType)
        const varKey = parseText(run, effect.var)
        const finalValue = (effectValue === null || effectValue === undefined) ? 'null' : effectValue
        run.vars.declareLocalVar(varKey, finalValue, effect.indent)
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:1625-1738
    v2If: runIf,
    v2IfAdvanced: runIf,

    // 원본: reference/src/ts/process/triggers.ts:1739-1749
    v2Else(run, effect, trigger) {
        //since if handles the else if the if is false, we can skip the else
        const indent = effect.indent + 1
        for (; run.index < trigger.effect.length; run.index++) {
            const ef = trigger.effect[run.index]
            if (ef.type === 'v2EndIndent' && indent === ef.indent) {
                break
            }
        }
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:1750-1788
    async v2EndIndent(run, effect, trigger): Promise<EffectSignal> {
        if (effect.endOfLoop) {
            const indent = effect.indent - 1
            const originalIndex = run.index
            for (; run.index >= 0; run.index--) {
                const ef = trigger.effect[run.index]
                if ((ef.type === 'v2Loop' || ef.type === 'v2LoopNTimes') && indent === ef.indent) {

                    if (ef.type === 'v2LoopNTimes') {
                        const value = readTyped(run, ef.value, ef.valueType)
                        let valueNum = Number(value)
                        if (Number.isNaN(valueNum)) {
                            valueNum = 0
                        }
                        const key = run.index + 'LoopNTimes'
                        run.loopVars[key] = (run.loopVars[key] ?? 0) + 1
                        if (run.loopVars[key] >= valueNum) {
                            run.index = originalIndex
                        }
                        else {
                            break
                        }
                    }

                    break
                }
            }

            //this is for preventing lagging
            run.loopVars['loopTimes'] = (run.loopVars['loopTimes'] ?? 0) + 1
            if (run.loopVars['loopTimes'] > 100) {
                await run.ctx.sleep(1)
                run.loopVars['loopTimes'] = 0
            }
        }

        run.vars.clearLocalVarsAtIndent(effect.indent)

        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:1789-1793
    v2Loop() {
        //Looping is handled by the v2EndIndent
        return 'next'
    },
    // 원본: reference/src/ts/process/triggers.ts:1789-1793
    v2LoopNTimes() {
        //Looping is handled by the v2EndIndent
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:1794-1802
    v2BreakLoop(run, _effect, trigger) {
        for (; run.index < trigger.effect.length; run.index++) {
            const ef = trigger.effect[run.index]
            if (ef.type === 'v2EndIndent' && ef.endOfLoop) {
                break
            }
        }
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:1803-1820
    async v2RunTrigger(run, effect, trigger): Promise<EffectSignal> {
        if (run.arg.recursiveCount! < 10 || trigger.lowLevelAccess) {
            run.arg.recursiveCount!++
            const r = await run.runTrigger(run.char, 'manual', {
                chat: run.chat,
                recursiveCount: run.arg.recursiveCount,
                additonalSysPrompt: run.additonalSysPrompt,
                stopSending: run.stopSending,
                manualName: effect.target
            })
            if (r) {
                run.additonalSysPrompt = r.additonalSysPrompt
                run.chat = r.chat
                run.stopSending = r.stopSending
            }
        }
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:1821-1825 (console.log -> ctx.logger.info)
    v2ConsoleLog(run, effect) {
        const sourceValue = readTyped(run, effect.source, effect.sourceType)
        run.ctx.logger.info(sourceValue)
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:1826-1829
    v2StopTrigger(run, _effect, trigger) {
        run.index = trigger.effect.length
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:2387-2391
    async v2Wait(run, effect): Promise<EffectSignal> {
        const value = Number(readTyped(run, effect.value, effect.valueType))
        await run.ctx.sleep(value * 1000)
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:2805-2807
    v2Comment() {
        return 'next'
    },
}
