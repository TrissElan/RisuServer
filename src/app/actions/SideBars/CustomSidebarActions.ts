// 원본: reference/src/lib/SideBars/CustomSidebar.svelte
//
// 원본 핸들러 → 동작
//   preset 단추 onclick (38-40행: openPresetList 를 뒤집는다)                         → togglePresetList
//   loadout 단추 onclick (46-48행: loadoutModalStore.open 을 뒤집는다)                → toggleLoadoutModal
//   persona 단추 onclick (50-55행: bindedPersona 가 없을 때만 openPersonaList 를 뒤집는다) → togglePersonaList
//   persona 핀 단추 onclick (67-79행: e.stopPropagation 뒤에 페르소나 id 를 만들고 채팅의 bindedPersona 를 뒤집는다) → togglePersonaBind
//   ModelList bind:value={DBState.db.aiModel} (36행)                                  → setAiModel
//
// 원본은 DBState·스토어를 모듈 전역에서 읽었다. 서버판은 getDatabase·session.stores 로 받는다.
// 원본의 v4()(uuid)는 IdGenerator.uuid() 로 받는다. checkPersonaBinded 는 src/domain/userName 의 것을 쓴다.
// 원본이 import 하지만 쓰지 않는 getUserName(12행)은 옮기지 않았다(원본도 personaName 에 DBState.db.username 을 쓴다).
import type { Database } from '../../../domain/database'
import { checkPersonaBinded } from '../../../domain/userName'
import type { IdGenerator } from '../../../ports/id'
import type { ActionRegistry } from '../../session/actions'
import { parseNone, parseText } from '../core/args'

export const CUSTOM_SIDEBAR = 'lib/SideBars/CustomSidebar.svelte'
export const CUSTOM_SIDEBAR_ACTION = {
    togglePresetList: `${CUSTOM_SIDEBAR}#togglePresetList`,
    toggleLoadoutModal: `${CUSTOM_SIDEBAR}#toggleLoadoutModal`,
    togglePersonaList: `${CUSTOM_SIDEBAR}#togglePersonaList`,
    togglePersonaBind: `${CUSTOM_SIDEBAR}#togglePersonaBind`,
    setAiModel: `${CUSTOM_SIDEBAR}#setAiModel`,
} as const

export interface CustomSidebarActionDeps {
    getDatabase: () => Database
    ids: IdGenerator
}

export function registerCustomSidebarActions(registry: ActionRegistry, deps: CustomSidebarActionDeps): void {
    // 원본 38-40행
    registry.register<null, null>({
        name: CUSTOM_SIDEBAR_ACTION.togglePresetList,
        touchesDatabase: false,
        parseArgs: parseNone,
        parseInput: parseNone,
        run({ session }) {
            session.stores.openPresetList.set(!session.stores.openPresetList.get())
        },
    })

    // 원본 46-48행
    registry.register<null, null>({
        name: CUSTOM_SIDEBAR_ACTION.toggleLoadoutModal,
        touchesDatabase: false,
        parseArgs: parseNone,
        parseInput: parseNone,
        run({ session }) {
            session.stores.loadoutModalStore.open = !session.stores.loadoutModalStore.open
        },
    })

    // 원본 50-55행
    registry.register<null, null>({
        name: CUSTOM_SIDEBAR_ACTION.togglePersonaList,
        touchesDatabase: false,
        parseArgs: parseNone,
        parseInput: parseNone,
        run({ session }) {
            if (checkPersonaBinded(deps.getDatabase(), session.stores.selectedCharID.get())) {
                return
            }
            session.stores.openPersonaList.set(!session.stores.openPersonaList.get())
        },
    })

    // 원본 67-79행
    registry.register<null, null>({
        name: CUSTOM_SIDEBAR_ACTION.togglePersonaBind,
        parseArgs: parseNone,
        parseInput: parseNone,
        run({ session, notifyDatabaseChanged }) {
            const db = deps.getDatabase()
            const selectedCharID = session.stores.selectedCharID.get()
            const chatIndex = db.characters[selectedCharID].chatPage
            const persona = db.personas[db.selectedPersona]
            if (!persona.id) {
                persona.id = deps.ids.uuid()
            }
            if (checkPersonaBinded(db, selectedCharID)) {
                db.characters[selectedCharID].chats[chatIndex].bindedPersona = ''
            } else {
                db.characters[selectedCharID].chats[chatIndex].bindedPersona = persona.id
            }
            notifyDatabaseChanged('characters')
            notifyDatabaseChanged('personas')
        },
    })

    // 원본 36행 (ModelList 의 bind:value)
    registry.register<null, string>({
        name: CUSTOM_SIDEBAR_ACTION.setAiModel,
        parseArgs: parseNone,
        parseInput: parseText,
        run({ input, notifyDatabaseChanged }) {
            deps.getDatabase().aiModel = input
            notifyDatabaseChanged('aiModel')
        },
    })
}
