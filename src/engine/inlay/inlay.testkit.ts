// 테스트 전용. 제품 코드에서 가져오지 않는다.
// 인레이 단위 테스트용 가짜 BlobStore, 가짜 IdGenerator, 가짜 ImageProcessor.
import type { BlobStore } from '../../ports/blobStore'
import type { IdGenerator } from '../../ports/id'
import type { ImageProcessor, InlayImage } from '../../ports/image'
import { createInlayStore, type InlayStore } from './inlayStore'

export function makeMemoryBlobStore(): BlobStore & { map: Map<string, Uint8Array> } {
    const map = new Map<string, Uint8Array>()
    return {
        map,
        async get(key) {
            return map.get(key) ?? null
        },
        async set(key, data) {
            map.set(key, data)
        },
        async remove(key) {
            map.delete(key)
        },
        async keys(prefix) {
            return [...map.keys()].filter((k) => prefix === undefined || k.startsWith(prefix))
        },
    }
}

export function makeFixedIds(value = 'test-uuid-1234'): IdGenerator {
    return { uuid: () => value }
}

export interface FakeImage {
    processor: ImageProcessor
    // toInlayImage 가 받은 바이트 기록
    calls: Uint8Array[]
    // 다음 toInlayImage 가 돌려줄 값. 함수면 호출 때 계산한다. Error 이면 reject 한다.
    next: InlayImage | Error | ((data: Uint8Array) => InlayImage | Error)
}

export function makeFakeImage(): FakeImage {
    const fake: FakeImage = {
        calls: [],
        next: { png: new Uint8Array([1, 2, 3]), width: 200, height: 100 },
        processor: undefined as unknown as ImageProcessor,
    }
    const unused = async () => {
        throw new Error('unused in test')
    }
    fake.processor = {
        getSize: unused,
        reencodeImage: async (img: Uint8Array) => img,
        reencodeJpeg: unused,
        lossyCompress: unused,
        encodeJpeg: unused,
        fitSquareOnBlack: unused,
        gridPng: unused,
        solidColorPng: unused,
        async toInlayImage(data: Uint8Array) {
            fake.calls.push(data)
            const v = typeof fake.next === 'function' ? fake.next(data) : fake.next
            if (v instanceof Error) {
                throw v
            }
            return v
        },
    } as ImageProcessor
    return fake
}

export function makeTestInlayStore(): {
    store: InlayStore
    blobs: ReturnType<typeof makeMemoryBlobStore>
    image: FakeImage
} {
    const blobs = makeMemoryBlobStore()
    const image = makeFakeImage()
    const store = createInlayStore({ blobs, ids: makeFixedIds(), image: image.processor })
    return { store, blobs, image }
}
