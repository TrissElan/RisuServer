// CharConfig 의 'TTS' 서브메뉴(원본 reference/src/lib/SideBars/CharConfig.svelte 768-1069행)의 이벤트 핸들러에 해당하는 동작.
//
// 원본 핸들러 → 동작
//   ttsMode select bind:value + onchange (774-789행: ttsSpeech = '')                       → setTtsMode
//   ttsSpeech select bind:value (797, 811, 829행)                                          → setField
//   voicevoxConfig.speaker select bind:value (820행)                                       → setField
//   voicevoxConfig.SPEED_SCALE·PITCH_SCALE·VOLUME_SCALE·INTONATION_SCALE NumberInput bind (836-845행) → setField
//   naittsConfig.customvoice 체크 bind:check (849행)                                        → setField
//   naittsConfig.voice select/TextInput bind:value (852, 865행)                             → setField
//   naittsConfig.version select bind:value (868행)                                          → setField
//   oaiVoice select bind:value (875행)                                                      → setField
//   oaiTTSConfig.voice TextInput bind:value (883행)                                         → setField
//   oaiTTSConfig.enabled 체크 bind:check (888행)                                            → setField
//   oaiTTSConfig.baseURL·apiKey·model TextInput bind:value (893, 898, 903행)                → setField
//   oaiTTSConfig.format select bind:value (908행)                                           → setField
//   hfTTS.model·language TextInput bind:value (919, 922행)                                  → setField
//   gptSoVitsConfig.volume SliderInput bind:value (937행)                                   → setField
//   gptSoVitsConfig.url TextInput bind:value (939행)                                        → setField
//   gptSoVitsConfig.use_auto_path 체크 bind:check (942행)                                   → setField
//   gptSoVitsConfig.ref_audio_path TextInput bind:value (946행)                             → setField
//   gptSoVitsConfig.use_long_audio 체크 bind:check (950행)                                  → setField
//   gptSoVitsConfig.ref_audio_data 단추 onclick (953-977행: selectSingleFile + saveAsset)    → selectRefAudio
//   gptSoVitsConfig.text_lang select bind:value (979행)                                     → setField
//   gptSoVitsConfig.use_prompt 체크 bind:check (995행)                                      → setField
//   gptSoVitsConfig.prompt TextAreaInput bind:value (1000행)                                → setField
//   gptSoVitsConfig.prompt_lang select bind:value (1004행)                                  → setField
//   gptSoVitsConfig.top_p·temperature·speed·top_k SliderInput bind:value (1018-1027행)      → setField
//   gptSoVitsConfig.text_split_method select bind:value (1030행)                            → setField
//   fishSpeechConfig.model._id select bind:value (1043행)                                   → setField
//   fishSpeechConfig.chunk_length NumberInput bind:value (1059행)                           → setField
//   fishSpeechConfig.normalize 체크 bind:check (1062행)                                     → setField
//   ttsReadOnlyQuoted 체크 bind:check (1066행)                                              → setField
//
// 원본이 그리면서 받던 음성 목록(799, 809, 821, 1039행)은 open·setTtsMode 동작이 받아 지역 상태 칸에 둔다(화면은 그 칸만 읽는다).
// getFishSpeechModels 는 원본 198-223, 1038-1056행의 요청을 서버에서 낸다(조립이 engine/tts 의 getFishSpeechModels 를 잇는다).
// VITS 선택지·구역은 AGENTS.md '제외하는 기능'(브라우저 안에서 모델을 실행하는 기능 전부: VITS 음성)에 따라 그리지 않는다.
import type { character, groupChat } from '../../../../domain/character'
import type { Database } from '../../../../domain/database'
import type { VoicevoxVoiceInfo } from '../../../../engine/contracts/tts'
import type { CardAssetStore } from '../../../../formats/card/common/interfaces'
import type { Logger } from '../../../../ports/logger'
import type { LanguageTable } from '../../../../shared/lang'
import type { SettingEnv } from '../../../setting/env'
import type { ActionRegistry } from '../../../session/actions'
import type { Session } from '../../../session/session'
import { parseNone, parseText } from '../../core/args'
import { registerCharFieldAction } from './charFieldAction'
import type { CharFieldRule } from './charFieldAction'
import { CHAR_CONFIG, applyTtsDefault, charConfigLocalState, loadSlot } from './charConfigState'
import type { FishSpeechModel } from './charConfigState'

