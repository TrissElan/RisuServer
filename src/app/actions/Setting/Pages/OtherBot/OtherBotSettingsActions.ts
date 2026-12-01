// 그 밖의 봇 설정 쪽(원본 reference/src/lib/Setting/Pages/OtherBotSettings.svelte)의 이벤트 핸들러에 해당하는 동작과, 이 쪽이 열릴 때 하는 일.
//
// 원본 핸들러 → 동작
//   위 탭 단추 4개의 onclick (245-264행: submenu = 0..3)                                           → setSubmenu
//   입력 칸의 bind:value·bind:check (DB 의 한 칸에 값을 쓴다. otherBotSettingsModel.ts 의 칸 목록)    → setField (칸마다 따로 만들지 않고 경로로 받는다. Bot/fieldAction.ts)
//   ComfyUI 워크플로 올리기 단추 (712행, importComfyWorkflow 27-40행)                                → importComfyWorkflow
//   NovelAI vibe 올리기 단추 (398-447행)와 지우기 단추 (458-466행)                                    → uploadVibe, deleteVibe
//   NovelAI vibe 모델 select 의 bind:value 와 onchange (474-485행)                                   → setVibeModel (둘을 한 동작에서 한다. SelectInput 은 둘을 함께 달 수 없다)
//   NovelAI Information Extracted select 의 bind:value (501행)                                       → setVibeInfoExtracted
//   NovelAI 캐릭터 그림 올리기·지우기 단추 (518-535, 552-561행)                                       → uploadNaiCharacterImage, deleteNaiCharacterImage
//   NovelAI I2I 그림 올리기·지우기 단추 (601-614, 631-640행)                                          → uploadNaiImage, deleteNaiImage
//   WaveSpeed 'Refresh Models' 단추 (842행, fetchWavespeedModels 121-183행)                         → fetchWavespeedModels
//   WaveSpeed 모델 검색 칸의 bind:value (847행)                                                      → setWavespeedSearchQuery
//   WaveSpeed 모델 select 의 bind:value 와 onchange (852행, handleModelChange 188-202행)             → setWavespeedModel
//   WaveSpeed LoRA 칸의 bind:value (868-882행)와 $effect (227-237행)                                 → setWavespeedLoraPath, setWavespeedLoraScale
//   WaveSpeed 참조 그림 올리기·지우기 단추 (903-934, 937-946행)                                       → uploadWavespeedReference, deleteWavespeedReference
//   기억 방식 select 의 onchange (1006-1040행)                                                       → setHypaType
//   HypaV3 프리셋 select 의 bind:value (1076행)                                                      → setHypaPresetId
//   프리셋 더하기·이름 바꾸기·지우기·내보내기·가져오기 단추 (1085-1191행)                              → addHypaPreset, renameHypaPreset, removeHypaPreset, exportHypaPreset, importHypaPreset
// 쪽이 열릴 때(원본 컴포넌트가 만들어질 때): open. 원본 $effect 의 첫 실행과 getMaxMemoryRatio 를 한다.
//
// 원본과 다르게 가는 것(AGENTS.md 원본과 다르게 가는 것)
//   기억 방식 select 의 값은 'none' 과 'hypaV3' 만 받는다(제외하는 기능 > HypaV3를 뺀 기억 방식). 나머지 값의 갈래(1009-1032행)는 두지 않는다.
//   원본의 console.log 확인용 출력(919, 534행)은 옮기지 않았다.
//   파일을 고르지 않았을 때(취소)는 아무것도 하지 않는다(원본은 브라우저가 취소를 알려 주지 않아 이 자리가 없다).
import type { Database } from '../../../../../domain/database'
import { createHypaV3Preset } from '../../../../../domain/memory'
import type { CardAssetStore } from '../../../../../formats/card/common/interfaces'
import type { HttpClient } from '../../../../../ports/http'
import type { Logger } from '../../../../../ports/logger'
import { BrowserBuffer } from '../../../../../shared/browserBuffer'
import type { LanguageTable } from '../../../../../shared/lang'
import { ActionInputError } from '../../../../session/actions'
import type { ActionRegistry } from '../../../../session/actions'
import type { Session } from '../../../../session/session'
import type { SettingEnv } from '../../../../setting/env'
import { isRecord, parseNone, parseText } from '../../../core/args'
import { registerFieldAction } from '../Bot/fieldAction'
import { computeMaxMemoryRatio } from './maxMemoryRatio'
import type { MaxMemoryRatioCounters } from './maxMemoryRatio'
import {
    NAI_VIBE_MODELS, OTHER_BOT_SETTINGS_ACTION as A, OTHER_BOT_SETTINGS_MENU_INDEX, currentHypaSettings, hypaTypeOf, otherBotSettingsFieldRules, otherBotSettingsLocalState,
    runHypaV3Effects, snapshotHypaV3EffectInputs, syncWavespeedLoras,
} from './otherBotSettingsModel'
import type { WavespeedModel } from './otherBotSettingsModel'

