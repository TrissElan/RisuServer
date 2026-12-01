// 트리거 실행. 효과 처리기 표에 없는 효과 타입은 원본 switch 에 맞는 case 가 없을 때처럼 아무 일도 하지 않는다.
import type { character } from '../../domain/character'
import type { triggerEffect, triggerscript } from '../../domain/script'
import { safeStructuredClone } from '../../shared/clone'
import { parseKeyValue } from '../../shared/keyValue'
import type { MultiCommandRunner, TriggerMode, TriggerRunArg, TriggerRunner, TriggerRunResult } from '../contracts/trigger'
import { displayAllowList, requestAllowList } from './allowLists'
import { processMultiCommand } from './command'
import { checkTriggerConditions } from './conditions'
import { createStoreViews, getCurrentChat, settleStoreViews, storeAssign } from './dbWrite'
import { v1EffectHandlers } from './effectsV1'
import { v2CollectionsHandlers } from './effectsV2Collections'
import { v2FlowHandlers } from './effectsV2Flow'
import { v2LorebookHandlers } from './effectsV2Lorebook'
import { v2StateHandlers } from './effectsV2State'
import { v2TextHandlers } from './effectsV2Text'
import { collectModuleTriggers } from './moduleTriggers'
import type { EffectHandlerMap, EffectSignal, TriggerRunState } from './runState'
import type { TriggerContext } from './types'
import { createTriggerVariables } from './variables'

const handlers: EffectHandlerMap = {
    ...v1EffectHandlers,
    ...v2FlowHandlers,
    ...v2TextHandlers,
    ...v2CollectionsHandlers,
    ...v2StateHandlers,
    ...v2LorebookHandlers,
}

type AnyEffectHandler = (run: TriggerRunState, effect: triggerEffect, trigger: triggerscript) => EffectSignal | Promise<EffectSignal>

