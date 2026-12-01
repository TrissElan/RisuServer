// 소리를 내는 곳(구현 없음). 서버는 소리를 낼 수 없으므로 화면(브라우저) 쪽이 구현한다.
// 원본은 받은 소리를 브라우저에서 바로 재생했다(AudioContext, speechSynthesis). 그 재생과 멈춤을 여기로 돌린다.
// 원본의 재생 순서를 그대로 낼 수 있게 메서드를 나눴다.
//  - 원본 playAudio 는 소리를 해독(decodeAudioData)해 재생을 시작하고 곧바로 돌아온다. 재생이 끝날 때까지 기다리지 않고, 대기열도 없다.
//    (먼저 나오던 소리가 있어도 멈추지 않고 겹쳐서 나온다.)
//  - 원본 stopTTS 는 가장 나중에 시작한 소리 하나만 멈추고, 브라우저 음성 합성의 대기열은 전부 비운다.
//  - 브라우저 음성 합성(speechSynthesis)은 브라우저가 대기열에 넣어 차례로 읽는다.
export interface PlayAudioOptions {
    // 원본: reference/src/ts/process/tts.ts:366-368 (GainNode 의 gain.value). 없으면 크기를 바꾸지 않는다.
    volume?: number
}

export interface AudioPlayer {
    // 원본: reference/src/ts/process/tts.ts:72-77, 362-370
    // 소리를 해독해 재생을 시작하면 돌아온다(끝날 때까지 기다리지 않는다). 해독할 수 없는 소리이면 예외를 던진다.
    // mimeType 은 원본 AudioContext 는 쓰지 않았지만(내용을 보고 해독한다) 화면 쪽이 소리 묶음을 만들 때 쓰라고 넘긴다.
    playAudio(audio: ArrayBuffer, mimeType: string, options?: PlayAudioOptions): Promise<void>
    // 원본: reference/src/ts/process/tts.ts:117-130 (브라우저 내장 음성 합성으로 읽기)
    // voiceName 과 이름이 같은 음성 중 마지막 것으로 읽고, 같은 이름이 없으면 첫 음성으로 읽는다(원본 voiceIndex 규칙).
    // 브라우저가 음성 합성을 지원하지 않으면 예외를 던진다(원본은 ReferenceError 가 났다).
    speakWithBrowserVoice(text: string, voiceName: string | undefined): Promise<void>
    // 원본: reference/src/ts/process/tts.ts:431-438 (stopTTS)
    stop(): void
    // 원본: reference/src/ts/process/tts.ts:441-445 (getWebSpeechTTSVoices). 원본은 동기였지만 음성 목록이 브라우저에 있어 비동기로 돌려준다.
    getBrowserVoiceNames(): Promise<string[]>
}
