// 원본 reference/src/lib/Setting 아래 모든 동작의 등록을 한 곳에 모은다(바로 아래 Settings, 목록 창 셋, Wrappers, Pages 아래 모든 쪽). 최상위 연결(src/app/compose)이 이 함수 하나를 부른다.
//
// 연결하는 쪽이 할 일
//   const setting = registerSettingActions(registry, deps)   deps: SettingActionDeps (아래)
//   세션을 만들 때 setting.attachEffects(session) 를 부른다. 돌려받은 함수를 부르면 뗀다.
//     - 설정 창이 열릴 때 처음 쪽을 정한다(원본 Settings.svelte:28-30).
//     - 봇 설정 쪽이 열릴 때 바깥 목록(모델 목록 등)을 받는다(원본 BotSettings 가 그리며 받던 것).
//     - 그 밖의 봇 설정 쪽이 열릴 때 최대 기억 비율을 센다.
//     - 플러그인 쪽이 열릴 때 업데이트를 확인한다.
//     - 지금 열린 쪽의 select·segmented 항목이 고른 값이 조건으로 사라졌으면 마지막(가까운) 선택지로 DB 를 고친다(원본 SettingSelect·SettingSegmented 의 $effect. Wrappers/SettingOptionEffects.ts).
//   BotSettings 를 설정 창 밖에서 그리는 쪽(QuickSettingsGUI)은 그릴 때 setting.bot.open(session) 을 부른다.
//   따로 등록돼 있어야 하는 것: 공용 위젯 동작(registerUiGuiActions), 모델 고르기(registerUiModelActions), registerUiMainActions(Accordion, PromptDataItem, NanoGPT 위젯 등).
//
// 등록하는 동작 이름은 '<원본 경로>#<핸들러>' 이고 겹치면 registry 가 던진다(이미 등록된 동작이다). 겹치지 않음과 모든 *_ACTION 이 등록됨은 index.test.ts 가 본다.
import type { Database } from '../../../domain/database'
import type { LLMModel } from '../../../engine/llm/catalog/types'
import type { CardAssetStore } from '../../../formats/card/common/interfaces'
import type { BlobStore } from '../../../ports/blobStore'
import type { Clock } from '../../../ports/clock'
import type { IdGenerator } from '../../../ports/id'
import type { ImageProcessor } from '../../../ports/image'
import type { Logger } from '../../../ports/logger'
import type { LanguageTable } from '../../../shared/lang'
import type { ActionRegistry } from '../../session/actions'
import type { Session } from '../../session/session'
import { exportAsDataset } from '../../storage/exportAsDataset'
import { createSettingCatalogs } from '../../setting/catalog'
import type { SettingEnv } from '../../setting/env'
import { registerAdvancedPageActions } from './Pages/Advanced'
import type { AdvancedActionDeps } from './Pages/Advanced'
import { attachBotSettingsEffects, registerBotPageActions } from './Pages/Bot'
import type { BotSettingsActionDeps, BotSettingsHandle } from './Pages/Bot'
import { registerDisplayPageActions } from './Pages/Display'
import type { DisplayActionDeps } from './Pages/Display'
import { registerLanguagePageActions } from './Pages/Language'
import { registerIllustrationSettingsActions } from './Pages/IllustrationSettingsActions'
import { registerLongTermMemoryActions } from './Pages/LongTermMemoryActions'
import { registerMiscPageActions } from './Pages/Misc'
import { registerModulePageActions } from './Pages/Module'
import type { ModulePageActionDeps } from './Pages/Module'
import { attachOtherBotSettingsEffects, registerOtherBotSettingsActions } from './Pages/OtherBot'
import type { OtherBotSettingsActionDeps, OtherBotSettingsHandle } from './Pages/OtherBot'
import { registerPersonaSettingsActions } from './Pages/Persona'
import { registerPluginSettingsActions } from './Pages/Plugin'
import type { PluginSettingsActionDeps } from './Pages/Plugin'
import { registerPromptSettingsActions } from './Pages/Prompt'
import { registerUnifiedModelActions } from './Pages/UnifiedModelActions'
import type { UnifiedModelActionDeps } from './Pages/UnifiedModelActions'
import { registerUserSettingsActions } from './Pages/User'
import type { UserSettingsActionDeps } from './Pages/User'
import { registerPresetListActions } from './preset'
import type { PresetListActionDeps } from './preset'
import { attachSettingsEffects, registerSettingsActions } from './SettingsActions'
import { registerSettingWrapperActions } from './Wrappers'
import { attachSettingOptionEffects } from './Wrappers/SettingOptionEffects'

