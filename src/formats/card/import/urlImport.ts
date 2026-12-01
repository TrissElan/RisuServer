// 주소로 가져오기(#import=, #import_module=, #import_preset=)에서 쓰는 순수한 처리.
// 주소 읽기, 파일 내려받기, 확인창, 알림은 부르는 쪽의 일이다.
import { BrowserBuffer } from '../../../shared/browserBuffer'

// 원본: reference/src/ts/characterCards.ts:633-645 (getFileName 의 getFromContent)
function getFromContent(contentDisposition: string | null): string | null {
    if (!contentDisposition) return null;
    const pattern = /filename\*=UTF-8''([^"';\n]+)|filename[^;\n=]*=["']?([^"';\n]+)["']?/;
    const matches = contentDisposition.match(pattern);
    if (matches) {
        if (matches[1]) {
            return decodeURIComponent(matches[1]);
        } else if (matches[2]) {
            return matches[2];
        }
    }
    return null;
}

// 원본: reference/src/ts/characterCards.ts:647-653 (getFileName 의 getFromURL)
function getFromURL(url: string): string {
    try {
        const path = new URL(url).pathname;
        return path.substring(path.lastIndexOf('/') + 1);
    } catch {
        return "";
    }
}

// 원본: reference/src/ts/characterCards.ts:630-654 (getFileName)
// 응답의 content-disposition 머리글(없으면 null)과 최종 주소(res.url)에서 파일 이름을 구한다.
export function getFileNameFromResponse(contentDisposition: string | null, responseUrl: string): string {
    return getFromContent(contentDisposition) || getFromURL(responseUrl);
}

export type ImportFileKind = 'character' | 'preset' | 'module'

// 원본: reference/src/ts/characterCards.ts:601-628 (importFile 이 파일 이름 끝으로 가르는 부분)
// 원본은 module 쪽만 점 없이 'risum' 으로 끝나는지 본다. 어디에도 맞지 않으면 null(원본은 아무것도 하지 않는다).
export function classifyImportFileName(name: string): ImportFileKind | null {
    if (name.endsWith('.charx') || name.endsWith('.jpg') || name.endsWith('.jpeg') || name.endsWith('.png')) {
        return 'character'
    }
    if (name.endsWith('.risupreset') || name.endsWith('.risup')) {
        return 'preset'
    }
    if (name.endsWith('risum')) {
        return 'module'
    }
    return null
}

// 원본: reference/src/ts/characterCards.ts:492-509 (#import_module= 뒤의 글을 모듈 데이터로 푼다)
// hash 는 '#import_module=' 로 시작하는 주소 조각 전체. 새 id 를 넣고 mcp 는 지운다. 잘못된 글이면 원본처럼 오류가 난다.
// 부르는 쪽은 돌려받은 객체의 lowLevelAccess 가 참이면 확인창을 거친 뒤 모듈 목록에 넣는다.
export function decodeImportModuleHash(hash: string, newId: () => string): Record<string, any> {
    const data = hash.replace('#import_module=', '')
    const importData = JSON.parse(BrowserBuffer.from(decodeURIComponent(data), 'base64').toString('utf-8'))
    importData.id = newId()
    delete importData.mcp
    return importData
}

// 원본: reference/src/ts/characterCards.ts:510-520 (#import_preset= 뒤의 글을 프리셋 파일 내용으로 푼다)
export function decodeImportPresetHash(hash: string): Uint8Array {
    const data = hash.replace('#import_preset=', '')
    return BrowserBuffer.from(decodeURIComponent(data), 'base64')
}
