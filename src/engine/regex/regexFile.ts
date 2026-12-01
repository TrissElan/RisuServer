// 정규식 스크립트 목록을 파일로 내보내고 파일에서 가져오는 처리. 파일 선택·내려받기·알림은 부르는 쪽의 일이다.
import { BrowserBuffer } from '../../shared/browserBuffer'
import type { customscript } from '../../domain/script'

// 원본: reference/src/ts/process/scripts.ts:36 (내려받는 파일 이름)
export const REGEX_EXPORT_FILE_NAME = 'regexscript_export.json'

// 원본: reference/src/ts/process/scripts.ts:30-39 (exportRegex 의 파일 내용 만들기. 인자가 없으면 전역 정규식 목록을 쓰는 것은 부르는 쪽이 고른다)
export function buildRegexExportFile(scripts: customscript[]): Uint8Array {
    return BrowserBuffer.from(JSON.stringify({
        type: 'regex',
        data: scripts
    }), 'utf-8')
}

export interface RegexImportResult {
    // 원본이 돌려주는 목록. 가져오기에 성공하면 받은 목록 객체에 항목을 제자리에서 덧붙인 같은 객체다.
    scripts: customscript[]
    // 원본이 alertError 로 알리는 값. 없으면 알릴 것이 없다.
    error?: string | Error
}

// 원본: reference/src/ts/process/scripts.ts:41-66 (importRegex 의 파일 읽기 부분. 파일을 고르는 일과 알림은 뺐다)
// fileData 가 없으면(파일을 고르지 않았으면) 아무것도 하지 않고 받은 목록을 그대로 돌려준다.
export function importRegexFile(existing: customscript[] | undefined, fileData: Uint8Array | undefined): RegexImportResult {
    const o = existing ?? []
    if (!fileData) {
        return { scripts: o }
    }
    try {
        const imported = JSON.parse(BrowserBuffer.from(fileData).toString('utf-8'))
        if (imported.type === 'regex' && imported.data) {
            const datas: customscript[] = imported.data
            const script = o
            for (const data of datas) {
                script.push(data)
            }
            return { scripts: o }
        }
        else {
            return { scripts: o, error: 'File invaid or corrupted' }
        }
    } catch (error) {
        return { scripts: o, error: error as Error }
    }
}
