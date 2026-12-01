// 캐릭터와 채팅에 고유 id 를 붙이고, 겹치는 id 는 새로 바꾼다.
import type { Database } from '../../domain/database'
import type { Logger } from '../../ports/logger'
import type { IdGenerator } from '../../ports/id'

// 원본: reference/src/ts/bootstrap.ts:657-684
export function assignIds(db: Pick<Database, 'characters'> | null | undefined, ids: IdGenerator, logger: Logger) {
    if (!db?.characters) {
        return
    }
    const assignedIds = new Set<string>()
    for (let i = 0; i < db.characters.length; i++) {
        const cha = db.characters[i]
        if (!cha.chaId) {
            cha.chaId = ids.uuid()
        }
        if (assignedIds.has(cha.chaId)) {
            logger.warn(`Duplicate chaId found: ${cha.chaId}. Assigning new ID.`);
            cha.chaId = ids.uuid();
        }
        assignedIds.add(cha.chaId)
        for (let i2 = 0; i2 < cha.chats.length; i2++) {
            const chat = cha.chats[i2]
            if (!chat.id) {
                chat.id = ids.uuid()
            }
            if (assignedIds.has(chat.id)) {
                logger.warn(`Duplicate chat ID found: ${chat.id}. Assigning new ID.`);
                chat.id = ids.uuid();
            }
            assignedIds.add(chat.id)
        }
    }
}
