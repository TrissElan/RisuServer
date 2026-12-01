// hypaMemoryV3 시험용 도우미. 글자 수로 토큰을 세는 토크나이저, 설정 프리셋, 가짜 AI 요청, 가짜 임베딩 서버, 진행 표시 기록을 한데 묶는다.
import type { Chat, OpenAIChat } from '../../../domain/chat'
import { createHypaV3Preset, type HypaV3Settings, type SerializableHypaV3Data } from '../../../domain/memory'
import type { RequestChatData, requestDataArgument, requestDataResponse } from '../../contracts/llmRequest'
import type { ChatTokenizer } from '../../contracts/tokenizer'
import { makeEnv, steppingClock } from '../embedding/embedding.testkit'
import type { EmbeddingSettings } from '../embedding'
import type { HypaV3Database, HypaV3Environment, HypaV3Progress } from './types'

// 토큰 수 = 내용의 글자 수
export const lengthTokenizer: ChatTokenizer = {
    async tokenizeChat(data: OpenAIChat) { return data.content.length },
    async tokenizeChats(data: OpenAIChat[]) { return data.reduce((s, c) => s + c.content.length, 0) },
    tokenizeMultiModal() { return 0 },
}

// memo 가 m0, m1, ... 이고 역할이 번갈아 나오는 채팅. contents[i] 가 i 번째 내용이다.
export function makeChats(contents: string[], prefix = 'm'): OpenAIChat[] {
    return contents.map((content, i) => ({ role: i % 2 === 0 ? 'user' : 'assistant', content, memo: prefix + i }) as OpenAIChat)
}

// 요약 요청에 차례로 답하는 가짜 requestChatData. 답이 떨어지면 마지막 것을 되풀이한다.
export function fakeRequestChatData(answers: (string | { fail: string })[]) {
    const calls: { arg: requestDataArgument, model: string }[] = []
    const fn: RequestChatData = async (arg, model) => {
        calls.push({ arg: JSON.parse(JSON.stringify(arg)), model })
        const a = answers[Math.min(calls.length - 1, answers.length - 1)]
        const res: requestDataResponse = typeof a === 'string' ? { type: 'success', result: a } : { type: 'fail', result: a.fail }
        return res
    }
    return { fn, calls }
}

export function makeEmbeddingEnv(settings: Partial<EmbeddingSettings> = {}) {
    return makeEnv({ ...settings })
}

export const DEFAULT_PROMPT = "[Summarize the ongoing role story, It must also remove redundancy and unnecessary text and content from the output.]"

export interface SetupOptions {
    settings?: Partial<HypaV3Settings>
    db?: Partial<HypaV3Database>
    answers?: (string | { fail: string })[]
    // 난수. 숫자면 항상 그 값, 함수면 그 함수
    random?: number | (() => number)
    hypaModel?: HypaV3Database['hypaModel']
}

export function setup(options: SetupOptions = {}) {
    const emb = makeEmbeddingEnv(options.hypaModel ? { hypaModel: options.hypaModel } : {})
    const req = fakeRequestChatData(options.answers ?? ['S1', 'S2', 'S3', 'S4'])
    const progress: HypaV3Progress[] = []
    const randomCalls = { count: 0 }
    const rnd = options.random ?? 0.5
    const db: HypaV3Database = {
        maxResponse: 0,
        subModel: 'sub',
        hypaModel: options.hypaModel ?? 'custom',
        hypaV3Presets: [createHypaV3Preset('test', options.settings ?? {})],
        hypaV3PresetId: 0,
        ...options.db,
    }
    const env: HypaV3Environment = {
        getDb: () => db,
        embedding: emb.env,
        requestChatData: req.fn,
        parseChatML: () => null,
        random: { random: () => { randomCalls.count++; return typeof rnd === 'number' ? rnd : rnd() } },
        clock: steppingClock(),
        setProgress: (p) => { progress.push({ ...p }) },
    }
    return { env, db, req, emb, progress, randomCalls }
}

export const room = (hypaV3Data?: SerializableHypaV3Data) => ({ hypaV3Data } as Chat)

// 비어 있는 기억 프롬프트 한 줄의 길이(글자 수 토크나이저에서의 토큰 수)
export const EMPTY_MEMORY_TOKENS = "<Past Events Summary>\n\n</Past Events Summary>".length
