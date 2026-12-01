// 봇 설정 쪽(원본 reference/src/lib/Setting/Pages/BotSettings.svelte)의 이벤트 핸들러에 해당하는 동작과, 이 쪽이 열릴 때 하는 일.
//
// 원본 핸들러 → 동작
//   위 탭 단추 4개의 onclick (142-161행: submenu = 0..3)                                                   → setSubmenu
//   입력 칸의 bind:value·bind:check·onchange·oninput (DB 의 한 칸에 값을 쓴다. botSettingsModel.ts 의 칸 목록)   → setField (칸마다 따로 만들지 않고 경로로 받는다. fieldAction.ts)
//   NanoGPT 모델 입력 방식 SegmentedControl 의 bind:value={nanogptInputMode} (359행)와 그 $effect (120-126행)   → setNanogptInputMode
//   Ollama 클라우드 ModelGrid 의 onselect (282-285행)                                                       → selectOllamaCloudModel
//   NanoGPT ModelGrid 의 onselect (378행)                                                                    → selectNanogptModel
//   '사용자 지정 중단 글' 체크 칸의 onChange (525-532행)                                                       → toggleStopStrings
//   중단 글 더하기·지우기 단추 (537-541, 549-553행)                                                           → addStopString, removeStopString
//   Bias 더하기·지우기·내려받기·올리기 단추 (637-641, 658-662, 669-672, 673-679행)                            → addBias, removeBias, downloadBias, uploadBias
//   추가 매개변수 더하기·지우기 단추 (690-692, 709-713행)                                                      → addAdditionalParam, removeAdditionalParam
//   '프롬프트 템플릿 쓰기' 체크 칸의 onChange (728-730행)                                                       → enablePromptTemplate
//   사용자 지정 깃발 단추 (735-745행)                                                                          → toggleCustomFlag
//   도구 '검색' 체크 칸의 onChange (785-792행)                                                                 → toggleSearchTool
//   아이콘 올리기 단추 (813-827행)                                                                              → uploadIcon
//   '프리셋' 단추 (832, 864행: $openPresetList = true)                                                          → openPresetList
//   goPromptTemplate 단추 (860행)는 부모가 준 콜백이라 단추에 부모의 동작 참조를 바로 단다(동작 없음).
// 쪽이 열릴 때(원본 컴포넌트가 만들어질 때): open (openBotSettings). 원본 $effect 의 첫 실행과 바깥 목록 받기를 한다(botSettingsModel.ts 머리 주석).
//
// 원본에서 하지 않거나 달라진 것
//   loadTokenize(95-99행)는 원본에서도 어디서도 부르지 않는다. 그래서 프롬프트 토큰 수는 언제나 0 으로 나온다. 서버판도 같다(수를 세지 않는다).
//   아이콘 올리기의 canvas 48x48 + toDataURL('image/jpeg', 0.7) 는 ImageProcessor.encodeJpeg(data, { quality: 70, width: 48, height: 48 }) 로 한다.
//   clearVertexToken 의 console.log('Vertex AI token cleared') 는 확인용 출력이라 옮기지 않았다.
import type { Database } from '../../../../../domain/database'
import type { LLMModel } from '../../../../../engine/llm/catalog/types'
import { toModelGridItem as nanoToGridItem } from '../../../../../engine/llm/catalog/remote/nanogpt'
import type { NanoGPTRemote } from '../../../../../engine/llm/catalog/remote/nanogpt'
import type { OllamaRemote } from '../../../../../engine/llm/catalog/remote/ollama'
import { toModelGridItem as openRouterToGridItem } from '../../../../../engine/llm/catalog/remote/openrouter'
import type { OpenRouterRemote } from '../../../../../engine/llm/catalog/remote/openrouter'
import type { ImageProcessor } from '../../../../../ports/image'
import type { Logger } from '../../../../../ports/logger'
import { BrowserBuffer } from '../../../../../shared/browserBuffer'
import { ActionInputError } from '../../../../session/actions'
import type { ActionRegistry } from '../../../../session/actions'
import type { Session } from '../../../../session/session'
import type { SettingEnv } from '../../../../setting/env'
import { isRecord, parseNone, parseText } from '../../../core/args'
import { NANOGPT_DASHBOARD_ACTION, nanoGPTDashboardLocalState } from '../../../UI/model/NanoGPTDashboardActions'
import { NANOGPT_PROVIDER_PICKER_ACTION, nanoGPTProviderPickerLocalState } from '../../../UI/model/NanoGPTProviderPickerActions'
import { registerFieldAction } from './fieldAction'
import {
    BOT_NANOGPT_INSTANCE, BOT_SETTINGS_ACTION, BOT_SETTINGS_HOOKS, CUSTOM_FLAG_BUTTONS, OPENROUTER_LIST_KEY, botSettingsFieldRules, botSettingsLocalState,
    isNanogptSelected, isOpenrouterSelected, loadRemoteSlot, nanogptListKey, ollamaCloudListKey, runBotSettingsEffects, snapshotEffectInputs, usesOllamaCloud,
} from './botSettingsModel'
import { normalizeOpenSeparateParams } from './separateParamsModel'
import { loadOpenrouterProviders } from './OpenrouterSettingsActions'

