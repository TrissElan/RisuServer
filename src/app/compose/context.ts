// 조립 안에서 파일들이 함께 쓰는 서버 전체의 것(서버에 하나인 것).
// 서버에 하나인 것: DB, 저장기, 요청 기록, 플러그인, 서버 알림창. 세션마다 다른 것(선택된 캐릭터, 스토어, UserDialog, ClientInfo, 언어 표)은 sessionEngine.ts 가 만든다.
import type { botPreset } from '../../domain/botpreset'
import type { Database } from '../../domain/database'
import type { SaveKVStore } from '../../formats/save/saveKV'
import type { Store } from '../../ports/store'
import type { UserDialog } from '../../ports/userDialog'
import type { LanguageTable } from '../../shared/lang'
import type { LocalBackupDeps } from '../backup/types'
import type { DbSaver } from '../persistence/dbSaver'
import type { Session } from '../session/session'
import type { SessionManager } from '../session/sessionManager'
import type { SharedStores } from '../session/sharedStores'
import type { FetchLogStore } from './fetchLog'
import type { AppDeps, BrowserLink } from './types'

export interface ServerContext {
    readonly deps: AppDeps
    // 서버에 하나인 DB(원본의 DBState.db). 읽기 전이면 null. 백업을 되살리면 다른 객체로 바뀔 수 있어 쓰는 쪽은 매번 읽는다.
    readonly db: Store<Database | null>
    // 읽기 전이면 던진다
    getDb(): Database
    getLanguage(): LanguageTable
    readonly kv: SaveKVStore
    // 프리셋 틀. normalizeDatabase, 세이브 디코더, 프리셋 가져오기에 같은 객체를 넘긴다(AGENTS.md "연결할 때 지킬 것").
    readonly presetTemplate: botPreset
    readonly sessions: SessionManager
    readonly shared: SharedStores
    // 서버가 스스로 하는 일의 알림창(가장 최근에 쓰인 세션으로 간다)
    readonly dialog: UserDialog
    readonly fetchLog: FetchLogStore
    readonly saver: DbSaver
    // 가장 최근에 쓰인 세션
    activeSession(): Session | undefined
    browserOf(sessionId: string): BrowserLink
    // 원본은 $state 로 DB 가 바뀐 것을 알아채 저장 시점을 정했다(reference/src/ts/globalApi.svelte.ts:317-407). 서버판은 DB 를 바꿀 수 있는 일(동작, 채팅 보내기, 트리거, Lua)이 끝날 때 부른다.
    // 모든 저장 블록(루트 설정, 선택된 캐릭터·채팅, 프리셋, 모듈, 로드아웃, 플러그인)을 저장 대상으로 올린다. session 이 없으면 가장 최근에 쓰인 세션의 선택을 쓴다.
    markDatabaseChanged(session?: Session): void
    markCharacterChanged(session: Session, kind: 'chat' | 'character'): void
    // 로컬 백업(loadLocalBackup 등)이 받는 것. 처음 실행과 같은 db·저장소·kv·시계·알림창·기록기·프리셋 틀을 넘기고, reloadApp 은 저장기를 멈췄다 다시 시작하며 앱을 처음부터 다시 불러오는 것이다.
    localBackupDeps(): LocalBackupDeps
    // HypaV3 요약 진행 표시(원본: hypaV3ProgressStore). 요약을 시작한 세션에 보인다.
    setHypaProgress(session: Session, progress: { open: boolean, miniMsg: string, msg: string, subMsg: string }): void
}