export interface OtherBotSettingsActionDeps {
    logger: Logger
    getDatabase: () => Database
    // 지금 고른 언어의 표(원본의 모듈 전역 language)
    getLanguage: () => LanguageTable
    // 파일 내려받기·고르기(원본의 downloadFile, selectSingleFile). 그 동작을 일으킨 세션을 위한 것이다.
    getFiles: (session: Session) => Pick<SettingEnv, 'downloadFile' | 'pickFiles'>
    // 원본 saveAsset
    assets: Pick<CardAssetStore, 'saveAsset'>
    // 원본 globalFetch. 그 동작을 일으킨 세션의 브라우저 주소를 실은 HttpClient 이다.
    getHttp: (session: Session) => Pick<HttpClient, 'globalFetch'>
    // 원본 tokenize, tokenizeAccurate (getMaxMemoryRatio 가 쓴다)
    getTokenCounters: (session: Session) => MaxMemoryRatioCounters
}

export interface OtherBotSettingsHandle {
    // 이 쪽이 열릴 때 부른다(원본 컴포넌트가 만들어질 때). 원본 $effect 의 첫 실행과 getMaxMemoryRatio.
    open(session: Session): Promise<void>
    // getMaxMemoryRatio 를 다시 센다(고른 캐릭터가 바뀔 때 등)
    refreshMaxMemoryRatio(session: Session): Promise<void>
}

interface IndexArgs {
    index: number
}

function parseIndexArgs(raw: unknown): IndexArgs {
    if (!isRecord(raw) || typeof raw.index !== 'number' || !Number.isInteger(raw.index) || raw.index < 0) {
        throw new ActionInputError('번호가 틀렸다')
    }
    return { index: raw.index }
}

function parseFiniteNumber(raw: unknown): number {
    if (typeof raw !== 'number' || !Number.isFinite(raw)) {
        throw new ActionInputError('숫자가 아니다')
    }
    return raw
}

// 원본 localeCompare 는 브라우저의 언어를 쓴다. 서버판은 브라우저가 알려 준 언어(ClientInfo)로 센다.
function compareByLocale(language: string, a: string, b: string): number {
    try {
        return a.localeCompare(b, language)
    } catch {
        return a.localeCompare(b)
    }
}

const IMAGE_EXTENSIONS = ['jpg', 'jpeg', 'png', 'webp']

