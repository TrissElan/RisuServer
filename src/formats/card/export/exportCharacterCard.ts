// 캐릭터 카드 내보내기(png, json, charx, charxJpeg 와 v2, v3 규격).
// 다운로드·저장 창·알림창은 쓰지 않는다. 출력은 쓰기 인터페이스(CardExportWriter)로 내보내고, json 은 파일 내용을 돌려준다.
// 원본이 try/catch 로 alertError 를 띄우고 끝내던 자리는 예외를 그대로 던진다.
import { BrowserBuffer } from '../../../shared/browserBuffer'
import type { character } from '../../../domain/character'
import type { RisuModule } from '../../../domain/module'
import { getImageType } from '../../../shared/imageType'
import { isKnownUri } from '../../../shared/keyValue'
import { AppendableBuffer } from '../../../shared/png/appendableBuffer'
import { PngChunk } from '../../../shared/png/chunk'
import { CharXWriter } from '../../charx/charxWriter'
import type { CharXByteWriter } from '../../charx/charxWriter'
import { encodeRisum } from '../../module/moduleFile'
import type {
    CardAssetStore,
    CardClock,
    CardFallbackImageSource,
    CardIdMaker,
    CardImageProcessor,
    CardProgress,
    CardSleeper,
    CardTimeZone,
} from '../common/interfaces'
import { createBaseV2, createBaseV3 } from './createBase'
import { MemoryByteWriter } from './memoryWriter'

export type CardExportType = 'png' | 'json' | 'charx' | 'charxJpeg'
export type CardExportSpec = 'v2' | 'v3'

// 출력 대상. 원본 LocalWriter/VirtualWriter 가 카드 내보내기에서 쓰이는 자리(write, close).
export type CardExportWriter = CharXByteWriter

// 내보내기가 바깥에서 받는 것.
// readImage, loadAsset: 에셋 읽기. reencodeImage, compressImage, reencodeJpeg: 이미지 처리.
// getNoneImage: 대표 이미지가 없을 때 쓰는 대체 이미지(원본 /none.webp)의 바이트.
// set: 진행 표시. newId: module.risum 의 id. sleep: 쓰기 전후 대기. now: 카드의 modification_date 와 charx 파일 이름 대체.
// timeZone: charx 의 zip 항목 시각.
export type CardExportDeps =
    Pick<CardAssetStore, 'readImage' | 'loadAsset'>
    & CardImageProcessor
    & CardFallbackImageSource
    & CardProgress
    & CardIdMaker
    & CardSleeper
    & CardClock
    & CardTimeZone

// json 내보내기의 결과. 원본이 downloadFile 로 내려받게 하던 파일이다.
export interface CardExportJsonResult {
    fileName: string
    data: Uint8Array
}

// 쓰기 대상 한 종류의 공통 모양. PngChunk.streamWriter, CharXWriter, 그리고 json 의 빈 쓰기 대상이 이 모양이다.
interface ExportSink {
    init(): Promise<void>
    write(key: string, data: Uint8Array | string, level?: 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9): Promise<void>
    end(): Promise<void>
}

// 원본: reference/src/ts/globalApi.svelte.ts:2214-2246 (BlankWriter)
class BlankSink implements ExportSink {
    async init() {
        //do nothing, just to make compatible with other writer
    }
    async write(_key: string, _data: Uint8Array | string) {
        //do nothing, just to make compatible with other writer
    }
    async end() {
        //do nothing, just to make compatible with other writer
    }
}

// 원본: reference/src/ts/characterCards.ts:1312-1319 (nameExt), reference/src/ts/globalApi.svelte.ts:1418 (이름 + '.' + 확장자)
// 파일로 내려받을 때의 이름. json 은 getCardJsonExportFileName 을 쓴다.
export function getCardExportFileName(type: CardExportType): string {
    const nameExt = {
        'png': ['Image File', 'png'],
        'json': ['JSON File', 'json'],
        'charx': ['CharX File', 'charx'],
        'charxJpeg': ['CharX Embeded Jpeg', 'jpeg']
    }
    const ext = nameExt[type]
    return ext[0] + '.' + ext[1]
}

