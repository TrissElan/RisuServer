import type { Database } from './database'

// 원본: reference/src/ts/util.ts:268-277
// 캐릭터 id 로 db.characters 안의 번호를 찾는 표를 만든다. 같은 id 가 둘이면 뒤의 번호가 남는다.
export function getCharacterIndexObject(db: Pick<Database, 'characters'>): { [key: string]: number } {
    let i = 0
    const result: { [key: string]: number } = {}
    for (const char of db.characters) {
        result[char.chaId] = i
        i += 1
    }
    return result
}
