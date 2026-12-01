// 캐릭터 파일 가져오기. 파일 하나를 읽는 일(형식 판별, 카드 변환)은 src/formats/card/import 가 하고,
// 여기서는 그 결과를 데이터베이스에 넣고 사용자에게 알린다(원본 importCharacterProcess 가 알림과 DB 넣기를 하던 자리).
import type { character } from '../../domain/character'
import { checkCharOrder } from '../../domain/characterFormat'
import type { Database } from '../../domain/database'
import { importCharacterFile } from '../../formats/card/import/importCharacterFile'
import type { CardFileImportDeps, CardFileInput } from '../../formats/card/import/types'
import { CharxModuleUnreadableError } from '../../formats/card/import/types'
import type { UserDialog } from '../../ports/userDialog'
import type { LanguageTable } from '../../shared/lang'
import type { PickedFile } from '../shared/fileTransfer'

export interface ImportCharacterDeps {
    db: Pick<Database, 'characters' | 'characterOrder' | 'statics'>
    dialog: Pick<UserDialog, 'alertError' | 'alertNormal'>
    lang: LanguageTable
    // 카드 읽기에 필요한 것(에셋 저장, 진행 표시, 비밀번호 입력, 확인, 식별자, 대기, 허브 리소스). countImport 는 여기서 채운다.
    card: Omit<CardFileImportDeps, 'countImport'>
}

// 원본: reference/src/ts/characterCards.ts:61-398
// 원본이 돌려주던 값: 가져온 캐릭터의 번호. returnCharacter 이면 만든 캐릭터(DB 에 넣지 않는다). 가져오지 못했으면 null.
// 원본이 json 의 비규격 카드를 가져올 때는 번호가 아니라 undefined 를 돌려줬다. 부르는 쪽이 그 값을 쓰는 곳이 없어 번호를 돌려준다.
// 뺀 것: Risu 계정 동기화에 딸린 경로(Lightning Realm 가져오기)는 계정이 없을 때와 같게 한다.
// 읽다가 던지는 오류(JSON 오류 등)는 원본처럼 부른 쪽으로 넘어간다.
export async function importCharacterProcess(
    deps: ImportCharacterDeps,
    f: CardFileInput,
): Promise<character | number | null> {
    let result
    try {
        result = await importCharacterFile(f, {
            ...deps.card,
            countImport: () => { deps.db.statics.imports += 1 },
        })
    } catch (error) {
        if (error instanceof CharxModuleUnreadableError) {
            // 원본은 module.risum 을 읽지 못하면 noData 알림을 띄운 뒤 TypeError 가 났다.
            deps.dialog.alertError(deps.lang.errors[error.precedingNotice])
        }
        throw error
    }

    switch (result.status) {
        case 'ignored':
        case 'cancelled':
            return null
        case 'error':
            deps.dialog.alertError(deps.lang.errors[result.error])
            return null
        case 'imported': {
            for (const warning of result.warnings) {
                if (warning.kind === 'dataUriTooLarge') {
                    deps.dialog.alertError('Data URI too large')
                }
            }
            if (result.notice === null) {
                return result.character
            }
            deps.db.characters.push(result.character)
            deps.dialog.alertNormal(deps.lang[result.notice])
            return deps.db.characters.length - 1
        }
    }
}

// 원본: reference/src/ts/characterCards.ts:41-59
// 원본의 파일 고르기 창(selectFileByDom)은 화면이 하고, 고른 파일들을 files 로 받는다. 고르지 않았으면 null.
export async function importCharacter(deps: ImportCharacterDeps, files: PickedFile[] | null): Promise<null | undefined> {
    try {
        if (!files) {
            return
        }

        for (const f of files) {
            await importCharacterProcess(deps, {
                name: f.name,
                data: f.data
            })
            checkCharOrder(deps.db)
        }
    } catch (error) {
        deps.dialog.alertError(error as Error)
        return null
    }
}
