// 설정의 계정·파일 쪽(원본 reference/src/lib/Setting/Pages/UserSettings.svelte)의 이벤트 핸들러에 해당하는 동작.
//
// 원본 핸들러 → 동작
//   '로컬 백업 저장' 단추 onclick (alertConfirm(backupConfirm) 뒤 SaveLocalBackup(). 47-55행)                         → saveBackupLocal
//   '부분 로컬 백업 저장' 단추 onclick (확인 뒤 SavePartialLocalBackup(). 56-64행)                                    → savePartialLocalBackup
//   '로컬 백업 불러오기' 단추 onclick (확인 둘 뒤 LoadLocalBackup(). 65-73행)                                         → loadBackupLocal
//   '내부 백업 불러오기' 단추 onclick (확인 둘 뒤 loadInternalBackup(). 74-82행)                                      → loadInternalBackup
//   '안 쓰는 보관 데이터 지우기' 단추 onclick (확인 뒤 cleanColdStorage(). 92-100행)                                   → cleanColdStorage
//   '데이터셋으로 내보내기' 단추 onclick={exportAsDataset} (133행)                                                    → exportAsDataset (src/app/storage/exportAsDataset.ts)
//
// 제외하는 기능(AGENTS.md 원본과 다르게 가는 것 > 제외하는 기능)
//   Google Drive 백업: 원본 101-132행의 '백업 저장'·'백업 불러오기' 단추(checkDriver)는 옮기지 않았다.
//   Risu 계정 동기화: 원본 83-90행의 {:else} 갈래('자동 서버 백업 불러오기', loadRisuAccountBackup)와 계정 영역의 로그아웃·계정 정보·동기화 체크 칸, 쪽의 svelte:window onmessage(18-45행),
//     로그인 창(189-194행)은 옮기지 않았다. 계정이 없을 때 원본이 그리는 모습(글 하나와 Login 단추)만 그리고 Login 단추는 동작이 없다.
//   Kei 백업: 이 쪽에 단추가 없다.
//
// 로컬 백업 암호키(AGENTS.md 바꾸는 기능 > 로컬 백업 파일의 암호키): 원본은 운영자 서버에서 키를 받아 왔다. 서버판은 저장할 때 원본 Node 서버판대로 암호화하지 않고 키를 묻지 않는다.
// 암호화된 파일(encryption.risudat 가 있는 백업)을 불러올 때만, 키가 필요해지는 자리에서 사용자에게 직접 묻는다(빈 글이면 키가 없는 것으로 다룬다).
// 문구가 언어 표에 없어 영어 글로 묻는다.
// 불러온 뒤의 다시 불러오기(AGENTS.md 연결할 때 지킬 것)는 loadLocalBackup 이 localBackupDeps.reloadApp 으로 한다.
//
// 파일을 받아 내려 주는 일과 고르는 일은 브라우저의 일이라 deps 가 받는다(연결하는 쪽이 그 세션의 브라우저로 이어 준다).
import type { LocalBackupDeps } from '../../../../backup/types'
import { loadLocalBackup } from '../../../../backup/loadLocalBackup'
import { saveLocalBackup, savePartialLocalBackup } from '../../../../backup/saveLocalBackup'
import type { Logger } from '../../../../../ports/logger'
import type { LanguageTable } from '../../../../../shared/lang'
import type { ActionRegistry } from '../../../../session/actions'
import type { Session } from '../../../../session/session'
import type { ByteSink, ByteSource } from '../../../../shared/fileTransfer'
import { parseNone } from '../../../core/args'

export const USER_SETTINGS = 'lib/Setting/Pages/UserSettings.svelte'

export const USER_SETTINGS_ACTION = {
    saveBackupLocal: `${USER_SETTINGS}#saveBackupLocal`,
    savePartialLocalBackup: `${USER_SETTINGS}#savePartialLocalBackup`,
    loadBackupLocal: `${USER_SETTINGS}#loadBackupLocal`,
    loadInternalBackup: `${USER_SETTINGS}#loadInternalBackup`,
    cleanColdStorage: `${USER_SETTINGS}#cleanColdStorage`,
    exportAsDataset: `${USER_SETTINGS}#exportAsDataset`,
} as const

