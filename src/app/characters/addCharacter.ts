// 캐릭터 더하기 창에서 고른 것(처음부터 만들기, 그룹 만들기, 파일 가져오기, 허브에서 가져오기)을 처리한다.
import { createNewCharacter, createNewGroup } from '../../domain/characterFormat'
import type { Database } from '../../domain/database'
import type { Clock } from '../../ports/clock'
import type { IdGenerator } from '../../ports/id'
import type { Logger } from '../../ports/logger'
import type { Store } from '../../ports/store'
import type { UserDialog } from '../../ports/userDialog'
import type { LanguageTable } from '../../shared/lang'
import type { ChangeCharDeps } from './changeChar'
import { changeChar } from './changeChar'
import type { ImportCharacterDeps } from './importCharacter'
import { importCharacter } from './importCharacter'
import type { PickedFile } from '../shared/fileTransfer'

export interface AddCharacterDeps {
    db: Database
    dialog: Pick<UserDialog, 'alertAddCharacter' | 'alertError' | 'alertNormal'>
    lang: LanguageTable
    // 원본: reference/src/ts/stores.svelte.ts 의 selectedCharID, MobileGUIStack, OpenRealmStore, reference/src/ts/process/index.svelte.ts 의 doingChat
    stores: {
        selectedCharID: Store<number>
        MobileGUIStack: Store<number>
        OpenRealmStore: Store<boolean>
        doingChat: Store<boolean>
    }
    ids: IdGenerator
    clock: Clock
    logger: Pick<Logger, 'error'>
    // 카드 읽기에 필요한 것(importCharacterProcess 와 같다)
    card: ImportCharacterDeps['card']
    coldStorage: ChangeCharDeps['coldStorage']
    // 파일 가져오기를 고르면 그때 파일을 고르게 한다(원본: selectFileByDom(["*"], 'multiple')).
    // 사용자 브라우저에서 파일을 고르는 일이라 화면 계층이 구현한다. 고르지 않았으면 null.
    pickFiles(): Promise<PickedFile[] | null>
}

// 원본: reference/src/ts/characters.ts:842-874
export async function addCharacter(deps: AddCharacterDeps, arg: {
    reseter?: () => any,
} = {}): Promise<void> {
    const { db, stores } = deps
    stores.MobileGUIStack.set(100)
    const reseter = arg.reseter ?? (() => { })
    const r = await deps.dialog.alertAddCharacter()
    if (r === 'importFromRealm') {
        stores.selectedCharID.set(-1)
        stores.OpenRealmStore.set(true)
        stores.MobileGUIStack.set(0)
        return
    }
    reseter();
    switch (r) {
        case 'createfromScratch':
            createNewCharacter(db, () => deps.ids.uuid())
            break
        case 'createGroup':
            createNewGroup(db, () => deps.ids.uuid())
            break
        case 'importCharacter':
            await importCharacter({
                db,
                dialog: deps.dialog,
                lang: deps.lang,
                card: deps.card,
            }, await deps.pickFiles())
            break
        default:
            stores.MobileGUIStack.set(1)
            return
    }
    if (db.characters[db.characters.length - 1]) {
        // 원본은 기다리지 않고 부른다. 보관 캐릭터가 아니면 이 호출 안에서 고르기가 끝난다.
        // 서버는 처리하지 못한 거부(unhandled rejection)로 죽을 수 있어 오류는 로그로 남긴다(원본은 콘솔에 남았다).
        changeChar({
            db,
            dialog: deps.dialog,
            lang: deps.lang,
            stores: { selectedCharID: stores.selectedCharID, doingChat: stores.doingChat },
            coldStorage: deps.coldStorage,
            clock: deps.clock,
            ids: deps.ids,
        }, db.characters.length - 1).catch((error) => deps.logger.error(error))
    }
    stores.MobileGUIStack.set(1)
}
