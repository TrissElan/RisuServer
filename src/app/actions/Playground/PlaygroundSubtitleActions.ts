// 원본: reference/src/lib/Playground/PlaygroundSubtitle.svelte
//
// 원본 핸들러 → 동작: selLang·prompt·mode 의 bind → setSelLang, setPrompt, setMode.
// Run → run(LLM/Whisper), Reset → reset, Download → download.
// whisperLocal 은 브라우저 안 모델이라 선택지와 처리에서 뺀다(AGENTS.md 제외하는 기능).
// 미디어 길이 읽기와 영상→MP3 변환은 현재 규약에 없어 그 입력은 AI 요청 전에 명시적 오류로 끝낸다(보고의 남은 것).
import type { Database } from '../../../domain/database'
import type { RisuChatParser } from '../../../engine/contracts/cbs'
import type { RequestChatData, requestDataArgument, requestDataResponse } from '../../../engine/contracts/llmRequest'
import type { HttpClient } from '../../../ports/http'
import type { IdGenerator } from '../../../ports/id'
import { BrowserBuffer } from '../../../shared/browserBuffer'
import { ActionInputError } from '../../session/actions'
import type { ActionRegistry } from '../../session/actions'
import type { LocalStateAccess } from '../../session/localState'
import type { Session } from '../../session/session'
import type { DownloadFile, PickedFile } from '../../shared/fileTransfer'
import { parseNone, parseText } from '../core/args'

export const PLAYGROUND_SUBTITLE = 'lib/Playground/PlaygroundSubtitle.svelte'
export const PLAYGROUND_SUBTITLE_ACTION = {
    setSelLang: `${PLAYGROUND_SUBTITLE}#setSelLang`,
    setPrompt: `${PLAYGROUND_SUBTITLE}#setPrompt`,
    setMode: `${PLAYGROUND_SUBTITLE}#setMode`,
    run: `${PLAYGROUND_SUBTITLE}#run`,
    reset: `${PLAYGROUND_SUBTITLE}#reset`,
    download: `${PLAYGROUND_SUBTITLE}#download`,
} as const

export const PLAYGROUND_SUBTITLE_LLM_PROMPT = "Transcribe and create a caption and timestamp of it, according to the user's audio or video input. inside a markdown code block. (prefix ```webvtt / postfix ```)\n\nFormat\n```\n[TIME] CONTENT\n```\n\nExample\n```\n[00:00] Hildy!\n[00:01] How are you?\n[00:03] Tell me, is the lord of the universe in?\n[00:07] Somebody must've stolen the crown jewels\n```\n\nStep 2. Generate another subtitle, this time, as a translation to {{slot}}, with same format with Step 1., using step 1 as ref.\n\n The translation must be in natural {{slot}}.\n\n Now, start (Hint: media length is {{slot::time}})"
export const PLAYGROUND_SUBTITLE_WHISPER_PROMPT = '```\n{{slot::data}}\n``` Translate the following WEBVTT to natural {{slot}}, with keeping the timestamp and header, inside a markdown code block. (prefix ``` / postfix ```)'

const MEDIA_EXTENSIONS = ['mp3', 'ogg', 'wav', 'flac', 'mp4', 'webm', 'mkv', 'avi', 'mov']
const VIDEO_EXTENSIONS = ['mp4', 'webm', 'mkv', 'avi', 'mov']

export interface TranscribeObj {
    start: string
    end: string
    text: string
}

export function playgroundSubtitleLocalState(local: LocalStateAccess, dbLanguage = 'en') {
    return {
        selLang: local.store(PLAYGROUND_SUBTITLE, 'selLang', () => dbLanguage),
        prompt: local.store(PLAYGROUND_SUBTITLE, 'prompt', () => PLAYGROUND_SUBTITLE_LLM_PROMPT),
        outputText: local.store(PLAYGROUND_SUBTITLE, 'outputText', () => ''),
        fileB64: local.store(PLAYGROUND_SUBTITLE, 'fileB64', () => ''),
        vttB64: local.store(PLAYGROUND_SUBTITLE, 'vttB64', () => ''),
        vobj: local.store<TranscribeObj[]>(PLAYGROUND_SUBTITLE, 'vobj', () => []),
        mode: local.store<'llm' | 'whisper'>(PLAYGROUND_SUBTITLE, 'mode', () => 'llm'),
    }
}

