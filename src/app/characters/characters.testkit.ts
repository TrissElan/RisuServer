// src/app 의 테스트가 함께 쓰는 가짜 deps. 뜬 알림과 부른 순서를 기록한다.
import { createBlankChar } from '../../domain/characterLookup'
import type { character, groupChat } from '../../domain/character'
import type { Database } from '../../domain/database'
import type { Clock } from '../../ports/clock'
import type { IdGenerator } from '../../ports/id'
import type { Store } from '../../ports/store'
import type { UserDialog } from '../../ports/userDialog'
import { languageFor } from '../../shared/lang'

export function createStore<T>(initial: T): Store<T> & { history: T[] } {
    let value = initial
    const history: T[] = []
    return {
        history,
        get: () => value,
        set: (v: T) => { value = v; history.push(v) },
    }
}

export function createIds(prefix = 'id'): IdGenerator & { count(): number } {
    let n = 0
    return { uuid: () => `${prefix}-${++n}`, count: () => n }
}

export function createClock(now = 1_700_000_000_000): Clock & { value: number } {
    const c = { value: now, now: () => c.value }
    return c
}

export interface DialogCall {
    name: string
    args: unknown[]
}

export interface DialogScript {
    selects?: string[]
    confirms?: boolean[]
    addCharacter?: string
    selectChar?: string
    tos?: boolean
}

// UserDialog 전체를 흉내 낸다. 묻는 메서드는 script 의 답을 차례로 돌려준다.
export function createFakeDialog(script: DialogScript = {}) {
    const calls: DialogCall[] = []
    const selects = [...(script.selects ?? [])]
    const confirms = [...(script.confirms ?? [])]
    const rec = (name: string) => (...args: unknown[]) => { calls.push({ name, args }) }
    const dialog = {
        setAlert: rec('setAlert'),
        alertError: rec('alertError'),
        alertNormal: rec('alertNormal'),
        alertWait: rec('alertWait'),
        alertMd: rec('alertMd'),
        alertToast: rec('alertToast'),
        alertClear: rec('alertClear'),
        alertSelect: async (...args: unknown[]) => { calls.push({ name: 'alertSelect', args }); return selects.shift() ?? '0' },
        alertConfirm: async (...args: unknown[]) => { calls.push({ name: 'alertConfirm', args }); return confirms.shift() ?? false },
        alertAddCharacter: async () => { calls.push({ name: 'alertAddCharacter', args: [] }); return script.addCharacter ?? '' },
        alertSelectChar: async () => { calls.push({ name: 'alertSelectChar', args: [] }); return script.selectChar ?? '' },
        alertTOS: async () => { calls.push({ name: 'alertTOS', args: [] }); return script.tos ?? true },
    } as unknown as UserDialog
    return {
        dialog,
        calls,
        of: (name: string) => calls.filter(c => c.name === name).map(c => c.args),
    }
}

export const lang = languageFor('en')

export function makeChar(over: Partial<character> = {}, ids: IdGenerator = createIds('c')): character {
    return { ...createBlankChar(() => ids.uuid()), ...over }
}

export function makeGroup(over: Partial<groupChat> = {}): groupChat {
    return {
        type: 'group',
        name: 'G',
        firstMessage: '',
        chats: [{ message: [], note: '', name: 'Chat 1', localLore: [] }],
        chatFolders: [],
        chatPage: 0,
        viewScreen: 'none',
        globalLore: [],
        characters: [],
        autoMode: false,
        useCharacterLore: true,
        emotionImages: [],
        customscript: [],
        chaId: 'group-id',
        firstMsgIndex: -1,
        characterTalks: [],
        characterActive: [],
        realmId: '',
        ...over,
    } as groupChat
}

export function makeDb(over: Partial<Database> = {}): Database {
    return {
        characters: [],
        characterOrder: [],
        personas: [],
        username: 'User',
        statics: { messages: 0, imports: 0 },
        blockedRealmCreators: [],
        goCharacterOnImport: false,
        hideAllImages: false,
        ...over,
    } as unknown as Database
}