export const CHAR_CONFIG_TTS_ACTION = {
    setTtsMode: `${CHAR_CONFIG}#setTtsMode`,
    setVoicevoxSpeaker: `${CHAR_CONFIG}#setVoicevoxSpeaker`,
    selectRefAudio: `${CHAR_CONFIG}#selectRefAudio`,
    loadWebSpeechVoices: `${CHAR_CONFIG}#loadWebSpeechVoices`,
    loadElevenlabVoices: `${CHAR_CONFIG}#loadElevenlabVoices`,
    loadVoicevoxVoices: `${CHAR_CONFIG}#loadVoicevoxVoices`,
    loadFishSpeechModels: `${CHAR_CONFIG}#loadFishSpeechModels`,
    setField: `${CHAR_CONFIG}#setTtsField`,
} as const

// 원본 779-788행의 고를 수 있는 값. VITS 는 제외 기능이라 뺐다(AGENTS.md '제외하는 기능').
const TTS_MODES = ['', 'elevenlab', 'webspeech', 'VOICEVOX', 'openai', 'novelai', 'huggingface', 'gptsovits', 'fishspeech'] as const

const TEXT_LANGS = ['auto', 'auto_yue', 'en', 'zh', 'ja', 'yue', 'ko', 'all_zh', 'all_ja', 'all_yue', 'all_ko'] as const
const TEXT_SPLIT_METHODS = ['cut0', 'cut1', 'cut2', 'cut3', 'cut4', 'cut5'] as const
const OAI_FORMATS = ['mp3', 'opus', 'aac', 'flac', 'wav', 'pcm'] as const

// 원본 953-959행의 파일 고르기 확장자
const REF_AUDIO_EXTENSIONS = ['wav', 'ogg', 'aac', 'mp3']

