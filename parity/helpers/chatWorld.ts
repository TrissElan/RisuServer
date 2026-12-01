// 채팅 보내기 교차 확인이 양쪽(원본·이 프로젝트)에 똑같이 주는 가짜 바깥 세계와 사례·결과의 모양.
// 가짜로 바꾸는 것은 바깥 세계뿐이다: 네트워크(llmCoreNet.ts), 시각, 난수, 식별자, 알림·입력창, 저장소.
import { vi } from 'vitest'
import type { alertData, UserDialog } from '../../src/ports/userDialog'
import type { AudioPlayer } from '../../src/ports/audioPlayer'
import { parityIds } from './ids'
import type { Responder } from './llmCoreNet'
import type { OuterRequest } from './llmCoreNet'

// lodash 는 불러올 때의 Math.random 을 붙잡아 두고 쓴다(lodash/_baseRandom.js 의 nativeRandom). 그래서 사례마다 Math.random 을 바꿔 끼우면 lodash 의 shuffle 에는 닿지 않는다.
// 이 파일을 불러올 때 Math.random 을 한 번만 "부를 때마다 지금 정해진 난수를 찾아 쓰는 함수"로 바꿔 두고, 사례마다 그 안의 난수만 바꾼다.
const randomBox: { next: () => number } = ((globalThis as any).__parityRandomBox ??= (() => {
  const real = Math.random.bind(Math)
  const box = { next: real, real }
  Math.random = () => box.next()
  return box
})())

export const CHAT_FIXED_NOW = Date.UTC(2025, 5, 15, 10, 20, 30)
export const realSetTimeout = globalThis.setTimeout.bind(globalThis)

// sendChat 에 넘기는 인자(signal 은 abort 로 정한다)
export interface ChatArg {
  chatAdditonalTokens?: number
  continue?: boolean
  usedContinueTokens?: number
  preview?: boolean
  previewPrompt?: boolean
}

export interface ChatScenario {
  name: string
  // db.aiModel 로 들어가는 모델 id
  model: string
  // 원본 DB 에 덮어쓸 값(characters 포함). 복제 가능한 값만 둔다.
  db: Record<string, any>
  // chatProcessIndex (기본 -1)
  index?: number
  arg?: ChatArg
  // 바깥 서버가 차례로 돌려줄 응답
  responses?: Responder[]
  // 알림·입력창에 차례로 줄 답(alertInput, alertSelect 는 글, alertConfirm 은 'yes' 이면 참)
  answers?: string[]
  // 'before': 시작 전에 이미 끊긴 신호. {afterRequest:n}: n 번째 바깥 요청에 응답을 돌려준 직후 끊는다.
  abort?: 'before' | { afterRequest: number }
  // true 면 이미 다른 채팅 처리가 돌고 있는 상태(doingChat 이 참)로 시작한다
  startDoing?: boolean
  // 인레이 저장소에 미리 넣는 에셋(id → 에셋). data 는 base64 data URI 글.
  inlays?: Record<string, { name: string; ext: string; type: 'image' | 'video' | 'audio' | 'signature'; data: string; width?: number; height?: number }>
  // 사례가 끝난 뒤 비교할 DB 필드(기본: DB 전체)
  watchDb?: string[]
  // sendChat 이 끝난 뒤 이 시간(ms)만큼 기다렸다가 결과를 모은다(스트리밍 마무리 등)
  settleMs?: number
  // 플러그인이 등록하는 공급자(공급자 이름 → 함수). 원본은 pluginV2.providers 에, 이 프로젝트는 plugins.getProvider 에 같은 함수를 꽂는다. log 에 넣은 것은 양쪽 결과(pluginLog)로 비교한다.
  providers?: (log: unknown[]) => Record<string, (arg: any, abortSignal?: AbortSignal) => Promise<any>>
  // 플러그인(2.1 이후)이 등록하는 모델 정보. 원본은 customV3ProviderMetaStore 에, 이 프로젝트는 모델 목록의 getPluginModels 에 같은 것을 준다.
  pluginModels?: any[]
  // 에셋 저장소에 미리 넣는 파일(경로 → 바이트). 원본은 forageStorage 에, 이 프로젝트는 readImage 에 같은 파일을 준다.
  assetFiles?: Record<string, Uint8Array>
  // 플러그인의 채팅 출력 리스너. 원본은 pluginV2.chatOutput 에, 이 프로젝트는 deps.pluginChat.chatOutputListeners 에 같은 함수를 꽂는다.
  chatOutputListener?: (log: unknown[]) => (arg: any) => void | Promise<void>
  // true 면 이 프로젝트 쪽 캐릭터 이름 목록 비교에서 차이를 알려 준다(쓰지 않음)
  note?: string
}

