// CharConfig(원본 reference/src/lib/SideBars/CharConfig.svelte)의 지역 상태와, 여러 조각이 함께 쓰는 값·도우미.
//
// 원본의 $state(39-41, 77-79, 149-153행)와 $effect.pre 가 만드는 값(81-183행)을 여기에 모은다.
// - licensed: DB 의 license 를 비추는 값. open 동작이 맞춘다(원본 79, 112-114행).
// - viewSubMenu: 캐릭터 표시 안의 탭(원본 40행).
// - iconRemoveMode: 그림 지우기 모드(원본 39행).
// - 음성 목록(webspeech·elevenlab·voicevox·fishspeech): 원본이 그리면서 받던 바깥 목록이다(원본 799, 809, 821, 1039행).
//   서버판은 open·provider-change 동작이 받아 이 칸에 둔다(BotSettings 의 RemoteSlot 과 같은 방식). 화면은 이 칸만 읽는다.
// - TTS 설정 기본값(원본 115-176행): 원본의 $effect.pre 가 만드는 값. open·setTtsMode 동작이 만든다.
import type { character, groupChat } from '../../../../domain/character'
import type { Database } from '../../../../domain/database'
import type { VoicevoxVoiceInfo } from '../../../../engine/contracts/tts'
import type { SessionStore } from '../../../session/store'
import type { LocalStateAccess } from '../../../session/localState'
import type { Session } from '../../../session/session'

export const CHAR_CONFIG = 'lib/SideBars/CharConfig.svelte'

// 원본 79, 112-114행
export function getLicensed(char: character | groupChat | undefined): string {
    return char?.type === 'character' ? (char as character).license ?? '' : ''
}

// 원본이 그리면서 받던 바깥 목록 하나의 칸. key 는 그 목록을 가르는 값(지금은 모드 이름)이다.
export interface RemoteSlot<T> {
    key: string
    status: 'pending' | 'done' | 'error'
    data: T | null
}

export function emptySlot<T>(): RemoteSlot<T> {
    return { key: '', status: 'pending', data: null }
}

// 원본의 {#await ...} 자리. 같은 key 로 이미 받았으면 다시 받지 않는다. 받는 중이면 pending, 실패하면 error 로 둔다.
export async function loadSlot<T>(store: SessionStore<RemoteSlot<T>>, key: string, fetch: () => Promise<T>): Promise<void> {
    const current = store.get()
    if (current.key === key && current.status === 'done') {
        return
    }
    store.set({ key, status: 'pending', data: null })
    try {
        const data = await fetch()
        if (store.get().key === key) {
            store.set({ key, status: 'done', data })
        }
    } catch {
        if (store.get().key === key) {
            store.set({ key, status: 'error', data: null })
        }
    }
}

// 원본 149-153행의 fishSpeechModels 항목
export interface FishSpeechModel {
    _id: string
    title: string
    description: string
}

// 원본 getElevenTTSVoices() 가 돌려주는 voices 의 항목 가운데 화면이 쓰는 것
export interface ElevenVoice {
    voice_id: string
    name: string
}

// 원본의 $state 와 바깥 목록 칸. 화면과 동작이 같은 키로 얻는다.
export function charConfigLocalState(local: LocalStateAccess, db: Database, selectedCharID: number) {
    return {
        licensed: local.store<string>(CHAR_CONFIG, 'licensed', () => getLicensed(db.characters[selectedCharID])),
        viewSubMenu: local.store<number>(CHAR_CONFIG, 'viewSubMenu', () => 0),
        iconRemoveMode: local.store<boolean>(CHAR_CONFIG, 'iconRemoveMode', () => false),
        webspeechVoices: local.store<RemoteSlot<string[]>>(CHAR_CONFIG, 'webspeechVoices', () => emptySlot()),
        elevenlabVoices: local.store<RemoteSlot<ElevenVoice[]>>(CHAR_CONFIG, 'elevenlabVoices', () => emptySlot()),
        voicevoxVoices: local.store<RemoteSlot<VoicevoxVoiceInfo[]>>(CHAR_CONFIG, 'voicevoxVoices', () => emptySlot()),
        fishSpeechModels: local.store<RemoteSlot<FishSpeechModel[]>>(CHAR_CONFIG, 'fishSpeechModels', () => emptySlot()),
    }
}

// 원본이 DBState.db.characters[$selectedCharID] 로 읽던 캐릭터. 없으면 undefined.
export function currentChar(deps: { getDatabase: () => Database }, session: Session): character | groupChat | undefined {
    return deps.getDatabase().characters[session.stores.selectedCharID.get()]
}

// 원본 115-123행. NovelAI 기본값. 원본 그대로 voice 는 'Aini' 이다(FixNAITTS 의 'Anananan' 과 다르다).
export function applyNovelAIDefault(char: character | groupChat): boolean {
    const c = char as character
    if (c.ttsMode === 'novelai' && c.naittsConfig === undefined) {
        c.naittsConfig = {
            customvoice: false,
            voice: 'Aini',
            version: 'v2',
        }
        return true
    }
    return false
}

// 원본 124-147행
export function applyGptSoVitsDefault(char: character | groupChat): boolean {
    const c = char as character
    if (c.ttsMode === 'gptsovits' && c.gptSoVitsConfig === undefined) {
        c.gptSoVitsConfig = {
            url: '',
            use_auto_path: false,
            ref_audio_path: '',
            use_long_audio: false,
            ref_audio_data: {
                fileName: '',
                assetId: '',
            },
            volume: 1.0,
            text_lang: 'auto',
            text: 'en',
            use_prompt: false,
            prompt_lang: 'en',
            top_p: 1,
            temperature: 0.7,
            speed: 1,
            top_k: 5,
            text_split_method: 'cut0',
        }
        return true
    }
    return false
}

// 원본 155-167행
export function applyFishSpeechDefault(char: character | groupChat): boolean {
    const c = char as character
    if (c.ttsMode === 'fishspeech' && c.fishSpeechConfig === undefined) {
        c.fishSpeechConfig = {
            model: {
                _id: '',
                title: '',
                description: '',
            },
            chunk_length: 200,
            normalize: false,
        }
        return true
    }
    return false
}

// 원본 169-176행
export function applyOpenAIDefault(char: character | groupChat): boolean {
    const c = char as character
    if (c.ttsMode === 'openai' && c.oaiTTSConfig === undefined) {
        c.oaiTTSConfig = {
            enabled: false,
            format: 'mp3',
        }
        return true
    }
    return false
}

// 원본 115-176행의 $effect.pre 넷. 지금 ttsMode 에 맞는 기본값 하나만 만든다.
export function applyTtsDefault(char: character | groupChat): boolean {
    return applyNovelAIDefault(char) || applyGptSoVitsDefault(char) || applyFishSpeechDefault(char) || applyOpenAIDefault(char)
}

// 원본 187-196행의 ttsConfigReady. 지금 ttsMode 의 설정이 만들어졌는가.
export function ttsConfigReady(char: character | groupChat): boolean {
    const c = char as character
    switch (c.ttsMode) {
        case 'novelai':
            return c.naittsConfig !== undefined
        case 'gptsovits':
            return c.gptSoVitsConfig !== undefined
        case 'fishspeech':
            return c.fishSpeechConfig !== undefined
        case 'openai':
            return c.oaiTTSConfig !== undefined
        default:
            return true
    }
}
