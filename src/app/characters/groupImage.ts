// 그룹 대표 그림: 그룹에 든 캐릭터들의 그림을 격자로 이어 붙여 만든다.
import { findCharacterbyId } from '../../domain/characterLookup'
import type { Database } from '../../domain/database'
import type { CardAssetStore, CardFallbackImageSource } from '../../formats/card/common/interfaces'
import type { IdGenerator } from '../../ports/id'
import type { ImageProcessor } from '../../ports/image'
import type { Store } from '../../ports/store'
import type { UserDialog } from '../../ports/userDialog'

export interface MakeGroupImageDeps {
    db: Database
    dialog: Pick<UserDialog, 'setAlert' | 'alertError'>
    stores: { selectedCharID: Store<number> }
    ids: IdGenerator
    assets: Pick<CardAssetStore, 'readImage' | 'saveAsset'>
    // hideAllImages 가 켜져 있을 때 모든 칸에 쓰는 그림(원본의 /none.webp)
    noneImage: CardFallbackImageSource
    image: Pick<ImageProcessor, 'gridPng'>
}

// 원본: reference/src/ts/characters.ts:722-798
// 원본은 그림 주소를 만들어(getCharImage 'plain') 브라우저 Image 로 불러 canvas 256x256 에 격자로 그린다.
// 서버에는 그림 주소가 필요 없어 저장된 그림의 바이트를 읽어 ImageProcessor.gridPng 에 넘긴다.
// 그릴 수 없는 그림(그림이 없는 캐릭터, 읽을 수 없는 파일)은 원본에서는 불러오기가 끝나지 않았다.
// AGENTS.md "고치는 원본 결함"에 따라 오류로 끝내고 알린다.
// 그룹이 아니면 원본처럼 '불러오는 중' 알림을 그대로 둔 채 끝난다.
export async function makeGroupImage(deps: MakeGroupImageDeps): Promise<void> {
    try {
        deps.dialog.setAlert({
            type: 'wait',
            msg: `Loading..`
        })
        const db = deps.db
        const charID = deps.stores.selectedCharID.get()
        const group = db.characters[charID]
        if (group.type !== 'group') {
            return
        }

        const images = await Promise.all(group.characters.map(async (v) => {
            if (db.hideAllImages) {
                return await deps.noneImage.getNoneImage()
            }
            const loc = findCharacterbyId(db, v, () => deps.ids.uuid()).image
            if (!loc || loc === '') {
                throw new Error('Failed to load character image: no image')
            }
            const data = await deps.assets.readImage(loc)
            if (!data) {
                throw new Error(`Failed to load character image: ${loc}`)
            }
            return data
        }))

        db.characters[charID].image = await deps.assets.saveAsset(await deps.image.gridPng(images, 256))
        deps.dialog.setAlert({
            type: 'none',
            msg: ''
        })
    } catch (error) {
        deps.dialog.alertError(error as Error)
    }
}
