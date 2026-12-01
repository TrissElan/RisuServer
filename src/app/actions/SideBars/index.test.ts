import { describe, expect, it } from 'vitest'
import type { Database } from '../../../domain/database'
import type { CardExportDeps } from '../../../formats/card/export/exportCharacterCard'
import { languageFor } from '../../../shared/lang'
import { createActionRegistry } from '../../session/actions'
import type { ActionRegistry } from '../../session/actions'
import { registerSideBarsActions } from './index'
import { QUICK_SETTINGS_GUI_ACTION, registerQuickSettingsGUIActions } from '../Others/QuickSettingsGUIActions'
import type { SideBarsActionDeps } from './index'
import { SIDE_CHAT_LIST_ACTION, registerSideChatListActions } from './SideChatListActions'
import { SIDEBAR_ACTION, registerSidebarActions } from './SidebarActions'
import { DEV_TOOL_ACTION, registerDevToolActions } from './DevToolActions'
import { TOGGLES_ACTION, registerTogglesActions } from './TogglesActions'
import { ONBOARDING_EDITOR_ACTION, registerOnboardingEditorActions } from './OnboardingEditorActions'
import { registerSidebarAvatarActions } from './SidebarAvatarActions'
import { CUSTOM_SIDEBAR_ACTION, registerCustomSidebarActions } from './CustomSidebarActions'
import { DROP_LIST_ACTION, registerDropListActions } from './DropListActions'
import { registerLoreBookActions } from './LoreBook'
import { LOREBOOK_LIST_ACTION } from './LoreBook/LoreBookListActions'
import { LOREBOOK_DATA_ACTION } from './LoreBook/LoreBookDataActions'
import { LOREBOOK_SETTING_ACTION } from './LoreBook/LoreBookSettingActions'
import { registerScriptActions } from './Scripts'
import { TRIGGER_LIST_ACTION } from './Scripts/TriggerListActions'
import { TRIGGER_V1_LIST_ACTION } from './Scripts/TriggerV1ListActions'
import { TRIGGER_V1_DATA_ACTION } from './Scripts/TriggerV1DataActions'
import { TRIGGER_V2_LIST_ACTION } from './Scripts/TriggerV2ListActions'
import { REGEX_LIST_ACTION } from './Scripts/RegexListActions'
import { REGEX_DATA_ACTION } from './Scripts/RegexDataActions'
import {
    CHAR_CONFIG_ACTION,
    CHAR_CONFIG_ADVANCED_ACTION,
    CHAR_CONFIG_DISPLAY_ACTION,
    CHAR_CONFIG_SCRIPTS_ACTION,
    CHAR_CONFIG_SHARE_ACTION,
    CHAR_CONFIG_TAB_ACTION,
    CHAR_CONFIG_TTS_ACTION,
    registerCharConfigActions,
} from './CharConfig'

// 이 시험은 실제 ActionRegistry 에 등록해 이름을 확인한다. 등록 함수가 부르는 의존은 좁은 시험 대역으로 채운다.
// 기대 이름은 각 동작 파일의 *_ACTION 표에서 가져왔다(원본 핸들러 → 동작 대응표는 각 파일 머리에 있다).

function makeLogger() {
    return { debug: () => {}, info: () => {}, warn: () => {}, error: () => {} }
}

