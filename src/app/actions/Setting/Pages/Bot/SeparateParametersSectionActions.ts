// 따로 쓰는 매개변수 칸(원본 reference/src/lib/Setting/Pages/SeparateParametersSection.svelte)의 이벤트 핸들러에 해당하는 동작.
//
// 원본 핸들러 → 동작
//   CheckInput 의 bind:check (DBState.db.seperateParametersEnabled. 16행)   → setField
// 매개변수 칸마다의 Accordion 이 펼쳐지는 것은 Accordion 위젯의 동작이다. 펼칠 때 안의 ClaudeThinkingSeparateParams 가 만들어지므로(원본 $effect 의 첫 실행)
// 그 효과는 칸의 onOpen 으로 ClaudeThinkingSeparateParams.svelte#mount 를 부르는 것으로 옮겼다(view 가 칸에 onOpen 을 단다).
import type { Database } from '../../../../../domain/database'
import type { Logger } from '../../../../../ports/logger'
import type { ActionRegistry } from '../../../../session/actions'
import { registerFieldAction } from './fieldAction'

// 원본: reference/src/lib/Setting/Pages/SeparateParametersSection.svelte
export const SEPARATE_PARAMETERS_SECTION = 'lib/Setting/Pages/SeparateParametersSection.svelte'

// 원본: reference/src/lib/Setting/Pages/SeparateParametersSection.svelte
export const SEPARATE_PARAMETERS_SECTION_ACTION = {
    setField: `${SEPARATE_PARAMETERS_SECTION}#setField`,
} as const

// 원본: reference/src/lib/Setting/Pages/SeparateParametersSection.svelte:16
export function registerSeparateParametersSectionActions(registry: ActionRegistry, deps: { logger: Logger, getDatabase: () => Database }): void {
    registerFieldAction(registry, {
        name: SEPARATE_PARAMETERS_SECTION_ACTION.setField,
        rules: [{ path: 'seperateParametersEnabled', kind: 'boolean' }],
        getDatabase: deps.getDatabase,
        logger: deps.logger,
    })
}
