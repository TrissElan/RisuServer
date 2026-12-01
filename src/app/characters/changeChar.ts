// 캐릭터 고르기. 보관(cold storage)에 넣어 둔 캐릭터는 꺼내 되돌린 뒤 고른다.
import { characterFormatUpdate } from '../../domain/characterFormat'
import type { Database } from '../../domain/database'
import type { ColdStorageStore } from '../../engine/coldstorage/types'
import type { Clock } from '../../ports/clock'
import type { IdGenerator } from '../../ports/id'
import type { Store } from '../../ports/store'
import type { UserDialog } from '../../ports/userDialog'
import type { LanguageTable } from '../../shared/lang'

export interface ChangeCharDeps {
    db: Pick<Database, 'characters'>
    dialog: Pick<UserDialog, 'alertError'>
    lang: LanguageTable
    // 원본: reference/src/ts/stores.svelte.ts 의 selectedCharID, reference/src/ts/process/index.svelte.ts 의 doingChat
    stores: { selectedCharID: Store<number>, doingChat: Store<boolean> }
    // 원본: getColdStorageItem (reference/src/ts/process/coldstorage.svelte.ts:43)
    coldStorage: Pick<ColdStorageStore, 'get'>
    clock: Clock
    ids: IdGenerator
}

// 원본: reference/src/ts/characters.ts:876-898
// reseter 는 캐릭터를 바꾸기 전에 부를 화면 초기화 함수다(원본 arg.reseter).
export async function changeChar(deps: ChangeCharDeps, index: number, arg: {
    reseter?: () => any,
} = {}): Promise<void> {
    const reseter = arg.reseter ?? (() => { })
    if (deps.stores.doingChat.get()) {
        return
    }
    reseter();
    const db = deps.db
    if (db.characters?.[index]?.coldstorage) {
        const coldData = await deps.coldStorage.get(db.characters[index].coldstorage!)
        if (coldData?.character && coldData.character.chaId === db.characters[index].chaId) {
            db.characters[index] = coldData.character
        }
        else {
            deps.dialog.alertError(deps.lang.errors.coldStorageRestoreFailed)
            return
        }
    }
    characterFormatUpdate(db, index, {
        newId: () => deps.ids.uuid(),
        now: () => deps.clock.now(),
    }, {
        updateInteraction: true,
    });
    deps.stores.selectedCharID.set(index);
}
