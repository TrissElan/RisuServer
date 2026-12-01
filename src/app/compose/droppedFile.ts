// 끌어다 놓은 파일 하나를 가져온다. 원본: reference/src/App.svelte:74-104 (ondrop 의 .risup, .risum, 그 밖 분기)
// 가져오는 일은 src/app/import 의 사용 사례가 한다. 여기서는 서버의 값을 묶어 넘기는 연결만 한다.
import { importDroppedFile } from '../import'
import type { DroppedFile } from '../session/appActions'
import type { Session } from '../session/session'
import { createAssetSaver } from './assetSaver'
import type { ServerContext } from './context'

export function createDroppedFileImporter(server: ServerContext): (session: Session, file: DroppedFile) => Promise<void> {
    const saveAsset = createAssetSaver({ blobStore: server.deps.blobStore, ids: server.deps.ids })

    return (session, file) => importDroppedFile({
        db: server.getDb(),
        presetTemplate: server.presetTemplate,
        dialog: session.dialog,
        lang: server.getLanguage(),
        saveAsset: (data) => saveAsset(data),
        sleep: (ms) => server.deps.timers.sleep(ms),
        newId: () => server.deps.ids.uuid(),
        notifyDatabaseChanged: (field) => {
            server.markDatabaseChanged(session)
            server.sessions.notifyDatabaseChanged(field)
        },
    }, file)
}