// 원본: reference/src/ts/process/triggers.ts:1058-2834
export async function runTrigger(ctx: TriggerContext, char: character, mode: TriggerMode, arg: TriggerRunArg): Promise<TriggerRunResult | null | undefined> {
    // 원본: 1069
    arg.recursiveCount ??= 0
    // 원본: 1070
    char = arg.displayMode ? char : safeStructuredClone(char)
    // 원본: 1071-1074
    const stopSending = arg.stopSending ?? false
    const CharacterlowLevelAccess = char.lowLevelAccess ?? false
    // 원본: 1075
    const currentChat = getCurrentChat(ctx)
    // 원본: 1076-1080 (받은 객체를 그대로 이어 쓴다)
    const additonalSysPrompt = arg.additonalSysPrompt ?? {
        start: '',
        historyend: '',
        promptend: ''
    }
    // 원본: 1081-1084
    const triggers = char.triggerscript.map((v) => {
        v.lowLevelAccess = CharacterlowLevelAccess
        return v
    }).concat(collectModuleTriggers(ctx.getModules()))
    // 원본: 1085-1086
    const defaultVariables = parseKeyValue(char.defaultVariables as string).concat(parseKeyValue(ctx.db.templateDefaultVariables))
    // 원본: 1087
    const chat = arg.displayMode ? arg.chat : safeStructuredClone(arg.chat ?? char.chats[char.chatPage])

    // 원본: 1089-1093
    const previousTriggerId = ctx.triggerId.get()
    const shouldSetTriggerId = !arg.displayMode && mode !== 'display'
    if (shouldSetTriggerId) {
        ctx.triggerId.set(arg.triggerId || null)
    }

    // 원본: 1095-1100
    if ((!triggers) || (triggers.length === 0)) {
        if (shouldSetTriggerId) {
            ctx.triggerId.set(previousTriggerId)
        }
        return null
    }

    // 원본: 1102-1232
    const tempVars: Record<string, string> = arg.tempVars ?? {}

    const store = createStoreViews()
    const run = {
        ctx,
        store,
        mode,
        arg,
        char,
        chat,
        additonalSysPrompt,
        stopSending,
        sendAIprompt: false,
        index: 0,
        loopVars: {},
        runTrigger: (c: character, m: TriggerMode, a: TriggerRunArg) => runTrigger(ctx, c, m, a),
    } as unknown as TriggerRunState
    run.vars = createTriggerVariables({
        ctx,
        store,
        arg,
        defaultVariables,
        tempVars,
        currentChat,
        getChat: () => run.chat,
    })

    // 끝나는 모든 길(정상, abort 의 return undefined, 예외)에서 이 실행이 DB 에 넣은 보기 객체를 평범한 복사본으로 바꾼다(dbWrite.ts).
    try {
        // 원본: 1235-1329
        for (const trigger of triggers) {
            run.loopVars = {}

            if (trigger.effect[0]?.type === 'triggercode' || trigger.effect[0]?.type === 'triggerlua') {
                //
            }
            else if (arg.manualName) {
                if (trigger.comment !== arg.manualName) {
                    continue
                }
            }
            else if (mode !== trigger.type) {
                continue
            }

            if (!checkTriggerConditions(run, trigger)) {
                continue
            }

            // 원본: 1331-2808
            for (run.index = 0; run.index < trigger.effect.length; run.index++) {
                const effect = trigger.effect[run.index]
                if (mode === 'display' && !displayAllowList.includes(effect.type)) {
                    continue
                }
                if (mode === 'request' && !requestAllowList.includes(effect.type)) {
                    continue
                }

                if (effect && 'indent' in effect && typeof effect.indent === 'number' && effect.indent >= 0) {
                    run.vars.setCurrentIndent(effect.indent)
                } else if (!effect || !('indent' in effect)) {
                    run.vars.setCurrentIndent(0)
                }

                // 원본: 1346 (switch. 표에 자기 속성으로 있는 이름만 부른다)
                const handler = Object.hasOwn(handlers, effect.type) ? handlers[effect.type] as AnyEffectHandler : undefined
                if (handler) {
                    const signal = await handler(run, effect, trigger)
                    if (signal === 'abort') {
                        // 원본 효과 switch 안의 맨 return. 끝 처리를 하지 않는다.
                        return undefined
                    }
                }
            }
        }

        // 원본: 2812-2821
        let caculatedTokens = 0
        if (run.additonalSysPrompt.start) {
            caculatedTokens += await ctx.tokenize(run.additonalSysPrompt.start)
        }
        if (run.additonalSysPrompt.historyend) {
            caculatedTokens += await ctx.tokenize(run.additonalSysPrompt.historyend)
        }
        if (run.additonalSysPrompt.promptend) {
            caculatedTokens += await ctx.tokenize(run.additonalSysPrompt.promptend)
        }
        // 원본: 2822-2826
        if (run.vars.varChanged) {
            const currentChat = getCurrentChat(ctx)
            storeAssign(store, currentChat, 'scriptstate', run.chat.scriptstate)
            ctx.screen.reloadGui()
        }

        // 원본: 2828-2830 (manual 은 되돌리지 않는 원본 동작 그대로)
        if (shouldSetTriggerId && mode !== 'manual') {
            ctx.triggerId.set(previousTriggerId)
        }

        // 원본: 2832
        return {
            additonalSysPrompt: run.additonalSysPrompt,
            chat: run.chat,
            tokens: caculatedTokens,
            stopSending: run.stopSending,
            sendAIprompt: run.sendAIprompt,
            displayData: arg.displayData,
            tempVars: arg.tempVars,
        }
    } finally {
        settleStoreViews(store)
    }
}

// 같은 ctx 로 묶은 함수 둘. 원본 reference/src/lib/ChatScreens/DefaultChatScreen.svelte:158 이 processMultiCommand 를 직접 부른다.
export function createTriggerRunner(ctx: TriggerContext): { runTrigger: TriggerRunner; processMultiCommand: MultiCommandRunner } {
    const bound: TriggerRunner = (char, mode, arg) => runTrigger(ctx, char, mode, arg)
    return {
        runTrigger: bound,
        processMultiCommand: (command) => processMultiCommand(ctx, bound, command),
    }
}
