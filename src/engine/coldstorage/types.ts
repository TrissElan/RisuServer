// 채팅 보관이 바깥에서 받는 것들의 모양.
import type { Clock } from '../../ports/clock'
import type { IdGenerator } from '../../ports/id'
import type { Logger } from '../../ports/logger'
import type { UserDialog } from '../../ports/userDialog'
import type { LanguageTable } from '../../shared/lang'

// 원본: reference/src/ts/process/coldstorage.svelte.ts:43-114, 160-205, 207-250, 272-320
// (Node 서버판 경로. 키마다 'coldstorage/<키>' 이름의 압축된 JSON 한 덩어리)
export interface ColdStorageStore {
    // 없거나 읽을 수 없으면 null
    get(key: string): Promise<any>
    // 성공하면 참. 실패는 던지지 않고 거짓
    set(key: string, value: any): Promise<boolean>
    list(): Promise<{ items: string[] }>
    remove(keys: string[]): Promise<void>
}

// 원본: reference/src/ts/process/pluginStorageStore.ts 의 PluginStorageStore 중 채팅 보관이 부르는 메서드.
// 플러그인 저장소 자체는 플러그인 영역의 일이고, 여기서는 이 모양만 받는다.
export interface ColdPluginStorage {
    // 원본: pluginStorageStore.ts:124 (load)
    load(): Promise<void>
    // 원본: pluginStorageStore.ts:147
    needsMigration(): boolean
    // 원본: pluginStorageStore.ts:160
    migrate(onProgress: (message: string | null) => void): Promise<void>
    // 원본: pluginStorageStore.ts:434
    flush(): Promise<void>
    // 원본: pluginStorageStore.ts:527
    referencedIds(storage: { [key: string]: unknown } | undefined | null): Promise<string[]>
    // 원본: pluginStorageStore.ts:543
    protectedIds(): string[]
}

export interface ColdStorageDeps {
    store: ColdStorageStore
    clock: Clock
    ids: IdGenerator
    dialog: UserDialog
    logger: Logger
    // 원본: reference/src/lang/index.ts:10 (모듈 전역 language). 알림을 띄우는 그때의 언어 표를 읽는다.
    getLanguage(): LanguageTable
    pluginStorage: ColdPluginStorage
    // 원본의 requiresFullEncoderReload.state = true (reference/src/ts/globalApi.svelte.ts:291)
    requestFullEncoderReload(): void
    // 지금 쓰고 있는 DB 객체. 원본의 DBState.db. 백업 모으기가 받은 db 와 같은 객체인지 비교하는 데 쓴다.
    liveDb: object
}
