import type { BlobStore } from '../../ports/blobStore'
import type { IdGenerator } from '../../ports/id'
import type { ImageProcessor, InlayImage } from '../../ports/image'
import type {
    InlayAsset, InlayAssetDataUri, InlayBlob, InlaySignature, InlayWriteArg,
} from '../contracts/inlay'
import { decodeInlayAsset, encodeInlayAsset } from './assetCodec'
import { base64ToBlob, blobToBase64, decodeDataUri } from './dataUri'
import { inlayAudioExts, inlayImageExts, inlayVideoExts } from './extensions'

// 저장 키 접두사. 원본은 localforage 인스턴스(name 'inlay', storeName 'inlay')라 키가 id 그대로였다.
const KEY_PREFIX = 'inlay/'

export interface InlayStoreDeps {
    // 원본: reference/src/ts/process/files/inlays.ts:30-33 (inlayStorage)
    blobs: BlobStore
    // 원본: uuid 의 v4()
    ids: IdGenerator
    // 원본: canvas·Image
    image: ImageProcessor
}

export interface InlayStore {
    postInlayAsset(img: { name: string, data: Uint8Array }): Promise<string | null>
    writeInlayImage(data: Uint8Array, arg?: InlayWriteArg): Promise<string>
    writeInlayImageFromSrc(src: string, arg?: InlayWriteArg): Promise<string>
    createInlayFromData(data: Uint8Array | string, name?: string): Promise<string>
    saveInlayedSignature(sigid: string, signature: InlaySignature): Promise<string>
    getInlayAsset(id: string): Promise<InlayAssetDataUri | null>
    getInlayAssetBlob(id: string): Promise<(Omit<InlayAsset, 'data'> & { data: InlayBlob | null }) | null>
    listInlayAssets(): Promise<[id: string, InlayAsset][]>
    setInlayAsset(id: string, img: InlayAsset): Promise<void>
    removeInlayAsset(id: string): Promise<void>
    reencodeImage(img: Uint8Array): Promise<Uint8Array>
}

const DECODE_FAILED = 'Failed to decode inlay image data'