export interface UserSettingsActionDeps {
    logger: Logger
    getLanguage: () => LanguageTable
    // 로컬 백업이 바깥에서 받는 것(ServerContext.localBackupDeps 와 같다). 알림창은 동작을 일으킨 세션의 것으로 바꿔 쓴다.
    localBackupDeps: () => LocalBackupDeps
    // 백업 파일을 받을 곳을 연다(원본 LocalWriter.init: 브라우저가 'Binary.bin' 을 내려받는다). 열지 못하면 null.
    openBackupSink: (session: Session) => Promise<ByteSink | null>
    // 백업 파일을 고른다(원본 LoadLocalBackup 의 input type=file accept='.bin'). 고르지 않았으면 null.
    pickBackupSource: (session: Session) => Promise<ByteSource | null>
    // 원본 loadInternalBackup(src/app/persistence/loadInternalBackup.ts). 알림창과 시간 표시는 그 세션의 것으로 묶어 부른다.
    loadInternalBackup: (session: Session) => Promise<void>
    // 원본 cleanColdStorage(src/engine/coldstorage/clean.ts). 알림창은 그 세션의 것으로 묶어 부른다.
    cleanColdStorage: (session: Session) => Promise<void>
    // 원본 exportAsDataset(src/app/storage/exportAsDataset.ts). DB, 알림창, 내려받기는 그 세션의 것으로 묶어 부른다. 주지 않으면 이 동작은 '아직 연결되지 않음' 으로 끝난다.
    exportAsDataset?: (session: Session) => Promise<void>
}

const ENCRYPTION_KEY_ON_LOAD = 'Encryption key of the backup (leave empty if the backup is not encrypted)'

export function registerUserSettingsActions(registry: ActionRegistry, deps: UserSettingsActionDeps): void {
    const A = USER_SETTINGS_ACTION
    const backupDeps = (session: Session): LocalBackupDeps => ({ ...deps.localBackupDeps(), dialog: session.dialog })

    // 원본 47-55행
    registry.register<null, null>({
        name: A.saveBackupLocal,
        parseArgs: parseNone,
        parseInput: parseNone,
        touchesDatabase: false,
        async run({ session }) {
            if (await session.dialog.alertConfirm(deps.getLanguage().backupConfirm)) {
                await saveLocalBackup(backupDeps(session), { openSink: () => deps.openBackupSink(session) })
            }
        },
    })

    // 원본 56-64행
    registry.register<null, null>({
        name: A.savePartialLocalBackup,
        parseArgs: parseNone,
        parseInput: parseNone,
        touchesDatabase: false,
        async run({ session }) {
            if (await session.dialog.alertConfirm(deps.getLanguage().backupConfirm)) {
                await savePartialLocalBackup(backupDeps(session), { openSink: () => deps.openBackupSink(session) })
            }
        },
    })

    // 원본 65-73행. 불러오기가 끝나면 백업 쪽이 앱을 다시 불러온다(DB 가 바뀐다).
    registry.register<null, null>({
        name: A.loadBackupLocal,
        parseArgs: parseNone,
        parseInput: parseNone,
        async run({ session, notifyDatabaseChanged }) {
            const language = deps.getLanguage()
            if ((await session.dialog.alertConfirm(language.backupLoadConfirm)) && (await session.dialog.alertConfirm(language.backupLoadConfirm2))) {
                const source = await deps.pickBackupSource(session)
                if (!source) {
                    return
                }
                await loadLocalBackup(backupDeps(session), {
                    source,
                    askEncryptionKey: async () => {
                        const k = await session.dialog.alertInput(ENCRYPTION_KEY_ON_LOAD)
                        return k === '' ? undefined : k
                    },
                })
                notifyDatabaseChanged()
            }
        },
    })

    // 원본 74-82행
    registry.register<null, null>({
        name: A.loadInternalBackup,
        parseArgs: parseNone,
        parseInput: parseNone,
        async run({ session, notifyDatabaseChanged }) {
            const language = deps.getLanguage()
            if ((await session.dialog.alertConfirm(language.backupLoadConfirm)) && (await session.dialog.alertConfirm(language.backupLoadConfirm2))) {
                await deps.loadInternalBackup(session)
                notifyDatabaseChanged()
            }
        },
    })

    // 원본 92-100행
    registry.register<null, null>({
        name: A.cleanColdStorage,
        parseArgs: parseNone,
        parseInput: parseNone,
        async run({ session, notifyDatabaseChanged }) {
            if (await session.dialog.alertConfirm(deps.getLanguage().cleanColdStorageConfirm)) {
                await deps.cleanColdStorage(session)
                notifyDatabaseChanged()
            }
        },
    })

    // 원본 133행
    registry.register<null, null>({
        name: A.exportAsDataset,
        parseArgs: parseNone,
        parseInput: parseNone,
        touchesDatabase: false,
        async run({ session }) {
            if (!deps.exportAsDataset) {
                throw new Error('아직 연결되지 않음: exportAsDataset (원본 reference/src/ts/storage/exportAsDataset.ts)')
            }
            await deps.exportAsDataset(session)
        },
    })
}
