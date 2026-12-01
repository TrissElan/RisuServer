import fc from 'fast-check'
import { describe, expect, test } from 'vitest'
import type { InlayAsset } from '../contracts/inlay'
import { decodeInlayAsset } from './assetCodec'
import { makeTestInlayStore } from './inlay.testkit'
import { createInlayStore } from './inlayStore'

// 기대값은 원본 reference/src/ts/process/files/inlays.ts 와 원본 테스트
// reference/src/ts/process/files/tests/inlays.test.ts 를 따라 구했다.
// 원본 테스트의 writeInlayImage 크기 줄이기 세 사례(reference/src/ts/process/files/tests/inlays.test.ts:392-441)는
// 이 프로젝트에서 src/ports/image.ts 의 toInlayImage 구현(src/adapters/image/)이 하므로 그쪽 테스트가 맡는다.
//   'output pixels never exceed 1024 * 1024'      -> src/adapters/image/sharpImageProcessor.test.ts toInlayImage '2048x2048 은 1024x1024'
//   'preserves aspect ratio when downscaling'     -> 같은 묶음의 '3000x1000 은 1773x591'
//   'does not resize images within pixel budget'  -> 같은 묶음의 '1024*1024 이하면 크기 그대로'
// 원본 세 사례는 fast-check 로 크기를 무작위로 고르는 성질 검사이고, 그쪽은 크기 하나씩의 예시다.
// 여기서는 포트가 준 값이 그대로 저장되는지 본다.

const supportedAudioExts = ['wav', 'mp3', 'ogg', 'flac'] as const
const supportedVideoExts = ['webm', 'mp4', 'mkv'] as const
const supportedImageExts = ['jpg', 'jpeg', 'png', 'gif', 'webp', 'avif'] as const
const allSupportedExts: readonly string[] = [...supportedAudioExts, ...supportedVideoExts, ...supportedImageExts]

const bytes = (s: string) => new TextEncoder().encode(s)

describe('setInlayAsset', () => {
    test('stores an asset in the storage', async () => {
        const { store, blobs } = makeTestInlayStore()
        const asset: InlayAsset = {
            data: { data: bytes('hello'), type: 'text/plain' },
            ext: 'png',
            height: 100,
            width: 100,
            name: 'test.png',
            type: 'image',
        }

        await store.setInlayAsset('asset-1', asset)

        expect(decodeInlayAsset(blobs.map.get('inlay/asset-1')!)).toEqual(asset)
    })

    test('overwrites an existing asset with the same id', async () => {
        const { store } = makeTestInlayStore()
        await store.setInlayAsset('id-1', { data: { data: bytes('a'), type: '' }, ext: 'png', height: 10, name: 'first.png', type: 'image', width: 10 })
        await store.setInlayAsset('id-1', { data: { data: bytes('b'), type: '' }, ext: 'png', height: 20, name: 'second.png', type: 'image', width: 20 })

        expect(await store.getInlayAssetBlob('id-1')).toMatchObject({ height: 20, name: 'second.png', type: 'image', width: 20 })
    })
})

describe('getInlayAsset', () => {
    test('returns null for a non-existent id', async () => {
        const { store } = makeTestInlayStore()
        expect(await store.getInlayAsset('does-not-exist')).toBeNull()
    })

    test('returns asset with base64 data URI when stored as Blob', async () => {
        const { store } = makeTestInlayStore()
        await store.setInlayAsset('blob-id', {
            data: { data: bytes('test-data'), type: 'text/plain' }, ext: 'png', height: 50, width: 50, name: 'blob-asset.png', type: 'image',
        })

        const result = await store.getInlayAsset('blob-id')

        // FileReader.readAsDataURL 은 `data:<Blob.type>;base64,<base64>` 를 준다. base64('test-data') = dGVzdC1kYXRh
        expect(result!.data).toBe('data:text/plain;base64,dGVzdC1kYXRh')
        expect(result!.name).toBe('blob-asset.png')
    })

    test('uses application/octet-stream when the Blob has no type (readAsDataURL)', async () => {
        const { store } = makeTestInlayStore()
        await store.setInlayAsset('x', { data: { data: bytes('hi'), type: '' }, ext: 'png', name: 'x', type: 'image' })
        expect((await store.getInlayAsset('x'))!.data).toBe('data:application/octet-stream;base64,aGk=')
    })

    test('returns asset with string data as-is when stored as string', async () => {
        const { store } = makeTestInlayStore()
        const b64 = 'data:image/png;base64,aGVsbG8='
        await store.setInlayAsset('str-id', { data: b64, ext: 'png', height: 50, width: 50, name: 'string-asset.png', type: 'image' })

        expect((await store.getInlayAsset('str-id'))!.data).toBe(b64)
    })
})