export interface BotSettingsRemote {
    openrouter: Pick<OpenRouterRemote, 'getOpenRouterModels' | 'getOpenRouterProviders'>
    nanoGPT: Pick<NanoGPTRemote, 'getNanoGPTModels' | 'getNanoGPTSubscriptionModels'>
    ollama: OllamaRemote
}

export interface BotSettingsActionDeps {
    logger: Logger
    getDatabase: () => Database
    // 원본: reference/src/ts/model/modellist.ts:775-870 (getModelInfo)
    getModelInfo: (id?: string | null) => LLMModel
    remote: BotSettingsRemote
    // 파일 내려받기·고르기(원본의 downloadFile, selectSingleFile). 그 동작을 일으킨 세션을 위한 것이다.
    getFiles: (session: Session) => Pick<SettingEnv, 'downloadFile' | 'pickFiles'>
    // 아이콘 줄이기(원본의 canvas)
    image: Pick<ImageProcessor, 'encodeJpeg'>
}

export interface RemoteLoadContext {
    registry: ActionRegistry
    session: Session
    db: Database
    deps: BotSettingsActionDeps
}

// 지금 DB 와 화면 상태로 보이는 칸이 필요로 하는 바깥 목록과 NanoGPT 칸 위젯의 받기를 시작한다. 끝나면 이행한다.
// 원본: reference/src/lib/Setting/Pages/BotSettings.svelte:275-287, 370-388, 395-399, 621-623 ({#await ...} 가 그리며 받던 목록)
export async function loadBotSettingsRemote(c: RemoteLoadContext): Promise<void> {
    const { registry, session, db, deps } = c
    const local = botSettingsLocalState(session.local, db)
    const jobs: Promise<unknown>[] = []
    if (isOpenrouterSelected(db)) {
        jobs.push(loadRemoteSlot(local.openrouter, OPENROUTER_LIST_KEY, [], async () => (await deps.remote.openrouter.getOpenRouterModels() ?? []).map(openRouterToGridItem)))
    }
    if (isNanogptSelected(db)) {
        // 원본 349행: NanoGPTDashboard apiKey={DBState.db.nanogptKey}
        if (nanoGPTDashboardLocalState(session.local, BOT_NANOGPT_INSTANCE).dashboard.get()?.apiKey !== db.nanogptKey) {
            const started = registry.start(session, NANOGPT_DASHBOARD_ACTION.load, { instance: BOT_NANOGPT_INSTANCE, apiKey: db.nanogptKey }, null)
            if (started.status === 'started') {
                jobs.push(started.done)
            }
        }
        if (local.nanogptInputMode.get() !== 'manual') {
            jobs.push(loadRemoteSlot(local.nanogpt, nanogptListKey(db), { regular: [], sub: [] }, async () => {
                const [regular, sub] = await Promise.all([deps.remote.nanoGPT.getNanoGPTModels(), deps.remote.nanoGPT.getNanoGPTSubscriptionModels(db.nanogptKey)])
                return { regular: (regular ?? []).map(nanoToGridItem), sub: (sub ?? []).map(nanoToGridItem) }
            }))
            // 원본 381-385행: 구독 주소를 쓰지 않을 때만 공급자 고르기 칸이 있다.
            if (!db.nanogptUseSubscriptionEndpoint) {
                const state = nanoGPTProviderPickerLocalState(session.local, BOT_NANOGPT_INSTANCE).providers.get()
                if (!state || state.apiKey !== db.nanogptKey || state.modelId !== db.nanogptRequestModel) {
                    registry.start(session, NANOGPT_PROVIDER_PICKER_ACTION.load, { instance: BOT_NANOGPT_INSTANCE, apiKey: db.nanogptKey, modelId: db.nanogptRequestModel }, null)
                }
            }
        }
    }
    if (usesOllamaCloud(db) && db.ollamaInputMode !== 'manual') {
        jobs.push(loadRemoteSlot(local.ollamaCloud, ollamaCloudListKey(db), [], () => deps.remote.ollama.getOllamaModels(db.ollamaURL, 'cloud', db.ollamaApiKey)))
    }
    // 원본 621-623행: OpenrouterSettings 가 있을 때
    if (db.aiModel.startsWith('openrouter')) {
        jobs.push(loadOpenrouterProviders(session.local, deps.remote.openrouter))
    }
    await Promise.all(jobs)
}

