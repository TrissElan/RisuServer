// 모듈을 charx 파일로 내보내고, charx 파일에서 모듈을 읽는다.
// 파일 저장 창, 알림창, 데이터베이스에 넣는 일은 하지 않는다. 쓰기는 인자로 받은 쓰기 대상으로 하고, 가져오기는 모듈을 돌려준다.
import { convertCharacterToModule, convertModuleToCharacter } from '../../domain/interchange'
import type { RisuModule } from '../../domain/module'
import type { CardAssetStore } from '../card/common/interfaces'
import { exportCharacterCard } from '../card/export/exportCharacterCard'
import type { CardExportDeps, CardExportWriter } from '../card/export/exportCharacterCard'
import { MemoryByteWriter } from '../card/export/memoryWriter'
import { importCharacterFile } from '../card/import/importCharacterFile'
import type { CardFileImportDeps, CardImportResult, CardImportWarning } from '../card/import/types'

// 내보내기가 바깥에서 받는 것. 카드 내보내기에 필요한 것에 더해, 대표 이미지가 없을 때 대체 이미지를 저장할 에셋 저장소가 필요하다.
// getNoneImage 는 원본 fetch('/none.webp') 의 바이트, saveAsset 은 원본 saveAsset 이다.
export type ModuleCharxExportDeps = CardExportDeps & Pick<CardAssetStore, 'saveAsset'>

// 원본: reference/src/ts/process/modules.ts:50-51 (LocalWriter.init(module.name + '.module', ['charx']) 가 만드는 파일 이름은 name + '.' + ext[0])
export function getModuleCharxFileName(moduleName: string): string {
    return moduleName + '.module' + '.' + 'charx'
}

// 원본: reference/src/ts/process/modules.ts:37-59 (exportModule)
// alertEnd 로 성공 알림(language.successExport)을 띄우던 자리는 부르는 쪽이 한다. 이 함수가 끝까지 돌아오면 성공이다.
// 모듈에 mcp 가 있으면 convertModuleToCharacter 가 오류를 던진다(원본과 같음).
// 돌려주는 값의 fileName 은 원본이 쓰기 대상을 열 때 쓰던 이름이다.
export async function exportModuleCharx(module: RisuModule, writer: CardExportWriter, deps: ModuleCharxExportDeps): Promise<{ fileName: string }> {
    const char = convertModuleToCharacter(module, () => deps.newId())
    if (!char.image) {
        const data = await deps.getNoneImage()
        char.image = await deps.saveAsset(data)
        char.extentions ??= {}
        char.extentions['moduleNoneImage'] = true
    }
    await exportCharacterCard(char, 'charx', {
        spec: 'v3',
        writer,
    }, deps)
    return { fileName: getModuleCharxFileName(module.name) }
}

// 내보낸 charx 파일 전체를 메모리로 돌려준다.
// 원본: reference/src/ts/process/modules.ts:37-59 (exportModule 의 LocalWriter 자리를 메모리 쓰기 대상으로 바꾼 것)
export async function exportModuleCharxToBuffer(module: RisuModule, deps: ModuleCharxExportDeps): Promise<{ fileName: string, data: Uint8Array }> {
    const writer = new MemoryByteWriter()
    const { fileName } = await exportModuleCharx(module, writer, deps)
    return { fileName, data: writer.bytes }
}

// 원본: reference/src/ts/process/modules.ts:266 (f.name.endsWith('.charx'))
export function isModuleCharxFileName(name: string): boolean {
    return name.endsWith('.charx')
}

// 원본: reference/src/ts/process/modules.ts:266-285 (importModule 의 .charx 분기)
// 원본의 알림 순서:
//  - 'imported': successImport (modules.ts:284). 모듈을 넣는 일은 부르는 쪽이 한다.
//  - 'notImported': importResult 가 { status:'error', error:'noData' } 이면 importCharacterProcess 안의 noData 뒤 importModule 의 noData(275) — 두 번.
//    importResult 가 cancelled 이면 importModule 의 noData 한 번(lowLevelAccess 거부 시 importCharacterCardSpec 이 알림 없이 false 를 돌려줌, characterCards.ts:969-974).
//  - 'exception': cause 가 CharxModuleUnreadableError 이면 noData(readModule) → noData(281-282 catch) → successImport(284).
//    그 밖이면 noData(catch) → successImport. cause 에 던져진 값이 있다.
export type ModuleCharxImportResult =
    | { status: 'imported', module: RisuModule, warnings: CardImportWarning[] }
    | { status: 'error', error: 'noData', reason: 'notImported', importResult: Exclude<CardImportResult, { status: 'imported' }> }
    | { status: 'error', error: 'noData', reason: 'exception', cause: unknown }

// name 은 원본처럼 '.charx' 로 끝나는 파일 이름이어야 한다(isModuleCharxFileName).
export async function importModuleFromCharx(name: string, data: Uint8Array, deps: CardFileImportDeps): Promise<ModuleCharxImportResult> {
    try {
        const result = await importCharacterFile({
            name,
            data,
            returnCharacter: true,
        }, deps)
        if (result.status !== 'imported') {
            return { status: 'error', error: 'noData', reason: 'notImported', importResult: result }
        }
        const module = convertCharacterToModule(result.character, () => deps.ids.newId())
        return { status: 'imported', module, warnings: result.warnings }
    } catch (error) {
        return { status: 'error', error: 'noData', reason: 'exception', cause: error }
    }
}
