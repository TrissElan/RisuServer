// 페르소나 목록을 고치는 일. 원본 reference/src/ts/persona.ts 의 DB 만 만지는 함수들이다(전역 DBState.db 대신 db 를 인자로 받는다).
// 설정 쪽(PersonaSettings)과 목록 창(ListedPersona)이 함께 쓴다.
import type { Database } from '../../../../../domain/database'

export type PersonaDb = Pick<Database, 'personas' | 'selectedPersona' | 'username' | 'userIcon' | 'personaPrompt' | 'userNote'>

// 원본: reference/src/ts/persona.ts:29-34
export function saveUserPersona(db: PersonaDb): void {
    db.personas[db.selectedPersona].name = db.username
    db.personas[db.selectedPersona].icon = db.userIcon
    db.personas[db.selectedPersona].personaPrompt = db.personaPrompt
    db.personas[db.selectedPersona].note = db.userNote
}

// 원본: reference/src/ts/persona.ts:36-47
export function changeUserPersona(db: PersonaDb, id: number, save: 'save' | 'noSave' = 'save'): void {
    if (save === 'save') {
        saveUserPersona(db)
    }
    const pr = db.personas[id]
    db.personaPrompt = pr.personaPrompt
    db.username = pr.name
    db.userIcon = pr.icon
    db.userNote = pr.note as string
    db.selectedPersona = id
}
