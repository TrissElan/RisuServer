// 지금 채팅의 사용자 이름. 채팅에 페르소나가 묶여 있으면 그 이름, 아니면 설정의 사용자 이름.
import type { Database } from './database'
import type { RisuPersona } from './persona'

// 원본: reference/src/ts/util.ts:110-124 (checkPersonaBinded)
// 원본의 DBState.db, selectedCharID 는 인자로 받는다. 읽다가 어긋나면(선택된 캐릭터가 없는 등) null.
export function checkPersonaBinded(
    db: Pick<Database, 'characters' | 'personas'>,
    selectedCharID: number
): RisuPersona | null | undefined {
    try {
        const character = db.characters[selectedCharID]
        const chat = character.chats[character.chatPage]
        if (!chat.bindedPersona) {
            return null
        }
        const persona = db.personas.find(v => v.id === chat.bindedPersona)
        return persona
    } catch (error) {
        return null
    }
}

// 원본: reference/src/ts/util.ts:126-133 (getUserName)
export function getUserName(db: Pick<Database, 'characters' | 'personas' | 'username'>, selectedCharID: number): string {
    const bindedPersona = checkPersonaBinded(db, selectedCharID)
    if (bindedPersona) {
        return bindedPersona.name
    }
    return db.username ?? 'User'
}

// 원본: reference/src/ts/util.ts:135-142 (getUserIcon)
export function getUserIcon(db: Pick<Database, 'characters' | 'personas' | 'userIcon'>, selectedCharID: number): string {
    const bindedPersona = checkPersonaBinded(db, selectedCharID)
    if (bindedPersona) {
        return bindedPersona.icon
    }
    return db.userIcon ?? ''
}

// 원본: reference/src/ts/util.ts:144-151 (getPersonaPrompt)
export function getPersonaPrompt(db: Pick<Database, 'characters' | 'personas' | 'personaPrompt'>, selectedCharID: number): string {
    const bindedPersona = checkPersonaBinded(db, selectedCharID)
    if (bindedPersona) {
        return bindedPersona.personaPrompt
    }
    return db.personaPrompt ?? ''
}

// 원본: reference/src/ts/util.ts:153-164 (getUserIconProtrait). 원본 철자 그대로.
// 묶인 페르소나의 largePortrait 가 없으면 false 가 아니라 undefined 를 돌려준다(원본 그대로).
export function getUserIconProtrait(
    db: Pick<Database, 'characters' | 'personas' | 'selectedPersona'>,
    selectedCharID: number
): boolean | undefined {
    try {
        const bindedPersona = checkPersonaBinded(db, selectedCharID)
        if (bindedPersona) {
            return bindedPersona.largePortrait
        }
        return db.personas[db.selectedPersona].largePortrait
    } catch (error) {
        return false
    }
}
