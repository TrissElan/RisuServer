// 데이터베이스가 쓰지 않는 에셋 파일과, 오래 안 쓴 remote 블록 파일을 지운다.
import type { Database } from '../../domain/database'
import type { BlobStore } from '../../ports/blobStore'
import type { Clock } from '../../ports/clock'

export interface CleanChunksDeps {
    blobStore: BlobStore
    clock: Clock
    /**
     * 데이터베이스가 쓰는 에셋의 이름 목록(basename). 원본의 getUncleanables(db) (reference/src/ts/globalApi.svelte.ts:1066).
     * 에셋 영역의 일이라 받는다.
     */
    getUncleanables(db: Database): Promise<string[]>
}

// 원본: reference/src/ts/globalApi.svelte.ts:1060-1064 (backslash 를 '/' 로 바꾸고 마지막 조각)
function getBasename(data: string) {
    const splited = data.replace(/\\/g, '/').split('/');
    return splited[splited.length - 1];
}

// 원본: reference/src/ts/bootstrap.ts:524-651 (Node 서버판 갈래: 605-650)
export async function cleanChunks(
    deps: CleanChunksDeps,
    db: Database,
    options: { cleanColdStorage?: boolean } = {},
) {
    const { blobStore, clock } = deps
    const cleanColdStorage = options.cleanColdStorage ?? false
    if (db.account?.useSync) {
        return
    }
    if (db.coldstorage && !cleanColdStorage) {
        return
    }

    const uncleanable = new Set(await deps.getUncleanables(db))
    const indexes = await blobStore.keys()
    const characterIds = new Set<string>(
        db.characters.map((v) => v.chaId)
    )
    for (const asset of indexes) {
        if (asset.startsWith('assets/')) {
            const n = getBasename(asset)
            if (!uncleanable.has(n)) {
                await blobStore.remove(asset)
            }
        }
        else if (asset.endsWith('.meta')) {
            continue
        }
        else if (asset.startsWith('remotes/')) {
            const name = getBasename(asset).slice(0, -10) //remove .local.bin
            const exists = characterIds.has(name)
            if (!exists) {
                let okayToDelete = false
                try {
                    const metaPath = asset + '.meta'
                    const metaExists = (await blobStore.keys()).includes(metaPath)
                    if (metaExists) {
                        const metaData = await blobStore.get(metaPath)
                        const metaJson = JSON.parse(new TextDecoder().decode(metaData as Uint8Array))
                        const lastUsed = metaJson.lastUsed as number
                        if (clock.now() - lastUsed > 1000 * 60 * 60 * 24 * 7) { //not used for 7 days
                            okayToDelete = true
                        }
                    }
                    else {
                        //write meta for next time
                        const metaJson = {
                            lastUsed: clock.now()
                        }
                        await blobStore.set(metaPath, new TextEncoder().encode(JSON.stringify(metaJson)))
                    }
                } catch (error) { }
                if (okayToDelete) {
                    await blobStore.remove(asset)
                }
            }
        }
    }
}
