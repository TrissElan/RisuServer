// TTS 교차 확인: 원본(reference/src/ts/process/tts.ts, ttsHooks.ts)을 실제로 실행해 이 프로젝트(src/engine/tts)와 비교한다.
// 같은 설정·같은 입력에 대해 (1) 바깥 서버가 받는 요청(주소, 메서드, 머리, 본문)과 횟수·순서, (2) 소리를 낸 것(재생한 바이트, 음량, 브라우저 음성으로 읽은 글과 고른 음성, 멈춤),
// (3) 훅이 받은 값(글, 소리, 형식, 갈래, 캐릭터)과 훅 결과의 반영, (4) 뜬 알림과 순서, (5) 기다린 길이가 같은지 본다.
// 가짜로 바꾸는 것은 바깥 세계뿐이다: 네트워크(helpers/mediaOutside.ts), 서버 인증, 시계·기다림(helpers/mediaTime.ts), 브라우저의 소리·음성 합성(AudioContext, speechSynthesis), 알림, 저장소.
// 원본 sayTTS 가 부르는 번역(runTranslator, translateVox)은 원본 것을 그대로 돌리고, 이 프로젝트 쪽은 이 프로젝트의 번역 묶음을 같은 가짜 fetch 위에 올려 쓴다.
// vits(브라우저 안 모델)는 AGENTS.md 가 제외한 기능이라 비교하지 않는다.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createTTS } from '../src/engine/tts'
import { languageFor } from '../src/shared/lang'
import { createTTSHooks, runHookPipeline as projectRunHookPipeline } from '../src/engine/tts/ttsHooks'
import { FixNAITTS as projectFixNAITTS, getNovelAIVoices as projectNovelAIVoices, oaiVoices as projectOaiVoices } from '../src/engine/tts/voices'
import type { AudioPlayer } from '../src/ports/audioPlayer'
import { createOutside, installProxyAuthFake, type OutsideRequest, type OutsideResponse, type Responder } from './helpers/mediaOutside'
import { installVirtualTime } from './helpers/mediaTime'
import { makeProjectHttp, makeProjectNotices, originalNotices, settle, toU8 } from './helpers/mediaCommon'
import { makeProjectTranslator } from './helpers/mediaTranslate'
import { MemoryAssetStore } from './helpers/assetStore'
import { installOriginalAssetStore, prepareOriginalDb } from './helpers/originalDb'
import { alertHistory, installAlertFake } from './helpers/ui'

const origTts = await import('src/ts/process/tts')
const origLang = await import('src/lang')
const origHooks = await import('src/ts/process/ttsHooks')
const origStores = await import('src/ts/stores.svelte')
const origDbModule = await import('src/ts/storage/database.svelte')

const time = installVirtualTime()
const store = new MemoryAssetStore()
const outside = createOutside(() => ({ status: 500, text: 'no responder' }))
const savedFetch = globalThis.fetch
let restoreAuth = () => {}

// ---- 브라우저의 소리 가짜 ----
type AudioEvent = { kind: 'play'; bytes: string; volume?: number } | { kind: 'speak'; text: string; voice: string | undefined } | { kind: 'stop' }
const audioEvents: AudioEvent[] = []
const VOICES = [{ name: 'Alice' }, { name: 'Bob' }, { name: 'Alice' }, { name: 'Carol' }]
const b64 = (b: ArrayBuffer | Uint8Array) => Buffer.from(b instanceof Uint8Array ? b : new Uint8Array(b)).toString('base64')

