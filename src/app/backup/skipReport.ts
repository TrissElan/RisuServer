// 백업 중 빠진 에셋을 사용자에게 알리는 글을 만든다.
import type { AssetMap } from './assetMap'

/** 진행 표시 뒤에 붙이는 "(Skipping... ...)" 줄. 빠진 것이 없으면 빈 문자열 */
// 원본: reference/src/ts/drive/backuplocal.ts:88-94
export function skippingNote(missingAssets: string[], assetMap: AssetMap): string {
    if (missingAssets.length === 0) {
        return ''
    }
    const skippedItems = missingAssets.map(key => {
        const assetInfo = assetMap.get(key);
        return assetInfo ? `'${assetInfo.assetName}' from ${assetInfo.charName}` : `'${key}'`;
    }).join(', ');
    return `\n(Skipping... ${skippedItems})`
}

/** 백업이 끝난 뒤 빠진 에셋 목록(마크다운). header 는 "...skipped:\n\n" 로 끝난다. */
// 원본: reference/src/ts/drive/backuplocal.ts:180-189
export function missingAssetsReport(header: string, missingAssets: string[], assetMap: AssetMap): string {
    let message = header
    for (const key of missingAssets) {
        const assetInfo = assetMap.get(key)
        if (assetInfo) {
            message += `* **${assetInfo.assetName}** (from *${assetInfo.charName}*)  \n  *File: ${key}*\n`
        } else {
            message += `* **Unknown Asset**  \n  *File: ${key}*\n`
        }
    }
    return message
}