export interface DialogCall {
  fn: string
  args: unknown[]
}

export interface ChatOutcome {
  requests: OuterRequest[]
  thrown?: string
  result?: boolean
  // chatProcessStage 에 들어간 값(앞과 같은 값은 건너뛴다. svelte 스토어는 같은 값이면 알리지 않는다)
  stages: number[]
  // doingChat 의 변화(앞과 같은 값은 건너뛴다)
  doing: boolean[]
  dialog: DialogCall[]
  db: Record<string, any>
  previewFormated: any
  previewBody: any
  emotion: any
  // 던진 오류의 stack(비교하지 않고 원인을 찾을 때만 본다)
  thrownStack?: string
  // 끝났을 때 남은 답(쓰이지 않은 답이 있으면 사례가 어긋난 것)
  leftoverAnswers: number
  // 플러그인 공급자·리스너가 남긴 기록
  pluginLog?: unknown[]
  // 브라우저 알림(제목, 본문)
  notifications?: { title: string; body: string | undefined }[]
  // 소리 장치가 받은 것
  audio?: AudioEvent[]
}

// 값을 JSON 으로 바꿨다 되돌려 undefined, Set, 클래스 차이를 없앤다. 순환은 없다고 본다.
export function plain<T>(v: T): T {
  return v === undefined ? (undefined as T) : JSON.parse(JSON.stringify(v, (_k, x) => (x instanceof Set ? [...x] : x)))
}

// 알림 인자를 같은 모양으로 만든다(Error 는 이름과 문구로).
function dialogArg(a: unknown): unknown {
  if (a instanceof Error) return `Error:${a.message}`
  return a
}

// 알림·입력창의 가짜. 양쪽이 같은 답 대기열과 같은 기록 방식을 쓴다.
export interface DialogFake {
  calls: DialogCall[]
  // 원본 alert.ts 의 함수 이름 → 가짜 구현
  methods: Record<string, (...args: any[]) => any>
  dialog: UserDialog
  leftover(): number
}

export function makeDialogFake(answers: string[] = []): DialogFake {
  const queue = [...answers]
  const calls: DialogCall[] = []
  const rec = (fn: string, args: unknown[]) => {
    calls.push({ fn, args: args.map(dialogArg) })
  }
  const next = () => queue.shift() ?? ''
  const methods: Record<string, (...args: any[]) => any> = {
    alertError: (...a) => void rec('alertError', a),
    alertNormal: (...a) => void rec('alertNormal', a),
    alertMd: (...a) => void rec('alertMd', a),
    alertToast: (...a) => void rec('alertToast', a),
    alertWait: (...a) => void rec('alertWait', a),
    alertClear: (...a) => void rec('alertClear', a),
    alertInput: async (...a) => {
      rec('alertInput', a)
      return next()
    },
    alertSelect: async (...a) => {
      rec('alertSelect', a)
      return next()
    },
    alertConfirm: async (...a) => {
      rec('alertConfirm', a)
      return next() === 'yes'
    },
    alertPluginConfirm: async (...a) => {
      rec('alertPluginConfirm', a)
      return next() === 'yes'
    },
    alertNormalWait: async (...a) => void rec('alertNormalWait', a),
    alertErrorWait: async (...a) => void rec('alertErrorWait', a),
    waitAlert: async (...a) => void rec('waitAlert', a),
    doingAlert: (...a) => {
      rec('doingAlert', a)
      return false
    },
  }
  const unused = (name: string) => () => {
    throw new Error('이 비교에서 부르지 않는 알림: ' + name)
  }
  const dialog: UserDialog = {
    setAlert: (data: alertData) => void rec('setAlert', [data]),
    alertError: methods.alertError,
    waitAlert: methods.waitAlert,
    alertNormal: methods.alertNormal,
    alertNormalWait: methods.alertNormalWait,
    alertAddCharacter: unused('alertAddCharacter') as any,
    alertChatOptions: unused('alertChatOptions') as any,
    alertSelect: methods.alertSelect,
    alertErrorWait: methods.alertErrorWait,
    alertMd: methods.alertMd,
    doingAlert: methods.doingAlert,
    alertToast: methods.alertToast,
    alertWait: methods.alertWait,
    alertClear: methods.alertClear,
    alertSelectChar: unused('alertSelectChar') as any,
    alertConfirm: methods.alertConfirm,
    alertPluginConfirm: methods.alertPluginConfirm,
    alertCardExport: unused('alertCardExport') as any,
    alertTOS: unused('alertTOS') as any,
    alertInput: methods.alertInput,
    alertModuleSelect: unused('alertModuleSelect') as any,
    alertRequestData: unused('alertRequestData') as any,
    showHypaV2Alert: unused('showHypaV2Alert') as any,
    alertRequestLogs: unused('alertRequestLogs') as any,
  }
  return { calls, methods, dialog, leftover: () => queue.length }
}

