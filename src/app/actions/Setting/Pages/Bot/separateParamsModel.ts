// 따로 쓰는 매개변수(원본 reference/src/lib/Setting/Pages/SeparateParametersSection.svelte, ClaudeThinkingSeparateParams.svelte)가 함께 쓰는 것.
//
// 원본 ClaudeThinkingSeparateParams 의 값(value)은 부모가 bind 로 묶어 준 DB 의 한 객체이다: SeparateParametersSection 에서는 DBState.db.seperateParameters[param],
// AllSeperateParameters 에서는 그 부모(SeparateParametersSection 이나 EasyPanel)가 준 DBState.db.seperateParameters.memory, .overrides[모델] 등이다.
// 서버판은 값(value)을 받아 그리고, 고치는 동작은 그 객체의 위치(SeparateParamsTarget)로 DB 를 찾아 고친다.
//   key       seperateParameters 안의 이름(memory, emotion, translate, otherAx, overrides 이거나 override 가 참이면 모델 id)
//   override  참이면 seperateParameters.overrides[key]
import type { Database } from '../../../../../domain/database'
import { LLMFlags } from '../../../../../domain/llm'
import type { LLMModel } from '../../../../../engine/llm/catalog/types'
import type { LocalStateAccess } from '../../../../session/localState'
import { accordionLocalState } from '../../../UI/AccordionActions'
import { instanceKey } from '../../../UI/model/modelArgs'

export interface SeparateParamsTarget {
    key: string
    override?: boolean
}

// 원본 ClaudeThinkingSeparateParams.svelte:12, AllSeperateParameters.svelte:11 (auxModelKeys)
export const AUX_MODEL_KEYS = ['memory', 'emotion', 'translate', 'otherAx'] as const
export type AuxModelKey = typeof AUX_MODEL_KEYS[number]

// 원본 ClaudeThinkingSeparateParams.svelte:19-26 (effectiveModel)
export function effectiveSeparateModel(db: Database, paramKey: string | undefined): string {
    if (!paramKey) return db.subModel
    if ((AUX_MODEL_KEYS as readonly string[]).includes(paramKey)) {
        if (db.seperateModelsForAxModels) {
            return db.seperateModels[paramKey as AuxModelKey] || db.subModel
        }
        return db.subModel
    }
    return paramKey
}

// 이 위치의 값 객체. 없으면 null.
// 원본: reference/src/lib/Setting/Pages/ClaudeThinkingSeparateParams.svelte:9-12 (bind:value={value})
export function separateParamsValue(db: Database, target: SeparateParamsTarget): Record<string, unknown> | null {
    const root = db.seperateParameters as unknown as Record<string, Record<string, unknown> | undefined> | undefined
    // seperateParameters.overrides 는 모델별 값을 담는 상자이지 한 위치의 값 객체가 아니다(override 가 거짓일 때 이 키는 값 자리가 아니다)
    if (!target.override && target.key === 'overrides') {
        return null
    }
    const value = target.override ? (root?.overrides as unknown as Record<string, Record<string, unknown> | undefined> | undefined)?.[target.key] : root?.[target.key]
    return value && typeof value === 'object' ? value : null
}

// 값 객체의 DB 경로(fieldAction 의 경로)
// 원본: reference/src/lib/Setting/Pages/ClaudeThinkingSeparateParams.svelte:9-12 (bind:value={value})
export function separateParamsPath(target: SeparateParamsTarget): string[] {
    return target.override ? ['seperateParameters', 'overrides', target.key] : ['seperateParameters', target.key]
}

// 원본 ClaudeThinkingSeparateParams.svelte:28-35 ($effect): 이 모델이 xhigh 를 못 받는데 xhigh 로 돼 있으면 high 로 되돌린다.
// 원본은 이 컴포넌트가 만들어질 때(칸이 열릴 때)와 값·모델이 바뀔 때 돈다. 고쳤으면 true.
export function normalizeAdaptiveEffort(db: Database, target: SeparateParamsTarget, getModelInfo: (id?: string | null) => LLMModel): boolean {
    const value = separateParamsValue(db, target)
    if (!value) {
        return false
    }
    const info = getModelInfo(effectiveSeparateModel(db, target.key))
    const hasXHighEffort = info.flags.includes(LLMFlags.claudeXHighEffort)
    if (value.adaptive_thinking_effort === 'xhigh' && !hasXHighEffort) {
        value.adaptive_thinking_effort = 'high'
        return true
    }
    return false
}

// 원본 ClaudeThinkingSeparateParams.svelte 의 <select bind:value> 가 값이 undefined 일 때 하는 일(svelte 의 bind:value 규칙): 만들어질 때 고른 option(첫 option)을 값으로 되써 넣는다.
//   thinking_type select(처음 option 'off'), 그리고 그 select 가 새로 만들어질 때: adaptive_thinking_effort(adaptive 일 때, 처음 option 'low'), deepseek_reasoning_effort(deepseek_thinking_type 이 enabled 일 때, 처음 option 'high').
// 바뀌었으면 true.
// 원본: reference/src/lib/Setting/Pages/ClaudeThinkingSeparateParams.svelte:44-68 (<select bind:value>)
export function applyBindSelectDefaults(value: Record<string, unknown>): boolean {
    let changed = false
    if (value.thinking_type === undefined) {
        value.thinking_type = 'off'
        changed = true
    }
    if (value.thinking_type === 'adaptive' && value.adaptive_thinking_effort === undefined) {
        value.adaptive_thinking_effort = 'low'
        changed = true
    }
    if (value.deepseek_thinking_type === 'enabled' && value.deepseek_reasoning_effort === undefined) {
        value.deepseek_reasoning_effort = 'high'
        changed = true
    }
    return changed
}

// SeparateParametersSection 의 칸(Accordion) instance
// 원본: reference/src/lib/Setting/Pages/SeparateParametersSection.svelte:15-23 (Accordion)
export const SEPARATE_SECTION_INSTANCE = 'SeparateParametersSection'
// 원본: reference/src/lib/Setting/Pages/SeparateParametersSection.svelte:19-21 (Accordion)
export function separateParamAccordionInstance(param: string): string {
    return `${SEPARATE_SECTION_INSTANCE}/${param}`
}

// 열려 있는 칸 안의 ClaudeThinkingSeparateParams 만 효과를 돈다(원본은 열린 칸 안에서만 만들어진다). 바뀌었으면 true.
// 원본: reference/src/lib/Setting/Pages/ClaudeThinkingSeparateParams.svelte:28-35 ($effect. 열린 칸 안의 것만)
export function normalizeOpenSeparateParams(local: LocalStateAccess, db: Database, getModelInfo: (id?: string | null) => LLMModel): boolean {
    if (!db.seperateParametersEnabled || !db.seperateParameters) {
        return false
    }
    let changed = false
    for (const key of Object.keys(db.seperateParameters)) {
        if (accordionLocalState(local, instanceKey(separateParamAccordionInstance(key))).open.get()) {
            changed = normalizeAdaptiveEffort(db, { key }, getModelInfo) || changed
        }
    }
    return changed
}
