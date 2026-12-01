// 그룹에 캐릭터 더하기와 빼기. 지금 선택된 그룹이 대상이다.
import { findCharacterbyId } from '../../domain/characterLookup'
import type { Database } from '../../domain/database'
import type { IdGenerator } from '../../ports/id'
import type { Store } from '../../ports/store'
import type { UserDialog } from '../../ports/userDialog'
import type { LanguageTable } from '../../shared/lang'

export interface GroupMembersDeps {
    db: Database
    dialog: Pick<UserDialog, 'alertSelectChar' | 'alertError' | 'alertConfirm'>
    lang: LanguageTable
    stores: { selectedCharID: Store<number> }
    ids: IdGenerator
}

// 원본: reference/src/ts/process/group.ts:9-33
export async function addGroupChar(deps: GroupMembersDeps): Promise<void> {
    const selectedId = deps.stores.selectedCharID.get()
    const group = deps.db.characters[selectedId]
    if (group.type === 'group') {
        const res = await deps.dialog.alertSelectChar()
        if (res) {
            if (group.characters.includes(res)) {
                deps.dialog.alertError(deps.lang.errors.alreadyCharInGroup)
            }
            else {
                if (await deps.dialog.alertConfirm(deps.lang.askLoadFirstMsg)) {
                    group.chats[group.chatPage].message.push({
                        role: 'char',
                        data: findCharacterbyId(deps.db, res, () => deps.ids.uuid()).firstMessage,
                        saying: res,
                    })
                }

                group.characters.push(res)
                group.characterTalks.push(1 / 6 * 4)
                group.characterActive.push(true)
            }
        }
    }
}

// 원본: reference/src/ts/process/group.ts:36-44
export function rmCharFromGroup(deps: Pick<GroupMembersDeps, 'db' | 'stores'>, index: number): void {
    const selectedId = deps.stores.selectedCharID.get()
    const group = deps.db.characters[selectedId]
    if (group.type === 'group') {
        group.characters.splice(index, 1)
        group.characterTalks.splice(index, 1)
        group.characterActive.splice(index, 1)
    }
}
