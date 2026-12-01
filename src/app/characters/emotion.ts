// 캐릭터의 감정 그림 더하기와 지우기.
import type { Database } from '../../domain/database'
import type { CardAssetStore } from '../../formats/card/common/interfaces'
import type { Store } from '../../ports/store'
import type { PickedFile } from '../shared/fileTransfer'

export interface AddCharEmotionDeps {
    db: Pick<Database, 'characters'>
    assets: Pick<CardAssetStore, 'saveAsset'>
    // 원본: reference/src/ts/characters.ts:160 (addingEmotion)
    stores: { addingEmotion: Store<boolean> }
}

// 원본: reference/src/ts/characters.ts:162-181
// 원본의 파일 여러 개 고르기 창(selectMultipleFile)은 화면이 하고, 고른 파일을 selected 로 받는다. 고르지 않았으면 null.
// 원본은 저장 도중 오류가 나도 addingEmotion 을 되돌리지 않는다. 그대로 둔다.
export async function addCharEmotion(deps: AddCharEmotionDeps, charId: number, selected: PickedFile[] | null): Promise<void> {
    deps.stores.addingEmotion.set(true)
    if (!selected) {
        deps.stores.addingEmotion.set(false)
        return
    }
    const db = deps.db
    for (const f of selected) {
        const img = f.data
        const imgp = await deps.assets.saveAsset(img)
        const name = f.name.replace('.png', '').replace('.webp', '')
        const dbChar = db.characters[charId]
        if (dbChar.type !== 'group') {
            dbChar.emotionImages.push([name, imgp])
            db.characters[charId] = dbChar
        }
    }
    deps.stores.addingEmotion.set(false)
}

// 원본: reference/src/ts/characters.ts:183-189
export function rmCharEmotion(db: Pick<Database, 'characters'>, charId: number, emotionId: number): void {
    const dbChar = db.characters[charId]
    if (dbChar.type !== 'group') {
        dbChar.emotionImages.splice(emotionId, 1)
        db.characters[charId] = dbChar
    }
}
