import type { TtsService } from '../contracts/tts'
import { sayTTS, stopTTS } from './sayTTS'
import { createTTSHooks } from './ttsHooks'
import type { TtsContext } from './types'
import { getElevenTTSVoices, getVOICEVOXVoices, getWebSpeechTTSVoices } from './voices'

export type * from './types'
export { createTTSHooks, runHookPipeline } from './ttsHooks'
export { FixNAITTS, getNovelAIVoices, oaiVoices } from './voices'

// 원본에 없음. 조립. 묶는 원본: reference/src/ts/process/tts.ts:80-474 (sayTTS 80, stopTTS 431-439, getWebSpeechTTSVoices 441-445, getElevenTTSVoices 447, getVOICEVOXVoices 461-474)
// 음성 합성 묶음. 부르는 쪽(채팅 처리, Lua, 플러그인, 캐릭터 설정 화면)에는 src/engine/contracts/tts.ts 의 타입으로 넘긴다.
// 훅 등록소(hooks)는 ctx 에 넣지 않고 따로 만들어 넘긴다. 플러그인이 같은 등록소에 훅을 넣는다.
export function createTTS(ctx: Omit<TtsContext, 'hooks'>, hooks = createTTSHooks()): TtsService {
    const full: TtsContext = { ...ctx, hooks }
    return {
        sayTTS: (character, text) => sayTTS(full, character, text),
        stopTTS: () => stopTTS(full),
        getWebSpeechTTSVoices: () => getWebSpeechTTSVoices(full),
        getElevenTTSVoices: () => getElevenTTSVoices(full),
        getVOICEVOXVoices: () => getVOICEVOXVoices(full),
        hooks,
    }
}
