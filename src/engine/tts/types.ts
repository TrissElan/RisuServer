// 음성 합성이 바깥에서 받는 값과 함수의 타입.
import type { character, groupChat } from '../../domain/character'
import type { Database } from '../../domain/database'
import type { AudioPlayer } from '../../ports/audioPlayer'
import type { HttpClient } from '../../ports/http'
import type { Logger } from '../../ports/logger'
import type { UserDialog } from '../../ports/userDialog'
import type { LanguageTable } from '../../shared/lang'
import type { RunTranslator, TranslateVox } from '../contracts/translate'
import type { TTSHookRegistry } from '../contracts/tts'

// 원본: getDatabase() 중 이 폴더가 읽는 필드
export type TtsDatabase = Pick<Database, 'elevenLabKey' | 'voicevoxUrl' | 'openAIKey' | 'NAIApiKey' | 'huggingfaceKey' | 'fishSpeechKey' | 'unifiedModels' | 'unifiedModelSlots' | 'apiKeyPool'>

// 원본: reference/src/ts/process/tts.ts:133,156,174,257,450,463 (브라우저 기본 fetch) 가 돌려주는 Response 중 쓰는 것
export interface TtsPlainResponse {
    status: number
    headers: { get(name: string): string | null }
    arrayBuffer(): Promise<ArrayBuffer>
    text(): Promise<string>
    json(): Promise<any>
}

// 원본: 브라우저 기본 fetch. HttpClient(globalFetch)와 달리 우회 길을 타지 않고, 상태 코드와 머리글을 그대로 본다.
// 연결하는 쪽이 Node 의 fetch 로 채운다. headers 값이 undefined 이면 브라우저 fetch 처럼 'undefined' 글자로 보낸다.
export type TtsPlainFetch = (
    url: string,
    init?: { body?: string, headers?: { [key: string]: string | undefined }, method?: 'GET' | 'POST' },
) => Promise<TtsPlainResponse>

export interface TtsContext {
    // 원본: getDatabase()
    db: TtsDatabase
    // 원본: getCurrentCharacter() (지금 선택된 캐릭터·그룹)
    getCurrentCharacter: () => character | groupChat
    // 원본: alertError
    dialog: Pick<UserDialog, 'alertError'>
    // 원본: globalFetch
    http: Pick<HttpClient, 'globalFetch'>
    plainFetch: TtsPlainFetch
    // 원본: AudioContext, speechSynthesis 로 소리 내던 자리
    player: AudioPlayer
    // 원본: ttsHooks.ts 의 모듈 전역 훅 목록
    hooks: Pick<TTSHookRegistry, 'getTTSPreprocessors' | 'getTTSPostprocessors'>
    // 원본: reference/src/ts/translator/translator.ts:57 (runTranslator), 243-245 (translateVox)
    translator: { runTranslator: RunTranslator, translateVox: TranslateVox }
    // 원본: reference/src/lang/index.ts:10 (모듈 전역 language). 알림을 띄우는 그때의 언어 표를 읽는다.
    getLanguage(): LanguageTable
    // 원본: reference/src/ts/globalApi.svelte.ts:272-279 (loadAsset)
    loadAsset: (id: string) => Promise<Uint8Array | null | undefined>
    // 원본: reference/src/ts/util.ts:40-42 (sleep)
    sleep: (ms: number) => Promise<void>
    // 원본: console.log / console.error 자리. 없으면 남기지 않는다.
    logger?: Logger
}

// 원본: reference/src/ts/process/tts.ts:34, 68 (훅과 재생에 넘기는 { ttsMode, characterId })
export interface TtsHookIdentity {
    ttsMode: string
    characterId: string
}
