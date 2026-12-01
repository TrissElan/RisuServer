// 파일 하나(이름과 바이트)를 캐릭터로 바꾼다. 형식은 파일 이름 끝으로 가른다.
// 원본이 캐릭터를 데이터베이스에 넣고 화면을 바꾸던 자리는 만들어진 캐릭터를 돌려주는 것으로 바꿨다.
import { BrowserBuffer } from '../../../shared/browserBuffer'
import type { CharacterCardV3 } from '@risuai/ccardlib'
import type { character } from '../../../domain/character'
import type { loreBook } from '../../../domain/lorebook'
import { decryptBuffer, hasher } from '../../../shared/crypto'
import { AppendableBuffer } from '../../../shared/png/appendableBuffer'
import { PngChunk } from '../../../shared/png/chunk'
import { CharXImporter } from '../../charx/charxImporter'
import { finalizeRisumModule, parseRisum, saveRisumAssets } from '../../module/moduleFile'
import type { CharacterCardV2Risu, OldTavernChar, RccCardMetaData } from '../common/types'
import { convertOffSpecCards } from './convertOffSpecCards'
import { importCharacterCardSpec } from './importCardSpec'
import type {
    CardFileImportDeps, CardFileInput, CardImportResult, CardImportWarning, CardSpecImportOutput,
} from './types'
import { CharxModuleUnreadableError } from './types'

// 원본: reference/src/App.svelte:86-101 (끌어다 놓기 경로의 이름 구별. importCharacterFile 은 이것을 부르지 않는다)
export function classifyCardFileName(name: string): 'preset' | 'module' | 'character' {
    const lower = name.toLowerCase()
    if (lower.endsWith('.risup')) {
        return 'preset'
    }
    if (lower.endsWith('.risum')) {
        return 'module'
    }
    return 'character'
}

function imported(
    output: CardSpecImportOutput,
    notice: 'importedCharacter' | null,
): CardImportResult {
    return { status: 'imported', character: output.character, notice, warnings: output.warnings }
}

function importedOffSpec(char: character, notice: 'importedCharacter' | null): CardImportResult {
    return { status: 'imported', character: char, notice, warnings: [] as CardImportWarning[] }
}

// 바이트 조각의 비동기 반복을 두 번 읽을 수 있게 모아 둔다(원본의 ReadableStream.tee() 자리).
async function collectChunks(data: AsyncIterable<Uint8Array>) {
    const chunks: Uint8Array[] = []
    for await (const c of data) {
        chunks.push(c)
    }
    return () => (async function* () {
        for (const c of chunks) {
            yield c
        }
    })()
}