// 원본: reference/src/lib/Setting/Pages/OtherBotSettings.svelte:25-1342 (핸들러와 $effect)
export function registerOtherBotSettingsActions(registry: ActionRegistry, deps: OtherBotSettingsActionDeps): OtherBotSettingsHandle {
    const state = (session: Session) => otherBotSettingsLocalState(session.local, deps.getDatabase())

    // 원본 77-93행, 1214행({#await getMaxMemoryRatio()}). HypaV3 칸이 그려지는 때(기억 방식이 HypaV3 이고 고른 프리셋이 있을 때)만 센다.
    const refreshMaxMemoryRatio = async (session: Session): Promise<void> => {
        const db = deps.getDatabase()
        if (hypaTypeOf(db) !== 'hypaV3' || currentHypaSettings(db) === undefined) {
            return
        }
        const slot = state(session).maxMemoryRatio
        try {
            const value = await computeMaxMemoryRatio(db, db.characters[session.stores.selectedCharID.get()], deps.getTokenCounters(session))
            slot.set({ status: 'done', value })
        } catch {
            // 원본 {:catch error} 갈래(오류 글은 고정이다)
            slot.set({ status: 'error' })
        }
    }

    // 원본 43-75행의 $effect 두 개를 돌리고, 바뀐 DB 칸을 알린다.
    const afterHypaWrite = (db: Database, before: ReturnType<typeof snapshotHypaV3EffectInputs> | null): string[] => (runHypaV3Effects(db, before) ? ['hypaV3Presets'] : [])

    // 원본 1.0 줄(25행): submenu
    registry.register<{ index: number }, null>({
        name: A.setSubmenu,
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
            state(session).submenu.set(args.index)
        },
    })

    registerFieldAction(registry, {
        name: A.setField,
        rules: otherBotSettingsFieldRules(),
        getDatabase: deps.getDatabase,
        logger: deps.logger,
        before: snapshotHypaV3EffectInputs,
        after: ({ db, before }) => afterHypaWrite(db, before),
    })

    // 원본 27-40행
    registry.register<null, null>({
        name: A.importComfyWorkflow,
        parseArgs: parseNone,
        parseInput: parseNone,
        async run({ session, notifyDatabaseChanged }) {
            const [file] = await deps.getFiles(session).pickFiles(['json'])
            if (!file) {
                return
            }
            const text = new TextDecoder().decode(file.data)
            try {
                JSON.parse(text)
            } catch {
                session.dialog.alertError(deps.getLanguage().comfyWorkflowInvalidJson)
                return
            }
            deps.getDatabase().comfyConfig.workflow = text
            notifyDatabaseChanged('comfyConfig')
        },
    })

    // 원본 398-447행. 오류가 나면 그때까지 쓴 값은 그대로 두고 알린다(원본도 try 안에서 차례로 쓴다).
    registry.register<null, null>({
        name: A.uploadVibe,
        parseArgs: parseNone,
        parseInput: parseNone,
        async run({ session, notifyDatabaseChanged }) {
            const [file] = await deps.getFiles(session).pickFiles(['naiv4vibe'])
            if (!file) {
                return
            }
            const db = deps.getDatabase()
            const config = db.NAIImgConfig as unknown as Record<string, unknown> & Database['NAIImgConfig']
            try {
                const vibeData = JSON.parse(new TextDecoder().decode(file.data))
                if (vibeData.version !== 1 || vibeData.identifier !== 'novelai-vibe-transfer') {
                    session.dialog.alertError('Invalid vibe file. Version must be 1.')
                    return
                }

                // Store the vibe data
                config.vibe_data = vibeData

                // Set the thumbnail as preview image for display
                if (vibeData.thumbnail) {
                    // Clear the array and add the thumbnail
                    config.reference_image_multiple = []

                    // Set default model selection based on current model
                    if (db.NAIImgModel.includes('nai-diffusion-4-full')) {
                        config.vibe_model_selection = 'v4full'
                    } else if (db.NAIImgModel.includes('nai-diffusion-4-curated')) {
                        config.vibe_model_selection = 'v4curated'
                    } else if (db.NAIImgModel.includes('nai-diffusion-4-5-full')) {
                        config.vibe_model_selection = 'v4-5full'
                    } else if (db.NAIImgModel.includes('nai-diffusion-4-5-curated')) {
                        config.vibe_model_selection = 'v4-5curated'
                    }

                    // Set InfoExtracted to the first value for the selected model
                    const selectedModel = config.vibe_model_selection
                    if (selectedModel && vibeData.encodings[selectedModel]) {
                        const encodings = vibeData.encodings[selectedModel]
                        const firstKey = Object.keys(encodings)[0]
                        if (firstKey) {
                            config.InfoExtracted = Number(encodings[firstKey].params.information_extracted)
                        }
                    }
                }

                // Initialize reference_strength_multiple if not set
                if (!config.reference_strength_multiple || !Array.isArray(config.reference_strength_multiple)) {
                    config.reference_strength_multiple = [0.7]
                }
            } catch (error) {
                session.dialog.alertError('Error parsing vibe file: ' + error)
            } finally {
                notifyDatabaseChanged('NAIImgConfig')
            }
        },
    })

    // 원본 457-467행
    registry.register<null, null>({
        name: A.deleteVibe,
        parseArgs: parseNone,
        parseInput: parseNone,
        run({ notifyDatabaseChanged }) {
            const config = deps.getDatabase().NAIImgConfig
            config.vibe_data = undefined
            config.vibe_model_selection = undefined
            notifyDatabaseChanged('NAIImgConfig')
        },
    })

    // 원본 474-485행(bind:value 와 onchange). 고를 수 있는 값은 vibe 파일에 있는 모델뿐이다(486-497행).
    registry.register<null, string>({
        name: A.setVibeModel,
        parseArgs: parseNone,
        parseInput(raw) {
            const text = parseText(raw)
            if (!(NAI_VIBE_MODELS as readonly string[]).includes(text)) {
                throw new ActionInputError('vibe 모델이 틀렸다')
            }
            return text
        },
        run({ input, notifyDatabaseChanged }) {
            const config = deps.getDatabase().NAIImgConfig
            const encodings = config.vibe_data?.encodings
            if (!encodings || !encodings[input]) {
                return
            }
            config.vibe_model_selection = input
            // When vibe model changes, set InfoExtracted to the first value
            const model = encodings[input]
            const firstKey = Object.keys(model)[0]
            if (firstKey) {
                config.InfoExtracted = Number(model[firstKey].params.information_extracted)
            }
            notifyDatabaseChanged('NAIImgConfig')
        },
    })

    // 원본 501-507행. 고를 수 있는 값은 고른 vibe 모델의 encodings 에 있는 값뿐이다.
    registry.register<null, number>({
        name: A.setVibeInfoExtracted,
        parseArgs: parseNone,
        parseInput(raw) {
            const n = typeof raw === 'string' && raw.trim() !== '' ? Number(raw) : raw
            return parseFiniteNumber(n)
        },
        run({ input, notifyDatabaseChanged }) {
            const config = deps.getDatabase().NAIImgConfig
            const selection = config.vibe_model_selection
            const encodings = selection ? config.vibe_data?.encodings[selection] : undefined
            if (!encodings || !Object.values(encodings).some((value) => value.params.information_extracted === input)) {
                return
            }
            config.InfoExtracted = input
            notifyDatabaseChanged('NAIImgConfig')
        },
    })

    // 원본 518-535행: 그림을 base64 로 DB 에, 파일은 저장소에 두고 id 를 DB 에 쓴다.
    registry.register<null, null>({
        name: A.uploadNaiCharacterImage,
        parseArgs: parseNone,
        parseInput: parseNone,
        async run({ session, notifyDatabaseChanged }) {
            const [img] = await deps.getFiles(session).pickFiles(IMAGE_EXTENSIONS)
            if (!img) {
                return
            }
            const imageData = img.data
            const config = deps.getDatabase().NAIImgConfig
            config.character_base64image = BrowserBuffer.from(imageData).toString('base64')
            const saveId = await deps.assets.saveAsset(imageData)
            config.character_image = saveId
            notifyDatabaseChanged('NAIImgConfig')
        },
    })
    registry.register<null, null>({
        name: A.deleteNaiCharacterImage,
        parseArgs: parseNone,
        parseInput: parseNone,
        run({ notifyDatabaseChanged }) {
            const config = deps.getDatabase().NAIImgConfig as unknown as Record<string, unknown>
            config.character_image = undefined
            config.character_base64image = undefined
            notifyDatabaseChanged('NAIImgConfig')
        },
    })

    // 원본 601-614행
    registry.register<null, null>({
        name: A.uploadNaiImage,
        parseArgs: parseNone,
        parseInput: parseNone,
        async run({ session, notifyDatabaseChanged }) {
            const [img] = await deps.getFiles(session).pickFiles(IMAGE_EXTENSIONS)
            if (!img) {
                return
            }
            const config = deps.getDatabase().NAIImgConfig
            config.base64image = BrowserBuffer.from(img.data).toString('base64')
            const saveId = await deps.assets.saveAsset(img.data)
            config.image = saveId
            notifyDatabaseChanged('NAIImgConfig')
        },
    })
    registry.register<null, null>({
        name: A.deleteNaiImage,
        parseArgs: parseNone,
        parseInput: parseNone,
        run({ notifyDatabaseChanged }) {
            const config = deps.getDatabase().NAIImgConfig as unknown as Record<string, unknown>
            config.image = undefined
            config.base64image = undefined
            notifyDatabaseChanged('NAIImgConfig')
        },
    })

    // 원본 121-183행. 단추를 눌렀을 때만 모델 목록을 받는다.
    registry.register<null, null>({
        name: A.fetchWavespeedModels,
        touchesDatabase: false,
        parseArgs: parseNone,
        parseInput: parseNone,
        async run({ session }) {
            const db = deps.getDatabase()
            const s = state(session)
            const { dialog } = session
            if (!db.wavespeedImage.key || db.wavespeedImage.key.trim() === '') {
                dialog.alertError('WaveSpeed API Key not set')
                return
            }

            s.isWavespeedLoading.set(true)
            try {
                const result = await deps.getHttp(session).globalFetch('https://api.wavespeed.ai/api/v3/models', {
                    method: 'GET',
                    headers: {
                        'Authorization': `Bearer ${db.wavespeedImage.key}`,
                    },
                })

                if (!result.ok || !result.data) {
                    dialog.alertError('Failed to fetch WaveSpeed models')
                    return
                }

                let responseData
                try {
                    responseData = typeof result.data === 'string' ? JSON.parse(result.data) : result.data
                } catch {
                    dialog.alertError('Failed to parse WaveSpeed response')
                    return
                }

                if (responseData.code !== 200 || !Array.isArray(responseData.data)) {
                    dialog.alertError('Invalid WaveSpeed API response')
                    return
                }

                const language = session.clientInfo().language
                // Filter, transform, and sort models by name
                const filteredModels: WavespeedModel[] = responseData.data
                    .filter((model: any) => model.type === 'text-to-image' || model.type === 'image-to-image')
                    .map((model: any) => {
                        // Check if model supports LoRAs
                        const supportsLoras = model.api_schema?.api_schemas?.some((schema: any) =>
                            schema.request_schema?.properties?.loras !== undefined,
                        ) ?? false

                        return {
                            model_id: model.model_id,
                            name: model.name,
                            base_price: model.base_price,
                            type: model.type,
                            supportsImageInput: model.type === 'image-to-image',
                            supportsLoras,
                        }
                    })
                    .sort((a: WavespeedModel, b: WavespeedModel) => compareByLocale(language, a.name, b.model_id))

                s.wavespeedModels.set(filteredModels)
                dialog.alertNormal(`Successfully loaded ${filteredModels.length} models`)
            } catch (error) {
                dialog.alertError(`Failed to fetch models: ${error}`)
            } finally {
                s.isWavespeedLoading.set(false)
            }
        },
    })

    registry.register<null, string>({
        name: A.setWavespeedSearchQuery,
        touchesDatabase: false,
        parseArgs: parseNone,
        parseInput: parseText,
        run({ session, input }) {
            state(session).wavespeedSearchQuery.set(input)
        },
    })

    // 원본 852행(bind:value)과 188-202행(handleModelChange). 고를 수 있는 값은 빈 값, 받은 목록의 모델, 지금 DB 의 모델이다(854-862행).
    registry.register<null, string>({
        name: A.setWavespeedModel,
        parseArgs: parseNone,
        parseInput: parseText,
        run({ session, input, notifyDatabaseChanged }) {
            const db = deps.getDatabase()
            const models = state(session).wavespeedModels.get()
            if (input !== '' && input !== db.wavespeedImage.model && !models.some((m) => m.model_id === input)) {
                throw new ActionInputError('모델이 목록에 없다')
            }
            db.wavespeedImage.model = input
            const selectedModel = models.find((m) => m.model_id === db.wavespeedImage.model)
            const image = db.wavespeedImage as Record<string, unknown>

            // Reset reference_mode for text-to-image models
            if (selectedModel?.supportsImageInput) {
                image.reference_mode = ''
                image.reference_image = undefined
                image.reference_base64image = undefined
            }

            // Reset loras if model doesn't support them
            if (!selectedModel?.supportsLoras) {
                image.loras = undefined
            }
            notifyDatabaseChanged('wavespeedImage')
        },
    })

    // 원본 868-882행과 227-237행. 칸 번호는 화면의 LoRA 칸 수(3)를 넘을 수 없다.
    const loraIndex = (raw: unknown): IndexArgs => {
        const args = parseIndexArgs(raw)
        if (args.index > 2) {
            throw new ActionInputError('LoRA 칸 번호가 틀렸다')
        }
        return args
    }
    registry.register<IndexArgs, string>({
        name: A.setWavespeedLoraPath,
        parseArgs: loraIndex,
        parseInput: parseText,
        run({ session, args, input, notifyDatabaseChanged }) {
            const loras = state(session).wavespeedLoras
            loras.set(loras.get().map((item, i) => (i === args.index ? { ...item, path: input } : item)))
            if (syncWavespeedLoras(deps.getDatabase(), loras.get())) {
                notifyDatabaseChanged('wavespeedImage')
            }
        },
    })
    registry.register<IndexArgs, number>({
        name: A.setWavespeedLoraScale,
        parseArgs: loraIndex,
        parseInput: parseFiniteNumber,
        run({ session, args, input, notifyDatabaseChanged }) {
            const loras = state(session).wavespeedLoras
            loras.set(loras.get().map((item, i) => (i === args.index ? { ...item, scale: input } : item)))
            if (syncWavespeedLoras(deps.getDatabase(), loras.get())) {
                notifyDatabaseChanged('wavespeedImage')
            }
        },
    })

    // 원본 903-934행
    registry.register<null, null>({
        name: A.uploadWavespeedReference,
        parseArgs: parseNone,
        parseInput: parseNone,
        async run({ session, notifyDatabaseChanged }) {
            const [img] = await deps.getFiles(session).pickFiles(IMAGE_EXTENSIONS)
            if (!img) {
                return
            }
            const imageData = img.data
            const image = deps.getDatabase().wavespeedImage
            image.reference_base64image = BrowserBuffer.from(imageData).toString('base64')
            const saveId = await deps.assets.saveAsset(imageData)
            image.reference_image = saveId
            notifyDatabaseChanged('wavespeedImage')
        },
    })
    registry.register<null, null>({
        name: A.deleteWavespeedReference,
        parseArgs: parseNone,
        parseInput: parseNone,
        run({ notifyDatabaseChanged }) {
            const image = deps.getDatabase().wavespeedImage as Record<string, unknown>
            image.reference_image = undefined
            image.reference_base64image = undefined
            notifyDatabaseChanged('wavespeedImage')
        },
    })

    // 원본 1006-1040행. 값은 'none' 과 'hypaV3' 만 있다(위 머리 주석).
    registry.register<null, 'none' | 'hypaV3'>({
        name: A.setHypaType,
        parseArgs: parseNone,
        parseInput(raw) {
            const text = parseText(raw)
            if (text !== 'none' && text !== 'hypaV3') {
                throw new ActionInputError('기억 방식이 틀렸다')
            }
            return text
        },
        async run({ session, input, notifyDatabaseChanged }) {
            const db = deps.getDatabase()
            if (input === 'hypaV3') {
                db.memoryAlgorithmType = 'hypaMemoryV3'
                db.supaModelType = 'none'
                db.hanuraiEnable = false
                db.hypav2 = false
                db.hypaV3 = true
            } else {
                db.supaModelType = 'none'
                db.memoryAlgorithmType = 'none'
                db.hypav2 = false
                db.hanuraiEnable = false
                db.hypaV3 = false
            }
            for (const field of ['memoryAlgorithmType', 'supaModelType', 'hanuraiEnable', 'hypav2', 'hypaV3']) {
                notifyDatabaseChanged(field)
            }
            await refreshMaxMemoryRatio(session)
        },
    })

    // 원본 1076-1082행
    registry.register<null, number>({
        name: A.setHypaPresetId,
        parseArgs: parseNone,
        parseInput(raw) {
            const n = typeof raw === 'string' && /^\d+$/.test(raw) ? parseInt(raw) : raw
            if (typeof n !== 'number' || !Number.isInteger(n) || n < 0) {
                throw new ActionInputError('프리셋 번호가 틀렸다')
            }
            return n
        },
        run({ input, notifyDatabaseChanged }) {
            const db = deps.getDatabase()
            if (input >= (db.hypaV3Presets?.length ?? 0)) {
                return
            }
            const before = snapshotHypaV3EffectInputs(db)
            db.hypaV3PresetId = input
            afterHypaWrite(db, before)
            notifyDatabaseChanged('hypaV3PresetId')
            notifyDatabaseChanged('hypaV3Presets')
        },
    })

    // 원본 1085-1094행
    registry.register<null, null>({
        name: A.addHypaPreset,
        parseArgs: parseNone,
        parseInput: parseNone,
        run({ notifyDatabaseChanged }) {
            const db = deps.getDatabase()
            const before = snapshotHypaV3EffectInputs(db)
            const newPreset = createHypaV3Preset()
            const presets = db.hypaV3Presets

            presets.push(newPreset)
            db.hypaV3Presets = presets
            db.hypaV3PresetId = db.hypaV3Presets.length - 1
            afterHypaWrite(db, before)
            notifyDatabaseChanged('hypaV3Presets')
            notifyDatabaseChanged('hypaV3PresetId')
        },
    })

    // 원본 1096-1114행
    registry.register<null, null>({
        name: A.renameHypaPreset,
        parseArgs: parseNone,
        parseInput: parseNone,
        async run({ session, notifyDatabaseChanged }) {
            const db = deps.getDatabase()
            const presets = db.hypaV3Presets

            if (presets.length === 0) {
                session.dialog.alertError('There must be least one preset.')
                return
            }

            const id = db.hypaV3PresetId
            const preset = presets[id]
            const newName = await session.dialog.alertInput(`Enter new name for ${preset.name}`, [], preset.name)

            if (!newName || newName.trim().length === 0) {
                return
            }

            preset.name = newName
            db.hypaV3Presets = presets
            notifyDatabaseChanged('hypaV3Presets')
        },
    })

    // 원본 1116-1135행
    registry.register<null, null>({
        name: A.removeHypaPreset,
        parseArgs: parseNone,
        parseInput: parseNone,
        async run({ session, notifyDatabaseChanged }) {
            const db = deps.getDatabase()
            const presets = db.hypaV3Presets

            if (presets.length <= 1) {
                session.dialog.alertError('There must be least one preset.')
                return
            }

            const id = db.hypaV3PresetId
            const preset = presets[id]
            const confirmed = await session.dialog.alertConfirm(`${deps.getLanguage().removeConfirm}${preset.name}`)

            if (!confirmed) {
                return
            }

            // 확인을 기다리는 동안 DB 가 바뀌었을 수 있으므로 지금 값으로 효과를 돌린다.
            const before = snapshotHypaV3EffectInputs(db)
            db.hypaV3PresetId = 0
            presets.splice(id, 1)
            db.hypaV3Presets = presets
            afterHypaWrite(db, before)
            notifyDatabaseChanged('hypaV3PresetId')
            notifyDatabaseChanged('hypaV3Presets')
        },
    })

    // 원본 1139-1163행
    registry.register<null, null>({
        name: A.exportHypaPreset,
        touchesDatabase: false,
        parseArgs: parseNone,
        parseInput: parseNone,
        async run({ session }) {
            try {
                const db = deps.getDatabase()
                const presets = db.hypaV3Presets

                if (presets.length === 0) {
                    session.dialog.alertError('There must be least one preset.')
                    return
                }

                const id = db.hypaV3PresetId
                const preset = presets[id]
                const bytesExport = BrowserBuffer.from(JSON.stringify({
                    type: 'risu',
                    ver: 1,
                    data: preset,
                }), 'utf-8')

                await deps.getFiles(session).downloadFile({ name: `hypaV3_export_${preset.name}.json`, data: bytesExport })
                session.dialog.alertNormal(deps.getLanguage().successExport)
            } catch (error) {
                session.dialog.alertError(`${error}`)
            }
        },
    })

    // 원본 1165-1189행
    registry.register<null, null>({
        name: A.importHypaPreset,
        parseArgs: parseNone,
        parseInput: parseNone,
        async run({ session, notifyDatabaseChanged }) {
            try {
                const [file] = await deps.getFiles(session).pickFiles(['json'])
                const bytesImport = file?.data

                if (!bytesImport) {
                    return
                }

                const objImport = JSON.parse(BrowserBuffer.from(bytesImport).toString('utf-8'))

                if (objImport.type !== 'risu' || !objImport.data) {
                    return
                }

                const db = deps.getDatabase()
                const before = snapshotHypaV3EffectInputs(db)
                const newPreset = createHypaV3Preset(
                    objImport.data.name || 'Imported Preset',
                    objImport.data.settings || {},
                )
                const presets = db.hypaV3Presets

                presets.push(newPreset)
                db.hypaV3Presets = presets
                db.hypaV3PresetId = db.hypaV3Presets.length - 1
                afterHypaWrite(db, before)
                notifyDatabaseChanged('hypaV3Presets')
                notifyDatabaseChanged('hypaV3PresetId')

                session.dialog.alertNormal(deps.getLanguage().successImport)
            } catch (error) {
                session.dialog.alertError(`${error}`)
            }
        },
    })

    // 원본 43-75, 227-237행의 $effect 첫 실행과 getMaxMemoryRatio
    const open = async (session: Session): Promise<void> => {
        const db = deps.getDatabase()
        const changed: string[] = afterHypaWrite(db, null)
        const loras = state(session).wavespeedLoras.get()
        const lorasBefore = JSON.stringify(db.wavespeedImage?.loras ?? null)
        if (syncWavespeedLoras(db, loras) && JSON.stringify(db.wavespeedImage.loras) !== lorasBefore) {
            changed.push('wavespeedImage')
        }
        for (const field of changed) {
            session.notifyDatabaseChanged(field)
        }
        await refreshMaxMemoryRatio(session)
    }
    registry.register<null, null>({
        name: A.open,
        parseArgs: parseNone,
        parseInput: parseNone,
        async run({ session }) {
            await open(session)
        },
    })

    return { open, refreshMaxMemoryRatio }
}

