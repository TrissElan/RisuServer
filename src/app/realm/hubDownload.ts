// 허브(Realm) 카드 내려받아 가져오기.
import { checkCharOrder } from '../../domain/characterFormat'
import type { Database } from '../../domain/database'
import { importCharacterCardSpec } from '../../formats/card/import/importCardSpec'
import type { CharacterCardV3 } from '@risuai/ccardlib'
import type { HttpClient } from '../../ports/http'
import type { Logger } from '../../ports/logger'
import type { UserDialog } from '../../ports/userDialog'
import type { LanguageTable } from '../../shared/lang'
import type { ChangeCharDeps } from '../characters/changeChar'
import { changeChar } from '../characters/changeChar'
import type { ImportCharacterDeps } from '../characters/importCharacter'
import { importCharacterProcess } from '../characters/importCharacter'
import { canAccessRealmCreator, fetchRealmInfo } from './hubInfo'
import { createHubResourceSource, getHubResources } from './hubResources'
import { REALM_DOWNLOAD_URL } from './hubTypes'

export interface HubDownloadDeps {
    db: Database
    dialog: Pick<UserDialog, 'alertNormal' | 'alertError' | 'alertTOS' | 'setAlert'>
    lang: LanguageTable
    http: Pick<HttpClient, 'fetchNative'>
    logger: Pick<Logger, 'error'>
    // 카드 읽기에 필요한 것(importCharacterProcess 와 같다). hub 는 여기서 채운다.
    card: ImportCharacterDeps['card']
    // 가져온 캐릭터를 고를 때 쓰는 것
    changing: Omit<ChangeCharDeps, 'db' | 'dialog' | 'lang'>
}

// 원본: reference/src/ts/characterCards.ts:1860-1945
export async function downloadRisuHub(deps: HubDownloadDeps, id: string, arg: {
    forceRedirect?: boolean
    creator?: string
} = {}): Promise<void> {
    const { db, dialog, lang } = deps
    const importDeps: ImportCharacterDeps = { db, dialog, lang, card: deps.card }
    const selectLast = (index: number) => {
        // 원본은 기다리지 않고 부른다. 서버는 처리하지 못한 거부로 죽을 수 있어 오류는 로그로 남긴다.
        changeChar({ ...deps.changing, db, dialog, lang }, index).catch((error) => deps.logger.error(error))
    }
    try {
        let creator = arg.creator
        if (!creator) {
            try {
                const realmInfo = await fetchRealmInfo(deps, id)
                creator = realmInfo.creator
            } catch (error) {
                dialog.alertError(error as Error)
                return
            }
        }
        if (!canAccessRealmCreator(deps, creator)) {
            return
        }

        if (!arg.forceRedirect) {
            if (!(await dialog.alertTOS())) {
                return
            }
            dialog.setAlert({
                type: "wait",
                msg: "Downloading..."
            })
        }
        const res = await deps.http.fetchNative(REALM_DOWNLOAD_URL + id + '?cors=true', {
            method: 'GET',
            headers: {
                "x-risu-api-version": "4"
            },
            logFetch: false,
        })
        if (res.status !== 200) {
            dialog.alertError(await res.text())
            return
        }

        if (res.headers.get('content-type') === 'image/png' || res.headers.get('content-type') === 'application/zip' || res.headers.get('content-type') === 'application/charx') {
            if (res.headers.get('content-type') === 'application/zip' || res.headers.get('content-type') === 'application/charx') {
                await importCharacterProcess(importDeps, {
                    name: 'realm.charx',
                    data: new Uint8Array(await res.arrayBuffer()),
                })
            }
            else {
                await importCharacterProcess(importDeps, {
                    name: 'realm.png',
                    data: res.body as unknown as AsyncIterable<Uint8Array>,
                })
            }
            checkCharOrder(db)
            if (db.characters[db.characters.length - 1] && (db.goCharacterOnImport || arg.forceRedirect)) {
                const index = db.characters.length - 1
                selectLast(index)
            }
            return
        }

        const result = await res.json() as { card: CharacterCardV3, img: string }
        const data: CharacterCardV3 = result.card
        const img: string = result.img

        data.data.extensions.risuRealmImportId = id

        const imported = await importCharacterCardSpec(data, {
            img: await getHubResources(deps, img),
            mode: 'hub',
        }, { ...deps.card, hub: createHubResourceSource(deps) })
        if (imported) {
            for (const warning of imported.warnings) {
                if (warning.kind === 'dataUriTooLarge') {
                    dialog.alertError('Data URI too large')
                }
            }
            db.characters.push(imported.character)
            dialog.alertNormal(lang.importedCharacter)
        }
        checkCharOrder(db)
        if (db.characters[db.characters.length - 1] && (db.goCharacterOnImport || arg.forceRedirect)) {
            const index = db.characters.length - 1
            selectLast(index)
            dialog.setAlert({
                type: 'none',
                msg: ''
            })
        }
    } catch (error) {
        deps.logger.error(error)
        dialog.alertError("Error while importing")
    }
}
