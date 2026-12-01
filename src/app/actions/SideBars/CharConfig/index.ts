// 원본 reference/src/lib/SideBars/CharConfig.svelte 의 동작 등록을 한 곳에 모은다.
//
// 조각
//   basicInfoActions.ts        SubMenu 0(기본정보) + open(licensed·그룹/private 되돌리기)
//   tabBarActions.ts           탭 바(249-277행)
//   characterDisplayActions.ts SubMenu 1(캐릭터 표시, 365-687행)
//   scriptsActions.ts          SubMenu 4(스크립트, 693-735행)
//   shareActions.ts            SubMenu 6(공유, 736-767행)
//   ttsActions.ts              SubMenu 5(TTS, 768-1069행)
//   advancedActions.ts         SubMenu 2(고급 설정, 1070-1301행)
//   charConfigState.ts         지역 상태·바깥 목록 칸·TTS 기본값
//
// 이 쪽이 열릴 때(원본 컴포넌트가 만들어질 때) open 을 부른다. open 은 기본정보 부분(basicInfoActions)을 하고,
// 이어서 onOpen 훅으로 TTS 설정 기본값과 음성 목록 받기를 한다(runCharConfigOpen).
import type { CardAssetStore, CardFallbackImageSource } from '../../../../formats/card/common/interfaces'
import type { CardExportDeps } from '../../../../formats/card/export/exportCharacterCard'
import type { VoicevoxVoiceInfo } from '../../../../engine/contracts/tts'
import type { Clock } from '../../../../ports/clock'
import type { ImageProcessor } from '../../../../ports/image'
import type { Logger } from '../../../../ports/logger'
import type { SettingEnv } from '../../../setting/env'
import type { ActionRegistry } from '../../../session/actions'
import type { Session } from '../../../session/session'
import { registerAdvancedActions } from './advancedActions'
import { registerBasicInfoActions } from './basicInfoActions'
import type { BasicInfoActionDeps } from './basicInfoActions'
import { registerCharacterDisplayActions } from './characterDisplayActions'
import { applyTtsDefault } from './charConfigState'
import type { FishSpeechModel } from './charConfigState'
import { registerScriptsActions } from './scriptsActions'
import { registerShareActions } from './shareActions'
import { registerTabBarActions } from './tabBarActions'
import { loadTtsVoices, registerTtsActions } from './ttsActions'

export { CHAR_CONFIG, CHAR_CONFIG_ACTION, charConfigLocalState, getLicensed, registerBasicInfoActions } from './basicInfoActions'
export type { BasicInfoActionDeps } from './basicInfoActions'
export { CHAR_CONFIG_TAB_ACTION, registerTabBarActions } from './tabBarActions'
export { CHAR_CONFIG_DISPLAY_ACTION, registerCharacterDisplayActions } from './characterDisplayActions'
export type { CharacterDisplayActionDeps } from './characterDisplayActions'
export { CHAR_CONFIG_SCRIPTS_ACTION, registerScriptsActions } from './scriptsActions'
export type { ScriptsActionDeps } from './scriptsActions'
export { CHAR_CONFIG_SHARE_ACTION, registerShareActions } from './shareActions'
export type { ShareActionDeps } from './shareActions'
export { CHAR_CONFIG_TTS_ACTION, loadTtsVoices, registerTtsActions } from './ttsActions'
export type { TtsActionDeps } from './ttsActions'
export { CHAR_CONFIG_ADVANCED_ACTION, registerAdvancedActions } from './advancedActions'
export type { AdvancedActionDeps } from './advancedActions'
export { applyTtsDefault, ttsConfigReady } from './charConfigState'

// 이 컴포넌트가 요구하는 것. 연결하는 쪽(src/app/compose)이 세션마다 만든다.
export interface CharConfigActionDeps extends BasicInfoActionDeps {
    logger: Logger
    clock: Clock
    // 원본: reference/src/ts/globalApi.svelte.ts:234 (saveAsset), :272 (readImage)
    assets: Pick<CardAssetStore, 'saveAsset' | 'readImage'>
    // 원본: reference/src/ts/characters.ts:722-798 (makeGroupImage 의 canvas)
    image: Pick<ImageProcessor, 'gridPng'>
    // 원본: /none.webp
    noneImage: CardFallbackImageSource
    // 카드 내보내기에 필요한 것(에셋 읽기, 이미지 처리, 진행 표시, 식별자, 대기, 시각, 시간대)
    cardExport: (session: Session) => CardExportDeps
    // 원본: reference/src/ts/util.ts:44-99 (selectSingleFile, selectMultipleFile), globalApi.svelte.ts:69 (downloadFile)
    getFiles: (session: Session) => Pick<SettingEnv, 'downloadFile' | 'pickFiles'>
    // 원본: reference/src/ts/process/tts.ts:441-445, 447-459, 461-473. 단추를 누른 세션의 것으로 묶어 넘긴다.
    getWebSpeechTTSVoices: (session: Session) => Promise<string[]>
    getElevenTTSVoices: (session: Session) => Promise<{ voice_id: string, name: string }[]>
    getVOICEVOXVoices: (session: Session) => Promise<VoicevoxVoiceInfo[]>
    // 원본: reference/src/lib/SideBars/CharConfig.svelte:198-223 (getFishSpeechModels)
    getFishSpeechModels: (session: Session) => Promise<FishSpeechModel[]>
    // 원본: reference/src/ts/characters.ts:838 (requiresFullEncoderReload.state = true)
    requestFullEncoderReload: () => void
}

// 원본의 나머지 $effect.pre 들(115-176행의 TTS 설정 기본값, 799·809·821·1039행의 음성 목록 받기).
// basicInfoActions 의 open 이 이 훅을 부른다.
async function runCharConfigOpen(registry: ActionRegistry, session: Session, deps: CharConfigActionDeps): Promise<void> {
    const db = deps.getDatabase()
    const char = db.characters[session.stores.selectedCharID.get()]
    if (!char) {
        return
    }
    if (applyTtsDefault(char)) {
        session.notifyDatabaseChanged('characters')
    }
    await loadTtsVoices(registry, session, deps, char)
}

export function registerCharConfigActions(registry: ActionRegistry, deps: CharConfigActionDeps): void {
    registerBasicInfoActions(registry, {
        ...deps,
        onOpen: (session) => runCharConfigOpen(registry, session, deps),
    })
    registerTabBarActions(registry, {
        onEnterTts: (session) => {
            const char = deps.getDatabase().characters[session.stores.selectedCharID.get()]
            if (char) {
                return loadTtsVoices(registry, session, deps, char)
            }
        },
    })
    registerCharacterDisplayActions(registry, deps)
    registerScriptsActions(registry, deps)
    registerShareActions(registry, deps)
    registerTtsActions(registry, deps)
    registerAdvancedActions(registry, deps)
}