// 원본: reference/src/ts/characterCards.ts:61-398 (importCharacterProcess)
// 뺀 것: Risu 계정 동기화에 딸린 경로(AccountStorage 의 해시 선검사, Lightning Realm 가져오기), 파일 선택(importCharacter).
// 원본은 형식 판별을 통과한 뒤의 읽기 오류(JSON 오류, 비밀번호 없는 암호 카드의 복호화 실패 등)를 던지고, 그것을 부른 쪽이 알렸다. 여기서도 던진다.
export async function importCharacterFile(f: CardFileInput, deps: CardFileImportDeps): Promise<CardImportResult> {
    const noticeOnSuccess = f.returnCharacter ? null : 'importedCharacter'

    if (f.name.endsWith('json')) {
        if (!(f.data instanceof Uint8Array)) {
            return { status: 'ignored' }
        }
        const da = JSON.parse(BrowserBuffer.from(f.data).toString('utf-8'))
        const spec = await importCharacterCardSpec(da, {}, deps)
        if (spec) {
            return imported(spec, 'importedCharacter')
        }
        if ((da.char_name || da.name) && (da.char_persona || da.description) && (da.char_greeting || da.first_mes)) {
            return importedOffSpec(convertOffSpecCards(da, undefined, deps.ids), 'importedCharacter')
        }
        else {
            return { status: 'error', error: 'noData' }
        }
    }
    deps.countImport?.()

    if (f.name.endsWith('charx') || f.name.endsWith('jpg') || f.name.endsWith('jpeg')) {
        deps.progress.set({
            type: 'wait',
            msg: 'Loading... (Reading)'
        })

        const importer = new CharXImporter({ assets: deps.assets, progress: deps.progress })
        importer.alertInfo = true
        await importer.parse(f.data)
        const cardData = importer.cardData
        if (!cardData) {
            return { status: 'error', error: 'noData' }
        }
        const card: CharacterCardV3 = JSON.parse(cardData)
        if (card.spec !== 'chara_card_v3') {
            return { status: 'error', error: 'noData' }
        }
        let lorebook: loreBook[] | null = null
        if (importer.moduleData) {
            // 원본: reference/src/ts/process/modules.ts:125-258 (readModule). 잘못된 파일이면 원본은 noData 알림 뒤 undefined 를 돌려받고 md.trigger 에서 TypeError 가 난다.
            const parsed = await parseRisum(importer.moduleData)
            if (!parsed) {
                throw new CharxModuleUnreadableError()
            }
            try {
                await saveRisumAssets(parsed, {
                    saveAsset: (data) => deps.assets.saveAsset(data),
                    sleep: (ms) => deps.sleeper.sleep(ms),
                    onProgress: (completed, total) => deps.progress.set({
                        type: 'wait',
                        msg: `Loading... (Adding Assets ${completed} / ${total})`
                    }),
                })
            } finally {
                deps.progress.set({ type: 'none', msg: '' })
            }
            const md = finalizeRisumModule(parsed.module, deps.ids)
            if (md.needsLowLevelAccessConfirm) {
                const confirmed = await deps.prompts.confirmLowLevelAccess()
                if (!confirmed) {
                    md.module.lowLevelAccess = false
                }
            }
            card.data.extensions ??= {}
            card.data.extensions.risuai ??= {}
            card.data.extensions.risuai.triggerscript = md.module.trigger ?? []
            card.data.extensions.risuai.customScripts = md.module.regex ?? []
            if (md.module.lorebook) {
                lorebook = md.module.lorebook
            }
        }
        await importer.done()
        const v = await importCharacterCardSpec(card, {
            assetDict: importer.assets,
            overrideLorebook: lorebook,
        }, deps)
        if (!v) {
            return { status: 'cancelled', reason: 'lowLevelAccess' }
        }
        return imported(v, noticeOnSuccess)
    }

    if (!f.name.endsWith('png')) {
        return { status: 'error', error: 'noData' }
    }

    deps.progress.set({
        type: 'wait',
        msg: 'Loading... (Reading)'
    })
    await deps.sleeper.sleep(10)

    let readedChara = ''
    let readedCCv3 = ''
    let img: Uint8Array | undefined
    let pngChunks = 0
    let readedPngChunks = 0

    let openData: () => Uint8Array | AsyncIterable<Uint8Array>
    if (f.data instanceof Uint8Array) {
        const whole = f.data
        openData = () => whole
    }
    else {
        openData = await collectChunks(f.data)
    }

    {
        const prereader = PngChunk.readGenerator(openData(), {})

        for await (const chunk of prereader) {
            if (chunk instanceof AppendableBuffer) {
                break
            }
            if (chunk.key.startsWith('chara-ext-asset_')) {
                pngChunks++
            }
        }
    }

    const readGenerator = PngChunk.readGenerator(openData(), {
        returnTrimed: true
    })
    const assets: { [key: string]: string } = {}
    for await (const chunk of readGenerator) {
        if (!chunk) {
            continue
        }
        if (chunk instanceof AppendableBuffer) {
            img = chunk.buffer
            break
        }
        if (chunk.key === 'chara') {
            //For memory reason, limit to 5MB
            if (readedChara.length < 5 * 1024 * 1024) {
                readedChara = chunk.value
            }
            continue
        }
        if (chunk.key === 'ccv3') {
            if (readedCCv3.length < 5 * 1024 * 1024) {
                readedCCv3 = chunk.value
            }
            continue
        }
        if (chunk.key.startsWith('chara-ext-asset_')) {
            const assetIndex = chunk.key.replace('chara-ext-asset_:', '').replace('chara-ext-asset_', '')
            const assetData = BrowserBuffer.from(chunk.value, 'base64')
            if (pngChunks === 0) {
                deps.progress.set({ type: 'wait', msg: 'Loading... (Loaded ' + readedPngChunks + ' Assets)' })
            }
            else {
                deps.progress.set({
                    type: 'progress',
                    msg: 'Loading... (Loading Assets)',
                    submsg: (readedPngChunks / pngChunks * 100).toFixed(2)
                })
            }

            readedPngChunks++

            const assetId = await deps.assets.saveAsset(assetData)
            assets[assetIndex] = assetId
        }
    }

    if (!readedChara && !readedCCv3) {
        return { status: 'error', error: 'noData' }
    }

    if (readedCCv3) {
        readedChara = readedCCv3
    }

    if (!img) {
        return { status: 'error', error: 'noData' }
    }

    if (readedChara.startsWith('rcc||')) {
        const parts = readedChara.split('||')
        const type = parts[1]
        if (type === 'rccv1') {
            if (parts.length !== 5) {
                return { status: 'error', error: 'noData' }
            }
            const encrypted = BrowserBuffer.from(parts[2], 'base64')
            const hashed = await hasher(encrypted)
            if (hashed !== parts[3]) {
                return { status: 'error', error: 'noData' }
            }
            const metaData: RccCardMetaData = JSON.parse(BrowserBuffer.from(parts[4], 'base64').toString('utf-8'))
            if (metaData.usePassword) {
                const password = await deps.prompts.inputCardPassword()
                if (!password) {
                    return { status: 'cancelled', reason: 'password' }
                }
                else {
                    try {
                        const decrypted = await decryptBuffer(encrypted, password)
                        const charaData: CharacterCardV2Risu = JSON.parse(BrowserBuffer.from(decrypted).toString('utf-8'))
                        const r = await importCharacterCardSpec(charaData, { img, mode: 'normal', assetDict: assets }, deps)
                        if (r) {
                            return imported(r, 'importedCharacter')
                        }
                        else {
                            throw new Error('Error while importing')
                        }
                    } catch (error) {
                        return { status: 'error', error: 'wrongPassword' }
                    }
                }
            }
            else {
                const decrypted = await decryptBuffer(encrypted, 'RISU_NONE')
                try {
                    const charaData: CharacterCardV2Risu = JSON.parse(BrowserBuffer.from(decrypted).toString('utf-8'))
                    const r = await importCharacterCardSpec(charaData, { img, mode: 'normal', assetDict: assets }, deps)
                    if (r) {
                        return imported(r, 'importedCharacter')
                    }
                } catch (error) {
                    return { status: 'error', error: 'noData' }
                }
            }

        }
    }
    const parsed = JSON.parse(BrowserBuffer.from(readedChara, 'base64').toString('utf-8'))
    //fix readedChara version pointing number instead of string because of previous version
    if (typeof (parsed as CharacterCardV2Risu)?.data?.character_version === 'number') {
        (parsed as CharacterCardV2Risu).data.character_version = (parsed as CharacterCardV2Risu).data.character_version.toString()
    }

    if (parsed.spec !== 'chara_card_v2' && parsed.spec !== 'chara_card_v3') {
        const charaData: OldTavernChar = JSON.parse(BrowserBuffer.from(readedChara, 'base64').toString('utf-8'))
        const imgp = await deps.assets.saveAsset(img)
        return importedOffSpec(convertOffSpecCards(charaData, imgp, deps.ids), 'importedCharacter')
    }
    const r = await importCharacterCardSpec(parsed, { img, mode: 'normal', assetDict: assets }, deps)
    if (!r) {
        return { status: 'cancelled', reason: 'lowLevelAccess' }
    }
    return imported(r, 'importedCharacter')
}
