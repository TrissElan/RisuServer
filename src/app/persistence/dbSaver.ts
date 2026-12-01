// 바뀐 데이터베이스를 세이브 파일로 저장하는 반복 작업.
// 원본은 브라우저가 이 반복을 돌렸다. 서버판은 서버가 돌리므로 브라우저 탭이 닫혀도 계속 돈다.
import type { Database } from '../../domain/database'
import { RisuSaveEncoder } from '../../formats/save/encoder'
import type { SaveKVStore } from '../../formats/save/saveKV'
import type { BlobStore } from '../../ports/blobStore'
import type { Clock } from '../../ports/clock'
import type { Logger } from '../../ports/logger'
import type { Store } from '../../ports/store'
import type { UserDialog } from '../../ports/userDialog'
import { Mutex } from '../../shared/mutex'
import { createChangeTracker, type ChangeTimers, type ChangeTracker } from './changeTracker'
import { databaseKey, dbBackupKey, getDbBackups } from './dbBackups'
import { createRemoteFilesFromBlobStore } from './remoteFiles'

export interface DbSaverDeps {
    /** 지금 쓰는 데이터베이스(원본의 DBState.db). 백업에서 되살리면 다른 객체로 바뀔 수 있어 매번 읽는다 */
    db: Store<Database | null>
    blobStore: BlobStore
    kv: SaveKVStore
    clock: Clock
    /** 원본의 sleep(ms) */
    sleep(ms: number): Promise<void>
    timers: ChangeTimers
    dialog: UserDialog
    logger: Logger
    stores: {
        /** 원본: reference/src/ts/globalApi.svelte.ts:282 saving.state */
        saving: Store<boolean>
    }
    /**
     * remote 파일 존재를 이미 확인한 캐릭터 id 집합. 인코더를 다시 만들어도 같은 집합을 쓴다.
     * 없으면 이 저장기 하나가 한 집합을 들고 쓴다.
     */
    checkedRemoteExistence?: Set<string>
}

export interface DbSaver {
    /** 데이터를 바꾸는 쪽이 부르는 변경 알림 */
    changes: Pick<ChangeTracker, 'markRoot' | 'markCharacter' | 'markBotPresets' | 'markModules' | 'markLoadouts' | 'markPlugins' | 'markPluginCustomStorage'>
    /** 인코더를 처음 만들고 저장 반복을 시작한다. 인코더를 만드는 데까지 기다리고, 반복은 뒤에서 돈다 */
    start(): Promise<void>
    /** 반복을 멈추고 저장 중이던 것이 끝나길 기다린다. 멈춘 뒤 start 를 다시 부를 수 있다 */
    stop(): Promise<void>
    /** 디바운스를 기다리지 않고 지금 바뀐 것을 저장한다 */
    flush(): Promise<void>
    /** 원본의 requiresFullEncoderReload.state = true */
    requestFullEncoderReload(): void
}

// 원본: reference/src/ts/globalApi.svelte.ts:294-497 (saveDb). Node 서버판 갈래만 옮겼다.
export function createDbSaver(deps: DbSaverDeps): DbSaver {
    const { blobStore, kv, clock, sleep, dialog, logger, stores } = deps
    const tracker = createChangeTracker(deps.timers)
    const checkedRemoteExistence = deps.checkedRemoteExistence ?? new Set<string>()
    const remoteFiles = createRemoteFilesFromBlobStore(blobStore)
    const lock = new Mutex()

    let encoder: RisuSaveEncoder | null = null
    //반복마다 세대 번호를 둔다. stop 이나 start 가 번호를 올리면 옛 반복은 다음 확인 때 스스로 끝난다
    let generation = 0
    let running = false
    let fullReloadRequested = false
    let savetrys = 0

    function newEncoder() {
        return new RisuSaveEncoder({ remoteFiles, checkedRemoteExistence, log: logger })
    }

    /**
     * 반복 한 번. 쉬어야 하는 시간(ms)을 돌려준다. 0 이면 바로 다음 반복이다.
     * settle 이 거짓이면 저장한 뒤 쉬는 500ms 를 건너뛴다(flush).
     */
    // 원본: reference/src/ts/globalApi.svelte.ts:412-496 (while 한 바퀴)
    async function iterate(settle: boolean): Promise<number> {
        //SaveKV is not reactive: it reports its own changes
        if (!tracker.isChanged() && !kv.hasDirty()) {
            return 500
        }

        stores.saving.set(true)
        tracker.clearChanged()
        let kvDirty: string[] = []
        try {
            if (fullReloadRequested || !encoder) {
                const current = deps.db.get()
                if (!current) {
                    throw new Error('Database is not loaded')
                }
                encoder = newEncoder()
                await encoder.init(current, {
                    compression: false,
                    skipRemoteSavingOnCharacters: false,
                    kv,
                })
                fullReloadRequested = false
            }

            const toSave = tracker.takeChanges()
            const db = deps.db.get()
            if (!db || !db.characters) {
                // 원본은 여기서 saving.state 를 되돌리지 않고 넘어간다
                return 1000
            }

            kvDirty = kv.takeDirty()
            toSave.kv = kvDirty
            await encoder.set(db, toSave)
            const encoded = encoder.encode()
            if (!encoded) {
                kv.markDirty(kvDirty)
                return 1000
            }
            const dbData = new Uint8Array(encoded)

            await blobStore.set(databaseKey, dbData)
            await blobStore.set(dbBackupKey(clock.now()), dbData)
            await getDbBackups(blobStore)
            savetrys = 0
            if (settle) {
                await sleep(500)
            }
        } catch (error) {
            //the KV blocks were not written; encode them again on the next attempt
            kv.markDirty(kvDirty)
            savetrys += 1
            if (savetrys > 4) {
                dialog.alertError(error as Error)
            }
            else {
                logger.error(error)
            }
            stores.saving.set(false)
            return 0
        }

        stores.saving.set(false)
        return 0
    }

    let loop: Promise<void> | null = null
    let current: Promise<number> | null = null

    async function runLoop(myGen: number) {
        const alive = () => myGen === generation && running
        await sleep(1000)
        while (alive()) {
            const mine = lock.runExclusive(() => iterate(true))
            current = mine
            const wait = await mine
            if (current === mine) {
                current = null
            }
            if (wait > 0 && alive()) {
                await sleep(wait)
            }
        }
    }

    return {
        changes: tracker,
        async start() {
            if (running) {
                return
            }
            const db = deps.db.get()
            if (!db) {
                throw new Error('Database is not loaded')
            }
            running = true
            generation += 1
            const myGen = generation
            //새 인코더가 만들어지므로 전체 다시 쓰기 요청은 필요 없어진다
            fullReloadRequested = false
            try {
                const first = newEncoder()
                await first.init(db, { compression: false, kv })
                if (myGen !== generation) {
                    return
                }
                encoder = first
            } catch (error) {
                if (myGen === generation) {
                    running = false
                }
                throw error
            }
            tracker.markAllAtStart()
            loop = runLoop(myGen)
            loop.catch((error) => dialog.alertError(error as Error))
        },
        async stop() {
            running = false
            generation += 1
            if (current) {
                await current.catch(() => undefined)
            }
        },
        async flush() {
            if (!encoder) {
                return
            }
            await lock.runExclusive(async () => {
                tracker.forceChanged()
                await iterate(false)
            })
        },
        requestFullEncoderReload() {
            fullReloadRequested = true
        },
    }
}