// 원본: reference/src/ts/process/files/inlays.ts:35-281 의 저장소 쪽 함수 전부
export function createInlayStore(deps: InlayStoreDeps): InlayStore {
    const { blobs, ids, image } = deps

    // 원본: reference/src/ts/process/files/inlays.ts:251-253
    async function setInlayAsset(id: string, img: InlayAsset): Promise<void> {
        await blobs.set(KEY_PREFIX + id, encodeInlayAsset(img))
    }

    async function readRaw(id: string): Promise<InlayAsset | null> {
        const bytes = await blobs.get(KEY_PREFIX + id)
        if (bytes === null) {
            return null
        }
        return decodeInlayAsset(bytes)
    }

    // 원본: reference/src/ts/process/files/inlays.ts:111-124 (그림을 그린 뒤 저장하는 부분)
    async function storeInlayImage(drawn: InlayImage, arg: InlayWriteArg): Promise<string> {
        const imgid = arg.id ?? ids.uuid()
        await setInlayAsset(imgid, {
            name: arg.name ?? imgid,
            data: drawn.png === null ? null : { data: drawn.png, type: 'image/png' },
            ext: 'png',
            height: drawn.height,
            width: drawn.width,
            type: 'image',
        })
        return `${imgid}`
    }

    // 원본: reference/src/ts/process/files/inlays.ts:83-125 (writeInlayImage). 1024*1024 화소를 넘으면 줄이고 PNG 로 바꾸는 일은 image.toInlayImage 가 한다.
    // 그릴 수 없는 그림이면 image 가 던진 오류를 그대로 던진다(원본은 끝나지 않는다. AGENTS.md '고치는 원본 결함').
    async function writeInlayImage(data: Uint8Array, arg: InlayWriteArg = {}): Promise<string> {
        const drawn = await image.toInlayImage(data)
        return await storeInlayImage(drawn, arg)
    }

    // 원본: reference/src/ts/process/files/inlays.ts:148-158 (onerror 로 reject('Failed to decode inlay image data'))
    async function decodeAndStore(bytes: Uint8Array, arg: InlayWriteArg): Promise<string> {
        let drawn: InlayImage
        try {
            drawn = await image.toInlayImage(bytes)
        } catch (e) {
            throw new Error(DECODE_FAILED, { cause: e })
        }
        return await storeInlayImage(drawn, arg)
    }

    // 원본: reference/src/ts/process/files/inlays.ts:127-159 (writeInlayImageFromSrc, 데이터 URI 쪽)
    async function writeInlayImageFromSrc(src: string, arg: InlayWriteArg = {}): Promise<string> {
        const bytes = decodeDataUri(src)
        if (bytes === null) {
            throw new Error(DECODE_FAILED)
        }
        return await decodeAndStore(bytes, arg)
    }

    // 원본: reference/src/ts/process/files/inlays.ts:35-81
    async function postInlayAsset(img: { name: string, data: Uint8Array }): Promise<string | null> {
        const extention = img.name.split('.').at(-1) as string

        if (inlayImageExts.includes(extention)) {
            return await writeInlayImage(img.data, {
                name: img.name,
                ext: extention,
            })
        }

        if (inlayAudioExts.includes(extention)) {
            const audioBlob: InlayBlob = { data: img.data, type: `audio/${extention}` }
            const imgid = ids.uuid()

            await setInlayAsset(imgid, {
                name: img.name,
                data: audioBlob,
                ext: extention,
                type: 'audio',
            })

            return `${imgid}`
        }

        if (inlayVideoExts.includes(extention)) {
            const videoBlob: InlayBlob = { data: img.data, type: `video/${extention}` }
            const imgid = ids.uuid()

            await setInlayAsset(imgid, {
                name: img.name,
                data: videoBlob,
                ext: extention,
                type: 'video',
            })

            return `${imgid}`
        }

        return null
    }

    // 원본: reference/src/ts/process/files/inlays.ts:127-146
    async function createInlayFromData(data: Uint8Array | string, name?: string): Promise<string> {
        if (typeof data === 'string') {
            //reject remote URLs so plugins can't bypass nativeFetch's URL restrictions
            if (!data.startsWith('data:')) {
                throw new Error('String input must be an image data URI')
            }
            return await writeInlayImageFromSrc(data, { name })
        }

        // 원본 137-139 의 MIME 은 브라우저에 주는 힌트일 뿐이라 서버판은 쓰지 않는다. 읽을 수 없는 바이트는 reject 한다.
        return await decodeAndStore(data, { name })
    }

    // 원본: reference/src/ts/process/files/inlays.ts:170-178
    async function saveInlayedSignature(sigid: string, signature: InlaySignature): Promise<string> {
        await setInlayAsset(sigid, {
            name: sigid,
            data: JSON.stringify(signature),
            ext: 'json',
            type: 'signature',
        })
        return sigid
    }

    // 원본: reference/src/ts/process/files/inlays.ts:206-221. data 는 base64 data URI.
    async function getInlayAsset(id: string): Promise<InlayAssetDataUri | null> {
        const img = await readRaw(id)
        if (img === null) {
            return null
        }

        let data: string
        if (img.data !== null && typeof img.data === 'object') {
            data = blobToBase64(img.data)
        } else {
            data = img.data as string
        }

        return { ...img, data }
    }

    // 원본: reference/src/ts/process/files/inlays.ts:223-240
    async function getInlayAssetBlob(id: string): Promise<(Omit<InlayAsset, 'data'> & { data: InlayBlob | null }) | null> {
        const img = await readRaw(id)
        if (img === null) {
            return null
        }

        let data: InlayBlob | null
        if (typeof img.data === 'string') {
            // Migrate to Blob
            data = base64ToBlob(img.data)
            await setInlayAsset(id, { ...img, data })
        } else {
            data = img.data
        }

        return { ...img, data }
    }

    // 원본: reference/src/ts/process/files/inlays.ts:242-249. 키 순서(IndexedDB 와 같은 오름차순)로 돌려준다.
    async function listInlayAssets(): Promise<[id: string, InlayAsset][]> {
        const assets: [id: string, InlayAsset][] = []
        const keys = (await blobs.keys(KEY_PREFIX)).slice().sort()
        for (const key of keys) {
            const bytes = await blobs.get(key)
            if (bytes === null) {
                continue
            }
            assets.push([key.substring(KEY_PREFIX.length), decodeInlayAsset(bytes)])
        }
        return assets
    }

    // 원본: reference/src/ts/process/files/inlays.ts:255-257
    async function removeInlayAsset(id: string): Promise<void> {
        await blobs.remove(KEY_PREFIX + id)
    }

    // 원본: reference/src/ts/process/files/inlays.ts:264-281 (PNG 이면 그대로, 아니면 PNG 로)
    async function reencodeImage(img: Uint8Array): Promise<Uint8Array> {
        return await image.reencodeImage(img)
    }

    return {
        postInlayAsset,
        writeInlayImage,
        writeInlayImageFromSrc,
        createInlayFromData,
        saveInlayedSignature,
        getInlayAsset,
        getInlayAssetBlob,
        listInlayAssets,
        setInlayAsset,
        removeInlayAsset,
        reencodeImage,
    }
}