describe('getInlayAssetBlob', () => {
    test('returns null for a non-existent id', async () => {
        const { store } = makeTestInlayStore()
        expect(await store.getInlayAssetBlob('does-not-exist')).toBeNull()
    })

    test('returns Blob data when stored as Blob', async () => {
        const { store } = makeTestInlayStore()
        await store.setInlayAsset('blob-id', { data: { data: bytes('binary-data'), type: 'image/png' }, ext: 'png', height: 64, width: 64, name: 'blob.png', type: 'image' })

        const result = await store.getInlayAssetBlob('blob-id')
        expect(result!.data).toEqual({ data: bytes('binary-data'), type: 'image/png' })
    })

    test('migrates string data to Blob and updates storage', async () => {
        const { store, blobs } = makeTestInlayStore()
        const b64 = 'data:image/png;base64,aGVsbG8='
        await store.setInlayAsset('legacy-id', { data: b64, ext: 'png', height: 32, width: 32, name: 'legacy.png', type: 'image' })

        const result = await store.getInlayAssetBlob('legacy-id')
        // 원본 base64ToBlob(inlays.ts:181-193): atob 한 바이트, MIME 은 'data:' 와 ';' 사이
        expect(result!.data).toEqual({ data: bytes('hello'), type: 'image/png' })

        const updated = decodeInlayAsset(blobs.map.get('inlay/legacy-id')!)
        expect(updated.data).toEqual({ data: bytes('hello'), type: 'image/png' })
    })

    test('keeps null data as null (writeInlayImage 가 가로나 세로가 0인 그림에 저장한 값)', async () => {
        const { store } = makeTestInlayStore()
        await store.setInlayAsset('n', { data: null, ext: 'png', name: 'n', type: 'image', width: 0, height: 0 })
        expect((await store.getInlayAssetBlob('n'))!.data).toBeNull()
        expect((await store.getInlayAsset('n'))!.data).toBeNull()
    })
})

describe('listInlayAssets', () => {
    test('returns empty array when no assets exist', async () => {
        const { store } = makeTestInlayStore()
        expect(await store.listInlayAssets()).toEqual([])
    })

    test('returns all stored assets as [id, asset] tuples', async () => {
        const { store } = makeTestInlayStore()
        await store.setInlayAsset('id-b', { data: { data: bytes('b'), type: '' }, ext: 'mp3', height: 0, width: 0, name: 'b.mp3', type: 'audio' })
        await store.setInlayAsset('id-a', { data: { data: bytes('a'), type: '' }, ext: 'png', height: 10, width: 10, name: 'a.png', type: 'image' })

        const result = await store.listInlayAssets()
        expect(result).toMatchObject([
            ['id-a', { name: 'a.png' }],
            ['id-b', { name: 'b.mp3' }],
        ])
    })
})

describe('removeInlayAsset', () => {
    test('does not throw when removing a non-existent id', async () => {
        const { store } = makeTestInlayStore()
        await expect(store.removeInlayAsset('nope')).resolves.not.toThrow()
    })
})

