// 음성 합성(TTS)을 다른 영역(채팅 처리, Lua, 플러그인, 캐릭터 설정 화면)이 부를 때 쓰는 함수 타입.
import type { character } from '../../domain/character'

// 원본: reference/src/ts/process/ttsHooks.ts:3-7
export interface BeforeTTSContext {
    text: string;
    ttsMode: string;
    characterId: string;
}

// 원본: reference/src/ts/process/ttsHooks.ts:9-12
export interface BeforeTTSResult {
    text?: string;
    skip?: boolean;
}

// 원본: reference/src/ts/process/ttsHooks.ts:14-19
export interface AfterTTSContext {
    audio: ArrayBuffer;
    mimeType: string;
    ttsMode: string;
    characterId: string;
}

// 원본: reference/src/ts/process/ttsHooks.ts:21-25
export interface AfterTTSResult {
    audio?: ArrayBuffer;
    mimeType?: string;
    skip?: boolean;
}

// 원본: reference/src/ts/process/ttsHooks.ts:27
export type TTSHookFn<Ctx, Res> = (ctx: Ctx) => Promise<Res | void> | Res | void;

// 플러그인이 훅을 등록하고 빼는 곳. 원본은 모듈 전역 배열이었다. 만드는 함수(createTTSHooks)가 돌려주는 객체 안에 둔다.
export interface TTSHookRegistry {
    // 원본: reference/src/ts/process/ttsHooks.ts:32-34
    registerTTSPreprocessor(fn: TTSHookFn<BeforeTTSContext, BeforeTTSResult>): void
    // 원본: reference/src/ts/process/ttsHooks.ts:36-39
    unregisterTTSPreprocessor(fn: TTSHookFn<BeforeTTSContext, BeforeTTSResult>): void
    // 원본: reference/src/ts/process/ttsHooks.ts:41-43
    registerTTSPostprocessor(fn: TTSHookFn<AfterTTSContext, AfterTTSResult>): void
    // 원본: reference/src/ts/process/ttsHooks.ts:45-48
    unregisterTTSPostprocessor(fn: TTSHookFn<AfterTTSContext, AfterTTSResult>): void
    // 원본: reference/src/ts/process/ttsHooks.ts:50-55 (복사본을 돌려준다)
    getTTSPreprocessors(): ReadonlyArray<TTSHookFn<BeforeTTSContext, BeforeTTSResult>>
    // 원본: reference/src/ts/process/ttsHooks.ts:57-59 (복사본을 돌려준다)
    getTTSPostprocessors(): ReadonlyArray<TTSHookFn<AfterTTSContext, AfterTTSResult>>
}

// 원본: reference/src/ts/process/tts.ts:80 (sayTTS). character 가 없으면 지금 선택된 캐릭터를 쓰고, 그것이 그룹이면 아무것도 하지 않는다.
// 실패는 던지지 않고 사용자에게 'TTS Error: ...' 로 알린다.
export type SayTTS = (character: character | null | undefined, text: string) => Promise<void>

// 원본: reference/src/ts/process/tts.ts:431-438 (stopTTS)
export type StopTTS = () => void

// 원본: reference/src/ts/process/tts.ts:447-459 (getElevenTTSVoices). 응답의 voices 를 그대로 돌려준다.
export type GetElevenTTSVoices = () => Promise<any>

// 원본: reference/src/ts/process/tts.ts:461-473 (getVOICEVOXVoices)
export type VoicevoxVoiceInfo = { name: string, list: string | null }
export type GetVOICEVOXVoices = () => Promise<VoicevoxVoiceInfo[]>

// 원본: reference/src/ts/process/tts.ts:441-445 (getWebSpeechTTSVoices). 음성 목록이 브라우저에 있어 비동기다.
export type GetWebSpeechTTSVoices = () => Promise<string[]>

// 음성 합성 묶음. 부르는 쪽에는 이 타입(또는 그 일부)으로 넘긴다.
export interface TtsService {
    sayTTS: SayTTS
    stopTTS: StopTTS
    getWebSpeechTTSVoices: GetWebSpeechTTSVoices
    getElevenTTSVoices: GetElevenTTSVoices
    getVOICEVOXVoices: GetVOICEVOXVoices
    hooks: TTSHookRegistry
}
