// 설정 창의 오른쪽에 그리는 쪽의 번호표. 원본: reference/src/lib/Setting/Settings.svelte:196-233 ({#if $SettingsMenuIndex === 번호} ... 사슬)
//
// 번호 → 쪽. 각 줄은 옮겨진 화면 함수를 부른다. 번호가 이 표에 없거나 15 인데 너비가 768 미만이면 쪽은 비어 있다(원본의 {#if} 사슬이 아무 것도 그리지 않는 경우).
// 쪽 안쪽의 아직 옮겨지지 않은 자식(LoreBookSetting, RegexList, DropList, AllSeperateParameters, LoreBookList, TriggerList)은 각 쪽이 notMoved 를 던진다.
//
//   번호  쪽(원본 컴포넌트)                              원본 줄   쪽에 넘기는 것
//    0    UserSettings (Pages/UserSettings.svelte)         197
//    1    BotSettings (Pages/BotSettings.svelte)           199     goPromptTemplate 콜백($SettingsMenuIndex = 13)
//    2    OtherBotSettings (Pages/OtherBotSettings.svelte) 203
//    3    DisplaySettings (Pages/DisplaySettings.svelte)   205
//    4    PluginSettings (Pages/PluginSettings.svelte)     207
//    5    FilesSettings (Pages/FilesSettings.svelte)       209     (왼쪽 메뉴에 단추가 없다)
//    6    AdvancedSettings (Pages/AdvancedSettings.svelte) 211
//    7    Communities (Pages/Communities.svelte)           213     (단추가 없다)
//    8    GlobalLoreBookSettings                           215     bind:openLoreList (단추가 없다)
//    9    GlobalRegex (Pages/GlobalRegex.svelte)           217     (단추가 없다)
//   10    LanguageSettings (Pages/LanguageSettings.svelte) 219
//   11    AccessibilitySettings                            221
//   12    PersonaSettings (Pages/PersonaSettings.svelte)   223
//   13    PromptSettings (Pages/PromptSettings.svelte)     227     onGoBack 콜백($SettingsMenuIndex = 1)
//   14    ModuleSettings (Pages/Module/ModuleSettings.svelte) 225
//   15    HotkeySettings (Pages/HotkeySettings.svelte)     231     창 너비가 768 이상일 때만
// 번호 77(원본 ThanksPage, 후원자 목록)은 표에 없다: AGENTS.md 제외하는 기능 > 후원자 목록. 77 이 스토어에 들어 있으면 쪽이 없는 번호이므로 오른쪽 쪽은 빈 div 이다(원본에서 없는 번호일 때와 같다).
//
// 줄 번호는 reference/src/lib/Setting/Settings.svelte 의 `{:else if $SettingsMenuIndex === 번호}` 줄이다.
import { botSettingsLocalState } from '../../app/actions/Setting/Pages/Bot/botSettingsModel'
import type { ActRef, Html, ViewContext } from '../core'
import { AccessibilitySettings } from './Pages/AccessibilitySettings'
import { AdvancedSettings } from './Pages/AdvancedSettings'
import { BotSettings } from './Pages/BotSettings'
import type { BotSettingsUnmoved } from './Pages/BotSettings'
import { ChatFormatSettings } from './Pages/ChatFormatSettings'
import { Communities } from './Pages/Communities'
import { DisplaySettings } from './Pages/DisplaySettings'
import { FilesSettings } from './Pages/FilesSettings'
import { GlobalLoreBookSettings } from './Pages/GlobalLoreBookSettings'
import type { GlobalLoreBookSettingsProps } from './Pages/GlobalLoreBookSettings'
import { GlobalRegex } from './Pages/GlobalRegex'
import { HotkeySettings } from './Pages/HotkeySettings'
import { IllustrationSettings } from './Pages/IllustrationSettings'
import { LanguageSettings } from './Pages/LanguageSettings'
import { LongTermMemorySettings } from './Pages/LongTermMemorySettings'
import { ModuleSettings } from './Pages/Module/ModuleSettings'
import type { ModuleSettingsProps } from './Pages/Module/ModuleSettings'
import { OtherBotSettings } from './Pages/OtherBotSettings'
import { PersonaSettings } from './Pages/PersonaSettings'
import { PluginSettings } from './Pages/PluginSettings'
import { PromptSettings } from './Pages/PromptSettings'
import { UnifiedModelSettings } from './Pages/UnifiedModelSettings'
import { UserSettings } from './Pages/UserSettings'

export interface SettingsPageEnv {
    // 원본 BotSettings 의 goPromptTemplate 콜백 ($SettingsMenuIndex = 13)
    goPromptTemplate: ActRef
    // 원본 PromptSettings 의 onGoBack 콜백 ($SettingsMenuIndex = 1)
    onGoBack: ActRef
    // 원본 Settings.svelte 의 $state openLoreList 와 GlobalLoreBookSettings 의 bind:openLoreList(값을 받는 동작 참조)
    openLoreList: boolean
    bindOpenLoreList: ActRef
}

export type SettingsPage = (env: SettingsPageEnv, ctx: ViewContext) => Promise<Html>