function parseIndexArgs(raw: unknown): { index: number } {
    if (!isRecord(raw) || typeof raw.index !== 'number' || !Number.isInteger(raw.index) || raw.index < 0) {
        throw new ActionInputError('번호가 틀렸다')
    }
    return { index: raw.index }
}

function parseGridPick(raw: unknown): { id: string, displayName: string } {
    if (!isRecord(raw)) {
        throw new ActionInputError('입력이 틀렸다')
    }
    return { id: parseText(raw.id), displayName: parseText(raw.displayName) }
}

export interface BotSettingsHandle {
    // 이 쪽이 열릴 때 부른다(원본 컴포넌트가 만들어질 때). 원본 $effect 의 첫 실행과 바깥 목록 받기.
    open(session: Session): Promise<void>
}

// 원본: reference/src/lib/Setting/Pages/BotSettings.svelte:53-133, 138-865 (핸들러와 $effect)
export function registerBotSettingsActions(registry: ActionRegistry, deps: BotSettingsActionDeps): BotSettingsHandle {
    const modelInfos = (db: Database) => [deps.getModelInfo(db.aiModel).keyIdentifier, deps.getModelInfo(db.subModel).keyIdentifier]

    // 값을 쓴 뒤: 원본 $effect 들, 열려 있는 따로 쓰는 매개변수 칸의 효과, 바깥 목록 받기(기다리지 않는다: 원본도 {#await} 가 화면을 막지 않는다)
    const afterWrite = (session: Session, db: Database, before: ReturnType<typeof snapshotEffectInputs> | null): string[] => {
        const changed = runBotSettingsEffects(db, before, deps.getModelInfo)
        if (normalizeOpenSeparateParams(session.local, db, deps.getModelInfo)) {
            changed.push('seperateParameters')
        }
        void loadBotSettingsRemote({ registry, session, db, deps }).catch((error) => deps.logger.error('봇 설정의 바깥 목록을 받다가 오류', error))
        return changed
    }

    registry.register<{ index: number }, null>({
        name: BOT_SETTINGS_ACTION.setSubmenu,
        touchesDatabase: false,
        parseArgs(raw) {
            const { index } = parseIndexArgs(raw)
            if (index > 3) {
                throw new ActionInputError('탭 번호가 틀렸다')
            }
            return { index }
        },
        parseInput: parseNone,
        run({ session, args }) {
            botSettingsLocalState(session.local, deps.getDatabase()).submenu.set(args.index)
        },
    })

    registerFieldAction(registry, {
        name: BOT_SETTINGS_ACTION.setField,
        rules: botSettingsFieldRules(modelInfos),
        getDatabase: deps.getDatabase,
        logger: deps.logger,
        hooks: BOT_SETTINGS_HOOKS,
        before: snapshotEffectInputs,
        after: ({ session, db, before }) => afterWrite(session, db, before),
    })

    // 원본 359행과 120-126행
    registry.register<null, string>({
        name: BOT_SETTINGS_ACTION.setNanogptInputMode,
        parseArgs: parseNone,
        parseInput(raw) {
            if (raw !== 'list' && raw !== 'manual') {
                throw new ActionInputError('입력 방식이 틀렸다')
            }
            return raw
        },
        run({ session, input, notifyDatabaseChanged }) {
            const db = deps.getDatabase()
            const store = botSettingsLocalState(session.local, db).nanogptInputMode
            if (store.get() === input) {
                return
            }
            const before = snapshotEffectInputs(db)
            store.set(input as 'list' | 'manual')
            db.nanogptRequestModel = ''
            db.nanogptRequestModelName = ''
            const changed = new Set(['nanogptRequestModel', 'nanogptRequestModelName', ...afterWrite(session, db, before)])
            for (const field of changed) {
                notifyDatabaseChanged(field)
            }
        },
    })

    // 원본 282-285행
    registry.register<null, { id: string, displayName: string }>({
        name: BOT_SETTINGS_ACTION.selectOllamaCloudModel,
        parseArgs: parseNone,
        parseInput: parseGridPick,
        run({ input, notifyDatabaseChanged }) {
            const db = deps.getDatabase()
            db.ollamaModelSource = 'cloud'
            db.ollamaCloudModelName = input.displayName
            notifyDatabaseChanged('ollamaModelSource')
            notifyDatabaseChanged('ollamaCloudModelName')
        },
    })

    // 원본 378행
    registry.register<null, { id: string, displayName: string }>({
        name: BOT_SETTINGS_ACTION.selectNanogptModel,
        parseArgs: parseNone,
        parseInput: parseGridPick,
        run({ input, notifyDatabaseChanged }) {
            deps.getDatabase().nanogptRequestModelName = input.displayName
            notifyDatabaseChanged('nanogptRequestModelName')
        },
    })

    // 원본 525-558행
    registry.register<null, null>({
        name: BOT_SETTINGS_ACTION.toggleStopStrings,
        parseArgs: parseNone,
        parseInput: () => null,
        run({ notifyDatabaseChanged }) {
            const db = deps.getDatabase()
            if (!db.localStopStrings) {
                db.localStopStrings = []
            } else {
                // 원본은 null 을 넣는다("쓰지 않음"). 데이터 모델의 타입이 null 을 담지 않아 넓혀 쓴다.
                ;(db as { localStopStrings: string[] | null }).localStopStrings = null
            }
            notifyDatabaseChanged('localStopStrings')
        },
    })
    registry.register<null, null>({
        name: BOT_SETTINGS_ACTION.addStopString,
        parseArgs: parseNone,
        parseInput: parseNone,
        run({ notifyDatabaseChanged }) {
            const db = deps.getDatabase()
            if (!db.localStopStrings) {
                return
            }
            db.localStopStrings.push('')
            notifyDatabaseChanged('localStopStrings')
        },
    })
    registry.register<{ index: number }, null>({
        name: BOT_SETTINGS_ACTION.removeStopString,
        parseArgs: parseIndexArgs,
        parseInput: parseNone,
        run({ args, notifyDatabaseChanged }) {
            const db = deps.getDatabase()
            if (!db.localStopStrings || args.index >= db.localStopStrings.length) {
                return
            }
            db.localStopStrings.splice(args.index, 1)
            notifyDatabaseChanged('localStopStrings')
        },
    })

    // 원본 637-679행
    registry.register<null, null>({
        name: BOT_SETTINGS_ACTION.addBias,
        parseArgs: parseNone,
        parseInput: parseNone,
        run({ notifyDatabaseChanged }) {
            deps.getDatabase().bias.push(['', 0])
            notifyDatabaseChanged('bias')
        },
    })
    registry.register<{ index: number }, null>({
        name: BOT_SETTINGS_ACTION.removeBias,
        parseArgs: parseIndexArgs,
        parseInput: parseNone,
        run({ args, notifyDatabaseChanged }) {
            const db = deps.getDatabase()
            if (args.index >= db.bias.length) {
                return
            }
            db.bias.splice(args.index, 1)
            notifyDatabaseChanged('bias')
        },
    })
    registry.register<null, null>({
        name: BOT_SETTINGS_ACTION.downloadBias,
        touchesDatabase: false,
        parseArgs: parseNone,
        parseInput: parseNone,
        async run({ session }) {
            const data = JSON.stringify(deps.getDatabase().bias, null, 2)
            await deps.getFiles(session).downloadFile({ name: 'bias.json', data: new TextEncoder().encode(data) })
        },
    })
    registry.register<null, null>({
        name: BOT_SETTINGS_ACTION.uploadBias,
        parseArgs: parseNone,
        parseInput: parseNone,
        async run({ session, notifyDatabaseChanged }) {
            const [sel] = await deps.getFiles(session).pickFiles(['json'])
            if (!sel) {
                return
            }
            const utf8 = new TextDecoder().decode(sel.data)
            if (Array.isArray(JSON.parse(utf8))) {
                deps.getDatabase().bias = JSON.parse(utf8)
                notifyDatabaseChanged('bias')
            }
        },
    })

    // 원본 690-713행
    registry.register<null, null>({
        name: BOT_SETTINGS_ACTION.addAdditionalParam,
        parseArgs: parseNone,
        parseInput: parseNone,
        run({ notifyDatabaseChanged }) {
            deps.getDatabase().additionalParams.push(['', ''])
            notifyDatabaseChanged('additionalParams')
        },
    })
    registry.register<{ index: number }, null>({
        name: BOT_SETTINGS_ACTION.removeAdditionalParam,
        parseArgs: parseIndexArgs,
        parseInput: parseNone,
        run({ args, notifyDatabaseChanged }) {
            const db = deps.getDatabase()
            if (args.index >= db.additionalParams.length) {
                return
            }
            db.additionalParams.splice(args.index, 1)
            notifyDatabaseChanged('additionalParams')
        },
    })

    // 원본 728-730행
    registry.register<null, null>({
        name: BOT_SETTINGS_ACTION.enablePromptTemplate,
        parseArgs: parseNone,
        parseInput: () => null,
        run({ notifyDatabaseChanged }) {
            deps.getDatabase().promptTemplate = []
            notifyDatabaseChanged('promptTemplate')
        },
    })

    // 원본 735-745행
    registry.register<{ flag: number }, null>({
        name: BOT_SETTINGS_ACTION.toggleCustomFlag,
        parseArgs(raw) {
            if (!isRecord(raw) || typeof raw.flag !== 'number' || !CUSTOM_FLAG_BUTTONS.some((f) => f.flag === raw.flag)) {
                throw new ActionInputError('깃발 번호가 틀렸다')
            }
            return { flag: raw.flag }
        },
        parseInput: parseNone,
        run({ args, notifyDatabaseChanged }) {
            const db = deps.getDatabase()
            const flag = args.flag as Database['customFlags'][number]
            if (db.customFlags.includes(flag)) {
                db.customFlags = db.customFlags.filter((f) => f !== flag)
            } else {
                db.customFlags.push(flag)
            }
            notifyDatabaseChanged('customFlags')
        },
    })

    // 원본 785-792행
    registry.register<null, null>({
        name: BOT_SETTINGS_ACTION.toggleSearchTool,
        parseArgs: parseNone,
        parseInput: () => null,
        run({ notifyDatabaseChanged }) {
            const db = deps.getDatabase()
            if (db.modelTools.includes('search')) {
                db.modelTools = db.modelTools.filter((tool) => tool !== 'search')
            } else {
                db.modelTools.push('search')
            }
            notifyDatabaseChanged('modelTools')
        },
    })

    // 원본 813-827행
    registry.register<null, null>({
        name: BOT_SETTINGS_ACTION.uploadIcon,
        parseArgs: parseNone,
        parseInput: parseNone,
        async run({ session, notifyDatabaseChanged }) {
            const [sel] = await deps.getFiles(session).pickFiles(['png', 'jpg', 'jpeg', 'webp'])
            if (!sel) {
                return
            }
            // 그릴 수 없는 그림이면 encodeJpeg 가 던진다(AGENTS.md 고치는 원본 결함: 오류로 끝낸다).
            const jpeg = await deps.image.encodeJpeg(sel.data, { quality: 70, width: 48, height: 48 })
            const data = 'data:image/jpeg;base64,' + BrowserBuffer.from(jpeg).toString('base64')
            const db = deps.getDatabase()
            const preset = db.botPresets[db.botPresetsId]
            if (!preset) {
                return
            }
            // 작아서(최대 2304 픽셀) DB 에 그대로 둔다(원본 주석)
            preset.image = data
            notifyDatabaseChanged('botPresets')
        },
    })

    // 원본 832, 864행
    registry.register<null, null>({
        name: BOT_SETTINGS_ACTION.openPresetList,
        touchesDatabase: false,
        parseArgs: parseNone,
        parseInput: parseNone,
        run({ session }) {
            session.stores.openPresetList.set(true)
        },
    })

    const open = async (session: Session): Promise<void> => {
        const db = deps.getDatabase()
        const changed = runBotSettingsEffects(db, null, deps.getModelInfo)
        for (const field of changed) {
            session.notifyDatabaseChanged(field)
        }
        await loadBotSettingsRemote({ registry, session, db, deps })
    }
    registry.register<null, null>({
        name: BOT_SETTINGS_ACTION.open,
        parseArgs: parseNone,
        parseInput: parseNone,
        async run({ session }) {
            await open(session)
        },
    })

    return { open }
}

// 설정 창에서 이 쪽(메뉴 번호 1)이 열릴 때 open 을 부른다. 세션을 만들 때 한 번 붙이고, 돌려받은 함수를 부르면 뗀다.
// 원본: reference/src/lib/Setting/Settings.svelte:199 (BotSettings 가 만들어지는 때)
export function attachBotSettingsEffects(session: Session, handle: BotSettingsHandle, logger: Logger): () => void {
    const check = () => {
        if (session.stores.settingsOpen.get() && session.stores.SettingsMenuIndex.get() === 1) {
            handle.open(session).catch((error) => logger.error('봇 설정을 여는 중 오류', error))
        }
    }
    const offOpen = session.stores.settingsOpen.onChange(check)
    const offIndex = session.stores.SettingsMenuIndex.onChange(check)
    return () => {
        offOpen()
        offIndex()
    }
}

