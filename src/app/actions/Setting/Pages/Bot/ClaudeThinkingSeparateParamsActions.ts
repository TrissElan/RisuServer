// 따로 쓰는 Claude 생각 매개변수(원본 reference/src/lib/Setting/Pages/ClaudeThinkingSeparateParams.svelte)의 이벤트 핸들러에 해당하는 동작.
//
// 원본 핸들러 → 동작
//   Thinking Mode select 의 bind:value (value.thinking_type. 44행)                        → setField
//   thinking 토큰 SliderInput 의 bind:value (value.thinking_tokens. 49행)                   → setField
//   Adaptive Thinking Effort select 의 bind:value (value.adaptive_thinking_effort. 54행)    → setField
//   DeepSeek Thinking Mode select 의 bind:value (value.deepseek_thinking_type. 62행)        → setField
//   DeepSeek Reasoning Effort select 의 bind:value (value.deepseek_reasoning_effort. 68행)  → setField
//   $effect (28-35행: xhigh 를 못 받는 모델이면 xhigh 를 high 로)                              → mount, 그리고 setField 가 값을 쓴 뒤 (separateParamsModel.ts 의 normalizeAdaptiveEffort)
//   select 의 bind:value 가 undefined 일 때 svelte 가 첫 option 을 값으로 되써 넣는 일                  → mount, 그리고 setField 가 값을 쓴 뒤 (separateParamsModel.ts 의 applyBindSelectDefaults)
// 값(value)은 부모가 bind 로 묶어 준 DB 의 객체이다. 서버판은 그 객체의 위치(key, override: separateParamsModel.ts 의 SeparateParamsTarget)를 경로로 받는다.
// mount 는 원본 컴포넌트가 만들어질 때(첫 $effect 실행)에 해당한다. 이 컴포넌트를 그리는 부모(칸이 열릴 때)가 부른다.
import type { Database } from '../../../../../domain/database'
import type { LLMModel } from '../../../../../engine/llm/catalog/types'
import type { Logger } from '../../../../../ports/logger'
import { ActionInputError } from '../../../../session/actions'
import type { ActionRegistry } from '../../../../session/actions'
import { isRecord, parseNone } from '../../../core/args'
import { registerFieldAction } from './fieldAction'
import type { FieldRule } from './fieldAction'
import { applyBindSelectDefaults, normalizeAdaptiveEffort, separateParamsValue } from './separateParamsModel'
import type { SeparateParamsTarget } from './separateParamsModel'

// 원본: reference/src/lib/Setting/Pages/ClaudeThinkingSeparateParams.svelte
export const CLAUDE_THINKING_SEPARATE_PARAMS = 'lib/Setting/Pages/ClaudeThinkingSeparateParams.svelte'

// 원본: reference/src/lib/Setting/Pages/ClaudeThinkingSeparateParams.svelte
export const CLAUDE_THINKING_ACTION = {
    setField: `${CLAUDE_THINKING_SEPARATE_PARAMS}#setField`,
    mount: `${CLAUDE_THINKING_SEPARATE_PARAMS}#mount`,
} as const

// 경로 두 모양: seperateParameters.<이름>.<칸>, seperateParameters.overrides.<모델>.<칸>
function rules(prefix: string): FieldRule[] {
    return [
        { path: `${prefix}.thinking_type`, kind: 'enum', options: ['off', 'budget', 'adaptive'] },
        { path: `${prefix}.thinking_tokens`, kind: 'number' },
        { path: `${prefix}.adaptive_thinking_effort`, kind: 'enum', options: ['low', 'medium', 'high', 'xhigh', 'max'] },
        { path: `${prefix}.deepseek_thinking_type`, kind: 'enum', options: ['off', 'enabled'] },
        { path: `${prefix}.deepseek_reasoning_effort`, kind: 'enum', options: ['high', 'max'] },
    ]
}

// 원본: reference/src/lib/Setting/Pages/ClaudeThinkingSeparateParams.svelte:44-68 (select, 슬라이더의 bind:value)
export const claudeThinkingRules: FieldRule[] = [...rules('seperateParameters.*'), ...rules('seperateParameters.overrides.*')]

export interface ClaudeThinkingActionDeps {
    logger: Logger
    getDatabase: () => Database
    getModelInfo: (id?: string | null) => LLMModel
}

// 경로에서 값 객체의 위치를 거꾸로 얻는다(칸 이름을 뺀 앞부분).
function targetOfPath(path: readonly (string | number)[]): SeparateParamsTarget {
    return path.length === 4 ? { key: String(path[2]), override: true } : { key: String(path[1]) }
}

// 원본: reference/src/lib/Setting/Pages/ClaudeThinkingSeparateParams.svelte:28-35, 44-68
export function registerClaudeThinkingSeparateParamsActions(registry: ActionRegistry, deps: ClaudeThinkingActionDeps): void {
    registerFieldAction(registry, {
        name: CLAUDE_THINKING_ACTION.setField,
        rules: claudeThinkingRules,
        getDatabase: deps.getDatabase,
        logger: deps.logger,
        after: ({ db, args }) => {
            const target = targetOfPath(args.path)
            const value = separateParamsValue(db, target)
            const defaulted = value ? applyBindSelectDefaults(value) : false
            return normalizeAdaptiveEffort(db, target, deps.getModelInfo) || defaulted ? ['seperateParameters'] : []
        },
    })

    registry.register<SeparateParamsTarget, null>({
        name: CLAUDE_THINKING_ACTION.mount,
        parseArgs(raw) {
            if (!isRecord(raw) || typeof raw.key !== 'string' || raw.key === '' || ['__proto__', 'constructor', 'prototype'].includes(raw.key)) {
                throw new ActionInputError('위치가 틀렸다')
            }
            return { key: raw.key, override: raw.override === true }
        },
        parseInput: parseNone,
        run({ args, notifyDatabaseChanged }) {
            const db = deps.getDatabase()
            const value = separateParamsValue(db, args)
            const defaulted = value ? applyBindSelectDefaults(value) : false
            if (normalizeAdaptiveEffort(db, args, deps.getModelInfo) || defaulted) {
                notifyDatabaseChanged('seperateParameters')
            }
        },
    })
}
