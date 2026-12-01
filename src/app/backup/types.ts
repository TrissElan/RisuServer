// 로컬 백업이 바깥에서 받는 것들의 모양.
import type { botPreset } from '../../domain/botpreset'
import type { Database } from '../../domain/database'
import type { SaveKVStore } from '../../formats/save/saveKV'
import type { ColdStorageDeps } from '../../engine/coldstorage/types'
import type { BlobStore } from '../../ports/blobStore'
import type { Clock } from '../../ports/clock'
import type { Logger } from '../../ports/logger'
import type { Store } from '../../ports/store'
import type { UserDialog } from '../../ports/userDialog'
import type { LanguageTable } from '../../shared/lang'

export interface LocalBackupDeps {
    /** 지금 쓰는 데이터베이스(원본의 DBState.db). 불러오면 이 값이 바뀐다. */
    db: Store<Database | null>
    /** 에셋(assets/...png)과 세이브 파일(database/database.bin)이 들어 있는 곳. 원본의 forageStorage */
    blobStore: BlobStore
    kv: SaveKVStore
    clock: Clock
    dialog: UserDialog
    logger: Logger
    /** 프리셋 틀. normalizeDatabase, 세이브 디코더, 프리셋 가져오기에 같은 객체를 넘긴다. */
    presetTemplate: botPreset
    /** 채팅 보관(cold storage). 원본의 coldstorage.svelte.ts 가 하던 일 */
    coldStorage: Pick<ColdStorageDeps, 'store' | 'pluginStorage'>
    /** 원본의 모듈 전역 `language`. 알림을 띄우는 그때의 언어 표를 읽는다. */
    getLanguage(): LanguageTable
    /** 원본의 requiresFullEncoderReload.state = true */
    requestFullEncoderReload(): void
    /** 원본의 `location.search = ''` (불러온 뒤 앱을 다시 띄워 처음부터 다시 불러온다). src/app/persistence/reloadApp 을 연결하는 쪽이 묶어 넘긴다 */
    reloadApp(): Promise<void>
}
