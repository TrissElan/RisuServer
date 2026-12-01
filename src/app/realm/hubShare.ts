// 내 캐릭터를 허브(Realm)에 올리기.
import type { character } from '../../domain/character'
import type { CardExportDeps } from '../../formats/card/export/exportCharacterCard'
import { exportCharacterCard } from '../../formats/card/export/exportCharacterCard'
import { MemoryByteWriter } from '../../formats/card/export/memoryWriter'
import type { UrlOpener } from '../../ports/urlOpener'
import type { UserDialog } from '../../ports/userDialog'
import { BrowserBuffer } from '../../shared/browserBuffer'
import { safeStructuredClone } from '../../shared/clone'
import { REALM_UPLOAD_PAGE_URL } from './hubTypes'

export interface HubShareDeps {
    dialog: Pick<UserDialog, 'alertWait' | 'alertError'>
    // 원본: openURL (reference/src/ts/globalApi.svelte.ts:1329-1336)
    urlOpener: UrlOpener
    // 카드 내보내기에 필요한 것(에셋 읽기, 이미지 처리, 진행 표시, 식별자, 대기, 시각, 시간대)
    card: CardExportDeps
}

// 원본: reference/src/ts/characterCards.ts:1737-1806
// 원본은 카드를 PNG 로 만들어 허브 올리기 페이지를 사용자 화면에서 연다. 원본 본문에는 `testMode = true` 때문에 그 뒤에 닿지 않는
// 직접 올리기(POST /hub/realm/upload, 계정 토큰과 사용자 이름 머리 포함)와 realmId 갱신이 있다. 닿지 않는 코드이고
// Risu 계정에 기대는 부분이라 옮기지 않았다. arg.anon, arg.update 는 그 닿지 않는 부분에서만 쓰여 효과가 없다.
// 카드 만들기가 도중에 실패하면 원본은 오류만 알리고 쓰다 만 카드로 페이지를 열었다. AGENTS.md "고치는 원본 결함"에 따라
// 오류만 알리고 끝낸다.
export async function shareRisuHub2(deps: HubShareDeps, char: character, arg: {
    nsfw: boolean,
    tag: string
    license: string
    anon: boolean,
    update: boolean
}): Promise<void> {
    try {
        char = safeStructuredClone(char)
        char.license = arg.license
        const tagList = arg.tag.split(',')

        if (arg.nsfw) {
            tagList.push("nsfw")
        }

        deps.dialog.alertWait("Uploading...")

        const tags = tagList.filter((v, i) => {
            return (!!v) && (tagList.indexOf(v) === i)
        })
        char.tags = tags

        const writer = new MemoryByteWriter()
        await exportCharacterCard(char, 'png', { writer }, deps.card)
        const dat = BrowserBuffer.from(writer.bytes).toString('base64') + '&' + 'rt.png'

        deps.urlOpener.openURL(`${REALM_UPLOAD_PAGE_URL}#filedata=${encodeURIComponent(dat)}`)
    } catch (error) {
        deps.dialog.alertError(error as Error)
    }
}
