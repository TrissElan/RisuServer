// V1 트리거 효과 처리기. 'abort' 는 원본 효과 switch 안의 맨 `return` 이다.
import { processMultiCommand } from './command'
import { parseText, type EffectHandlerMap, type EffectSignal } from './runState'

// 원본: reference/src/ts/process/triggers.ts:1347-1574 (그리고 1400-1404 의 v2StopPromptSending)
// triggercode, runAxLLM 은 원본 switch 에 case 가 없어 처리기를 두지 않는다.
// lowLevelAccess 검사는 trigger.lowLevelAccess 로 한다(원본 1082 에서 캐릭터 값으로 덮어쓴 것, 모듈 트리거는 모듈 값).
export const v1EffectHandlers: EffectHandlerMap = {
    // 원본: reference/src/ts/process/triggers.ts:1347-1379
    setvar(run, effect) {
        const effectValue = parseText(run, effect.value)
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
        }
        run.vars.setVar(varKey, resultValue)
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:1380-1384
    systemprompt(run, effect) {
        const effectValue = parseText(run, effect.value)
        run.additonalSysPrompt[effect.location] += effectValue + '\n\n'
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:1385-1394
    impersonate(run, effect) {
        const effectValue = parseText(run, effect.value)
        if (effect.role === 'user') {
            run.chat.message.push({ role: 'user', data: effectValue })
        }
        else if (effect.role === 'char') {
            run.chat.message.push({ role: 'char', data: effectValue })
        }
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:1395-1399
    async command(run, effect): Promise<EffectSignal> {
        const effectValue = parseText(run, effect.value)
        await processMultiCommand(run.ctx, run.runTrigger, effectValue)
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:1400-1404
    stop(run) {
        run.stopSending = true
        return 'next'
    },
    // 원본: reference/src/ts/process/triggers.ts:1400-1404 ('stop' 과 같은 case)
    v2StopPromptSending(run) {
        run.stopSending = true
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:1405-1422
    async runtrigger(run, effect, trigger): Promise<EffectSignal> {
        if (run.arg.recursiveCount! < 10 || trigger.lowLevelAccess) {
            run.arg.recursiveCount!++
            const r = await run.runTrigger(run.char, 'manual', {
                chat: run.chat,
                recursiveCount: run.arg.recursiveCount,
                additonalSysPrompt: run.additonalSysPrompt,
                stopSending: run.stopSending,
                manualName: effect.value
            })
            if (r) {
                run.additonalSysPrompt = r.additonalSysPrompt
                run.chat = r.chat
                run.stopSending = r.stopSending
            }
        }
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:1423-1428
    cutchat(run, effect) {
        const start = Number(parseText(run, effect.start))
        const end = Number(parseText(run, effect.end))
        run.chat.message = run.chat.message.slice(start, end)
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:1429-1436
    modifychat(run, effect) {
        const index = Number(parseText(run, effect.index))
        const value = parseText(run, effect.value)
        if (run.chat.message[index]) {
            run.chat.message[index].data = value
        }
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:1439-1471 (low level access only)
    async showAlert(run, effect, trigger): Promise<EffectSignal> {
        if (!trigger.lowLevelAccess) {
            return 'next'
        }

        if (run.arg.displayMode) {
            return 'abort'
        }

        const effectValue = parseText(run, effect.value)
        const inputVar = parseText(run, effect.inputVar)

        switch (effect.alertType) {
            case 'normal': {
                run.ctx.dialog.alertNormal(effectValue)
                break
            }
            case 'error': {
                run.ctx.dialog.alertError(effectValue)
                break
            }
            case 'input': {
                const val = await run.ctx.dialog.alertInput(effectValue)
                run.vars.setVar(inputVar, val)
                break
            }
            case 'select': {
                const val = await run.ctx.dialog.alertSelect(effectValue.split('§'))
                run.vars.setVar(inputVar, val)
            }
        }
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:1473-1479
    sendAIprompt(run, _effect, trigger) {
        if (!trigger.lowLevelAccess) {
            return 'next'
        }
        run.sendAIprompt = true
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:1481-1506
    async runLLM(run, effect, trigger): Promise<EffectSignal> {
        if (!trigger.lowLevelAccess) {
            return 'next'
        }
        const effectValue = parseText(run, effect.value)
        const varName = effect.inputVar
        let promptbody = run.ctx.parseChatML(effectValue)
        if (!promptbody) {
            promptbody = [{ role: 'user', content: effectValue }]
        }
        const result = await run.ctx.requestChatData({
            formated: promptbody,
            bias: {},
            useStreaming: false,
            noMultiGen: true,
        }, 'model')

        if (result.type === 'fail' || result.type === 'streaming' || result.type === 'multiline') {
            run.vars.setVar(varName, 'Error: ' + result.result)
        }
        else {
            run.vars.setVar(varName, result.result)
        }
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:1508-1520
    // 원본 순서: processer 생성 → value 해석 → source 해석 → addText → search. 해석 순서(value 먼저, source 다음)를 지킨다.
    async checkSimilarity(run, effect, trigger): Promise<EffectSignal> {
        if (!trigger.lowLevelAccess) {
            return 'next'
        }
        const effectValue = parseText(run, effect.value)
        const source = parseText(run, effect.source)
        const index = await run.ctx.createSimilarityIndex(effectValue.split('§'))
        const val = await index.similaritySearch(source)
        run.vars.setVar(effect.inputVar, val.join('§'))
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:1522-1537
    extractRegex(run, effect, trigger) {
        if (!trigger.lowLevelAccess) {
            return 'next'
        }

        const effectValue = parseText(run, effect.value)
        const regex = new RegExp(effect.regex, effect.flags)
        const regexResult = regex.exec(effectValue)
        // 맞는 것이 없으면 regexResult 가 null 이라 원본처럼 TypeError 가 난다.
        const result = effect.result.replace(/\$[0-9]+/g, (match) => {
            const index = Number(match.slice(1))
            return regexResult![index]
        }).replace(/\$&/g, regexResult![0]).replace(/\$\$/g, '$')

        run.vars.setVar(effect.inputVar, result)
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:1539-1557
    async runImgGen(run, effect, trigger): Promise<EffectSignal> {
        if (!trigger.lowLevelAccess) {
            return 'next'
        }

        const effectValue = parseText(run, effect.value)
        const negValue = parseText(run, effect.negValue)
        const gen = await run.ctx.generateAIImage(effectValue, run.char, negValue, 'inlay')
        if (!gen) {
            run.vars.setVar(effect.inputVar, 'Error: Image generation failed')
            return 'next'
        }
        // 그릴 수 없는 그림이면 writeInlayImage 가 reject 한다. 잡지 않는다(AGENTS.md '고치는 원본 결함').
        const inlay = await run.ctx.writeInlayImage(gen)
        const res = `{{inlay::${inlay}}}`
        run.vars.setVar(effect.inputVar, res)
        return 'next'
    },

    // 원본: reference/src/ts/process/triggers.ts:1559-1574
    async triggerlua(run, effect, trigger): Promise<EffectSignal> {
        const triggerCodeResult = await run.ctx.runLua(effect.code, {
            lowLevelAccess: trigger.lowLevelAccess,
            mode: run.mode === 'manual' ? run.arg.manualName : run.mode,
            setVar: run.vars.setVar,
            getVar: run.vars.getVar,
            char: run.char,
            chat: run.chat,
        })

        if (triggerCodeResult.stopSending) {
            run.stopSending = true
        }
        run.chat = triggerCodeResult.chat
        return 'next'
    },
}
