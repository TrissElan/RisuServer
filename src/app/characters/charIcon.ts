// 캐릭터의 대표 그림 바꾸기: 새 그림 고르기, 지금 그림을 보관 에셋으로 넣기, 보관 에셋에서 꺼내 대표 그림으로 쓰기.
import type { character } from '../../domain/character'
import type { Database } from '../../domain/database'
import type { CardAssetStore } from '../../formats/card/common/interfaces'
import type { Logger } from '../../ports/logger'
import { getImageType } from '../../shared/imageType'
import { AppendableBuffer } from '../../shared/png/appendableBuffer'
import { PngChunk } from '../../shared/png/chunk'
import type { PickedFile } from '../shared/fileTransfer'

export interface SelectCharImgDeps {
    db: Pick<Database, 'characters'>
    assets: Pick<CardAssetStore, 'saveAsset'>
    logger: Pick<Logger, 'error'>
}

// 원본: reference/src/ts/characters.ts:88-132
// 원본의 파일 고르기 창(selectSingleFile)은 화면이 하고, 고른 파일을 selected 로 받는다. 고르지 않았으면 null.
// 원본의 console.log(chunk.key, chunk.value), console.log(extentions) 는 확인용 출력이라 옮기지 않았다.
export async function selectCharImg(deps: SelectCharImgDeps, charIndex: number, selected: PickedFile | null): Promise<void> {
    if (!selected) {
        return
    }
    const img = selected.data
    const db = deps.db

    const type = getImageType(img)

    try {
        const target = db.characters[charIndex]
        if (type === 'PNG' && target.type === 'character') {
            const gen = PngChunk.readGenerator(img)
            const allowedChunk = [
                'parameters', 'Comment', 'Title', 'Description', 'Author', 'Software', 'Source', 'Disclaimer', 'Warning', 'Copyright',
            ]
            for await (const chunk of gen) {
                if (chunk instanceof AppendableBuffer) {
                    continue
                }
                if (!chunk) {
                    continue
                }
                if (chunk.value.length > 20_000) {
                    continue
                }
                if (allowedChunk.includes(chunk.key)) {
                    target.extentions ??= {}
                    target.extentions.pngExif ??= {}
                    ;(target.extentions.pngExif as Record<string, string>)[chunk.key] = chunk.value
                }
            }
        }
    } catch (error) {
        deps.logger.error(error)
    }

    const imgp = await deps.assets.saveAsset(img)
    dumpCharImage(db, charIndex)
    db.characters[charIndex].image = imgp
}

// 원본: reference/src/ts/characters.ts:134-148
export function dumpCharImage(db: Pick<Database, 'characters'>, charIndex: number): void {
    const char = db.characters[charIndex] as character
    if (!char.image || char.image === '') {
        return
    }
    char.ccAssets ??= []
    char.ccAssets.push({
        type: 'icon',
        name: 'iconx',
        uri: char.image,
        ext: 'png'
    })
    char.image = ''
    db.characters[charIndex] = char
}

// 원본: reference/src/ts/characters.ts:150-157
export function changeCharImage(db: Pick<Database, 'characters'>, charIndex: number, changeIndex: number): void {
    const char = db.characters[charIndex] as character
    const image = char.ccAssets![changeIndex].uri
    char.ccAssets!.splice(changeIndex, 1)
    dumpCharImage(db, charIndex)
    char.image = image
    db.characters[charIndex] = char
}
