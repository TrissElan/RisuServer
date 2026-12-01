// 세션 하나의 "지금 선택된 캐릭터·채팅"과 거기서 나오는 값(사용자 이름, 페르소나, 켜진 모듈).
// AGENTS.md "연결할 때 지킬 것": 한 번의 처리에 쓰이는 모든 컨텍스트에 같은 선택을 넣는다. 그래서 모든 컨텍스트가 이 객체의 같은 함수를 부른다.
import type { Chat } from '../../domain/chat'
import type { character, groupChat } from '../../domain/character'
import type { Database } from '../../domain/database'
import type { loreBook } from '../../domain/lorebook'
import type { RisuModule } from '../../domain/module'
import { collectModuleAssets, collectModuleLorebooks, collectModuleRegexScripts, collectModuleToggles } from '../../domain/moduleCollect'
import { createModuleSelector } from '../../domain/moduleSelection'
import type { RisuPersona } from '../../domain/persona'
import type { customscript, triggerscript } from '../../domain/script'
import { checkPersonaBinded, getPersonaPrompt, getUserIcon, getUserName } from '../../domain/userName'
import { collectModuleTriggers } from '../../engine/trigger/moduleTriggers'
import type { Session } from '../session/session'

export interface Selection {
    db(): Database
    selectedCharID(): number
    // 원본: getCurrentCharacter(). 선택된 캐릭터가 없으면 undefined(원본은 타입만 character)
    character(): character | groupChat
    // 원본: getCurrentChat()
    chat(): Chat
    persona(): RisuPersona | null | undefined
    userName(): string
    userIcon(): string
    personaPrompt(): string
    // 원본: getModules(). 캐시를 두지 않는다(db.modules 가 바뀐 뒤에도 늘 지금 것이다).
    modules(): RisuModule[]
    moduleLorebooks(): loreBook[]
    moduleAssets(): [string, string, string][]
    moduleToggles(): string
    moduleRegexScripts(): customscript[]
    moduleTriggers(): triggerscript[]
    // 백그라운드 채팅 실행 도중 사용자가 다른 화면(홈 등)으로 이동해도 진행 중인 요청의 대상 캐릭터·채팅을 고정한다.
    withLockedTarget<T>(charIndex: number, chatPage: number, fn: () => Promise<T>): Promise<T>
}

// 원본: reference/src/ts/util.ts:110-151, reference/src/ts/process/modules.ts:403-507
export function createSelection(session: Session, getDb: () => Database): Selection {
    let locked: { charIndex: number, chatPage: number } | null = null
    const selectedCharID = () => locked ? locked.charIndex : session.stores.selectedCharID.get()
    const currentChatOf = (db: Database, idx: number): Chat => {
        const char = db.characters?.[idx]
        const page = locked ? locked.chatPage : char?.chatPage
        return char?.chats?.[page]
    }
    const persona = () => checkPersonaBinded(getDb(), selectedCharID())
    const modules = (): RisuModule[] => {
        const db = getDb()
        const idx = selectedCharID()
        const character = db.characters?.[idx]
        const currentChat = currentChatOf(db, idx)
        return createModuleSelector().getModules({
            db,
            currentChat,
            character,
            persona: persona(),
        })
    }
    return {
        db: getDb,
        selectedCharID,
        character: () => getDb().characters[selectedCharID()],
        chat: () => currentChatOf(getDb(), selectedCharID()),
        persona,
        userName: () => getUserName(getDb(), selectedCharID()),
        userIcon: () => getUserIcon(getDb(), selectedCharID()),
        personaPrompt: () => getPersonaPrompt(getDb(), selectedCharID()),
        modules,
        moduleLorebooks: () => collectModuleLorebooks(modules()),
        moduleAssets: () => collectModuleAssets(modules()),
        moduleToggles: () => collectModuleToggles(modules()),
        moduleRegexScripts: () => collectModuleRegexScripts(modules()),
        moduleTriggers: () => collectModuleTriggers(modules()),
        async withLockedTarget<T>(charIndex: number, chatPage: number, fn: () => Promise<T>): Promise<T> {
            const prev = locked
            locked = { charIndex, chatPage }
            try {
                return await fn()
            } finally {
                locked = prev
            }
        },
    }
}
