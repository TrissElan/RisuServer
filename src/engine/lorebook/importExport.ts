// 로어북 파일 가져오기·내보내기의 처리. 파일 고르기·내려받기·알림은 부르는 쪽의 일이다.
import { BrowserBuffer } from '../../shared/browserBuffer'
import type { character } from '../../domain/character'
import type { loreBook } from '../../domain/lorebook'
import { convertExternalLorebook, type CCLorebook } from './externalLorebook'

export type LorebookMode = 'global' | 'local' | 'sglobal'

// 원본: reference/src/ts/process/lorebook.svelte.ts:766 (내려받는 파일 이름)
export const LOREBOOK_EXPORT_FILE_NAME = 'lorebook_export.json'

// 원본: reference/src/ts/process/lorebook.svelte.ts:674-677,753-757
// 가져오거나 내보낼 로어북 목록. global 이면 캐릭터의 전역 로어북, 아니면 chatPage 번째 채팅의 로컬 로어북이다.
// sglobal 은 원본에서 채팅 번호가 -1 이 되어 chats[-1] 가 비어 있으므로 TypeError 가 난다(원본 그대로).
export function getLorebookTarget(char: character, mode: LorebookMode): loreBook[] {
    const page = mode === 'sglobal' ? -1 : char.chatPage
    const lore =
        mode === 'global' ? char.globalLore :
        char.chats[page].localLore
    return lore
}

// 원본: reference/src/ts/process/lorebook.svelte.ts:683-704 (importLoreBook 의 파일 읽기 부분)
// 읽은 항목을 받은 lore 배열 뒤에 제자리에서 덧붙인다. 알릴 오류가 있으면 돌려준다(원본의 alertError 인자).
// 형식이 맞지 않으면(type 이 risu 가 아니고 entries 도 없으면) 원본은 아무것도 하지 않고 알리지도 않는다.
// fileData 가 없으면(파일을 고르지 않았으면) 아무것도 하지 않는다.
export function importLorebookFile(lore: loreBook[], fileData: Uint8Array | undefined): { error?: unknown } {
    if (!fileData) {
        return {}
    }

    try {
        const importedlore = JSON.parse(BrowserBuffer.from(fileData).toString('utf-8'))
        if (importedlore.type === 'risu' && importedlore.data) {
            const datas: loreBook[] = importedlore.data
            for (const data of datas) {
                lore.push(data)
            }
        }
        else if (importedlore.entries) {
            const entries: { [key: string]: CCLorebook } = importedlore.entries
            lore.push(...convertExternalLorebook(entries))
        }
        return {}
    } catch (error) {
        return { error }
    }
}

// 원본: reference/src/ts/process/lorebook.svelte.ts:752-771 (exportLoreBook 의 파일 내용 만들기)
// 목록을 고르는 일까지 원본에서는 try 안이라, 고르다 난 오류도 error 로 돌려준다.
export function buildLorebookExportFile(char: character, mode: LorebookMode): { data: Uint8Array } | { error: unknown } {
    try {
        const lore = getLorebookTarget(char, mode)
        const stringl = BrowserBuffer.from(JSON.stringify({
            type: 'risu',
            ver: 1,
            data: lore
        }), 'utf-8')
        return { data: stringl }
    } catch (error) {
        return { error }
    }
}
