// CharConfig 의 '공유' 서브메뉴(원본 reference/src/lib/SideBars/CharConfig.svelte 736-767행)의 이벤트 핸들러에 해당하는 동작.
//
// 원본 핸들러 → 동작
//   공유 단추 onclick (741-751행: alertTOS 뒤 ShowRealmFrameStore = 'character')  → share
//   내보내기 단추 onclick (759-761행: exportChar($selectedCharID))                → exportCharacter
//   지우기 단추 onclick (764-766행: removeChar($selectedCharID, name))            → removeCharacter
//
// 원본은 DBState.db.characters[$selectedCharID] 를 직접 읽었다. 서버판은 동작이 그 세션의 선택된 캐릭터를 DB 에서 찾는다.
// 카드 내보내기는 이미 옮겨진 src/formats/card/export 의 exportCharacterCardToBuffer 를 쓴다.
// AGENTS.md "고치는 원본 결함": 내보내기가 도중에 실패하면 오류만 알리고 끝낸다(성공 알림도, 쓰다 만 파일 내려받기도 하지 않는다).
import type { character } from '../../../../domain/character'
import type { Database } from '../../../../domain/database'
import type { CardAssetStore, CardFallbackImageSource } from '../../../../formats/card/common/interfaces'
import { exportCharacterCardToBuffer } from '../../../../formats/card/export/exportCharacterCard'
import type { CardExportDeps, CardExportType } from '../../../../formats/card/export/exportCharacterCard'
import type { Clock } from '../../../../ports/clock'
import type { Logger } from '../../../../ports/logger'
import type { LanguageTable } from '../../../../shared/lang'
import { safeStructuredClone } from '../../../../shared/clone'
import { removeChar } from '../../../characters/removeChar'
import type { SettingEnv } from '../../../setting/env'
import type { ActionRegistry } from '../../../session/actions'
import type { Session } from '../../../session/session'
import { parseNone } from '../../core/args'
import { CHAR_CONFIG } from './charConfigState'

export const CHAR_CONFIG_SHARE_ACTION = {
    share: `${CHAR_CONFIG}#share`,
    exportCharacter: `${CHAR_CONFIG}#exportCharacter`,
    removeCharacter: `${CHAR_CONFIG}#removeCharacter`,
} as const

export interface ShareActionDeps {
    getDatabase: () => Database
    getLanguage: () => LanguageTable
    logger: Logger
    clock: Clock
    // 원본: reference/src/ts/globalApi.svelte.ts:234 (saveAsset)
    assets: Pick<CardAssetStore, 'saveAsset'>
    // 원본: /none.webp (대표 그림이 없을 때)
    noneImage: CardFallbackImageSource
    // 카드 내보내기에 필요한 것(에셋 읽기, 이미지 처리, 진행 표시, 식별자, 대기, 시각, 시간대)
    cardExport: (session: Session) => CardExportDeps
    // 원본: reference/src/ts/globalApi.svelte.ts:69 (downloadFile)
    getFiles: (session: Session) => Pick<SettingEnv, 'downloadFile'>
    // 원본: reference/src/ts/characters.ts:838 (requiresFullEncoderReload.state = true)
    requestFullEncoderReload: () => void
}

// 원본 exportChar 의 option.type2 → 카드 종류(reference/src/ts/characterCards.ts:735)
function cardTypeOf(type2: string): CardExportType {
    if (type2 === 'json') {
        return 'json'
    }
    if (type2 === 'charx') {
        return 'charx'
    }
    if (type2 === 'charxJpeg') {
        return 'charxJpeg'
    }
    return 'png'
}

export function registerShareActions(registry: ActionRegistry, deps: ShareActionDeps): void {
    const A = CHAR_CONFIG_SHARE_ACTION

    // 원본 741-751행
    registry.register<null, null>({
        name: A.share,
        parseArgs: parseNone,
        parseInput: parseNone,
        touchesDatabase: false,
        async run({ session }) {
            if (await session.dialog.alertTOS()) {
                session.stores.ShowRealmFrameStore.set('character')
            }
        },
    })

    // 원본 759-761행 -> reference/src/ts/characterCards.ts:720-751 (exportChar)
    registry.register<null, null>({
        name: A.exportCharacter,
        parseArgs: parseNone,
        parseInput: parseNone,
        touchesDatabase: false,
        async run({ session }) {
            const db = deps.getDatabase()
            const charId = session.stores.selectedCharID.get()
            const source = db.characters[charId]
            if (!source || source.type === 'group') {
                return
            }
            try {
                const char = safeStructuredClone(source) as character
                if (!char.image) {
                    const data = await deps.noneImage.getNoneImage()
                    char.image = await deps.assets.saveAsset(data)
                }
                const option = await session.dialog.alertCardExport()
                if (option.type === '') {
                    const result = await exportCharacterCardToBuffer(char, cardTypeOf(option.type2), { spec: 'v3' }, deps.cardExport(session))
                    await deps.getFiles(session).downloadFile({ name: result.fileName, data: result.data })
                } else if (option.type === 'ccv2') {
                    const result = await exportCharacterCardToBuffer(char, 'png', { spec: 'v2' }, deps.cardExport(session))
                    await deps.getFiles(session).downloadFile({ name: result.fileName, data: result.data })
                } else if (option.type === 'realm') {
                    session.stores.ShowRealmFrameStore.set('character')
                }
            } catch (error) {
                // AGENTS.md "고치는 원본 결함": 실패하면 오류만 알리고 끝낸다.
                session.dialog.alertError(error as Error)
            }
        },
    })

    // 원본 764-766행 -> reference/src/ts/characters.ts:809-840 (removeChar)
    registry.register<null, null>({
        name: A.removeCharacter,
        parseArgs: parseNone,
        parseInput: parseNone,
        async run({ session, notifyDatabaseChanged }) {
            const db = deps.getDatabase()
            const charId = session.stores.selectedCharID.get()
            const char = db.characters[charId]
            if (!char) {
                return
            }
            await removeChar({
                db,
                dialog: session.dialog,
                lang: deps.getLanguage(),
                clock: deps.clock,
                stores: session.stores,
                requestFullEncoderReload: deps.requestFullEncoderReload,
            }, charId, char.name)
            notifyDatabaseChanged('characters')
        },
    })
}