type SubtitleState = ReturnType<typeof playgroundSubtitleLocalState>

export interface PlaygroundSubtitleActionDeps {
    getDatabase(): Database
    ids: IdGenerator
    pickFiles(session: Session, accept: string[]): Promise<PickedFile[]>
    requestChatData: RequestChatData
    risuChatParser: RisuChatParser
    getHttp(session: Session): Pick<HttpClient, 'fetchNative'>
    download(session: Session, file: DownloadFile): void
    playSendSound(): Promise<void>
}

function parseMode(raw: unknown): 'llm' | 'whisper' {
    if (raw !== 'llm' && raw !== 'whisper') {
        throw new ActionInputError('자막 모드가 틀렸다')
    }
    return raw
}

function base64(data: Uint8Array): string {
    return BrowserBuffer.from(data).toString('base64')
}

function convertTransToObj(r: string): TranscribeObj[] {
    const lines = r.split('\n').map((v) => v.trim()).filter((v) => v)
    const obj: TranscribeObj[] = []
    for (const line of lines) {
        if (line.startsWith('[')) {
            let [time, ...text] = line.split(']')
            time = time.slice(1)
            if (obj.length > 0) {
                obj[obj.length - 1].end = time + '.000'
            }
            obj.push({ start: time + '.000', end: '', text: text.join(' ') })
        }
    }
    // 원본도 자막이 하나도 없으면 여기서 예외가 난다.
    obj[obj.length - 1].end = '99:99.000'
    return obj
}

function convertWebVTTtoObj(r: string): TranscribeObj[] {
    const chunks = r.split('\n\n').map((v) => v.trim()).filter((v) => v)
    const obj: TranscribeObj[] = []
    for (const chunk of chunks) {
        if (chunk.startsWith('WEBVTT')) {
            continue
        }
        const [time, ...text] = chunk.split('\n')
        const [start, end] = time.split(' --> ')
        obj.push({ start, end, text: text.join('\n') })
    }
    return obj
}

function makeWebVtt(obj: TranscribeObj[]): string {
    let vtt = 'WEBVTT\n\n'
    for (const line of obj) {
        vtt += `${line.start} --> ${line.end}\n${line.text}\n\n`
    }
    return vtt
}

function webVttToSrt(outputText: string): string[] {
    return outputText.replace('WEBVTT', '').trim().split('\n\n').map((v, i) => {
        const [time, ...text] = v.split('\n')
        const [start, end] = time.split(' --> ')
        return `${i + 1}\n${start.replace('.', ',')} --> ${end.replace('.', ',')}\n${text.join('\n')}`
    })
}

function latestCodeBlock(outputText: string): string {
    const extracted = outputText.matchAll(/```(web)?(vtt)?\n(.*?)\n```/gs)
    let latest = ''
    for (const match of extracted) {
        latest = match[3].trim()
    }
    return latest
}

async function readStreamingResult(v: requestDataResponse, state: SubtitleState, session: Session): Promise<boolean> {
    if (v.type === 'multiline') {
        session.dialog.alertError(v.result[0][1])
        return false
    }
    if (v.type !== 'streaming') {
        session.dialog.alertError(v.result)
        return false
    }
    const reader = v.result.getReader()
    while (true) {
        const { done, value } = await reader.read()
        if (done) {
            break
        }
        const firstKey = Object.keys(value)[0]
        state.outputText.set(value[firstKey])
    }
    return true
}

async function playEndSound(deps: PlaygroundSubtitleActionDeps): Promise<void> {
    try {
        await deps.playSendSound()
    } catch {
        // 원본의 audio.play().catch(() => {})
    }
}