describe('postInlayAsset', () => {
    test('stores audio asset and returns id', async () => {
        const { store, blobs } = makeTestInlayStore()
        const data = new Uint8Array([0xff, 0xfb, 0x90, 0x00])
        const result = await store.postInlayAsset({ name: 'clip.mp3', data })
        expect(result).toBe('test-uuid-1234')

        expect(decodeInlayAsset(blobs.map.get('inlay/test-uuid-1234')!)).toEqual({
            data: { data, type: 'audio/mp3' }, ext: 'mp3', name: 'clip.mp3', type: 'audio',
        })
    })

    test('stores video asset and returns id', async () => {
        const { store, blobs } = makeTestInlayStore()
        const data = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3])
        const result = await store.postInlayAsset({ name: 'video.webm', data })
        expect(result).toBe('test-uuid-1234')

        expect(decodeInlayAsset(blobs.map.get('inlay/test-uuid-1234')!)).toEqual({
            data: { data, type: 'video/webm' }, ext: 'webm', name: 'video.webm', type: 'video',
        })
    })

    test('stores image through the image port and keeps the name', async () => {
        const { store, blobs, image } = makeTestInlayStore()
        const data = new Uint8Array([9, 9])
        const result = await store.postInlayAsset({ name: 'pic.jpg', data })
        expect(result).toBe('test-uuid-1234')
        expect(image.calls).toEqual([data])
        expect(decodeInlayAsset(blobs.map.get('inlay/test-uuid-1234')!)).toEqual({
            data: { data: new Uint8Array([1, 2, 3]), type: 'image/png' },
            ext: 'png', height: 100, width: 200, name: 'pic.jpg', type: 'image',
        })
    })

    test('does not match extensions case-insensitively (원본 inlayImageExts.includes)', async () => {
        const { store } = makeTestInlayStore()
        expect(await store.postInlayAsset({ name: 'PIC.JPG', data: new Uint8Array([0]) })).toBeNull()
    })

    test('returns null for any unsupported extension', async () => {
        await fc.assert(
            fc.asyncProperty(
                fc.string({ minLength: 1, maxLength: 10 }).filter((ext) => !allSupportedExts.includes(ext.split('.').at(-1)!)),
                async (ext) => {
                    const { store, blobs } = makeTestInlayStore()
                    const result = await store.postInlayAsset({ name: `file.${ext}`, data: new Uint8Array([0x00]) })
                    expect(result).toBeNull()
                    expect(blobs.map.size).toBe(0)
                },
            ),
        )
    })

    test('routes audio extensions to audio type', async () => {
        await fc.assert(
            fc.asyncProperty(fc.constantFrom(...supportedAudioExts), async (ext) => {
                const { store, blobs } = makeTestInlayStore()
                const result = await store.postInlayAsset({ name: `sound.${ext}`, data: new Uint8Array([0x00]) })
                expect(result).not.toBeNull()
                const stored = decodeInlayAsset(blobs.map.get(`inlay/${result}`)!)
                expect(stored.type).toBe('audio')
                expect(stored.ext).toBe(ext)
            }),
        )
    })

    test('routes video extensions to video type', async () => {
        await fc.assert(
            fc.asyncProperty(fc.constantFrom(...supportedVideoExts), async (ext) => {
                const { store, blobs } = makeTestInlayStore()
                const result = await store.postInlayAsset({ name: `clip.${ext}`, data: new Uint8Array([0x00]) })
                expect(result).not.toBeNull()
                const stored = decodeInlayAsset(blobs.map.get(`inlay/${result}`)!)
                expect(stored.type).toBe('video')
                expect(stored.ext).toBe(ext)
            }),
        )
    })

    test('routes image extensions to the image port', async () => {
        await fc.assert(
            fc.asyncProperty(fc.constantFrom(...supportedImageExts), async (ext) => {
                const { store, blobs, image } = makeTestInlayStore()
                const result = await store.postInlayAsset({ name: `img.${ext}`, data: new Uint8Array([0x00]) })
                expect(image.calls.length).toBe(1)
                expect(decodeInlayAsset(blobs.map.get(`inlay/${result}`)!)).toMatchObject({ type: 'image', ext: 'png' })
            }),
        )
    })

    test('rejects (instead of hanging) when the image cannot be drawn, and stores nothing', async () => {
        const { store, blobs, image } = makeTestInlayStore()
        image.next = new Error('cannot draw')
        await expect(store.postInlayAsset({ name: 'bad.png', data: new Uint8Array([0]) })).rejects.toThrow('cannot draw')
        expect(blobs.map.size).toBe(0)
    })
})

describe('writeInlayImage', () => {
    test('stores image asset with correct metadata and returns id', async () => {
        const { store, blobs, image } = makeTestInlayStore()
        image.next = { png: new Uint8Array([7, 7]), width: 200, height: 100 }

        const result = await store.writeInlayImage(new Uint8Array([1]), { name: 'photo.jpg', ext: 'jpg', id: 'custom-id' })

        expect(result).toBe('custom-id')
        expect(decodeInlayAsset(blobs.map.get('inlay/custom-id')!)).toEqual({
            data: { data: new Uint8Array([7, 7]), type: 'image/png' },
            ext: 'png', height: 100, name: 'photo.jpg', type: 'image', width: 200,
        })
    })

    test('generates uuid when no id is provided, and uses it as the name', async () => {
        const { store, blobs } = makeTestInlayStore()
        const result = await store.writeInlayImage(new Uint8Array([1]))
        expect(result).toBe('test-uuid-1234')
        expect(decodeInlayAsset(blobs.map.get('inlay/test-uuid-1234')!).name).toBe('test-uuid-1234')
    })

    test('stores null data when the port gives no png (원본 toBlob 이 null)', async () => {
        const { store, blobs, image } = makeTestInlayStore()
        image.next = { png: null, width: 0, height: 0 }
        await store.writeInlayImage(new Uint8Array([1]), { id: 'z' })
        expect(decodeInlayAsset(blobs.map.get('inlay/z')!)).toEqual({ data: null, ext: 'png', height: 0, name: 'z', type: 'image', width: 0 })
    })

    test('does not generate an id before the image is read (원본 113 은 그림을 읽은 뒤)', async () => {
        let uuidCalls = 0
        const { image, blobs } = makeTestInlayStore()
        const store = createInlayStore({ blobs, image: image.processor, ids: { uuid: () => (uuidCalls++, 'u') } })
        image.next = new Error('nope')
        await expect(store.writeInlayImage(new Uint8Array([1]))).rejects.toThrow('nope')
        expect(uuidCalls).toBe(0)
    })
})

