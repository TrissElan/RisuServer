// 보관 항목을 BlobStore 에 압축해서 넣고 빼는 곳. 원본의 Node 서버판 경로(isNodeServer 참)를 따른다.
// 원본의 계정(forageStorage.isAccount) 갈래는 Risu 계정 동기화라서 뺀다. 계정이 없을 때의 동작과 같다.
import { compress as fflateCompress, decompress as fflateDecompress } from 'fflate'
import type { BlobStore } from '../../ports/blobStore'
import type { Clock } from '../../ports/clock'
import type { Logger } from '../../ports/logger'
import type { ColdStorageStore } from './types'

const PREFIX = 'coldstorage/'

// 원본: reference/src/ts/process/coldstorage.svelte.ts:32-41
async function decompress(data: Uint8Array) {
    return new Promise<Uint8Array>((resolve, reject) => {
        fflateDecompress(data, (err, decompressed) => {
            if (err) {
                return reject(err)
            }
            resolve(decompressed)
        })
    })
}

// 원본에 없음. 조립. 묶는 원본: reference/src/ts/process/coldstorage.svelte.ts:43-320 (getColdStorageItem 43, setColdStorageItem 160, listColdStorageItems 207, removeColdStorageItems 272)
export function createColdStorageStore(deps: { blobStore: BlobStore, clock: Clock, logger: Logger }): ColdStorageStore {
    const { blobStore, clock, logger } = deps

    // 원본: reference/src/ts/process/coldstorage.svelte.ts:116-132
    // gzip 머리에 적히는 시각은 fflate 가 Date.now() 로 넣게 두지 않고 Clock 의 값을 넘긴다.
    async function compressColdStorageValue(value: any): Promise<Uint8Array | null> {
        try {
            //JSON.stringify(undefined) is undefined, which would be stored as an empty, unparseable payload
            const json = JSON.stringify(value) ?? 'null'
            return await (new Promise<Uint8Array>((resolve, reject) => {
                fflateCompress(new TextEncoder().encode(json), { mtime: clock.now() }, (err, result) => {
                    if (err) {
                        return reject(err)
                    }
                    resolve(result)
                })
            }))
        } catch (error) {
            logger.error('Cold storage compression failed:', error)
            return null
        }
    }

    return {
        // 원본: reference/src/ts/process/coldstorage.svelte.ts:43-83 (isNodeServer 갈래)
        async get(key: string) {
            try {
                const f = await blobStore.get(PREFIX + key)
                if (!f) {
                    return null
                }
                const text = new TextDecoder().decode(await decompress(new Uint8Array(f)))
                return JSON.parse(text)
            }
            catch (error) {
                return null
            }
        },

        // 원본: reference/src/ts/process/coldstorage.svelte.ts:160-179 (isNodeServer 갈래)
        async set(key: string, value: any): Promise<boolean> {
            const compressed = await compressColdStorageValue(value)
            if (!compressed) {
                return false
            }

            try {
                await blobStore.set(PREFIX + key, compressed)
                return true
            } catch (error) {
                logger.error('Cold storage node write failed:', error)
                return false
            }
        },

        // 원본: reference/src/ts/process/coldstorage.svelte.ts:222-228 (isNodeServer 갈래)
        async list() {
            const fullKeys = await blobStore.keys(PREFIX)
            const keys = fullKeys.filter(k => k.startsWith(PREFIX)).map(k => k.replace(PREFIX, ''))
            return {
                items: keys
            }
        },

        // 원본: reference/src/ts/process/coldstorage.svelte.ts:291-299 (isNodeServer 갈래)
        async remove(keys: string[]) {
            for (const k of keys) {
                try {
                    await blobStore.remove(PREFIX + k)
                } catch (error) {
                    logger.error(error)
                }
            }
        },
    }
}
