// 프롬프트 틀의 작가 노트 기본 글.
import type { Database } from '../../domain/database'

// 원본: reference/src/ts/util.ts:362-376
export function getAuthorNoteDefaultText(db: Pick<Database, 'promptTemplate'>): string {
    const template = db.promptTemplate
    if (!template) {
        return ''
    }

    for (const v of template) {
        if (v.type === 'authornote') {
            return v.defaultText ?? ''
        }
    }
    return ''

}