// 값이 바뀔 때만 기록하는 목록(svelte 스토어는 같은 값을 다시 넣으면 알리지 않는다)
export function changeLog<T>(initial: T): { values: T[]; push(v: T): void } {
  const values: T[] = []
  let last: T = initial
  return {
    values,
    push(v: T) {
      if (v !== last) {
        values.push(v)
        last = v
      }
    },
  }
}

// 같은 시각·식별자·난수. 양쪽이 같은 규칙으로 쓴다.
export function fixWorld(nowMs: number): () => void {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(nowMs)
  parityIds.reset()
  const uuidSpy = vi.spyOn((globalThis as any).crypto, 'randomUUID').mockImplementation((() => parityIds.next()) as any)
  // 정해진 순서로 같은 값을 내는 난수(0 이상 1 미만)
  let s = 12345 >>> 0
  randomBox.next = () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0
    return s / 4294967296
  }
  return () => {
    randomBox.next = (randomBox as any).real
    uuidSpy.mockRestore()
    vi.useRealTimers()
  }
}

// 처리하지 않은 reject 는 vitest 가 시험 전체를 실패로 만든다. 실행하는 동안만 처리기를 떼어 두고, 콘솔 출력은 막는다.
export async function quietly<T>(fn: () => Promise<T>): Promise<T> {
  const saved = process.listeners('unhandledRejection')
  process.removeAllListeners('unhandledRejection')
  process.on('unhandledRejection', () => undefined)
  const spies = [
    vi.spyOn(console, 'log').mockImplementation(() => undefined),
    vi.spyOn(console, 'error').mockImplementation(() => undefined),
    vi.spyOn(console, 'warn').mockImplementation(() => undefined),
    vi.spyOn(console, 'info').mockImplementation(() => undefined),
    vi.spyOn(console, 'debug').mockImplementation(() => undefined),
  ]
  try {
    return await fn()
  } finally {
    await new Promise((r) => realSetTimeout(r, 30))
    for (const s of spies) s.mockRestore()
    process.removeAllListeners('unhandledRejection')
    for (const l of saved) process.on('unhandledRejection', l as any)
  }
}

// 중단 이유. 원본은 브라우저에서 이유 없이 abort() 했고 그때의 글이 이 문구다(AGENTS.md 연결할 때 지킬 것). 양쪽에 같은 이유를 준다.
function abortReason(): DOMException {
  return new DOMException('signal is aborted without reason', 'AbortError')
}

// 응답마다 "응답 직후 끊기"를 붙인다.
export function wrapResponders(sc: ChatScenario, controller: AbortController): Responder[] {
  return (sc.responses ?? []).map((r, i) => async (req) => {
    const res = await r(req)
    if (typeof sc.abort === 'object' && sc.abort.afterRequest === i + 1) controller.abort(abortReason())
    return res
  })
}

export function makeAbort(sc: ChatScenario): { controller: AbortController; signal: AbortSignal } {
  const controller = new AbortController()
  if (sc.abort === 'before') controller.abort(abortReason())
  return { controller, signal: controller.signal }
}

