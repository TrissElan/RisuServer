// select·segmented 항목의 재설정 효과를 DB 에 쓰는 효과(원본 SettingSelect.svelte, SettingSegmented.svelte 의 $effect).
//
// 원본: reference/src/lib/Setting/Wrappers/SettingSelect.svelte:25-44, SettingSegmented.svelte:24-34
//   보이는 선택지에 지금 값이 없으면 마지막(segmented 는 가장 가까운 숫자) 선택지의 값으로 바꿔 setSettingValue 로 DB 에 쓴다.
//   이 $effect 는 항목이 그려지는 동안 처음 한 번, 그리고 조건이 읽는 값(DB, modelInfo 등)이 바뀔 때마다 다시 돈다. 그려지지 않는 쪽에서는 돌지 않는다
//   (모델을 다른 쪽에서 바꾸고 이 쪽을 열지 않으면 원본도 고치지 않는다).
// 서버판은 그리는 중에 DB 를 쓰지 않으므로(규약 core/context.ts) 이 효과가 한다. 판정은 src/app/setting/optionReset.ts 의 것을 그리는 쪽과 함께 쓴다.
//
// 언제 도는가
//   붙인 직후, 설정 창이 열리고 닫힐 때(settingsOpen), 쪽이 바뀔 때(SettingsMenuIndex),
//   세션에 바뀜 알림이 왔을 때: 이름이 'DBState' 로 시작하는 것(DB), 'settingsOpen', 'SettingsMenuIndex', 'langState', 'local:' 로 시작하는 것(쪽의 지역 상태. 탭 번호, 접는 칸 열림)
//   무엇이라도 DB 에 썼으면 session.notifyDatabaseChanged() 로 알린다. 그 알림으로 다시 돌지만 판정이 같아져 아무것도 쓰지 않고 멈춘다.
//
// 지금 그려지는 쪽의 항목 목록(pageItems. 설정 창이 열려 있을 때만. 메뉴 번호는 원본 reference/src/lib/Setting/Settings.svelte:196-234)
//   1 BotSettings        탭(submenu)이 1 또는 -1 이면 allBasicParameterItems(원본 BotSettings.svelte:496. 모델은 DB 의 aiModel, subModel).
//                        ChatFormatSettings 가 그려지는 자리(원본 BotSettings.svelte:485-487, 559-561, OobaSettings.svelte:21-22, OpenrouterSettings.svelte:98-100)의 조건이 참이면 chatFormatSettingsItems.
//   3 DisplaySettings    탭(submenu)이 0/-1 이면 displayThemeSettingsItems, 1/-1 이면 displaySizeSettingsItems, 2/-1 이면 displayOtherSettingsItems(원본 DisplaySettings.svelte)
//   6 AdvancedSettings   advancedSettingsItems
//   10 LanguageSettings  languageSettingsItems
//   11 AccessibilitySettings accessibilitySettingsItems
// 봇 설정 쪽이 쓰던 runBotSettingsEffects(Pages/Bot/BotSettingsActions.ts)는 그대로 둔다. 거기서 하는 thinkingType 되돌리기(원본 BotSettings.svelte:128-133)를 이 효과가 다시 하지 않는다.
//   두 효과가 같은 thinkingType 을 건드려도 결과가 같다(parity/viewSettingBot.test.ts 가 원본과 견준다).
// 설정 창 밖에서 BotSettings 를 그리는 쪽(QuickSettingsGUI)은 이 효과가 다루지 않는다.
import { runSettingOptionEffects } from '../../../setting/optionReset'
import type { SettingItem } from '../../../setting/types'
import type { Session } from '../../../session/session'
import { accordionLocalState } from '../../UI/AccordionActions'
import { instanceKey } from '../../UI/model/modelArgs'
import { botSettingsLocalState } from '../Pages/Bot/botSettingsModel'
import { displaySettingsLocalState } from '../Pages/Display/DisplaySettingsActions'
import { settingContextFor } from './settingWrapperModel'
import type { SettingActionDeps } from './settingWrapperModel'

// 이 이름의 바뀜이 오면 효과를 다시 돌린다.
function isRelevantChange(name: string): boolean {
    return name.startsWith('DBState') || name === 'settingsOpen' || name === 'SettingsMenuIndex' || name === 'langState' || name.startsWith('local:')
}

