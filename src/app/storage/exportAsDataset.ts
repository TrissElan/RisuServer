// 데이터셋으로 내보내기. 모든 캐릭터(그룹 제외)의 채팅마다 한 줄씩 담은 dataset.json 을 내려 받게 한다.
import type { Database } from '../../domain/database'
import type { UserDialog } from '../../ports/userDialog'
import { BrowserBuffer } from '../../shared/browserBuffer'
import type { LanguageTable } from '../../shared/lang'
import type { DownloadFile } from '../shared/fileTransfer'

export interface ExportAsDatasetDeps {
    // 원본의 getDatabase()
    db: Pick<Database, 'characters'>
    dialog: Pick<UserDialog, 'alertNormal'>
    lang: Pick<LanguageTable, 'successExport'>
    // 원본: reference/src/ts/globalApi.svelte.ts:69 (downloadFile). 그 동작을 일으킨 세션의 브라우저로 내려 준다.
    downloadFile(file: DownloadFile): Promise<void>
}

// 원본: reference/src/ts/storage/exportAsDataset.ts:6-28
// 원본은 선택된 캐릭터를 쓰지 않는다(모든 캐릭터를 돈다). 그래서 선택된 캐릭터를 받지 않는다.
export async function exportAsDataset(deps: ExportAsDatasetDeps): Promise<void> {
    const dataset = []
    for (const char of deps.db.characters) {
        if (char.type === 'group') {
            continue
        }
        for (const chat of char.chats) {
            dataset.push({
                name: char.name,
                description: char.desc,
                chats: chat.message,
                lorebook: char.globalLore,
            })
        }
    }

    await deps.downloadFile({ name: 'dataset.json', data: BrowserBuffer.from(JSON.stringify(dataset, null, 4), 'utf-8') })

    deps.dialog.alertNormal(deps.lang.successExport)
}
