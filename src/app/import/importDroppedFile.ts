// 끌어다 놓은 파일 하나를 가져오는 사용 사례(.risup 프리셋, .risum 모듈, 그 밖은 캐릭터).
import { checkCharOrder } from '../../domain/characterFormat'
import type { botPreset } from '../../domain/botpreset'
import type { Database } from '../../domain/database'
import type { UserDialog } from '../../ports/userDialog'
import type { LanguageTable } from '../../shared/lang'
import { importCharacterProcess } from '../characters/importCharacter'
import { importRisumModuleFile } from './importModule'
import { importPresetFromFile } from './importPreset'

export interface ImportDroppedFileDeps {
    db: Pick<Database, 'botPresets' | 'modules' | 'characters' | 'characterOrder' | 'statics'>
    presetTemplate: botPreset
    dialog: UserDialog
    lang: LanguageTable
    saveAsset: (data: Uint8Array) => Promise<string>
    sleep: (ms: number) => Promise<void>
    newId: () => string
    // 갈래마다 끝에 부른다. 필드: 'botPresets' | 'modules' | 'characters'. 저장 시점을 올리고 모든 세션에 DB 바뀜을 알리는 일은 부르는 쪽이 한다.
    notifyDatabaseChanged: (field: string) => void
}

// 원본: reference/src/App.svelte:86-103 (ondrop 의 .risup, .risum, 그 밖 분기. 내부 끌기와 파일 없음은 부르는 쪽이 거른다)
// 원본은 .risum 읽기가 undefined 를 돌려줘도(잘못된 파일) modules 에 그대로 push 하고 성공 알림을 띄운다. 그대로 한다.
export async function importDroppedFile(deps: ImportDroppedFileDeps, file: { name: string, bytes: Uint8Array }): Promise<void> {
    const name = file.name.toLowerCase()
    const { dialog, lang } = deps

    if (name.endsWith('.risup')) {
        await importPresetFromFile({ db: deps.db, presetTemplate: deps.presetTemplate }, { name: file.name, data: file.bytes })
        dialog.alertNormal(lang.successImport)
        deps.notifyDatabaseChanged('botPresets')
    } else if (name.endsWith('.risum')) {
        const module = await importRisumModuleFile({ dialog, lang, saveAsset: deps.saveAsset, sleep: deps.sleep, newId: deps.newId }, file.bytes)
        deps.db.modules.push(module as never)
        dialog.alertNormal(lang.successImport)
        deps.notifyDatabaseChanged('modules')
    } else {
        // 원본: reference/src/ts/characterCards.ts 의 importCharacterProcess 가 읽던 전역(alertStore, saveAsset, alertInput, alertConfirm, uuidv4, sleep)
        await importCharacterProcess({
            db: deps.db,
            dialog,
            lang,
            card: {
                assets: { saveAsset: deps.saveAsset },
                progress: { set: (data) => dialog.setAlert(data) },
                prompts: {
                    inputCardPassword: () => dialog.alertInput(lang.inputCardPassword),
                    confirmLowLevelAccess: () => dialog.alertConfirm(lang.lowLevelAccessConfirm),
                },
                ids: { newId: deps.newId },
                sleeper: { sleep: deps.sleep },
            },
        }, { name: file.name, data: file.bytes })
        checkCharOrder(deps.db)
        deps.notifyDatabaseChanged('characters')
    }
}
