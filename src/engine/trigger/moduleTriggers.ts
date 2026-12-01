import type { RisuModule } from '../../domain/module'
import type { triggerscript } from '../../domain/script'

// 원본: reference/src/ts/process/modules.ts:464-479 (getModuleTriggers. 모듈 목록은 인자로 받는다)
// 비어 있는 항목은 건너뛰고, 각 트리거 객체에 제자리에서 lowLevelAccess 를 모듈 값으로 넣는다.
export function collectModuleTriggers(modules: (RisuModule | null | undefined)[]): triggerscript[] {
    let triggers: triggerscript[] = []
    for (const module of modules) {
        if (!module) {
            continue
        }
        if (module.trigger) {
            triggers = triggers.concat(module.trigger.map((t) => {
                t.lowLevelAccess = module.lowLevelAccess
                return t
            }))
        }
    }
    return triggers
}