// 원본의 bind: 자리(지금 캐릭터 기준 경로)
const FIELD_RULES: readonly CharFieldRule[] = [
    { path: 'ttsSpeech', kind: 'text', allow: (c) => c.type === 'character' },
    { path: 'voicevoxConfig.SPEED_SCALE', kind: 'number', allow: (c) => c.type === 'character' && !!(c as character).voicevoxConfig },
    { path: 'voicevoxConfig.PITCH_SCALE', kind: 'number', allow: (c) => c.type === 'character' && !!(c as character).voicevoxConfig },
    { path: 'voicevoxConfig.VOLUME_SCALE', kind: 'number', allow: (c) => c.type === 'character' && !!(c as character).voicevoxConfig },
    { path: 'voicevoxConfig.INTONATION_SCALE', kind: 'number', allow: (c) => c.type === 'character' && !!(c as character).voicevoxConfig },
    { path: 'naittsConfig.customvoice', kind: 'boolean', allow: (c) => c.type === 'character' && !!(c as character).naittsConfig },
    { path: 'naittsConfig.voice', kind: 'text', allow: (c) => c.type === 'character' && !!(c as character).naittsConfig },
    { path: 'naittsConfig.version', kind: 'enum', options: ['v1', 'v2'], allow: (c) => c.type === 'character' && !!(c as character).naittsConfig },
    { path: 'oaiVoice', kind: 'text', allow: (c) => c.type === 'character' },
    { path: 'oaiTTSConfig.voice', kind: 'text', allow: (c) => c.type === 'character' && !!(c as character).oaiTTSConfig },
    { path: 'oaiTTSConfig.enabled', kind: 'boolean', allow: (c) => c.type === 'character' && !!(c as character).oaiTTSConfig },
    { path: 'oaiTTSConfig.baseURL', kind: 'text', allow: (c) => c.type === 'character' && !!(c as character).oaiTTSConfig },
    { path: 'oaiTTSConfig.apiKey', kind: 'text', allow: (c) => c.type === 'character' && !!(c as character).oaiTTSConfig },
    { path: 'oaiTTSConfig.model', kind: 'text', allow: (c) => c.type === 'character' && !!(c as character).oaiTTSConfig },
    { path: 'oaiTTSConfig.format', kind: 'enum', options: OAI_FORMATS, allow: (c) => c.type === 'character' && !!(c as character).oaiTTSConfig },
    { path: 'hfTTS.model', kind: 'text', allow: (c) => c.type === 'character' && !!(c as character).hfTTS },
    { path: 'hfTTS.language', kind: 'text', allow: (c) => c.type === 'character' && !!(c as character).hfTTS },
    { path: 'gptSoVitsConfig.volume', kind: 'number', allow: (c) => c.type === 'character' && !!(c as character).gptSoVitsConfig },
    { path: 'gptSoVitsConfig.url', kind: 'text', allow: (c) => c.type === 'character' && !!(c as character).gptSoVitsConfig },
    { path: 'gptSoVitsConfig.use_auto_path', kind: 'boolean', allow: (c) => c.type === 'character' && !!(c as character).gptSoVitsConfig },
    { path: 'gptSoVitsConfig.ref_audio_path', kind: 'text', allow: (c) => c.type === 'character' && !!(c as character).gptSoVitsConfig },
    { path: 'gptSoVitsConfig.use_long_audio', kind: 'boolean', allow: (c) => c.type === 'character' && !!(c as character).gptSoVitsConfig },
    { path: 'gptSoVitsConfig.text_lang', kind: 'enum', options: TEXT_LANGS, allow: (c) => c.type === 'character' && !!(c as character).gptSoVitsConfig },
    { path: 'gptSoVitsConfig.use_prompt', kind: 'boolean', allow: (c) => c.type === 'character' && !!(c as character).gptSoVitsConfig },
    { path: 'gptSoVitsConfig.prompt', kind: 'text', allow: (c) => c.type === 'character' && !!(c as character).gptSoVitsConfig },
    { path: 'gptSoVitsConfig.prompt_lang', kind: 'enum', options: TEXT_LANGS, allow: (c) => c.type === 'character' && !!(c as character).gptSoVitsConfig },
    { path: 'gptSoVitsConfig.top_p', kind: 'number', allow: (c) => c.type === 'character' && !!(c as character).gptSoVitsConfig },
    { path: 'gptSoVitsConfig.temperature', kind: 'number', allow: (c) => c.type === 'character' && !!(c as character).gptSoVitsConfig },
    { path: 'gptSoVitsConfig.speed', kind: 'number', allow: (c) => c.type === 'character' && !!(c as character).gptSoVitsConfig },
    { path: 'gptSoVitsConfig.top_k', kind: 'number', allow: (c) => c.type === 'character' && !!(c as character).gptSoVitsConfig },
    { path: 'gptSoVitsConfig.text_split_method', kind: 'enum', options: TEXT_SPLIT_METHODS, allow: (c) => c.type === 'character' && !!(c as character).gptSoVitsConfig },
    { path: 'fishSpeechConfig.model._id', kind: 'text', allow: (c) => c.type === 'character' && !!(c as character).fishSpeechConfig },
    { path: 'fishSpeechConfig.chunk_length', kind: 'number', allow: (c) => c.type === 'character' && !!(c as character).fishSpeechConfig },
    { path: 'fishSpeechConfig.normalize', kind: 'boolean', allow: (c) => c.type === 'character' && !!(c as character).fishSpeechConfig },
    { path: 'ttsReadOnlyQuoted', kind: 'boolean', allow: (c) => c.type === 'character' },
]