function installBrowserAudioFake(): () => void {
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
          audioEvents.push({ kind: 'play', bytes: b64(this.buffer.__bytes), volume: gainNode ? gainNode.gain.value : undefined })
        },
        stop() {
          // 원본 stopTTS 는 sourceNode.stop() 뒤에 speechSynthesis.cancel() 도 부른다. 멈춤은 cancel 한 번으로 센다(아래).
        },
      }
    }
    createGain() {
      return { gain: { value: 1 }, connect() {} }
    }
  }
  g.speechSynthesis = {
    getVoices: () => VOICES,
    speak: (u: any) => {
      audioEvents.push({ kind: 'speak', text: u.text, voice: u.voice?.name })
    },
    cancel: () => {
      audioEvents.push({ kind: 'stop' })
    },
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
let restoreAudio = () => {}

// 이 프로젝트의 AudioPlayer 가짜. 포트의 약속(src/ports/audioPlayer.ts)대로 움직인다: 같은 이름 음성 중 마지막, 없으면 첫 음성.
const projectPlayer: AudioPlayer = {
  async playAudio(audio, _mime, options) {
    audioEvents.push({ kind: 'play', bytes: b64(audio), volume: options?.volume })
  },
  async speakWithBrowserVoice(text, voiceName) {
    let idx = 0
    for (let i = 0; i < VOICES.length; i++) if (VOICES[i].name === voiceName) idx = i
    audioEvents.push({ kind: 'speak', text, voice: VOICES[idx]?.name })
  },
  stop() {
    audioEvents.push({ kind: 'stop' })
  },
  async getBrowserVoiceNames() {
    return VOICES.map((v) => v.name)
  },
}

beforeAll(async () => {
  await installAlertFake()
  await installOriginalAssetStore(store)
  restoreAuth = await installProxyAuthFake()
  restoreAudio = installBrowserAudioFake()
})
afterAll(() => {
  restoreAuth()
  restoreAudio()
  time.restore()
})
beforeEach(() => {
  vi.stubGlobal('fetch', outside.fetch)
})
afterEach(() => {
  vi.stubGlobal('fetch', savedFetch)
})

// ---- 응답 만들기 ----
type Match = string | RegExp | ((r: OutsideRequest) => boolean)
function route(table: [Match, OutsideResponse | OutsideResponse[]][]): Responder & { reset(): void } {
  const counters = new Map<number, number>()
  const responder = (req: OutsideRequest) => {
    for (let i = 0; i < table.length; i++) {
      const [m, res] = table[i]
      const hit = typeof m === 'string' ? req.url.startsWith(m) : m instanceof RegExp ? m.test(req.url) : m(req)
      if (!hit) continue
      if (Array.isArray(res)) {
        const n = counters.get(i) ?? 0
        counters.set(i, n + 1)
        return res[Math.min(n, res.length - 1)]
      }
      return res
    }
    return { status: 404, text: 'no route ' + req.url }
  }
  return Object.assign(responder, { reset: () => counters.clear() })
}
const j = (json: unknown, status = 200, headers: Record<string, string> = {}): OutsideResponse => ({ status, json, headers })
const audio = (bytes: number[], headers: Record<string, string> = {}, status = 200): OutsideResponse => ({ status, bytes: new Uint8Array(bytes), headers })
const gtrans = (text: string) => j([[[text, 'src', null, null, 1]], null, 'en'])

// ---- 훅 ----
interface HookSpec {
  pre?: ((ctx: any) => any)[]
  post?: ((ctx: any) => any)[]
}
interface Scenario {
  db?: Record<string, any>
  // null 이면 지금 선택된 캐릭터(characters[0])를 쓴다
  char: Record<string, any> | null
  selected?: Record<string, any>
  text: string
  responder?: Responder
  assets?: Record<string, Uint8Array>
  hooks?: HookSpec
  // sayTTS 를 부른 다음 stopTTS 를 부른다
  stop?: boolean
  // 원본 changeLanguage 에 넘기는 언어 코드(기본 'en')
  lang?: string
}

interface Outcome {
  returned: unknown
  requests: OutsideRequest[]
  audio: AudioEvent[]
  hookLog: unknown[]
  notices: { type: string; msg: string }[]
  sleeps: number[]
}

function char(over: Record<string, any>) {
  return { type: 'character', chaId: 'cha-tts', ttsMode: '', ttsSpeech: 'voice-1', ttsReadOnlyQuoted: false, ...over }
}

function reset(s: Scenario) {
  outside.reset()
  ;(s.responder as any)?.reset?.()
  outside.setResponder(s.responder ?? route([]))
  time.reset()
  audioEvents.length = 0
  store.map.clear()
  for (const [k, v] of Object.entries(s.assets ?? {})) store.map.set(k, v)
}

function wrapHooks(spec: HookSpec | undefined, log: unknown[]) {
  const pre = (spec?.pre ?? []).map((h, i) => (ctx: any) => {
    log.push({ kind: 'pre', i, ctx: { ...ctx } })
    return h(ctx)
  })
  const post = (spec?.post ?? []).map((h, i) => (ctx: any) => {
    log.push({ kind: 'post', i, ctx: { ...ctx, audio: b64(ctx.audio) } })
    return h(ctx)
  })
  return { pre, post }
}

async function runOriginal(s: Scenario): Promise<Outcome> {
  const dbBase = { translatorType: 'google', translator: 'ko', ...(s.db ?? {}) }
  const target = s.char ?? s.selected
  await prepareOriginalDb(structuredClone({ ...dbBase, characters: target ? [structuredClone(target)] : [] }))
  origStores.selectedCharID.set(0)
  reset(s)
  const mark = alertHistory.length
  const hookLog: unknown[] = []
  const { pre, post } = wrapHooks(s.hooks, hookLog)
  pre.forEach((h) => origHooks.registerTTSPreprocessor(h))
  post.forEach((h) => origHooks.registerTTSPostprocessor(h))
  origLang.changeLanguage(s.lang ?? 'en')
  try {
    const c = s.char ? structuredClone(s.char) : null
    const returned = await settle(async () => {
      await origTts.sayTTS(c as any, s.text)
      if (s.stop) origTts.stopTTS()
    })
    return { returned, requests: [...outside.requests], audio: [...audioEvents], hookLog, notices: originalNotices(mark), sleeps: [...time.sleeps] }
  } finally {
    origLang.changeLanguage('en')
    pre.forEach((h) => origHooks.unregisterTTSPreprocessor(h))
    post.forEach((h) => origHooks.unregisterTTSPostprocessor(h))
  }
}

async function runProject(s: Scenario, dbSnap: any): Promise<Outcome> {
  reset(s)
  const notices = makeProjectNotices()
  const http = makeProjectHttp(() => !!dbSnap.usePlainFetch)
  const hookLog: unknown[] = []
  const { pre, post } = wrapHooks(s.hooks, hookLog)
  const hooks = createTTSHooks()
  pre.forEach((h) => hooks.registerTTSPreprocessor(h))
  post.forEach((h) => hooks.registerTTSPostprocessor(h))
  const translator = makeProjectTranslator({ getDatabase: () => dbSnap, http, notices })
  const tts = createTTS(
    {
      db: dbSnap,
      getCurrentCharacter: () => dbSnap.characters[0],
      dialog: { alertError: (m) => notices.alertError(m) },
      http,
      plainFetch: (url, init) => fetch(url, init as any) as any,
      player: projectPlayer,
      getLanguage: () => languageFor(s.lang ?? 'en'),
      translator: { translateVox: translator.translateVox, runTranslator: translator.runTranslator },
      loadAsset: store.asCardAssetStore().loadAsset,
      sleep: (ms) => new Promise<void>((r) => setTimeout(r, ms)),
    },
    hooks,
  )
  const c = s.char ? structuredClone(s.char) : null
  const returned = await settle(async () => {
    await tts.sayTTS(c as any, s.text)
    if (s.stop) tts.stopTTS()
  })
  return { returned, requests: [...outside.requests], audio: [...audioEvents], hookLog, notices: notices.list, sleeps: [...time.sleeps] }
}

async function compare(s: Scenario, name = ''): Promise<{ o: Outcome; p: Outcome }> {
  const o = await runOriginal(s)
  const dbSnap = structuredClone(origDbModule.getDatabase({ snapshot: true })) as any
  const p = await runProject(s, dbSnap)
  expect(p.requests, `${name} 요청`).toEqual(o.requests)
  expect(p.audio, `${name} 소리`).toEqual(o.audio)
  expect(p.hookLog, `${name} 훅이 받은 값`).toEqual(o.hookLog)
  expect(p.returned, `${name} 반환`).toEqual(o.returned)
  expect(p.notices, `${name} 알림`).toEqual(o.notices)
  expect(p.sleeps, `${name} 기다림`).toEqual(o.sleeps)
  return { o, p }
}

// ---- 읽을 글 다듬기, 캐릭터 고르기 ----
describe('sayTTS: 읽을 글과 캐릭터', () => {
  it('글이 비어 있으면 아무것도 하지 않는다', async () => {
    const { o } = await compare({ char: char({ ttsMode: 'webspeech' }), text: '' })
    expect(o.audio).toEqual([])
  })
  it('별표를 지운다', async () => {
    const { o } = await compare({ char: char({ ttsMode: 'webspeech', ttsSpeech: 'Bob' }), text: '*웃으며* 안녕 **세계**' })
    expect(o.audio).toEqual([{ kind: 'speak', text: '웃으며 안녕 세계', voice: 'Bob' }])
  })
  for (const text of ['그가 "안녕" 이라고 「말했다」 끝', '따옴표가 없는 글', '"하나" "둘"', '"" 빈 따옴표']) {
    it(`따옴표 안만 읽기: ${text}`, async () => {
      await compare({ char: char({ ttsMode: 'webspeech', ttsReadOnlyQuoted: true }), text })
    })
  }
  it('캐릭터를 주지 않으면 지금 선택된 캐릭터를 쓴다', async () => {
    const c = char({ ttsMode: 'webspeech', ttsSpeech: 'Carol' })
    const { o } = await compare({ char: null, selected: c, text: 'hello' })
    expect(o.audio.length).toBe(1)
  })
  it('지금 선택된 것이 그룹이면 아무것도 하지 않는다', async () => {
    const { o } = await compare({ char: null, selected: { type: 'group', chaId: 'g1', ttsMode: 'webspeech' }, text: 'hello' })
    expect(o.audio).toEqual([])
  })
  it('선택된 캐릭터가 없으면 같은 오류를 알린다', async () => {
    await compare({ char: null, text: 'hello' })
  })
  it('모르는 ttsMode 는 아무것도 하지 않는다', async () => {
    const { o } = await compare({ char: char({ ttsMode: 'nothing' }), text: 'hello' })
    expect(o.requests).toEqual([])
  })
})

// ---- webspeech ----
describe('webspeech', () => {
  for (const speech of ['Alice', 'Bob', 'Zed', undefined]) {
    it(`음성 ${speech}: 같은 이름 중 마지막, 없으면 첫 음성`, async () => {
      await compare({ char: char({ ttsMode: 'webspeech', ttsSpeech: speech }), text: 'hello' })
    })
  }
  it('멈추기', async () => {
    const { o } = await compare({ char: char({ ttsMode: 'webspeech' }), text: 'hello', stop: true })
    expect(o.audio.at(-1)).toEqual({ kind: 'stop' })
  })
})

// ---- elevenlabs ----
describe('elevenlab', () => {
  const base = { db: { elevenLabKey: 'el-key' }, char: char({ ttsMode: 'elevenlab', ttsSpeech: 'abc' }), text: 'hello' }
  it('정상: 형식은 응답 머리, 없으면 audio/mpeg', async () => {
    await compare({ ...base, responder: route([['https://api.elevenlabs.io', audio([1, 2, 3], { 'content-type': 'audio/ogg' })]]), hooks: { post: [() => undefined] } })
    await compare({ ...base, responder: route([['https://api.elevenlabs.io', audio([4, 5])]]), hooks: { post: [() => undefined] } })
  })
  it('키가 없으면 머리에 undefined 글자가 간다', async () => {
    await compare({ ...base, db: { elevenLabKey: '' }, responder: route([['https://', audio([1])]]) })
  })
  it('오류 응답은 글을 알린다', async () => {
    await compare({ ...base, responder: route([['https://', { status: 401, text: '{"detail":"bad key"}' }]]) })
  })
  it('네트워크 오류', async () => {
    await compare({ ...base, responder: () => ({ throws: new TypeError('fetch failed') }) })
  })
})

// ---- VOICEVOX ----
describe('VOICEVOX', () => {
  const cfg = { SPEED_SCALE: 1.1, PITCH_SCALE: 0.1, VOLUME_SCALE: 1, INTONATION_SCALE: 1.2 }
  const base = { db: { voicevoxUrl: 'http://vox.example:50021' }, char: char({ ttsMode: 'VOICEVOX', ttsSpeech: '3', voicevoxConfig: cfg }), text: 'hello world' }
  const query = j({ accent_phrases: [{ a: 1 }], prePhonemeLength: 0.1, postPhonemeLength: 0.2, outputSamplingRate: 24000, outputStereo: false, kana: 'abc' })
  const flow = (synth: OutsideResponse) => route([['http://translate-skip', gtrans('x')], ['https://translate.googleapis.com', gtrans('こんにちは')], ['http://vox.example:50021/audio_query', query], ['http://vox.example:50021/synthesis', synth]])
  it('정상(번역한 글로 질의)', async () => {
    const { o } = await compare({ ...base, responder: flow(audio([9, 8, 7], { 'content-type': 'audio/wav' })), hooks: { post: [() => undefined] } })
    expect(o.audio.length).toBe(1)
  })
  it('질의 실패, 합성 실패, 형식이 wav 가 아님', async () => {
    await compare({ ...base, responder: route([['https://translate.googleapis.com', gtrans('こ')], ['http://vox.example', { status: 500, text: 'x' }]]) })
    await compare({ ...base, responder: flow(audio([1], { 'content-type': 'audio/wav' }, 500)) })
    await compare({ ...base, responder: flow(audio([1], { 'content-type': 'audio/mpeg' })) })
  })
  it('번역이 실패하면(DeepL 오류) 원본 글로 질의한다', async () => {
    const responder = route([['https://api.deepl.com', j({ message: 'quota' }, 456)], ['http://vox.example:50021/audio_query', query], ['http://vox.example:50021/synthesis', audio([1], { 'content-type': 'audio/wav' })]])
    await compare({ ...base, db: { ...base.db, translatorType: 'deepl', deeplOptions: { key: 'dk', freeApi: false } }, responder })
  })
})

// ---- OpenAI ----
describe('openai', () => {
  const ok = audio([1, 2, 3, 4], { 'content-type': 'audio/mpeg' })
  it('기본값(기본 주소, 키는 설정에서, tts-1, alloy, mp3)', async () => {
    const { o } = await compare({ db: { openAIKey: '  sk-oai ' }, char: char({ ttsMode: 'openai' }), text: 'hello', responder: route([['https://api.openai.com/v1/audio/speech', ok]]) })
    expect(o.requests.length).toBe(1)
  })
  it('설정에서 바로 보내기를 켠 경우', async () => {
    await compare({ db: { usePlainFetch: true, openAIKey: 'k' }, char: char({ ttsMode: 'openai' }), text: 'hello', responder: route([['https://api.openai.com', ok]]) })
  })
  it('캐릭터 설정이 켜져 있으면 그것을 쓴다(주소 끝 /, 키, 모델, 목소리, 형식)', async () => {
    await compare({
      char: char({ ttsMode: 'openai', oaiVoice: 'echo', oaiTTSConfig: { enabled: true, baseURL: ' https://oai.example/v9/// ', apiKey: ' k2 ', model: 'tts-1-hd', voice: 'nova', format: 'wav' } }),
      text: 'hello',
      responder: route([['https://oai.example', ok]]),
    })
    await compare({ char: char({ ttsMode: 'openai', oaiVoice: 'echo', oaiTTSConfig: { enabled: false, baseURL: 'https://x.example' } }), text: 'hello', responder: route([['https://api.openai.com', ok]]) })
    await compare({ char: char({ ttsMode: 'openai', oaiVoice: 'echo', oaiTTSConfig: { enabled: true, baseURL: '', apiKey: '', model: '', voice: '', format: '' } }), db: { openAIKey: '' }, text: 'hello', responder: route([['https://api.openai.com', ok]]) })
  })
  it('오류 응답: error.message 가 있음, 없음, 글', async () => {
    const c = char({ ttsMode: 'openai' })
    await compare({ char: c, text: 'x', responder: route([['https://', { status: 401, bytes: toU8(JSON.stringify({ error: { message: 'bad key' } })) }]]) })
    await compare({ char: c, text: 'x', responder: route([['https://', { status: 500, bytes: toU8('boom') }]]) })
    await compare({ char: c, text: 'x', responder: route([['https://', { status: 500, bytes: toU8('{"a":1}') }]]) })
  })
  it('오류 응답 알림은 화면 언어(ko)의 표를 쓴다', async () => {
    const c = char({ ttsMode: 'openai' })
    const responders = [
      route([['https://', { status: 401, bytes: toU8(JSON.stringify({ error: { message: 'bad key' } })) }]]),
      route([['https://', { status: 500, bytes: toU8('boom') }]]),
      route([['https://', { status: 500, bytes: toU8('{"a":1}') }]]),
    ]
    for (const responder of responders) {
      const { o } = await compare({ char: c, text: 'x', responder, lang: 'ko' })
      expect(o.notices.length).toBe(1)
      expect(o.notices[0].msg.startsWith('요청 에러:')).toBe(true)
    }
  })
})

// ---- NovelAI ----
describe('novelai', () => {
  const base = { db: { NAIApiKey: 'nai-key' }, char: char({ ttsMode: 'novelai', naittsConfig: { voice: 'Anananan', version: 'v2' } }) }
  it('정상(글을 주소 부호로)', async () => {
    await compare({ ...base, text: '안녕 hello & world?', responder: route([['https://api.novelai.net/ai/generate-voice', audio([1, 2, 3])]]) })
  })
  it('글이 별표뿐이라 비면 아무것도 하지 않는다', async () => {
    const { o } = await compare({ ...base, text: '***', responder: route([]) })
    expect(o.requests).toEqual([])
  })
  it('오류 응답', async () => {
    await compare({ ...base, text: 'hello', responder: route([['https://', { status: 401, text: 'nope' }]]) })
  })
  it('설정이 없으면 같은 오류', async () => {
    await compare({ db: { NAIApiKey: 'k' }, char: char({ ttsMode: 'novelai' }), text: 'hello', responder: route([]) })
  })
})

// ---- huggingface ----
describe('huggingface', () => {
  const base = { db: { huggingfaceKey: 'hf-key' }, char: char({ ttsMode: 'huggingface', hfTTS: { model: 'm/x', language: 'en' } }), text: 'hello' }
  it('정상: 형식 기본값 audio/wav', async () => {
    await compare({ ...base, responder: route([['https://api-inference.huggingface.co', audio([1, 2])]]), hooks: { post: [() => undefined] } })
    await compare({ ...base, responder: route([['https://api-inference.huggingface.co', audio([1, 2], { 'content-type': 'audio/flac' })]]), hooks: { post: [() => undefined] } })
  })
  it('모델이 깨어나는 중(503): 기다렸다가 다시 보낸다', async () => {
    const warm = { status: 503, json: { estimated_time: 20.5 }, headers: { 'content-type': 'application/json' } }
    const { o } = await compare({ ...base, responder: route([['https://api-inference.huggingface.co', [warm, warm, audio([7])]]]) })
    expect(o.sleeps).toEqual([20500, 20500])
    expect(o.requests.length).toBe(3)
  })
  it('503 인데 estimated_time 이 없으면 아무것도 안 하고 끝난다', async () => {
    await compare({ ...base, responder: route([['https://', { status: 503, json: {}, headers: { 'content-type': 'application/json' } }]]) })
    await compare({ ...base, responder: route([['https://', { status: 503, text: 'busy' }]]) })
  })
  it('오류, 그 밖의 상태', async () => {
    await compare({ ...base, responder: route([['https://', { status: 400, text: 'bad' }]]) })
    await compare({ ...base, responder: route([['https://', { status: 204, text: '' }]]) })
  })
  it('오류 알림은 화면 언어(ko)의 표를 쓴다', async () => {
    const { o } = await compare({ ...base, responder: route([['https://', { status: 400, text: 'bad' }]]), lang: 'ko' })
    expect(o.notices.length).toBe(1)
    expect(o.notices[0].msg.startsWith('요청 에러:')).toBe(true)
  })
  it('언어가 영어가 아니면 번역해서 읽는다(503 로 다시 보낼 때마다 다시 번역)', async () => {
    const warm = { status: 503, json: { estimated_time: 1 }, headers: { 'content-type': 'application/json' } }
    await compare({
      ...base,
      char: char({ ttsMode: 'huggingface', hfTTS: { model: 'm/x', language: 'ja' } }),
      responder: route([['https://translate.googleapis.com', [gtrans('一回'), gtrans('二回')]], ['https://api-inference.huggingface.co', [warm, audio([3])]]]),
    })
  })
})

// ---- vits ----
describe('vits', () => {
  it('서버판은 지원하지 않는 기능이라 알린다(AGENTS.md 제외 기능: 브라우저 안 모델 실행). 원본 문구와는 비교하지 않는다', async () => {
    const s: Scenario = { char: char({ ttsMode: 'vits', vits: {} }), text: 'hello' }
    await prepareOriginalDb(structuredClone({ translatorType: 'google', characters: [structuredClone(s.char)] }))
    const dbSnap = structuredClone(origDbModule.getDatabase({ snapshot: true })) as any
    const p = await runProject(s, dbSnap)
    expect(p.requests).toEqual([])
    expect(p.audio).toEqual([])
    expect(p.notices.length).toBe(1)
    expect(p.notices[0].msg.startsWith('TTS Error: ')).toBe(true)
    expect(p.notices[0].msg.startsWith('TTS Error: UnsupportedFeatureError: ')).toBe(true)
  })
})

// ---- gptsovits ----
describe('gptsovits', () => {
  const refAudio = new Uint8Array([10, 20, 30, 40, 250])
  const cfg = (over: Record<string, any> = {}) => ({
    url: 'http://sovits.example:9880', text_lang: 'ko', prompt_lang: 'ko', prompt: 'ref text', top_p: 1, temperature: 1, speed: 1.1, top_k: 5, text_split_method: 'cut5',
    use_prompt: true, use_long_audio: false, use_auto_path: false, ref_audio_path: '/ref', ref_audio_data: { assetId: 'assets/ref.wav', fileName: 'ref.wav' }, volume: 1, ...over,
  })
  const base = (over: Record<string, any> = {}, hooks?: HookSpec): Scenario => ({
    char: char({ ttsMode: 'gptsovits', gptSoVitsConfig: cfg(over) }),
    text: 'hello',
    assets: { 'assets/ref.wav': refAudio },
    hooks,
    responder: route([['http://sovits.example:9880/get_path', j({ message: '/auto/root' })], ['http://sovits.example:9880/tts', audio([5, 6, 7], { 'content-type': 'audio/wav' })]]),
  })
  it('정상: 음량 1', async () => {
    const { o } = await compare(base())
    expect((o.requests[0].body as any).ref_audio_path).toBe('/ref/public/audio/ref.wav')
  })
  it('설정 변형: 프롬프트 없음, 긴 소리, 자동 경로', async () => {
    await compare(base({ use_prompt: false }))
    await compare(base({ use_long_audio: true }))
    const { o } = await compare(base({ use_auto_path: true }))
    expect(o.requests.map((r) => r.url)).toEqual(['http://sovits.example:9880/get_path', 'http://sovits.example:9880/tts'])
  })
  it('음량이 1 이 아니면 훅을 거친 뒤 음량을 넣어 재생한다', async () => {
    const { o } = await compare(base({ volume: 0.4 }, { post: [() => undefined] }))
    expect(o.audio).toEqual([{ kind: 'play', bytes: b64(new Uint8Array([5, 6, 7])), volume: 0.4 }])
    await compare(base({ volume: 0.4 }, { post: [() => ({ skip: true })] }))
    await compare(base({ volume: undefined }))
  })
  it('자동 경로 실패, 합성 실패', async () => {
    const s = base({ use_auto_path: true })
    await compare({ ...s, responder: route([['http://sovits.example:9880/get_path', j({ error: 'x' }, 500)]]) })
    await compare({ ...s, responder: route([['http://sovits.example:9880/get_path', j({ message: '/m' })], ['http://sovits.example:9880/tts', { status: 400, bytes: toU8('bad request') }]]) })
  })
  it('참조 소리가 없으면 같은 오류', async () => {
    await compare({ ...base(), assets: {} })
  })
})

// ---- fishspeech ----
describe('fishspeech', () => {
  const base = { db: { fishSpeechKey: 'fish-key' }, char: char({ ttsMode: 'fishspeech', fishSpeechConfig: { model: { _id: 'model-1' }, chunk_length: 200, normalize: true } }), text: 'hello' }
  it('정상', async () => {
    const { o } = await compare({ ...base, responder: route([['https://api.fish.audio/v1/tts', audio([3, 2, 1])]]), hooks: { post: [() => undefined] } })
    expect(o.audio.length).toBe(1)
  })
  it('모델을 고르지 않음, 오류 응답', async () => {
    await compare({ ...base, char: char({ ttsMode: 'fishspeech', fishSpeechConfig: { model: { _id: '' }, chunk_length: 1, normalize: false } }), responder: route([]) })
    await compare({ ...base, responder: route([['https://', { status: 402, bytes: toU8('payment required') }]]) })
  })
})

// ---- 훅 ----
describe('훅', () => {
  const webspeech = { char: char({ ttsMode: 'webspeech', ttsSpeech: 'Bob' }), text: 'original *text*' }
  const el = (hooks: HookSpec): Scenario => ({
    db: { elevenLabKey: 'k' },
    char: char({ ttsMode: 'elevenlab' }),
    text: 'hello',
    responder: route([['https://', audio([1, 2, 3], { 'content-type': 'audio/mpeg' })]]),
    hooks,
  })
  it('앞 훅: 글 바꾸기, 건너뛰기, 값 없음, 던짐, 여러 개의 순서', async () => {
    await compare({ ...webspeech, hooks: { pre: [(c) => ({ text: c.text + '!' }), (c) => ({ text: c.text.toUpperCase() })] } })
    await compare({ ...webspeech, hooks: { pre: [() => ({ skip: true }), () => ({ text: 'never' })] } })
    await compare({ ...webspeech, hooks: { pre: [() => undefined, () => ({}), () => ({ text: undefined })] } })
    await compare({ ...webspeech, hooks: { pre: [() => { throw new Error('hook boom') }, (c) => ({ text: c.text + '?' })] } })
    await compare({ ...webspeech, hooks: { pre: [async (c) => ({ text: c.text + '..' }), () => ({ text: '' })] } })
  })
  it('뒤 훅: 소리 바꾸기, 형식 바꾸기, 건너뛰기, 던짐, 빈 소리는 무시', async () => {
    await compare(el({ post: [() => ({ audio: new Uint8Array([9, 9]).buffer, mimeType: 'audio/x-test' }), () => undefined] }))
    await compare(el({ post: [() => ({ skip: true })] }))
    await compare(el({ post: [() => { throw new Error('post boom') }, (c) => ({ mimeType: 'audio/after-throw' })] }))
    await compare(el({ post: [() => ({ audio: new ArrayBuffer(0), mimeType: '' }), () => ({ audio: new Uint8Array([4]).buffer })] }))
    await compare(el({ post: [async () => ({ mimeType: 'a/1' }), async () => ({ mimeType: 'a/2' })] }))
  })
  it('뒤 훅은 훅마다 새 복사본을 받는다(앞 훅이 넘겨받은 버퍼를 망가뜨려도 영향이 없다)', async () => {
    await compare(el({ post: [(c) => { new Uint8Array(c.audio).fill(0); return undefined }, () => undefined] }))
  })
})

// ---- runHookPipeline 직접 ----
describe('runHookPipeline', () => {
  const cases: { name: string; hooks: ((c: any) => any)[]; timeout?: number }[] = [
    { name: '훅 없음', hooks: [] },
    { name: '값을 합침, undefined 는 건너뜀', hooks: [() => ({ a: 1, b: undefined }), () => ({ a: undefined, c: 3 })] },
    { name: 'skip 이면 거기서 끝', hooks: [() => ({ a: 1 }), () => ({ skip: true, a: 2 }), () => ({ a: 3 })] },
    { name: '던진 훅은 건너뜀', hooks: [() => { throw new Error('x') }, () => ({ a: 5 })] },
    { name: '시간 초과(끝나지 않는 훅)', hooks: [() => new Promise(() => {}), () => ({ a: 6 })], timeout: 1000 },
    { name: '시간 안에 끝남', hooks: [async () => ({ a: 7 })], timeout: 1000 },
    { name: '제한 0 은 제한 없음', hooks: [async () => ({ a: 8 })], timeout: 0 },
  ]
  for (const c of cases) {
    it(c.name, async () => {
      time.reset()
      const o = await settle(() => origHooks.runHookPipeline(c.hooks as any, { a: 0 } as any, c.timeout))
      const osleeps = [...time.sleeps]
      time.reset()
      const p = await settle(() => projectRunHookPipeline(c.hooks as any, { a: 0 } as any, c.timeout))
      expect(p).toEqual(o)
      expect([...time.sleeps]).toEqual(osleeps)
    })
  }
  it('등록·해제는 복사본을 돌려준다', () => {
    const hooks = createTTSHooks()
    const f = () => undefined
    for (const [reg, unreg, get] of [
      [origHooks.registerTTSPreprocessor, origHooks.unregisterTTSPreprocessor, origHooks.getTTSPreprocessors],
      [origHooks.registerTTSPostprocessor, origHooks.unregisterTTSPostprocessor, origHooks.getTTSPostprocessors],
    ] as const) {
      reg(f as any)
      expect(get().length).toBe(1)
      const snap = get() as any[]
      unreg(f as any)
      unreg(f as any)
      expect(snap.length).toBe(1)
      expect(get().length).toBe(0)
    }
    hooks.registerTTSPreprocessor(f as any)
    const snap = hooks.getTTSPreprocessors() as any[]
    hooks.unregisterTTSPreprocessor(f as any)
    hooks.unregisterTTSPreprocessor(f as any)
    expect(snap.length).toBe(1)
    expect(hooks.getTTSPreprocessors().length).toBe(0)
  })
})

// ---- 음성 목록 ----
describe('음성 목록', () => {
  async function projectTts(db: any, notices = makeProjectNotices()) {
    const http = makeProjectHttp(() => false)
    return createTTS({
      db,
      getCurrentCharacter: () => char({}) as any,
      dialog: { alertError: (m) => notices.alertError(m) },
      http,
      plainFetch: (url, init) => fetch(url, init as any) as any,
      player: projectPlayer,
      getLanguage: () => languageFor('en'),
      translator: { translateVox: async (t) => t, runTranslator: async (t) => t },
      loadAsset: async () => null,
      sleep: async () => {},
    })
  }
  it('oaiVoices, getNovelAIVoices, FixNAITTS', () => {
    expect(projectOaiVoices).toEqual(origTts.oaiVoices)
    expect(projectNovelAIVoices()).toEqual(origTts.getNovelAIVoices())
    for (const c of [{ chaId: 'a' }, { chaId: 'b', naittsConfig: { customvoice: true, voice: 'Aini', version: 'v1' } }]) {
      expect(projectFixNAITTS(structuredClone(c) as any)).toEqual(origTts.FixNAITTS(structuredClone(c) as any))
    }
  })
  it('브라우저 음성 이름', async () => {
    const t = await projectTts({})
    expect(await t.getWebSpeechTTSVoices()).toEqual(origTts.getWebSpeechTTSVoices())
  })
  it('ElevenLabs 목록: 요청과 결과', async () => {
    for (const key of ['el-key', '']) {
      await prepareOriginalDb({ elevenLabKey: key })
      const db = structuredClone(origDbModule.getDatabase({ snapshot: true })) as any
      const responder = route([['https://api.elevenlabs.io/v1/voices', j({ voices: [{ voice_id: 'a', name: 'A' }] })]])
      outside.reset()
      outside.setResponder(responder)
      const o = await settle(() => origTts.getElevenTTSVoices())
      const oreq = [...outside.requests]
      outside.reset()
      const p = await settle(async () => (await projectTts(db)).getElevenTTSVoices())
      expect(p).toEqual(o)
      expect(outside.requests).toEqual(oreq)
    }
  })
  it('ElevenLabs 목록: 오류 응답은 같은 오류', async () => {
    await prepareOriginalDb({ elevenLabKey: 'k' })
    const db = structuredClone(origDbModule.getDatabase({ snapshot: true })) as any
    outside.reset()
    outside.setResponder(route([['https://', { status: 500, text: 'not json' }]]))
    const o = await settle(() => origTts.getElevenTTSVoices())
    outside.reset()
    const p = await settle(async () => (await projectTts(db)).getElevenTTSVoices())
    expect(p).toEqual(o)
  })
  it('VOICEVOX 목록: 요청과 결과', async () => {
    await prepareOriginalDb({ voicevoxUrl: 'http://vox.example:50021' })
    const db = structuredClone(origDbModule.getDatabase({ snapshot: true })) as any
    const responder = route([['http://vox.example:50021/speakers', j([{ name: 'Zunda', styles: [{ name: 'normal', id: 3 }, { name: 'sweet', id: 1 }] }, { name: 'Metan', styles: [] }])]])
    outside.reset()
    outside.setResponder(responder)
    const o = await settle(() => origTts.getVOICEVOXVoices())
    const oreq = [...outside.requests]
    outside.reset()
    const p = await settle(async () => (await projectTts(db)).getVOICEVOXVoices())
    expect(p).toEqual(o)
    expect(outside.requests).toEqual(oreq)
    expect((o as any).ok[0]).toEqual({ name: 'None', list: null })
  })
})
