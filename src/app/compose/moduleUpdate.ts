// 켜진 모듈이 바뀐 뒤 화면 상태에 반영하는 일. 모듈 목록은 세션마다 다르다(선택된 캐릭터가 다르다).
import { computeModuleDisplayState, moduleListKey } from '../../domain/moduleCollect'
import type { Session } from '../session/session'
import type { Selection } from './selection'

// 원본: reference/src/ts/process/modules.ts:555-588 (moduleUpdate). 직전에 본 모듈 id 목록(lastModuleIds)은 세션마다 둔다.
export function createModuleUpdater(session: Session, selection: Selection): () => void {
    let lastModuleIds = ''
    return () => {
        const modules = selection.modules()
        const ids = moduleListKey(modules)
        const state = computeModuleDisplayState(modules, (selection.character() as { hideChatIcon?: boolean } | undefined)?.hideChatIcon)
        if (state.backgroundEmbedding) {
            session.stores.moduleBackgroundEmbedding.set(state.backgroundEmbedding)
        }
        session.stores.HideIconStore.set(state.hideIcon)

        if (lastModuleIds !== ids) {
            session.stores.ReloadGUIPointer.set(session.stores.ReloadGUIPointer.get() + 1)
            lastModuleIds = ids
        }
    }
}