function multipartWhisperBody(boundary: string, file: PickedFile): Uint8Array {
    // 원본 formData.append('file', File) 은 File.type 을 Content-Type 머리글로 쓴다. 종류가 비었으면 브라우저처럼 application/octet-stream 을 쓴다.
    // 종류는 브라우저가 알려 준 값을 그대로 쓰되, 머리글을 깨는 줄바꿈과 따옴표는 걸러 낸다(파일 이름의 safeName 과 같은 글자 목록).
    const mime = (file.type ?? '').replace(/["\r\n]/g, '') || 'application/octet-stream'
    const safeName = file.name.replace(/["\r\n]/g, '_')
    const encoder = new TextEncoder()
    const chunks: Uint8Array[] = []
    const text = (value: string) => chunks.push(encoder.encode(value))
    text(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${safeName}"\r\nContent-Type: ${mime}\r\n\r\n`)
    chunks.push(file.data)
    text(`\r\n--${boundary}\r\nContent-Disposition: form-data; name="model"\r\n\r\nwhisper-1`)
    text(`\r\n--${boundary}\r\nContent-Disposition: form-data; name="response_format"\r\n\r\nvtt`)
    text(`\r\n--${boundary}--\r\n`)
    const result = new Uint8Array(chunks.reduce((sum, chunk) => sum + chunk.length, 0))
    let offset = 0
    for (const chunk of chunks) {
        result.set(chunk, offset)
        offset += chunk.length
    }
    return result
}

async function runLLMMode(session: Session, state: SubtitleState, deps: PlaygroundSubtitleActionDeps): Promise<void> {
    state.outputText.set('Loading...\n\n')
    const file = (await deps.pickFiles(session, MEDIA_EXTENSIONS))[0]
    if (!file) {
        state.outputText.set('')
        return
    }
    const ext = file.name.split('.').pop()
    const kind = VIDEO_EXTENSIONS.includes(ext ?? '') ? 'video' : 'audio'
    state.fileB64.set(`data:${kind}/${ext};base64,${base64(file.data)}`)
    if (state.prompt.get().includes('{{slot::time}}')) {
        state.outputText.set('')
        session.dialog.alertError('아직 연결되지 않음: PlaygroundSubtitle.svelte media duration')
        return
    }
    const request: requestDataArgument = {
        formated: [{
            role: 'user',
            content: deps.risuChatParser(state.prompt.get()).replace(/{{slot}}/g, state.selLang.get()).replace(/{{slot::time}}/g, ''),
            multimodals: [{ type: kind, base64: state.fileB64.get() }],
        }],
        bias: {},
        useStreaming: true,
    }
    const v = await deps.requestChatData(request, 'model')
    if (!(await readStreamingResult(v, state, session))) {
        return
    }
    const latest = latestCodeBlock(state.outputText.get())
    state.vobj.set(convertTransToObj(latest))
    state.outputText.set(makeWebVtt(state.vobj.get()))
    state.vttB64.set(`data:text/vtt;base64,${base64(new TextEncoder().encode(state.outputText.get()))}`)
    await playEndSound(deps)
}

async function runWhisperMode(session: Session, state: SubtitleState, deps: PlaygroundSubtitleActionDeps): Promise<void> {
    state.outputText.set('Loading...\n\n')
    const file = (await deps.pickFiles(session, MEDIA_EXTENSIONS))[0]
    if (!file) {
        state.outputText.set('')
        return
    }
    const ext = file.name.split('.').pop() ?? ''
    if (VIDEO_EXTENSIONS.includes(ext)) {
        state.outputText.set('')
        session.dialog.alertError('아직 연결되지 않음: PlaygroundSubtitle.svelte video to mp3 conversion')
        return
    }
    const boundary = `----RisuFormBoundary${deps.ids.uuid()}`
    const response = await deps.getHttp(session).fetchNative('https://api.openai.com/v1/audio/transcriptions', {
        method: 'POST',
        headers: {
            'Authorization': `Bearer ${deps.getDatabase().openAIKey}`,
            'Content-Type': `multipart/form-data; boundary=${boundary}`,
        },
        body: multipartWhisperBody(boundary, file),
    })
    state.outputText.set(await response.text())
    const v = await deps.requestChatData({
        formated: [{
            role: 'user',
            content: deps.risuChatParser(state.prompt.get()).replace(/{{slot}}/g, state.selLang.get()).replace(/{{slot::data}}/g, state.outputText.get()),
        }],
        bias: {},
        useStreaming: true,
    }, 'model')
    if (!(await readStreamingResult(v, state, session))) {
        return
    }
    if (!state.outputText.get().trim().endsWith('```')) {
        state.outputText.set(state.outputText.get().trim() + '\n```')
    }
    const latest = latestCodeBlock(state.outputText.get())
    state.outputText.set(latest)
    state.vttB64.set(`data:text/vtt;base64,${base64(new TextEncoder().encode(latest))}`)
    state.fileB64.set(`data:audio/wav;base64,${base64(file.data)}`)
    state.vobj.set(convertWebVTTtoObj(latest))
    await playEndSound(deps)
}

export function registerPlaygroundSubtitleActions(registry: ActionRegistry, deps: PlaygroundSubtitleActionDeps): void {
    registry.register<null, string>({
        name: PLAYGROUND_SUBTITLE_ACTION.setSelLang,
        touchesDatabase: false,
        parseArgs: parseNone,
        parseInput: parseText,
        run({ session, input }) {
            playgroundSubtitleLocalState(session.local, deps.getDatabase().language).selLang.set(input)
        },
    })

    registry.register<null, string>({
        name: PLAYGROUND_SUBTITLE_ACTION.setPrompt,
        touchesDatabase: false,
        parseArgs: parseNone,
        parseInput: parseText,
        run({ session, input }) {
            playgroundSubtitleLocalState(session.local, deps.getDatabase().language).prompt.set(input)
        },
    })

    registry.register<null, 'llm' | 'whisper'>({
        name: PLAYGROUND_SUBTITLE_ACTION.setMode,
        touchesDatabase: false,
        parseArgs: parseNone,
        parseInput: parseMode,
        run({ session, input }) {
            const state = playgroundSubtitleLocalState(session.local, deps.getDatabase().language)
            state.mode.set(input)
            state.prompt.set(input === 'llm' ? PLAYGROUND_SUBTITLE_LLM_PROMPT : PLAYGROUND_SUBTITLE_WHISPER_PROMPT)
        },
    })

    registry.register<null, null>({
        name: PLAYGROUND_SUBTITLE_ACTION.run,
        touchesDatabase: false,
        parseArgs: parseNone,
        parseInput: parseNone,
        async run({ session }) {
            const state = playgroundSubtitleLocalState(session.local, deps.getDatabase().language)
            if (state.mode.get() === 'llm') {
                await runLLMMode(session, state, deps)
            } else {
                await runWhisperMode(session, state, deps)
            }
        },
    })

    registry.register<null, null>({
        name: PLAYGROUND_SUBTITLE_ACTION.reset,
        touchesDatabase: false,
        parseArgs: parseNone,
        parseInput: parseNone,
        run({ session }) {
            const state = playgroundSubtitleLocalState(session.local, deps.getDatabase().language)
            state.outputText.set('')
            state.fileB64.set('')
            state.vttB64.set('')
        },
    })

    registry.register<null, null>({
        name: PLAYGROUND_SUBTITLE_ACTION.download,
        touchesDatabase: false,
        parseArgs: parseNone,
        parseInput: parseNone,
        async run({ session }) {
            const state = playgroundSubtitleLocalState(session.local, deps.getDatabase().language)
            const selected = parseInt(await session.dialog.alertSelect(['WebVTT', 'SRT']))
            if (selected === 0) {
                deps.download(session, { name: 'subtitle.vtt', data: new TextEncoder().encode(state.outputText.get()) })
                return
            }
            if (selected === 1) {
                deps.download(session, { name: 'subtitle.srt', data: new TextEncoder().encode(webVttToSrt(state.outputText.get()).join('\n\n')) })
            }
        },
    })
}