// 원본: reference/src/ts/characterCards.ts:1379,1535
export function getCardJsonExportFileName(charName: string): string {
    return `${charName.replace(/[<>:"/\\|?*\.\,]/g, "")}_export.json`
}

// 원본: reference/src/ts/characterCards.ts:750-771
// 읽기 실패나 빈 이미지이면 대체 이미지를 쓴다. 대체 이미지도 비어 있으면 오류.
export async function readCardExportImage(image: string | undefined, deps: Pick<CardAssetStore, 'readImage'> & CardFallbackImageSource): Promise<Uint8Array> {
    if (image) {
        try {
            const img = await deps.readImage(image)
            if (img?.length) {
                return img
            }
        } catch (e) {
            // 원본은 console.warn 후 대체 이미지로 넘어간다.
        }
    }

    const fallbackImage = await deps.getNoneImage()
    if (!fallbackImage.length) {
        throw new Error('Failed to load fallback character image: empty response')
    }
    return fallbackImage
}

// 없는 에셋이면 원본은 undefined 를 다음 처리(compressImage, Buffer.from, getImageType)에 넘겨 TypeError 로 끝난다. 여기서는 그 자리에서 오류를 던진다.
async function readRequiredAsset(read: () => Promise<Uint8Array | null | undefined>, key: string): Promise<Uint8Array> {
    const data = await read()
    if (!data) {
        throw new Error(`Asset not found: ${key}`)
    }
    return data
}

