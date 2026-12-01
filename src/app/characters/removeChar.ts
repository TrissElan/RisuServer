// 캐릭터 지우기. 'normal' 은 휴지통(trashTime)으로 보내고, 'permanent' 와 'permanentForce' 는 목록에서 뺀다.
import { checkCharOrder } from '../../domain/characterFormat'
import { findCharacterIndexbyId } from '../../domain/characterLookup'
import type { Database } from '../../domain/database'
import type { Clock } from '../../ports/clock'
import type { Store } from '../../ports/store'
import type { UserDialog } from '../../ports/userDialog'
import type { LanguageTable } from '../../shared/lang'

export interface RemoveCharDeps {
    db: Pick<Database, 'characters' | 'characterOrder'>
    dialog: Pick<UserDialog, 'alertConfirm'>
    lang: LanguageTable
    clock: Clock
    stores: { selectedCharID: Store<number> }
    // 원본: reference/src/ts/characters.ts:838 (requiresFullEncoderReload.state = true, 선언은 globalApi.svelte.ts:291)
    // AGENTS.md '연결할 때 지킬 것'에 따라 저장기의 함수를 받는다
    requestFullEncoderReload(): void
}

// 원본: reference/src/ts/characters.ts:809-840
export async function removeChar(
    deps: RemoveCharDeps,
    identifier: string | number,
    name: string,
    type: 'normal' | 'permanent' | 'permanentForce' = 'normal'
): Promise<void> {
    const db = deps.db
    if (type !== 'permanentForce') {
        const conf = await deps.dialog.alertConfirm(deps.lang.removeConfirm + name)
        if (!conf) {
            return
        }
        const conf2 = await deps.dialog.alertConfirm(deps.lang.removeConfirm2 + name)
        if (!conf2) {
            return
        }
    }
    const chars = db.characters
    // Resolve identifier to actual index at the time of deletion to avoid
    // race conditions when concurrent deletions shift the array.
    const index = typeof identifier === 'string'
        ? findCharacterIndexbyId(db, identifier)
        : identifier
    if (index === -1 || index >= chars.length) {
        return
    }
    if (type === 'normal') {
        chars[index].trashTime = deps.clock.now()
    }
    else {
        chars.splice(index, 1)
    }
    checkCharOrder(db)
    db.characters = chars
    deps.requestFullEncoderReload()
    deps.stores.selectedCharID.set(-1)
}
