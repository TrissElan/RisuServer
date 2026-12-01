// 채팅 좌측 사이드바의 모델·프롬프트 프리셋·페르소나 선택·바인딩 동작.
// 근거: AGENTS.md (통합 모델 프리셋 기본 방식) 및 reference-pocketrisu/src/lib/SideBars/ModelBind.svelte, PromptBind.svelte
import type { Database } from '../../../domain/database'
import { changeToPreset } from '../../../domain/preset'
import { ActionInputError } from '../../session/actions'
import type { ActionRegistry } from '../../session/actions'
import { isRecord, parseNone, parseText } from '../core/args'
import { changeUserPersona } from '../Setting/Pages/Persona/personaOps'

export const CHAT_BINDING_PANEL = 'lib/SideBars/ChatBindingPanel.svelte'

export const CHAT_BINDING_ACTION = {
    setChatModel: `${CHAT_BINDING_PANEL}#setChatModel`,
    selectPreset: `${CHAT_BINDING_PANEL}#selectPreset`,
    openPresetList: `${CHAT_BINDING_PANEL}#openPresetList`,
    selectPersona: `${CHAT_BINDING_PANEL}#selectPersona`,
    openPersonaList: `${CHAT_BINDING_PANEL}#openPersonaList`,
} as const

export interface ChatBindingActionDeps {
    getDatabase: () => Database | undefined
}

function parseModelSlotArgs(raw: unknown): { slot: 'main' | 'sub' } {
    if (!isRecord(raw) || (raw.slot !== 'main' && raw.slot !== 'sub')) {
        throw new ActionInputError('채팅 모델 슬롯이 올바르지 않다')
    }
    return { slot: raw.slot }
}

export function registerChatBindingActions(registry: ActionRegistry, deps: ChatBindingActionDeps): void {
    registry.register<{ slot: 'main' | 'sub' }, string>({
        name: CHAT_BINDING_ACTION.setChatModel,
        parseArgs: parseModelSlotArgs,
        parseInput: parseText,
        run({ session, args, input }) {
            const db = deps.getDatabase()
            const charIdx = session.stores.selectedCharID.get()
            const char = db?.characters?.[charIdx]
            const chat = char?.chats?.[char.chatPage]
            if (!chat) {
                return
            }
            chat.unifiedModelBinding ??= {}
            chat.unifiedModelBinding[args.slot] = input
        },
    })

    registry.register<null, string>({
        name: CHAT_BINDING_ACTION.selectPreset,
        parseArgs: parseNone,
        parseInput: parseText,
        run({ input }) {
            const db = deps.getDatabase()
            if (!db) {
                return
            }
            const idx = Number(input)
            if (!Number.isInteger(idx) || idx < 0 || idx >= db.botPresets.length) {
                return
            }
            changeToPreset(db, idx, true)
        },
    })

    registry.register<null, null>({
        name: CHAT_BINDING_ACTION.openPresetList,
        parseArgs: parseNone,
        parseInput: parseNone,
        touchesDatabase: false,
        run({ session }) {
            session.stores.openPresetList.set(true)
        },
    })

    registry.register<null, string>({
        name: CHAT_BINDING_ACTION.selectPersona,
        parseArgs: parseNone,
        parseInput: parseText,
        run({ input }) {
            const db = deps.getDatabase()
            if (!db) {
                return
            }
            const idx = Number(input)
            if (!Number.isInteger(idx) || idx < 0 || idx >= db.personas.length) {
                return
            }
            changeUserPersona(db, idx, 'save')
        },
    })

    registry.register<null, null>({
        name: CHAT_BINDING_ACTION.openPersonaList,
        parseArgs: parseNone,
        parseInput: parseNone,
        touchesDatabase: false,
        run({ session }) {
            session.stores.openPersonaList.set(true)
        },
    })
}
