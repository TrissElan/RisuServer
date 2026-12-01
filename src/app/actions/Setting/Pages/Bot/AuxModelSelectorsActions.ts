// 보조 모델 고르기(원본 reference/src/lib/Setting/Pages/Model/AuxModelSelectors.svelte)의 이벤트 핸들러에 해당하는 동작.
//
// 원본 핸들러 → 동작
//   CheckInput 의 bind:check (seperateModelsForAxModels, doNotChangeSeperateModels. 12, 14행)                  → setField
//   ModelList 의 bind:value (seperateModels 의 memory, translate, emotion, otherAx. 18, 21, 24, 27행)            → setField
// 보조 모델이 바뀌면 열려 있는 따로 쓰는 매개변수 칸의 xhigh 효과(원본 ClaudeThinkingSeparateParams 의 $effect)가 다시 돈다.
import type { Database } from '../../../../../domain/database'
import type { LLMModel } from '../../../../../engine/llm/catalog/types'
import type { Logger } from '../../../../../ports/logger'
import type { ActionRegistry } from '../../../../session/actions'
import { registerFieldAction } from './fieldAction'
import type { FieldRule } from './fieldAction'
import { normalizeOpenSeparateParams } from './separateParamsModel'

// 원본: reference/src/lib/Setting/Pages/Model/AuxModelSelectors.svelte
export const AUX_MODEL_SELECTORS = 'lib/Setting/Pages/Model/AuxModelSelectors.svelte'

// 원본: reference/src/lib/Setting/Pages/Model/AuxModelSelectors.svelte
export const AUX_MODEL_SELECTORS_ACTION = {
    setField: `${AUX_MODEL_SELECTORS}#setField`,
} as const

const rules: FieldRule[] = [
    { path: 'seperateModelsForAxModels', kind: 'boolean' },
    { path: 'doNotChangeSeperateModels', kind: 'boolean' },
    { path: 'seperateModels.memory', kind: 'text' },
    { path: 'seperateModels.translate', kind: 'text' },
    { path: 'seperateModels.emotion', kind: 'text' },
    { path: 'seperateModels.otherAx', kind: 'text' },
]

// 원본: reference/src/lib/Setting/Pages/Model/AuxModelSelectors.svelte:12-27 (bind 가 묶던 DB 칸)
export function registerAuxModelSelectorsActions(registry: ActionRegistry, deps: { logger: Logger, getDatabase: () => Database, getModelInfo: (id?: string | null) => LLMModel }): void {
    registerFieldAction(registry, {
        name: AUX_MODEL_SELECTORS_ACTION.setField,
        rules,
        getDatabase: deps.getDatabase,
        logger: deps.logger,
        after: ({ session, db }) => (normalizeOpenSeparateParams(session.local, db, deps.getModelInfo) ? ['seperateParameters'] : []),
    })
}