// 아직 옮겨지지 않은 자식을 바꿔 끼우는 자리. 주지 않으면 각 쪽이 notMoved 를 던진다(RegexList, DropList, AllSeperateParameters, LoreBookSetting, LoreBookList, TriggerList).
// 그 컴포넌트가 옮겨지면 기본값(createSettingsPages 의 인자 없음)이 그것을 부르도록 아래 한 곳을 고친다. 시험은 이 자리에 대역을 넣는다.
export interface SettingsPageChildren {
    // 원본 BotSettings.svelte:796 (프리셋 정규식), GlobalRegex.svelte:12
    regexList?: (ctx: ViewContext) => Promise<Html>
    // 원본 BotSettings.svelte:848 (formatingOrder)
    dropList?: (ctx: ViewContext) => Promise<Html>
    // 원본 SeparateParametersSection.svelte 안의 AllSeperateParameters
    allSeparateParameters?: BotSettingsUnmoved['allSeparateParameters']
    // 원본 GlobalLoreBookSettings.svelte:15
    loreBookSetting?: GlobalLoreBookSettingsProps['loreBookSetting']
    // 원본 ModuleMenu.svelte:211, 232, 311
    moduleLists?: ModuleSettingsProps['menu']
}

// BotSettings 가 안쪽에 두는 자식 가운데 옮겨진 것을 잇는다(원본 BotSettings.svelte:34-40 의 import).
//   ChatFormatSettings(486, 560행) → 옮겨짐. OobaSettings 와 OpenrouterSettings 도 같은 함수를 받는다.
//   PromptSettings(725행 mode='inline' subMenu={1}, 853행 mode='inline') → 옮겨짐. BotSettings.ts 는 두 자리를 같은 함수로 부르므로(둘 다 ctx 만 준다)
//     원본 853행 자리는 탭 번호(submenu)가 2 일 때만, 725행 자리는 3 일 때만 그려지므로(그 밖의 탭에서는 둘 다 그려지지 않는다) 탭 번호로 가른다.
//     두 화면이 서로 다른 지역 상태를 가지도록 instance 이름을 다르게 준다.
function botSettingsChildren(children: SettingsPageChildren): BotSettingsUnmoved {
    return {
        chatFormatSettings: (ctx) => ChatFormatSettings({}, ctx),
        promptSettings: (ctx) => {
            const submenu = botSettingsLocalState(ctx.local, ctx.getDatabase()!).submenu.get()
            return submenu === 2
                ? PromptSettings({ mode: 'inline', instance: 'BotSettings/prompt' }, ctx)
                : PromptSettings({ mode: 'inline', subMenu: 1, instance: 'BotSettings/promptTemplate' }, ctx)
        },
        regexList: children.regexList,
        dropList: children.dropList,
        allSeparateParameters: children.allSeparateParameters,
    }
}

export function createSettingsPages(children: SettingsPageChildren = {}): Readonly<Record<number, SettingsPage>> {
    return {
        0: (_env, ctx) => UserSettings({}, ctx),
        1: (env, ctx) => BotSettings({ goPromptTemplate: env.goPromptTemplate, unmoved: botSettingsChildren(children) }, ctx),
        2: (_env, ctx) => OtherBotSettings({}, ctx),
        3: (_env, ctx) => DisplaySettings({}, ctx),
        4: (_env, ctx) => PluginSettings({}, ctx),
        5: (_env, ctx) => FilesSettings({}, ctx),
        6: (_env, ctx) => AdvancedSettings({}, ctx),
        7: (_env, ctx) => Communities({}, ctx),
        8: (env, ctx) => GlobalLoreBookSettings({ openLoreList: env.openLoreList, bindOpenLoreList: env.bindOpenLoreList, loreBookSetting: children.loreBookSetting }, ctx),
        9: (_env, ctx) => GlobalRegex({ regexList: children.regexList ? (_props, c) => children.regexList!(c) : undefined }, ctx),
        10: (_env, ctx) => LanguageSettings({}, ctx),
        11: (_env, ctx) => AccessibilitySettings({}, ctx),
        12: (_env, ctx) => PersonaSettings({}, ctx),
        13: (env, ctx) => PromptSettings({ onGoBack: env.onGoBack }, ctx),
        14: (_env, ctx) => ModuleSettings({ menu: children.moduleLists }, ctx),
        15: (_env, ctx) => HotkeySettings({}, ctx),
        16: (_env, ctx) => UnifiedModelSettings({}, ctx),
        18: (_env, ctx) => LongTermMemorySettings({}, ctx),
        19: (_env, ctx) => IllustrationSettings({}, ctx),
    }
}

export const SETTINGS_PAGES: Readonly<Record<number, SettingsPage>> = createSettingsPages()

// 원본: Settings.svelte:230. 15(단축키)는 창 너비가 768 이상일 때만 그린다.
export function settingsPageFor(index: number, windowWidth: number, pages: Readonly<Record<number, SettingsPage>> = SETTINGS_PAGES): SettingsPage | null {
    if (index === 15 && windowWidth < 768) {
        return null
    }
    return pages[index] ?? null
}