export interface TtsActionDeps {
    getDatabase: () => Database
    getLanguage: () => LanguageTable
    logger: Logger
    // 원본: reference/src/ts/globalApi.svelte.ts:234 (saveAsset)
    assets: Pick<CardAssetStore, 'saveAsset'>
    // 원본: reference/src/ts/util.ts:44-99 (selectSingleFile)
    getFiles: (session: Session) => Pick<SettingEnv, 'pickFiles'>
    // 원본: reference/src/ts/process/tts.ts:441-445, 447-459, 461-473. 단추를 누른 세션의 것으로 묶어 넘긴다.
    getWebSpeechTTSVoices: (session: Session) => Promise<string[]>
    getElevenTTSVoices: (session: Session) => Promise<{ voice_id: string, name: string }[]>
    getVOICEVOXVoices: (session: Session) => Promise<VoicevoxVoiceInfo[]>
    // 원본: reference/src/lib/SideBars/CharConfig.svelte:198-223 (getFishSpeechModels)
    getFishSpeechModels: (session: Session) => Promise<FishSpeechModel[]>
}

// 원본 799, 809, 821, 1039행의 {#await ...}. 지금 ttsMode 의 목록을 받아 칸에 둔다.
// 원본은 TTS 서브메뉴(5)가 보이고 캐릭터일 때만 그리면서 받는다(768-809, 818-825, 1038-1056행). 다른 탭·그룹에서는 받지 않는다.
export async function loadTtsVoices(registry: ActionRegistry, session: Session, deps: TtsActionDeps, char: character | groupChat): Promise<void> {
    if (char.type !== 'character' || session.stores.CharConfigSubMenu.get() !== 5) {
        return
    }
    const mode = (char as character).ttsMode
    const A = CHAR_CONFIG_TTS_ACTION
    let name: string | null = null
    if (mode === 'webspeech') {
        name = A.loadWebSpeechVoices
    } else if (mode === 'elevenlab') {
        name = A.loadElevenlabVoices
    } else if (mode === 'VOICEVOX') {
        name = A.loadVoicevoxVoices
    } else if (mode === 'fishspeech') {
        name = A.loadFishSpeechModels
    }
    if (name === null) {
        return
    }
    const result = registry.start(session, name, null, null)
    if (result.status === 'started') {
        await result.done
    }
}

