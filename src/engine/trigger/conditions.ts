import type { triggerscript } from '../../domain/script'
import { parseText, type TriggerRunState } from './runState'

// 원본: reference/src/ts/process/triggers.ts:1250-1326
// 조건 하나라도 실패하면 바로 멈추고 false.
export function checkTriggerConditions(run: TriggerRunState, trigger: triggerscript): boolean {
    let pass = true
    for (const condition of trigger.conditions) {
        if (condition.type === 'var' || condition.type === 'chatindex' || condition.type === 'value') {
            let varValue: string | null | undefined = (condition.type === 'var') ? (run.vars.getVar(condition.var) ?? 'null') :
                (condition.type === 'chatindex') ? (run.chat.message.length.toString()) :
                (condition.type === 'value') ? condition.var : null

            if (varValue === undefined || varValue === null) {
                pass = false
                break
            }
            else {
                const conditionValue = parseText(run, condition.value)
                varValue = parseText(run, varValue)
                switch (condition.operator) {
                    case 'true': {
                        if (varValue !== 'true' && varValue !== '1') {
                            pass = false
                        }
                        break
                    }
                    case '=':
                        if (varValue !== conditionValue) {
                            pass = false
                        }
                        break
                    case '!=':
                        if (varValue === conditionValue) {
                            pass = false
                        }
                        break
                    case '>':
                        if (Number(varValue) <= Number(conditionValue)) {
                            pass = false
                        }
                        break
                    case '<':
                        if (Number(varValue) >= Number(conditionValue)) {
                            pass = false
                        }
                        break
                    case '>=':
                        if (Number(varValue) < Number(conditionValue)) {
                            pass = false
                        }
                        break
                    case '<=':
                        if (Number(varValue) > Number(conditionValue)) {
                            pass = false
                        }
                        break
                    case 'null':
                        if (varValue !== 'null') {
                            pass = false
                        }
                        break
                }
            }
        }
        else if (condition.type === 'exists') {
            const conditionValue = parseText(run, condition.value)
            const val = parseText(run, conditionValue)
            const da = run.chat.message.slice(0 - condition.depth).map((v) => v.data).join(' ')
            if (condition.type2 === 'strict') {
                pass = da.split(' ').includes(val)
            }
            else if (condition.type2 === 'loose') {
                pass = da.toLowerCase().includes(val.toLowerCase())
            }
            else if (condition.type2 === 'regex') {
                pass = new RegExp(val).test(da)
            }
        }
        if (!pass) {
            break
        }
    }
    return pass
}