// 설정 창에서 이 쪽(메뉴 번호 2)이 열릴 때 open 을 부른다. 세션을 만들 때 한 번 붙이고, 돌려받은 함수를 부르면 뗀다.
// 고른 캐릭터가 바뀌면 getMaxMemoryRatio 를 다시 센다(원본은 $selectedCharID 를 읽는 식이 다시 계산된다).
// 원본: reference/src/lib/Setting/Settings.svelte:203 (OtherBotSettings 가 만들어지는 때)
export function attachOtherBotSettingsEffects(session: Session, handle: OtherBotSettingsHandle, logger: Logger): () => void {
    const isOpen = () => session.stores.settingsOpen.get() && session.stores.SettingsMenuIndex.get() === OTHER_BOT_SETTINGS_MENU_INDEX
    const check = () => {
        if (isOpen()) {
            handle.open(session).catch((error) => logger.error('그 밖의 봇 설정을 여는 중 오류', error))
        }
    }
    const refresh = () => {
        if (isOpen()) {
            handle.refreshMaxMemoryRatio(session).catch((error) => logger.error('최대 기억 비율을 세는 중 오류', error))
        }
    }
    const offOpen = session.stores.settingsOpen.onChange(check)
    const offIndex = session.stores.SettingsMenuIndex.onChange(check)
    const offChar = session.stores.selectedCharID.onChange(refresh)
    return () => {
        offOpen()
        offIndex()
        offChar()
    }
}