export function registerTtsActions(registry: ActionRegistry, deps: TtsActionDeps): void {
    const A = CHAR_CONFIG_TTS_ACTION

    // 원본 774-789행 (bind:value + onchange 를 한 동작으로)
    registry.register<null, string>({
        name: A.setTtsMode,
        parseArgs: parseNone,
        parseInput: (raw) => {
            const input = parseText(raw)
            if (!(TTS_MODES as readonly string[]).includes(input)) {
                throw new Error('ttsMode 값이 틀렸다')
            }
            return input
        },
        async run({ session, input, notifyDatabaseChanged }) {
            const db = deps.getDatabase()
            const char = db.characters[session.stores.selectedCharID.get()]
            // 원본 769-778행: TTS 칸은 캐릭터에만 있다. 그룹에는 쓰지 않는다.
            if (!char || char.type === 'group') {
                return
            }
            char.ttsMode = input
            ;(char as character).ttsSpeech = ''
            applyTtsDefault(char)
            notifyDatabaseChanged('characters')
            await loadTtsVoices(registry, session, deps, char)
        },
    })

    // 원본 818-826행. 'None' 선택지는 svelte 의 option __value 가 null 이라 고르면 speaker 가 null 이 된다(원본 DOM 확인).
    // 그래서 일반 글 칸(setField)이 아니라 이 전용 동작이 빈 글을 null 로 바꾼다. 원본의 null 을 그대로 둔다.
    registry.register<null, string>({
        name: A.setVoicevoxSpeaker,
        parseArgs: parseNone,
        parseInput: parseText,
        run({ session, input, notifyDatabaseChanged }) {
            const db = deps.getDatabase()
            const char = db.characters[session.stores.selectedCharID.get()]
            if (!char || char.type !== 'character') {
                return
            }
            const c = char as character
            if (!c.voicevoxConfig) {
                return
            }
            if (input === '') {
                ;(c.voicevoxConfig as { speaker?: string | null }).speaker = null
            } else {
                c.voicevoxConfig.speaker = input
            }
            notifyDatabaseChanged('characters')
        },
    })

    // 원본 953-977행
    registry.register<null, null>({
        name: A.selectRefAudio,
        parseArgs: parseNone,
        parseInput: parseNone,
        async run({ session, notifyDatabaseChanged }) {
            const db = deps.getDatabase()
            const char = db.characters[session.stores.selectedCharID.get()]
            if (!char || char.type !== 'character') {
                return
            }
            const c = char as character
            if (!c.gptSoVitsConfig) {
                return
            }
            const [audio] = await deps.getFiles(session).pickFiles(REF_AUDIO_EXTENSIONS, 'single')
            if (!audio) {
                return
            }
            const saveId = await deps.assets.saveAsset(audio.data)
            c.gptSoVitsConfig.ref_audio_data = {
                fileName: audio.name,
                assetId: saveId,
            }
            notifyDatabaseChanged('characters')
        },
    })

    // 원본 799행
    registry.register<null, null>({
        name: A.loadWebSpeechVoices,
        parseArgs: parseNone,
        parseInput: parseNone,
        touchesDatabase: false,
        async run({ session }) {
            const db = deps.getDatabase()
            const state = charConfigLocalState(session.local, db, session.stores.selectedCharID.get())
            await loadSlot(state.webspeechVoices, 'webspeech', () => deps.getWebSpeechTTSVoices(session))
        },
    })

    // 원본 809행
    registry.register<null, null>({
        name: A.loadElevenlabVoices,
        parseArgs: parseNone,
        parseInput: parseNone,
        touchesDatabase: false,
        async run({ session }) {
            const db = deps.getDatabase()
            const state = charConfigLocalState(session.local, db, session.stores.selectedCharID.get())
            await loadSlot(state.elevenlabVoices, `elevenlab:${db.elevenLabKey ?? ''}`, () => deps.getElevenTTSVoices(session))
        },
    })

    // 원본 821행
    registry.register<null, null>({
        name: A.loadVoicevoxVoices,
        parseArgs: parseNone,
        parseInput: parseNone,
        touchesDatabase: false,
        async run({ session }) {
            const db = deps.getDatabase()
            const state = charConfigLocalState(session.local, db, session.stores.selectedCharID.get())
            await loadSlot(state.voicevoxVoices, `VOICEVOX:${db.voicevoxUrl ?? ''}`, () => deps.getVOICEVOXVoices(session))
        },
    })

    // 원본 198-223, 1038-1056행. 원본은 TTS 가 fishspeech 이고 이 칸이 그려질 때 받는다(loadTtsVoices 가 그 시점에 부른다).
    registry.register<null, null>({
        name: A.loadFishSpeechModels,
        parseArgs: parseNone,
        parseInput: parseNone,
        touchesDatabase: false,
        async run({ session }) {
            const db = deps.getDatabase()
            const state = charConfigLocalState(session.local, db, session.stores.selectedCharID.get())
            await loadSlot(state.fishSpeechModels, `fishspeech:${db.fishSpeechKey ?? ''}`, () => deps.getFishSpeechModels(session))
        },
    })

    // 원본의 bind: 자리
    registerCharFieldAction(registry, {
        name: A.setField,
        rules: FIELD_RULES,
        getDatabase: deps.getDatabase,
        logger: deps.logger,
    })
}