// ChatFormatSettings 가 그려지는 자리(원본이 <ChatFormatSettings /> 를 놓은 곳)에서 그 항목들이 그려지는가
// 원본: reference/src/lib/Setting/Pages/BotSettings.svelte:485-487, 559-561, OobaSettings.svelte:21-22, OpenrouterSettings.svelte:98-100
function botChatFormatShown(session: Session, deps: SettingActionDeps, submenu: number): boolean {
    const db = deps.getDatabase()
    // 485-487행: 모델 칸(submenu 0 또는 -1)
    if ((submenu === 0 || submenu === -1) && (db.aiModel.startsWith('horde') || db.aiModel === 'kobold')) {
        return true
    }
    if (submenu !== 1 && submenu !== -1) {
        return false
    }
    // 559-561행: 매개변수 칸의 textgen_webui 갈래
    if (db.aiModel === 'textgen_webui' || db.aiModel === 'mancer' || db.aiModel.startsWith('local_') || db.aiModel.startsWith('hf:::')) {
        return true
    }
    // 617-619행 OobaSettings, 21-22행: 지시 모드(aiModel === 'ooba')의 바깥 칸(Accordion)이 열려 있을 때
    if (db.aiModel === 'ooba' && accordionLocalState(session.local, instanceKey('OobaSettings')).open.get()) {
        return true
    }
    // 621-623행 OpenrouterSettings, 98-100행: 바깥 칸이 열려 있고 지시 프롬프트를 쓸 때
    if (db.aiModel.startsWith('openrouter') && db.useInstructPrompt && accordionLocalState(session.local, instanceKey('OpenrouterSettings')).open.get()) {
        return true
    }
    return false
}

// 지금 그려지는 쪽의 select·segmented 항목이 들어 있는 목록. 설정 창이 닫혀 있으면 빈 목록이다.
function pageItems(session: Session, deps: SettingActionDeps): SettingItem[] {
    if (!session.stores.settingsOpen.get()) {
        return []
    }
    const db = deps.getDatabase()
    const catalog = deps.catalogs.for(deps.getLanguage())
    switch (session.stores.SettingsMenuIndex.get()) {
        case 1: {
            const submenu = botSettingsLocalState(session.local, db).submenu.get()
            const items: SettingItem[] = []
            if (submenu === 1 || submenu === -1) {
                items.push(...catalog.allBasicParameterItems)
            }
            if (botChatFormatShown(session, deps, submenu)) {
                items.push(...catalog.chatFormatSettingsItems)
            }
            return items
        }
        case 3: {
            const submenu = displaySettingsLocalState(session.local, db).submenu.get()
            return [
                ...(submenu === 0 || submenu === -1 ? catalog.displayThemeSettingsItems : []),
                ...(submenu === 1 || submenu === -1 ? catalog.displaySizeSettingsItems : []),
                ...(submenu === 2 || submenu === -1 ? catalog.displayOtherSettingsItems : []),
            ]
        }
        case 6:
            return catalog.advancedSettingsItems
        case 10:
            return catalog.languageSettingsItems
        case 11:
            return catalog.accessibilitySettingsItems
        default:
            return []
    }
}

// 세션을 만들 때 한 번 붙인다. 돌려받은 함수를 부르면 뗀다.
// 원본: reference/src/lib/Setting/Wrappers/SettingSelect.svelte:25-44, SettingSegmented.svelte:24-34 ($effect)
export function attachSettingOptionEffects(session: Session, deps: SettingActionDeps): () => void {
    const run = () => {
        const pending: Promise<void>[] = []
        let wrote: boolean
        try {
            // 저장소의 바뀜 알림(onChange) 안에서 불리므로 던지지 않는다(던지면 그 값을 바꾼 동작이 끊긴다).
            const items = pageItems(session, deps)
            if (items.length === 0) {
                return
            }
            wrote = runSettingOptionEffects(items, settingContextFor(deps, session), deps.getEnv(session), deps.getLanguage(), pending)
        } catch (error) {
            deps.logger.error('설정 항목의 선택지 재설정 중 오류', error)
            return
        }
        if (!wrote) {
            return
        }
        session.notifyDatabaseChanged()
        if (pending.length > 0) {
            // 기다린 뒤의 onChange 가 DB 를 더 고쳤을 수 있다(예: 언어 목록의 language 되돌리기).
            Promise.all(pending).then(
                () => session.notifyDatabaseChanged(),
                (error) => {
                    deps.logger.error('설정 항목의 선택지 재설정 중 onChange 오류', error)
                    session.notifyDatabaseChanged()
                },
            )
        }
    }
    const offChange = session.subscribe((change) => {
        if (!change.closed && change.names.some(isRelevantChange)) {
            run()
        }
    })
    const offOpen = session.stores.settingsOpen.onChange(run)
    const offIndex = session.stores.SettingsMenuIndex.onChange(run)
    run()
    return () => {
        offChange()
        offOpen()
        offIndex()
    }
}
