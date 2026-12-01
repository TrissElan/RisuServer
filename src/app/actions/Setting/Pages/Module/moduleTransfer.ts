// 모듈 가져오기와 내보내기. 설정의 모듈 쪽(원본 reference/src/lib/Setting/Pages/Module/ModuleSettings.svelte)이 부른다.
// 형식 변환은 src/formats/module 이 하고, 여기서는 원본(reference/src/ts/process/modules.ts)의 알림 순서와 파일 고르기·내려받기를 맞춘다.
// 파일 고르기와 내려받기는 브라우저의 일이라 getEnv 가 준다. 에셋 저장·읽기·이미지 압축·카드 읽기·쓰기에 필요한 것은 cardImport, cardExport 가 준다(연결하는 쪽이 세션마다 만든다).
import type { Database } from '../../../../../domain/database'
import type { RisuModule } from '../../../../../domain/module'
import { convertExternalLorebook } from '../../../../../engine/lorebook/externalLorebook'
import { CharxModuleUnreadableError } from '../../../../../formats/card/import/types'
import type { CardFileImportDeps } from '../../../../../formats/card/import/types'
import { exportModuleCharxToBuffer, importModuleFromCharx } from '../../../../../formats/module/moduleCharx'
import type { ModuleCharxExportDeps } from '../../../../../formats/module/moduleCharx'
import { encodeRisum, getModuleImportKind, getRisumFileName, importModuleJson } from '../../../../../formats/module/moduleFile'
import type { LanguageTable } from '../../../../../shared/lang'
import type { Session } from '../../../../session/session'
import type { SettingEnv } from '../../../../setting/env'
import { importRisumModuleFile } from '../../../../import/importModule'

export interface ModuleTransferDeps {
    getDatabase: () => Pick<Database, 'modules' | 'characters' | 'characterOrder'>
    getLanguage: () => LanguageTable
    getEnv: (session: Session) => Pick<SettingEnv, 'downloadFile' | 'pickFiles'>
    // 카드(.charx)와 .risum 을 읽는 데 필요한 것(에셋 저장, 진행 표시, 확인, 식별자, 대기). 세션의 알림창으로 이어 준다.
    cardImport: (session: Session) => CardFileImportDeps
    // .charx 로 내보내는 데 필요한 것과, .risum 에 에셋을 싸는 데 쓰는 readImage, compressImage
    cardExport: (session: Session) => ModuleCharxExportDeps
}

export interface ModuleTransfer {
    // 원본: reference/src/ts/process/modules.ts:260-359 (importModule)
    importModule(session: Session, notifyDatabaseChanged: (field?: string) => void): Promise<void>
    // 원본: reference/src/ts/process/modules.ts:37-59 (exportModule)
    exportModule(session: Session, module: RisuModule): Promise<void>
    // 원본: reference/src/ts/process/modules.ts:61-123 (exportModuleLegacy)
    exportModuleLegacy(session: Session, module: RisuModule): Promise<void>
}

// 원본: reference/src/ts/process/modules.ts:37-359
export function createModuleTransfer(deps: ModuleTransferDeps): ModuleTransfer {
    return {
        async importModule(session, notifyDatabaseChanged) {
            const language = deps.getLanguage()
            const dialog = session.dialog
            const db = deps.getDatabase()
            const f = (await deps.getEnv(session).pickFiles(['json', 'lorebook', 'risum', 'charx']))[0]
            if (!f) {
                return
            }
            const kind = getModuleImportKind(f.name)
            const card = deps.cardImport(session)

            if (kind === 'charx') {
                // 원본 266-285행. 읽다가 던진 오류는 noData 로 알리고 성공 알림까지 이어진다(원본의 try/catch 뒤 alertNormal).
                const result = await importModuleFromCharx(f.name, f.data, card)
                if (result.status === 'imported') {
                    for (const warning of result.warnings) {
                        if (warning.kind === 'dataUriTooLarge') {
                            dialog.alertError('Data URI too large')
                        }
                    }
                    db.modules.push(result.module)
                    notifyDatabaseChanged('modules')
                    dialog.alertNormal(language.successImport)
                    return
                }
                if (result.reason === 'notImported') {
                    const inner = result.importResult
                    // importCharacterProcess 안의 알림: 오류만 알린다(그만둔 경우와 무시한 경우는 알리지 않는다)
                    if (inner.status === 'error') {
                        dialog.alertError(language.errors[inner.error])
                    }
                    dialog.alertError(language.errors.noData)
                    return
                }
                // 던져진 경우
                if (result.cause instanceof CharxModuleUnreadableError) {
                    dialog.alertError(language.errors[result.cause.precedingNotice])
                }
                dialog.alertError(language.errors.noData)
                dialog.alertNormal(language.successImport)
                return
            }

            if (kind === 'risum') {
                // 원본 287-297행. 잘못된 파일이면 readModule 이 noData 를 알리고 undefined 를 돌려주는데, 원본은 그것도 목록에 넣는다.
                try {
                    const module = await importRisumModuleFile({
                        dialog,
                        lang: language,
                        saveAsset: (data) => card.assets.saveAsset(data),
                        sleep: (ms) => card.sleeper.sleep(ms),
                        newId: () => card.ids.newId(),
                    }, f.data)
                    db.modules.push(module as never)
                    notifyDatabaseChanged('modules')
                } catch (error) {
                    dialog.alertError(language.errors.noData)
                }
                return
            }

            // 원본 298-359행
            const result = importModuleJson(f.data, { newId: () => card.ids.newId(), convertExternalLorebook })
            if (result.kind === 'noData') {
                if (result.alert === 'error') {
                    dialog.alertError(language.errors.noData)
                } else {
                    dialog.alertNormal(language.errors.noData)
                }
                return
            }
            if (result.needsLowLevelAccessConfirm) {
                const conf = await dialog.alertConfirm(language.lowLevelAccessConfirm)
                if (!conf) {
                    return
                }
            }
            db.modules.push(result.module)
            notifyDatabaseChanged('modules')
        },

        async exportModule(session, module) {
            const language = deps.getLanguage()
            // 원본은 내보내다 실패해도 오류 알림 뒤에 성공 알림을 또 띄웠다(AGENTS.md 원본과 다르게 가는 것 > 고치는 원본 결함). 실패하면 오류만 알리고 끝낸다.
            try {
                const { fileName, data } = await exportModuleCharxToBuffer(module, deps.cardExport(session))
                await deps.getEnv(session).downloadFile({ name: fileName, data })
            } catch (error) {
                session.dialog.alertError(error as Error)
                return
            }
            session.dialog.alertNormal(language.successExport)
        },

        async exportModuleLegacy(session, module) {
            const language = deps.getLanguage()
            const cardExport = deps.cardExport(session)
            // 원본은 에셋을 하나씩 읽을 때마다 진행 글을 띄운다(modules.ts:99-103)
            let index = 0
            const total = (module.assets ?? []).length
            const data = await encodeRisum(module, {
                readImage: (path) => {
                    session.dialog.alertWait(`Loading... (Adding Assets ${index++} / ${total})`)
                    return cardExport.readImage(path)
                },
                compressImage: (image) => cardExport.compressImage(image),
            })
            await deps.getEnv(session).downloadFile({ name: getRisumFileName(module.name), data })
            session.dialog.alertNormal(language.successExport)
        },
    }
}