describe('createInlayFromData', () => {
    test('creates an image inlay from a data URI string', async () => {
        const { store, blobs, image } = makeTestInlayStore()
        const result = await store.createInlayFromData('data:image/png;base64,aGVsbG8=')

        expect(result).toBe('test-uuid-1234')
        expect(image.calls).toEqual([bytes('hello')])
        expect(decodeInlayAsset(blobs.map.get('inlay/test-uuid-1234')!)).toMatchObject({ ext: 'png', name: 'test-uuid-1234', type: 'image' })
    })

    test('decodes percent-encoded (non base64) data URIs', async () => {
        const { store, image } = makeTestInlayStore()
        await store.createInlayFromData('data:text/plain,a%20b')
        expect(image.calls).toEqual([bytes('a b')])
    })

    test('creates an image inlay from raw bytes with the given name', async () => {
        const { store, blobs, image } = makeTestInlayStore()
        const data = new Uint8Array([0x89, 0x50])
        const result = await store.createInlayFromData(data, 'gen.png')

        expect(result).toBe('test-uuid-1234')
        expect(image.calls).toEqual([data])
        expect(decodeInlayAsset(blobs.map.get('inlay/test-uuid-1234')!)).toMatchObject({ name: 'gen.png', type: 'image' })
    })

    test('rejects when raw bytes cannot be decoded', async () => {
        const { store, blobs, image } = makeTestInlayStore()
        image.next = new Error('sharp failed')
        await expect(store.createInlayFromData(new Uint8Array([0x00, 0x01]))).rejects.toThrow(/Failed to decode/)
        expect(blobs.map.size).toBe(0)
    })

    test('rejects instead of hanging when the image cannot be decoded', async () => {
        const { store, blobs } = makeTestInlayStore()
        await expect(store.createInlayFromData('data:bad-image')).rejects.toThrow(/Failed to decode/)
        expect(blobs.map.size).toBe(0)
    })

    test('rejects strings that are not data URIs', async () => {
        const { store, blobs } = makeTestInlayStore()
        await expect(store.createInlayFromData('https://example.com/x.png')).rejects.toThrow(/must be an image data URI/)
        expect(blobs.map.size).toBe(0)
    })
})

describe('saveInlayedSignature', () => {
    test('stores the signature as JSON text with type signature (원본 170-178)', async () => {
        const { store } = makeTestInlayStore()
        const sig = { signatures: [{ type: 'text' as const, content: 'c' }], sourceFormat: 5 as never, source: 'm' }
        expect(await store.saveInlayedSignature('sig1', sig)).toBe('sig1')
        expect(await store.getInlayAsset('sig1')).toEqual({ name: 'sig1', data: JSON.stringify(sig), ext: 'json', type: 'signature' })
    })
})

describe('writeInlayImageFromSrc', () => {
    test('rejects sources that are not data URIs', async () => {
        const { store } = makeTestInlayStore()
        await expect(store.writeInlayImageFromSrc('https://example.com/x.png')).rejects.toThrow(/Failed to decode/)
    })
})

describe('reencodeImage', () => {
    test('delegates to the image port', async () => {
        const { store } = makeTestInlayStore()
        const img = new Uint8Array([5])
        expect(await store.reencodeImage(img)).toBe(img)
    })
})

describe('set -> get round-trip', () => {
    test('preserves metadata through setInlayAsset -> getInlayAsset', async () => {
        await fc.assert(
            fc.asyncProperty(
                fc.string({ minLength: 1, maxLength: 20 }),
                fc.string({ minLength: 1, maxLength: 30 }),
                fc.string({ minLength: 1, maxLength: 5 }),
                fc.nat({ max: 5000 }),
                fc.nat({ max: 5000 }),
                async (id, name, ext, width, height) => {
                    const { store } = makeTestInlayStore()
                    await store.setInlayAsset(id, { data: { data: bytes('data'), type: 'application/octet-stream' }, ext, height, width, name, type: 'image' })

                    const result = await store.getInlayAsset(id)
                    expect(result).toMatchObject({ data: expect.any(String), ext, height, width, name, type: 'image' })
                },
            ),
        )
    })
})

describe('set -> remove -> get', () => {
    test('asset is always null after removal', async () => {
        await fc.assert(
            fc.asyncProperty(fc.string({ minLength: 1, maxLength: 20 }), async (id) => {
                const { store } = makeTestInlayStore()
                await store.setInlayAsset(id, { data: { data: bytes('x'), type: '' }, ext: 'png', height: 1, width: 1, name: 'tmp.png', type: 'image' })
                expect(await store.getInlayAsset(id)).not.toBeNull()

                await store.removeInlayAsset(id)
                expect(await store.getInlayAsset(id)).toBeNull()
            }),
        )
    })
})