function makeDeps(): SideBarsActionDeps {
    const db = { characters: [], globalChatVariables: {} } as unknown as Database
    const files = { pickFiles: async () => [], downloadFile: async () => {} }
    const cardExport: CardExportDeps = {
        readImage: async () => null,
        loadAsset: async () => null,
        reencodeImage: async (img) => img,
        compressImage: async (data) => data,
        reencodeJpeg: async (img) => img,
        getNoneImage: async () => new Uint8Array(),
        set: () => {},
        newId: () => 'id',
        sleep: async () => {},
        now: () => 0,
        timeZone: () => 'UTC',
    }
    return {
        getDatabase: () => db,
        getLanguage: () => languageFor('en'),
        logger: makeLogger(),
        ids: { uuid: () => 'id' },
        changeChatTo: () => {},
        createChatCopyName: () => 'copy',
        exportChat: async () => {},
        exportAllChats: async () => {},
        importChat: async () => {},
        changeChar: async () => {},
        addCharacter: async () => {},
        pickFiles: async () => [],
        saveAsset: async () => 'asset',
        getFileSrc: async () => 'url',
        elementOps: async () => true,
        sendChat: async () => true,
        loadLoreBookV3Prompt: async () => ({ actives: [], matchLog: [] }),
        getModules: () => [],
        getFetchLogs: () => [],
        getFishSpeechModels: async () => [],
        getFiles: () => files,
        getEnv: () => files,
        addGroupChar: async () => {},
        rmCharFromGroup: () => {},
        clock: { now: () => 0 },
        assets: { saveAsset: async () => 'asset', readImage: async () => null },
        image: { gridPng: async () => new Uint8Array() },
        noneImage: { getNoneImage: async () => new Uint8Array() },
        cardExport: () => cardExport,
        getWebSpeechTTSVoices: async () => [],
        getElevenTTSVoices: async () => [],
        getVOICEVOXVoices: async () => [],
        requestFullEncoderReload: () => {},
    }
}

describe('registerSideBarsActions', () => {
    it('모든 갈래의 대표 동작이 등록된다', () => {
        const registry = createActionRegistry({ logger: makeLogger() })
        registerSideBarsActions(registry, makeDeps())
        const names = new Set(registry.names())
        const required = [
            SIDE_CHAT_LIST_ACTION.newChat,
            SIDEBAR_ACTION.open,
            DEV_TOOL_ACTION.setScriptState,
            TOGGLES_ACTION.toggleCheck,
            ONBOARDING_EDITOR_ACTION.setEnabled,
            CUSTOM_SIDEBAR_ACTION.togglePresetList,
            DROP_LIST_ACTION.moveUp,
            LOREBOOK_LIST_ACTION.open,
            LOREBOOK_DATA_ACTION.toggle,
            LOREBOOK_SETTING_ACTION.showCharacter,
            TRIGGER_LIST_ACTION.switchV1,
            TRIGGER_V1_LIST_ACTION.add,
            TRIGGER_V1_DATA_ACTION.toggleOpen,
            TRIGGER_V2_LIST_ACTION.handleTriggerClick,
            REGEX_LIST_ACTION.add,
            REGEX_DATA_ACTION.setField,
            CHAR_CONFIG_ACTION.open,
            CHAR_CONFIG_TAB_ACTION.setSubmenu,
            CHAR_CONFIG_DISPLAY_ACTION.setViewSubMenu,
            CHAR_CONFIG_SCRIPTS_ACTION.addRegex,
            CHAR_CONFIG_SHARE_ACTION.share,
            CHAR_CONFIG_TTS_ACTION.setTtsMode,
            CHAR_CONFIG_ADVANCED_ACTION.addBias,
            QUICK_SETTINGS_GUI_ACTION.selectPage,
        ]
        for (const name of required) {
            expect(names.has(name), name).toBe(true)
        }
    })

    it('개별 등록 함수를 따로 부른 것의 합과 정확히 같다(중복·누락 없음)', () => {
        const aggregate = createActionRegistry({ logger: makeLogger() })
        registerSideBarsActions(aggregate, makeDeps())
        const expected = new Set<string>()
        const lanes: ((registry: ActionRegistry, deps: SideBarsActionDeps) => void)[] = [
            registerSideChatListActions,
            registerSidebarActions,
            registerDevToolActions,
            registerTogglesActions,
            registerOnboardingEditorActions,
            registerSidebarAvatarActions,
            registerCustomSidebarActions,
            registerDropListActions,
            registerLoreBookActions,
            registerScriptActions,
            registerCharConfigActions,
            registerQuickSettingsGUIActions,
        ]
        for (const register of lanes) {
            const r = createActionRegistry({ logger: makeLogger() })
            register(r, makeDeps())
            for (const name of r.names()) expected.add(name)
        }
        expect(new Set(aggregate.names())).toEqual(expected)
        expect(aggregate.names().length).toBe(expected.size)
    })
})