export function settleWait(sc: ChatScenario): Promise<void> {
  return new Promise((r) => realSetTimeout(r, sc.settleMs ?? 0))
}

export function describeChatOutcome(o: ChatOutcome): any {
  return {
    requests: o.requests,
    thrown: o.thrown,
    result: o.result,
    stages: o.stages,
    doing: o.doing,
    dialog: o.dialog,
    db: o.db,
    previewFormated: o.previewFormated,
    previewBody: o.previewBody,
    emotion: o.emotion,
    leftoverAnswers: o.leftoverAnswers,
    pluginLog: o.pluginLog,
    notifications: o.notifications,
    audio: o.audio,
  }
}

// ---- 브라우저 알림·소리 장치의 가짜(바깥 세계) ----
export type AudioEvent = { kind: 'play'; bytes: string; volume?: number } | { kind: 'speak'; text: string; voice: string | undefined } | { kind: 'stop' }
const audioVoices = [{ name: 'Alice' }, { name: 'Bob' }]
const toB64 = (b: ArrayBuffer | Uint8Array) => globalThis.btoa(String.fromCharCode(...(b instanceof Uint8Array ? b : new Uint8Array(b))))

// 원본 쪽: 브라우저의 AudioContext, speechSynthesis 를 기록하는 가짜로 바꾼다. 돌려놓는 함수를 돌려준다.
export function installBrowserAudioFake(events: AudioEvent[]): () => void {
  const g = globalThis as any
  const saved = { AudioContext: g.AudioContext, speechSynthesis: g.speechSynthesis, SpeechSynthesisUtterance: g.SpeechSynthesisUtterance }
  g.AudioContext = class {
    destination = {}
    async decodeAudioData(buf: ArrayBuffer) {
      return { __bytes: new Uint8Array(buf.slice(0)) }
    }
    createBufferSource() {
      let gainNode: { gain: { value: number } } | null = null
      return {
        buffer: null as any,
        connect(node: any) {
          if (node && node.gain) gainNode = node
        },
        start() {
          events.push({ kind: 'play', bytes: toB64(this.buffer.__bytes), volume: gainNode ? gainNode.gain.value : undefined })
        },
        stop() {},
      }
    }
    createGain() {
      return { gain: { value: 1 }, connect() {} }
    }
  }
  g.speechSynthesis = {
    getVoices: () => audioVoices,
    speak: (u: any) => void events.push({ kind: 'speak', text: u.text, voice: u.voice?.name }),
    cancel: () => void events.push({ kind: 'stop' }),
  }
  g.SpeechSynthesisUtterance = class {
    voice: any = null
    constructor(public text: string) {}
  }
  return () => {
    g.AudioContext = saved.AudioContext
    g.speechSynthesis = saved.speechSynthesis
    g.SpeechSynthesisUtterance = saved.SpeechSynthesisUtterance
  }
}

// 이 프로젝트 쪽: 포트(src/ports/audioPlayer.ts)의 약속대로 같은 기록을 남기는 가짜 재생 장치
export function makeProjectAudioPlayer(events: AudioEvent[]): AudioPlayer {
  return {
    async playAudio(audio, _mime, options) {
      events.push({ kind: 'play', bytes: toB64(audio), volume: options?.volume })
    },
    async speakWithBrowserVoice(text, voiceName) {
      let idx = 0
      for (let i = 0; i < audioVoices.length; i++) if (audioVoices[i].name === voiceName) idx = i
      events.push({ kind: 'speak', text, voice: audioVoices[idx]?.name })
    },
    stop() {
      events.push({ kind: 'stop' })
    },
    async getBrowserVoiceNames() {
      return audioVoices.map((v) => v.name)
    },
  }
}

// 원본 쪽: 브라우저의 Notification 을 기록하는 가짜(권한은 허락됨)로 바꾼다.
export function installNotificationFake(list: { title: string; body: string | undefined }[]): () => void {
  const g = globalThis as any
  const saved = g.Notification
  g.Notification = class {
    static async requestPermission() {
      return 'granted'
    }
    onclick: any = null
    constructor(title: string, options?: { body?: string }) {
      list.push({ title, body: options?.body })
    }
  }
  return () => {
    g.Notification = saved
  }
}
