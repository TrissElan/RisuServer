// 트리거 한 번 실행(runTrigger 한 번)의 상태와 값 읽기 도우미.
import type { Chat } from '../../domain/chat'
import type { character } from '../../domain/character'
import type { triggerEffect, triggerscript } from '../../domain/script'
import type { TriggerMode, TriggerRunArg, TriggerRunner, additonalSysPrompt } from '../contracts/trigger'
import type { TriggerContext } from './types'
import type { StoreViews } from './dbWrite'
import type { TriggerVariables } from './variables'

export interface TriggerRunState {
    ctx: TriggerContext
    mode: TriggerMode
    // 원본 arg 객체. recursiveCount, displayData 를 제자리에서 바꾼다.
    arg: TriggerRunArg
    char: character
    // runtrigger, triggerlua 가 다시 넣는다.
    chat: Chat
    additonalSysPrompt: additonalSysPrompt
    stopSending: boolean
    sendAIprompt: boolean
    // 지금 트리거의 효과 위치. V2 의 if/else/loop 가 옮긴다.
    index: number
    // 원본 reference/src/ts/process/triggers.ts:1236 의 트리거마다 새로 만드는 tempVars. 바깥 tempVars 와 이름만 같고 다른 것.
    loopVars: Record<string, number>
    vars: TriggerVariables
    // 이 실행이 DB 에 넣은 보기 객체의 추적(dbWrite.ts)
    store: StoreViews
    // 중첩 호출용. runTrigger.ts 가 같은 ctx 로 묶어 넣는다.
    runTrigger: TriggerRunner
}

// 'abort' = 원본 효과 switch 안의 맨 `return`. runTrigger 가 그 자리에서 undefined 로 끝난다.
// 끝 처리(토큰, varChanged, 트리거 id 되돌리기)를 하지 않는다.
export type EffectSignal = 'next' | 'abort'

// triggerCode 의 type 은 두 값의 합집합이라 Extract 로는 좁혀지지 않는다. 그래서 분배 조건부 타입으로 좁힌다.
export type EffectOf<K extends string> = triggerEffect extends infer E
    ? E extends { type: infer T } ? (K extends T ? E : never) : never
    : never

export type EffectHandlerMap = {
    [K in triggerEffect['type']]?: (run: TriggerRunState, effect: EffectOf<K>, trigger: triggerscript) => EffectSignal | Promise<EffectSignal>
}

// 원본: risuChatParser(x,{chara:char}) (reference/src/ts/process/triggers.ts 전체에서 반복)
export function parseText(run: TriggerRunState, text: string): string {
    return run.ctx.parseCbs(text, { chara: run.char })
}

// 원본: V2 효과의 반복 패턴(예: reference/src/ts/process/triggers.ts:1582)
export function readTyped(run: TriggerRunState, raw: string, type: 'value' | 'var'): string {
    return type === 'value' ? parseText(run, raw) : run.vars.getVar(parseText(run, raw))
}
