// 끌어다 놓은 .risum 모듈 가져오기 사용 사례. 형식 변환은 src/formats/module/moduleFile.ts 가 하고, 여기서는 원본의 알림 순서를 맞춘다.
import type { RisuModule } from '../../domain/module'
import { applyRisumLowLevelAccessAnswer, finalizeRisumModule, parseRisum, saveRisumAssets } from '../../formats/module/moduleFile'
import type { UserDialog } from '../../ports/userDialog'
import type { LanguageTable } from '../../shared/lang'

export interface ImportModuleDeps {
    dialog: Pick<UserDialog, 'alertError' | 'alertWait' | 'alertClear' | 'alertConfirm'>
    lang: LanguageTable
    saveAsset: (data: Uint8Array) => Promise<string>
    sleep: (ms: number) => Promise<void>
    newId: () => string
}

// 원본: reference/src/ts/process/modules.ts:125-258 (readModule)
// 알림 순서(원본과 같다): 잘못된 파일이면 alertError(noData) 뒤 undefined. 에셋을 저장할 때마다 alertWait(진행 글), 끝나면(실패해도) alertClear.
// 에셋 저장이 끝내 실패하면 원본은 alertClear 뒤 오류를 던진다(readModule 이 던지므로 부른 쪽의 호출이 오류로 끝난다). 여기서도 그대로 던진다.
// 모듈에 lowLevelAccess 가 있으면 alertConfirm(lowLevelAccessConfirm) 을 거치고, 거절하면 lowLevelAccess 를 끈다.
export async function importRisumModuleFile(deps: ImportModuleDeps, data: Uint8Array): Promise<RisuModule | undefined> {
    const parsed = await parseRisum(data)
    if (!parsed) {
        deps.dialog.alertError(deps.lang.errors.noData)
        return undefined
    }
    try {
        await saveRisumAssets(parsed, {
            saveAsset: deps.saveAsset,
            sleep: deps.sleep,
            onProgress: (completed, total) => deps.dialog.alertWait(`Loading... (Adding Assets ${completed} / ${total})`),
        })
    } finally {
        deps.dialog.alertClear()
    }
    const result = finalizeRisumModule(parsed.module, { newId: deps.newId })
    if (result.needsLowLevelAccessConfirm) {
        const confirmed = await deps.dialog.alertConfirm(deps.lang.lowLevelAccessConfirm)
        return applyRisumLowLevelAccessAnswer(result.module, confirmed)
    }
    return result.module
}