// 원본: reference/src/ts/characterCards.ts:1300-1579 (exportCharacterCard)
// char 는 원본처럼 호출하는 쪽이 복사본을 넘긴다. image 를 비우고 loreExt 를 고친다.
// png, charx, charxJpeg 는 arg.writer 로 내보내고 undefined 를 돌려준다. json 은 파일 내용을 돌려준다.
export async function exportCharacterCard(char: character, type: CardExportType, arg: {
    writer?: CardExportWriter
    spec?: CardExportSpec
}, deps: CardExportDeps): Promise<CardExportJsonResult | undefined> {
    let img = await readCardExportImage(char.image, deps)
    const spec: CardExportSpec = arg.spec ?? 'v2' //backward compatibility

    char.image = ''
    img = type === 'png' ? (await deps.reencodeImage(img)) : img
    if (type !== 'json' && !arg.writer) {
        throw new Error('exportCharacterCard: writer is required unless type is json')
    }
    const sink: ExportSink = (type === 'charx' || type === 'charxJpeg')
        ? new CharXWriter(arg.writer!, deps)
        : type === 'json'
            ? new BlankSink()
            : new PngChunk.streamWriter(img, arg.writer!)
    await sink.init()
    if (sink instanceof CharXWriter && type === 'charxJpeg') {
        await sink.writeJpeg(img)
    }
    let assetIndex = 0
    if (spec === 'v2') {
        const card = createBaseV2(char)
        const risuai = card.data.extensions.risuai!
        const emotions = risuai.emotions
        if (emotions && emotions.length > 0) {
            for (let i = 0; i < emotions.length; i++) {
                deps.set({
                    type: 'progress',
                    msg: 'Loading... (Adding Emotions)',
                    submsg: (i / emotions.length * 100).toFixed(2)
                })
                const key = emotions[i][1]
                const rData = await readRequiredAsset(() => deps.readImage(key), key)
                const b64encoded = BrowserBuffer.from(await deps.compressImage(rData)).toString('base64')
                assetIndex++
                emotions[i][1] = `__asset:${assetIndex}`
                await sink.write("chara-ext-asset_:" + assetIndex, b64encoded)
            }
        }

        const additionalAssets = risuai.additionalAssets
        if (additionalAssets && additionalAssets.length > 0) {
            for (let i = 0; i < additionalAssets.length; i++) {
                deps.set({
                    type: 'progress',
                    msg: 'Loading... (Adding Additional Assets)',
                    submsg: (i / additionalAssets.length * 100).toFixed(2)
                })
                const key = additionalAssets[i][1]
                const rData = await readRequiredAsset(() => deps.readImage(key), key)
                const b64encoded = BrowserBuffer.from(await deps.compressImage(rData)).toString('base64')
                assetIndex++
                additionalAssets[i][1] = `__asset:${assetIndex}`
                await sink.write("chara-ext-asset_:" + assetIndex, b64encoded)
            }
        }

        if (char.vits && char.ttsMode === 'vits') {
            const keys = Object.keys(char.vits.files)
            for (let i = 0; i < keys.length; i++) {
                deps.set({
                    type: 'progress',
                    msg: 'Loading... (Adding VITS)',
                    submsg: (i / keys.length * 100).toFixed(2)
                })
                const key = keys[i]
                const rData = await readRequiredAsset(() => deps.loadAsset(char.vits!.files[key]), char.vits.files[key])
                const b64encoded = BrowserBuffer.from(rData).toString('base64')
                assetIndex++
                risuai.vits![key] = `__asset:${assetIndex}`
                await sink.write("chara-ext-asset_:" + assetIndex, b64encoded)
            }
        }
        if (type === 'json') {
            return {
                fileName: getCardJsonExportFileName(char.name),
                data: BrowserBuffer.from(JSON.stringify(card, null, 4), 'utf-8')
            }
        }

        await deps.sleep(10)
        deps.set({
            type: 'wait',
            msg: 'Loading... (Writing)',
        })

        await sink.write("chara", BrowserBuffer.from(JSON.stringify(card)).toString('base64'))
    }
    else if (spec === 'v3') {
        const card = createBaseV3(char, deps)
        const seenPaths = new Set<string>()
        const cardAssets = card.data.assets
        if (cardAssets && cardAssets.length > 0) {
            for (let i = 0; i < cardAssets.length; i++) {
                deps.set({
                    type: 'progress',
                    msg: 'Loading... (Adding Assets)',
                    submsg: (i / cardAssets.length * 100).toFixed(2)
                })
                const key = cardAssets[i].uri
                let rData: Uint8Array
                if (key === 'ccdefault:' && type !== 'png') {
                    rData = img
                }
                else if (isKnownUri(key)) {
                    continue
                }
                else {
                    rData = await readRequiredAsset(() => deps.readImage(key), key)
                }
                assetIndex++
                if (type === 'png') {
                    const b64encoded = BrowserBuffer.from(await deps.compressImage(rData)).toString('base64')
                    cardAssets[i].uri = `__asset:${assetIndex}`
                    await sink.write("chara-ext-asset_:" + assetIndex, b64encoded)
                }
                else if (type === 'json') {
                    const b64encoded = BrowserBuffer.from(await deps.compressImage(rData)).toString('base64')
                    cardAssets[i].uri = `data:application/octet-stream;base64,${b64encoded}`
                }
                else {
                    let kind = 'other'
                    let itype = 'other'
                    switch (cardAssets[i].type) {
                        case 'emotion':
                            kind = 'emotion'
                            break
                        case 'background':
                            kind = 'background'
                            break
                        case 'user_icon':
                            kind = 'user_icon'
                            break
                        case 'icon':
                            kind = 'icon'
                            break
                    }
                    switch (cardAssets[i].ext) {
                        case 'png':
                        case 'jpg':
                        case 'jpeg':
                        case 'gif':
                        case 'webp':
                        case 'avif':
                            itype = 'image'
                            break
                        case 'mp3':
                        case 'wav':
                        case 'ogg':
                        case 'flac':
                            itype = 'audio'
                            break
                        case 'mp4':
                        case 'webm':
                        case 'mov':
                        case 'avi':
                        case 'mkv':
                            itype = 'video'
                            break
                        case 'mmd':
                        case 'obj':
                            itype = 'model'
                            break
                        case 'safetensors':
                        case 'cpkt':
                        case 'onnx':
                            itype = 'ai'
                            break
                        case 'otf':
                        case 'ttf':
                        case 'woff':
                        case 'woff2':
                            itype = 'fonts'
                            break
                        case 'js':
                        case 'ts':
                        case 'lua':
                            itype = 'code'
                    }

                    let path = ''
                    let name = cardAssets[i].name || `asset_${assetIndex}`
                    if (name.length > 100) {
                        name = name.substring(0, 100)
                    }
                    const ext = cardAssets[i].ext === 'unknown' ? 'png' : cardAssets[i].ext
                    const baseDir = cardAssets[i].ext === 'unknown'
                        ? `assets/${kind}/image`
                        : `assets/${kind}/${itype}`

                    // Generate unique path to avoid duplicate filenames
                    let uniqueName = name
                    let suffix = 0
                    while (seenPaths.has(`${baseDir}/${uniqueName}.${ext}`)) {
                        suffix++
                        uniqueName = `${name}_${suffix}`
                    }
                    path = `${baseDir}/${uniqueName}.${ext}`
                    seenPaths.add(path)

                    cardAssets[i].uri = 'embeded://' + path
                    const imageType = getImageType(rData)
                    const metaPath = `x_meta/${uniqueName}.json`
                    if (imageType === 'PNG' && sink instanceof CharXWriter) {
                        const metadatas: Record<string, string> = {}
                        const gen = PngChunk.readGenerator(rData)
                        for await (const chunk of gen) {
                            if (!chunk || chunk instanceof AppendableBuffer) {
                                continue
                            }
                            metadatas[chunk.key] = chunk.value
                        }
                        if (Object.keys(metadatas).length > 0) {
                            await sink.write(metaPath, BrowserBuffer.from(JSON.stringify(metadatas, null, 4)), 6)
                        }
                        else {
                            await sink.write(metaPath, BrowserBuffer.from(JSON.stringify({
                                'type': imageType
                            }), 'utf-8'), 6)
                        }
                    }
                    else {
                        await sink.write(metaPath, BrowserBuffer.from(JSON.stringify({
                            'type': imageType
                        }), 'utf-8'), 6)
                    }
                    await sink.write(path, BrowserBuffer.from(await deps.compressImage(rData)))
                }
            }
        }
        if (type === 'json') {
            return {
                fileName: getCardJsonExportFileName(char.name),
                data: BrowserBuffer.from(JSON.stringify(card, null, 4), 'utf-8')
            }
        }

        await deps.sleep(10)
        deps.set({
            type: 'wait',
            msg: 'Loading... (Writing)',
        })

        if (type === 'charx' || type === 'charxJpeg') {
            const md: RisuModule = {
                name: `${char.name} Module`,
                description: "Module for " + char.name,
                id: deps.newId(),
                trigger: card.data.extensions.risuai.triggerscript ?? [],
                regex: card.data.extensions.risuai.customScripts ?? [],
                lorebook: char.globalLore ?? [],
            }
            delete card.data.extensions.risuai.triggerscript
            delete card.data.extensions.risuai.customScripts
            await sink.write("module.risum", await encodeRisum(md, deps))
            await sink.write("card.json", BrowserBuffer.from(JSON.stringify(card, null, 4)))
        }
        else {
            await sink.write("ccv3", BrowserBuffer.from(JSON.stringify(card)).toString('base64'))
        }
    }
    await sink.end()

    await deps.sleep(10)
    return undefined
}

// 내보낸 파일 전체를 메모리로 돌려준다. 원본이 파일 저장 창으로 쓰기 대상을 만들던 자리를 메모리 쓰기 대상으로 바꾼 것이다.
// 파일 이름은 원본이 내려받을 때 쓰는 이름이다.
// 원본: reference/src/ts/characterCards.ts:1300-1579 (exportCharacterCard 의 LocalWriter 자리)
export async function exportCharacterCardToBuffer(char: character, type: CardExportType, arg: {
    spec?: CardExportSpec
}, deps: CardExportDeps): Promise<CardExportJsonResult> {
    const writer = new MemoryByteWriter()
    const json = await exportCharacterCard(char, type, { writer, spec: arg.spec }, deps)
    if (json) {
        return json
    }
    return { fileName: getCardExportFileName(type), data: writer.bytes }
}