export { attachSettingsEffects, SETTINGS_ACTION } from './SettingsActions'
export type { SettingActionDeps as SettingWrapperActionDeps } from './Wrappers'

// 설정 쪽 전부가 받는 바깥 일. 각 폴더의 등록 함수가 요구하는 것의 합이다(같은 이름은 하나로 합쳤다).
export interface SettingActionDeps {
    logger: Logger
    // 원본의 DBState.db
    getDatabase: () => Database
    // 지금 고른 언어의 표(원본의 모듈 전역 language)
    getLanguage: () => LanguageTable
    // 원본: reference/src/ts/model/modellist.ts:775-870 (getModelInfo)
    getModelInfo: (id?: string | null) => LLMModel
    // 이 동작을 일으킨 세션을 위한 바깥 일 묶음(src/app/setting/env.ts). 파일 고르기·내려받기, 알림창, 글자 테마 적용 등을 여기서 얻는다.
    getEnv: (session: Session) => SettingEnv
    clock: Clock
    ids: IdGenerator
    // 원본 saveAsset, readImage
    assets: Pick<CardAssetStore, 'saveAsset' | 'readImage'>
    blobStore?: Pick<BlobStore, 'get' | 'set' | 'remove'>
    image: Pick<ImageProcessor, 'encodeJpeg' | 'reencodeImage' | 'solidColorPng'> & Partial<Pick<ImageProcessor, 'getSize' | 'prepareReferencePng'>>
    // 원본 sleep (util.ts). 세션과 상관없다.
    sleep: (ms: number) => Promise<void>
    // 봇 설정: 모델 목록·공급자 목록·잔액 조회(src/engine/llm/catalog/remote 의 것)
    remote: BotSettingsActionDeps['remote']
    // 그 밖의 봇 설정: 그 세션의 브라우저 주소를 실은 HttpClient, 토큰 세기
    getHttp: OtherBotSettingsActionDeps['getHttp']
    getTokenCounters: OtherBotSettingsActionDeps['getTokenCounters']
    // 프리셋 목록: 프리셋 틀(프리셋 가져오기에 넘기는 같은 객체)
    presetTemplate: PresetListActionDeps['presetTemplate']
    // 계정·파일 쪽의 백업
    backup: Pick<UserSettingsActionDeps, 'localBackupDeps' | 'openBackupSink' | 'pickBackupSource' | 'loadInternalBackup' | 'cleanColdStorage'>
    // 화면 쪽: 브라우저에서만 되는 일
    browser: Pick<DisplayActionDeps, 'applyColorScheme' | 'notificationPermission'>
    // 고급 쪽: 요청 기록, 그 세션의 브라우저가 접속한 주소의 protocol
    getFetchLogs: AdvancedActionDeps['getFetchLogs']
    protocolOf: AdvancedActionDeps['protocolOf']
    // 모듈 쪽: 카드 가져오기·내보내기에 필요한 것, MCP 모듈 가져오기
    module: Pick<ModulePageActionDeps, 'cardImport' | 'cardExport' | 'importMcpModule'>
    // 플러그인 쪽: 조립이 가진 플러그인 관리, 핫 리로드 반복을 멈출 신호(선택)
    plugins: PluginSettingsActionDeps['plugins']
    hotReloadSignal?: PluginSettingsActionDeps['hotReloadSignal']
    // 통합 모델 관리: 연결 테스트(선택)
    testUnifiedModel?: UnifiedModelActionDeps['testUnifiedModel']
}

export interface SettingActions {
    // 쪽이 열릴 때 부르는 동작 묶음. 설정 창 밖에서 BotSettings 를 그리는 쪽이 bot.open(session) 을 부른다.
    bot: BotSettingsHandle
    otherBot: OtherBotSettingsHandle
    // 세션을 만들 때 부른다. 돌려받은 함수를 부르면 뗀다.
    attachEffects(session: Session): () => void
}

