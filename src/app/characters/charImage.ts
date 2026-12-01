// 캐릭터 그림을 화면이 쓸 주소(또는 CSS)로 바꾼다.
import type { Database } from '../../domain/database'
import type { GetFileSrc } from './types'

export interface CharImageDeps {
    db: Pick<Database, 'hideAllImages'>
    getFileSrc: GetFileSrc
}

// 원본: reference/src/ts/characters.ts:54-86
// 원본은 hideAllImages 가 켜져 있으면 plain 은 '/none.webp', CSS 종류는 빈 문자열을 돌려준다.
export async function getCharImage(
    deps: CharImageDeps,
    loc: string,
    type: 'plain' | 'css' | 'contain' | 'lgcss'
): Promise<string | null> {
    // Return placeholder when hideAllImages is enabled
    if (deps.db.hideAllImages) {
        if (type === 'plain') {
            return '/none.webp'
        }
        return '' // For CSS types, return empty to show default ? icon
    }

    if (!loc || loc === '') {
        if (type === 'css') {
            return ''
        }
        return null
    }
    const filesrc = await deps.getFileSrc(loc)
    if (type === 'plain') {
        return filesrc
    }
    else if (type === 'css') {
        return `background: url("${filesrc}");background-size: cover;`
    }
    else if (type === 'lgcss') {
        return `background: url("${filesrc}");background-size: cover;height: 10.66rem;`
    }
    else {
        return `background: url("${filesrc}");background-size: contain;background-repeat: no-repeat;background-position: center;`
    }
}
