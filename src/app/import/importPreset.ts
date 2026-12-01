// 끌어다 놓은 .risup 프리셋 가져오기 사용 사례. 파일 하나를 읽어 프리셋 목록 뒤에 붙인다.
// 형식 변환은 src/formats/preset/presetFile.ts 가 하고, 여기서는 그 결과를 DB 에 넣는 일만 한다.
import type { botPreset } from '../../domain/botpreset'
import type { Database } from '../../domain/database'
import { convertImportedPreset, parsePresetFile } from '../../formats/preset/presetFile'

export interface ImportPresetDeps {
    db: Pick<Database, 'botPresets'>
    // 프리셋 틀. 프리셋 가져오기에 넘기는 같은 객체를 쓴다(AGENTS.md "연결할 때 지킬 것").
    presetTemplate: botPreset
}

// 원본: reference/src/ts/storage/database.svelte.ts:2385-2549 (importPreset 에 파일을 직접 준 경우)
// 원본은 NAI·ST 갈래(2435, 2541행)는 botPresets 에 바로 push 하고, 마지막 갈래(2544-2548행)만 botPresets 가 배열이 아니면 빈 배열로 바꾼 뒤 push 한다.
// importPresetFile 은 갈래를 알려 주지 않으므로 parsePresetFile 과 convertImportedPreset 으로 나눠 부른다.
// 마지막 갈래는 읽은 객체를 그대로 돌려주므로(convertImportedPreset), 돌려준 값이 읽은 객체와 같을 때만 배열 확인을 한다.
export async function importPresetFromFile(deps: ImportPresetDeps, f: { name: string, data: Uint8Array }): Promise<void> {
    const pre = await parsePresetFile(f, deps.presetTemplate)
    const converted = convertImportedPreset(pre, deps.presetTemplate)
    if (converted === pre && !Array.isArray(deps.db.botPresets)) {
        deps.db.botPresets = []
    }
    deps.db.botPresets.push(converted)
}
