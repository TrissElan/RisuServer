// 모듈 동작들이 함께 쓰는 인자 검사(고치는 모듈의 id).
import { ActionInputError } from '../../../../session/actions'
import { isRecord } from '../../../core/args'

export interface IdArgs {
    id: string
}

// 원본에 없다: 브라우저가 보낸 인자를 믿지 않고 검사한다(AGENTS.md 화면을 만드는 방식)
export function parseIdArgs(raw: unknown): IdArgs {
    if (!isRecord(raw) || typeof raw.id !== 'string') {
        throw new ActionInputError('id 가 글이 아니다')
    }
    return { id: raw.id }
}