export function registerSettingActions(registry: ActionRegistry, deps: SettingActionDeps): SettingActions {
    const { logger, getDatabase, getLanguage } = deps
    const files = (session: Session) => deps.getEnv(session)
    const pickFiles = (session: Session, accept: string[]) => deps.getEnv(session).pickFiles(accept)
    const download: PresetListActionDeps['download'] = (session, file) => {
        deps.getEnv(session).downloadFile(file).catch((error) => logger.error('파일 내려받기 중 오류', error))
    }

    // 바로 아래: Settings 와 Wrappers
    registerSettingsActions(registry, { logger, getDatabase })
    // 설정 항목 목록의 언어 표별 캐시는 여기서 하나 만들어 Wrapper 동작과 화면(Display) 동작이 함께 쓴다(AGENTS.md 규칙: 원본의 모듈 전역 캐시는 만드는 함수가 돌려주는 객체 안에).
    const catalogs = createSettingCatalogs()
    const wrapperDeps = { logger, getDatabase, getLanguage, getModelInfo: deps.getModelInfo, getEnv: deps.getEnv, catalogs }
    registerSettingWrapperActions(registry, wrapperDeps)

    // 바로 아래: 목록 창 셋(botpreset, lorepreset, listedPersona)
    registerPresetListActions(registry, { logger, getDatabase, getLanguage, clock: deps.clock, presetTemplate: deps.presetTemplate, pickFiles, download })

    // Pages
    const bot = registerBotPageActions(registry, { logger, getDatabase, getModelInfo: deps.getModelInfo, remote: deps.remote, getFiles: files, image: deps.image, clock: deps.clock })
    const otherBot = registerOtherBotSettingsActions(registry, {
        logger, getDatabase, getLanguage, getFiles: files, assets: deps.assets, getHttp: deps.getHttp, getTokenCounters: deps.getTokenCounters,
    })
    registerPromptSettingsActions(registry, { logger, getDatabase })
    registerPersonaSettingsActions(registry, {
        logger, getDatabase, getLanguage, ids: deps.ids, assets: deps.assets, image: deps.image, sleep: deps.sleep, pickFiles, download,
    })
    registerUserSettingsActions(registry, {
        logger,
        getLanguage,
        // 원본 exportAsDataset: DB, 알림창, 내려받기를 그 동작을 일으킨 세션의 것으로 묶는다
        exportAsDataset: (session) => exportAsDataset({ db: getDatabase(), dialog: session.dialog, lang: getLanguage(), downloadFile: (file) => deps.getEnv(session).downloadFile(file) }),
        ...deps.backup,
    })
    registerDisplayPageActions(registry, { logger, getDatabase, getLanguage, getEnv: deps.getEnv, catalogs, assets: deps.assets, ...deps.browser })
    registerLanguagePageActions(registry, { logger, getDatabase, getLanguage, clock: deps.clock, getEnv: deps.getEnv })
    registerAdvancedPageActions(registry, { getDatabase, getLanguage, ids: deps.ids, getEnv: deps.getEnv, getFetchLogs: deps.getFetchLogs, protocolOf: deps.protocolOf })
    registerMiscPageActions(registry, { logger, getDatabase, getLanguage, getEnv: deps.getEnv })
    registerModulePageActions(registry, { logger, getDatabase, getLanguage, ids: deps.ids, getEnv: deps.getEnv, saveAsset: deps.assets.saveAsset, ...deps.module })
    registerUnifiedModelActions(registry, { getDatabase, ids: deps.ids, testUnifiedModel: deps.testUnifiedModel })
    registerLongTermMemoryActions(registry, { getDatabase })
    registerIllustrationSettingsActions(registry, {
        getDatabase,
        ids: deps.ids,
        clock: deps.clock,
        getEnv: deps.getEnv,
        blobStore: deps.blobStore ?? {
            async get() { return null },
            async set() {},
            async remove() {},
        },
        image: {
            getSize: deps.image.getSize ?? (async () => ({ width: 1024, height: 1024 })),
            prepareReferencePng: deps.image.prepareReferencePng,
            reencodeImage: deps.image.reencodeImage,
        },
    })
    const plugin = registerPluginSettingsActions(registry, { logger, getDatabase, getLanguage, getEnv: deps.getEnv, plugins: deps.plugins, hotReloadSignal: deps.hotReloadSignal })

    return {
        bot,
        otherBot,
        attachEffects(session) {
            const offs = [
                attachSettingsEffects(session),
                attachBotSettingsEffects(session, bot, logger),
                attachOtherBotSettingsEffects(session, otherBot, logger),
                attachSettingOptionEffects(session, wrapperDeps),
                plugin.attachEffects(session),
            ]
            return () => {
                for (const off of offs) {
                    off()
                }
            }
        },
    }
}
