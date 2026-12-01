import { describe, expect, it } from 'vitest'
import type { OpenAIChat } from '../../../domain/chat'
import type { SerializableHypaV3Data } from '../../../domain/memory'
import { hypaMemoryV3 } from './hypaMemoryV3'
import { DEFAULT_PROMPT, EMPTY_MEMORY_TOKENS, lengthTokenizer, makeChats, room, setup } from './hypav3.testkit'

// 기대값은 원본 reference/src/ts/process/memory/hypav3.ts 의 식을 따라 손으로 계산했다. 토큰 수는 글자 수다.
// 기본 구현(Main)과 실험 구현(Exp)을 같은 장면으로 돌려 본다.
const impls = [
    { name: '기본 구현', exp: false },
    { name: '실험 구현', exp: true },
]

const EMPTY_MEMORY = '<Past Events Summary>\n\n</Past Events Summary>'
const memoryOf = (body: string) => `<Past Events Summary>\n${body}\n</Past Events Summary>`

// 100 글자짜리 채팅 n 개(글자가 서로 다르다). memo 는 c0, c1, ...
const hundredChats = (n: number) => makeChats(Array.from({ length: n }, (_, i) => String.fromCharCode(97 + i).repeat(100)), 'c')
const memos = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => `c${from + i}`)

describe('hypaMemoryV3: 설정과 오류', () => {
    it('최근 비율과 비슷한 비율의 합이 1 을 넘으면 오류 결과를 돌려준다', async () => {
        for (const { exp } of impls) {
            const { env } = setup({ settings: { useExperimentalImpl: exp, recentMemoryRatio: 0.6, similarMemoryRatio: 0.6 } })
            const chats = hundredChats(4)
            const r = await hypaMemoryV3(env, chats, 1000, 900, room(), lengthTokenizer)
            expect(r).toEqual({
                currentTokens: 1000,
                chats,
                error: '[HypaV3] The sum of Recent Memory Ratio and Similar Memory Ratio is greater than 1.',
            })
        }
    })

    it('프리셋이 없으면 접두어 없이 오류를 던진다', async () => {
        const { env, db } = setup()
        db.hypaV3Presets = []
        await expect(hypaMemoryV3(env, [], 0, 100, room(), lengthTokenizer)).rejects.toThrow(/^Preset not found\. Please select a valid preset\.$/)
    })

    it('처리 중 던진 Error 는 메시지 앞에 [HypaV3] 를 붙여 같은 오류를 다시 던진다', async () => {
        for (const { exp } of impls) {
            const { env } = setup({ settings: { useExperimentalImpl: exp } })
            const err = new Error('tok')
            const tokenizer = { ...lengthTokenizer, tokenizeChat: async () => { throw err } }
            await expect(hypaMemoryV3(env, hundredChats(2), 10, 100, room(), tokenizer)).rejects.toBe(err)
            expect(err.message).toBe('[HypaV3] tok')
        }
    })

    it('Error 가 아닌 것을 던지면 JSON 으로 적고, 적을 수 없으면 문자열로 적는다', async () => {
        const { env } = setup()
        const t1 = { ...lengthTokenizer, tokenizeChat: async () => { throw { a: 1 } } }
        await expect(hypaMemoryV3(env, hundredChats(2), 10, 100, room(), t1)).rejects.toThrow('[HypaV3] {"a":1}')
        const t2 = { ...lengthTokenizer, tokenizeChat: async () => { throw 'plain' } }
        await expect(hypaMemoryV3(env, hundredChats(2), 10, 100, room(), t2)).rejects.toThrow('[HypaV3] "plain"')
        const circular: any = {}
        circular.self = circular
        circular.toString = () => 'circ'
        const t3 = { ...lengthTokenizer, tokenizeChat: async () => { throw circular } }
        await expect(hypaMemoryV3(env, hundredChats(2), 10, 100, room(), t3)).rejects.toThrow('[HypaV3] circ')
    })
})

describe('hypaMemoryV3: 요약이 필요 없을 때', () => {
    it('기본 구현은 비어 있는 기억 프롬프트를 맨 앞에 붙이고 그만큼 토큰을 더한다', async () => {
        const { env, req } = setup({ db: { maxResponse: 10 } })
        const chats = makeChats(['aaaaa', 'bbbbb', 'ccccc', 'ddddd'], 'c')
        const r = await hypaMemoryV3(env, chats, 20, 1000, room(), lengthTokenizer)
        expect(req.calls.length).toBe(0)
        expect(r.error).toBeUndefined()
        // 20 - maxResponse(10) + 빈 기억(45)
        expect(r.currentTokens).toBe(10 + EMPTY_MEMORY_TOKENS)
        expect(r.chats).toEqual([{ role: 'system', content: EMPTY_MEMORY, memo: 'supaMemory' }, ...chats])
        expect(r.memory).toEqual({ summaries: [] })
    })

    it('실험 구현은 기억 프롬프트를 붙이지 않는다', async () => {
        const { env } = setup({ settings: { useExperimentalImpl: true }, db: { maxResponse: 10 } })
        const chats = makeChats(['aaaaa', 'bbbbb', 'ccccc', 'ddddd'], 'c')
        const r = await hypaMemoryV3(env, chats, 20, 1000, room(), lengthTokenizer)
        expect(r.currentTokens).toBe(10)
        expect(r.chats).toEqual(chats)
        expect(r.memory).toEqual({ summaries: [] })
    })
})

describe('hypaMemoryV3: 요약하기', () => {
    // 100 글자 채팅 10 개 = 1000 토큰, 최대 900, 기억 비율 0.1(=90 토큰), 최근 0.5, 비슷한 0, 무작위 0.5
    const base = { memoryTokensRatio: 0.1, recentMemoryRatio: 0.5, similarMemoryRatio: 0 }

    for (const { name, exp } of impls) {
        it(`${name}: 문맥을 넘으면 앞의 maxChatsPerSummary(6)개를 요약하고 그 뒤 채팅만 남긴다`, async () => {
            const { env, req } = setup({ settings: { ...base, useExperimentalImpl: exp }, answers: ['S1'] })
            const chats = hundredChats(10)
            const r = await hypaMemoryV3(env, chats, 1000, 900, room(), lengthTokenizer)

            expect(r.error).toBeUndefined()
            expect(req.calls.length).toBe(1)
            expect(req.calls[0].model).toBe('memory')
            expect(req.calls[0].arg).toEqual({
                formated: [
                    {
                        role: 'user',
                        content: chats.slice(0, 6).map(c => `${c.role}: ${c.content}`).join('\n'),
                    },
                    { role: 'system', content: DEFAULT_PROMPT },
                ],
                bias: {},
                useStreaming: false,
                noMultiGen: true,
            })

            const expectedMemory: SerializableHypaV3Data = {
                summaries: [{ text: 'S1', chatMemos: memos(0, 6), isImportant: false, tags: [] }],
                metrics: {
                    lastImportantSummaries: [],
                    lastRecentSummaries: [0],
                    lastSimilarSummaries: [],
                    lastRandomSummaries: [],
                },
            }
            expect(r.memory).toEqual(expectedMemory)
            expect(r.chats[0]).toEqual({ role: 'system', content: memoryOf('S1'), memo: 'supaMemory' })
            expect(r.chats.slice(1)).toEqual(chats.slice(6))
            // 1000 + 90(기억 예약) - 600(요약한 채팅) = 490, 예약을 풀고 진짜 기억 토큰을 더한다
            expect(r.currentTokens).toBe(490 - 90 + memoryOf('S1').length)
        })
    }

    it('실험 구현: 채팅이 많으면 묶음을 여러 개 모아 순서대로 요약한다', async () => {
        const { env, req, progress } = setup({ settings: { ...base, useExperimentalImpl: true }, answers: ['S1', 'S2'] })
        const chats = hundredChats(20)
        const r = await hypaMemoryV3(env, chats, 2000, 900, room(), lengthTokenizer)

        expect(r.error).toBeUndefined()
        expect(req.calls.length).toBe(2)
        expect(req.calls[1].arg.formated[0].content).toBe(chats.slice(6, 12).map(c => `${c.role}: ${c.content}`).join('\n'))
        expect(r.memory!.summaries).toEqual([
            { text: 'S1', chatMemos: memos(0, 6), isImportant: false, tags: [] },
            { text: 'S2', chatMemos: memos(6, 12), isImportant: false, tags: [] },
        ])
        // 최근 순서(S2, S1)로 고르고 저장은 시간 순서
        expect(r.memory!.metrics!.lastRecentSummaries).toEqual([1, 0])
        expect(r.chats[0].content).toBe(memoryOf('S1\n\nS2'))
        expect(r.chats.slice(1)).toEqual(chats.slice(12))
        // 2000 + 90 - 1200 = 890, 그 뒤 -90 + 기억 토큰
        expect(r.currentTokens).toBe(890 - 90 + memoryOf('S1\n\nS2').length)
        // 요약 대기열이 진행 표시로 나가고 마지막에 닫힌다
        expect(progress.some(p => p.open && p.msg === '[HypaV3] Summarizing...')).toBe(true)
        expect(progress.at(-1)).toEqual({ open: false, miniMsg: '', msg: '', subMsg: '' })
    })

    it('기본 구현: 기억이 이미 있으면 그 뒤부터 이어서 요약한다', async () => {
        const { env, req } = setup({ settings: { ...base, memoryTokensRatio: 0.2 }, answers: ['S2'] })
        const chats = hundredChats(12)
        const data: SerializableHypaV3Data = {
            summaries: [{ text: 'S1', chatMemos: memos(0, 4), isImportant: false, tags: [] }],
        }
        // 1200 - 400(요약된 4개) = 800, 기억 예약 +180 = 980 > 900. 목표 900 이하가 될 때까지
        const r = await hypaMemoryV3(env, chats, 1200, 900, room(data), lengthTokenizer)
        expect(r.error).toBeUndefined()
        expect(req.calls.length).toBe(1)
        expect(req.calls[0].arg.formated[0].content).toBe(chats.slice(4, 9).map(c => `${c.role}: ${c.content}`).join('\n'))
        expect(r.memory!.summaries.map(s => [s.text, s.chatMemos])).toEqual([
            ['S1', memos(0, 4)],
            ['S2', memos(4, 9)],
        ])
    })

    for (const { name, exp } of impls) {
        it(`${name}: 요약 요청이 실패하면 오류 결과를 돌려준다`, async () => {
            const { env, progress } = setup({ settings: { ...base, useExperimentalImpl: exp }, answers: [{ fail: 'boom' }] })
            const chats = hundredChats(10)
            const r = await hypaMemoryV3(env, chats, 1000, 900, room(), lengthTokenizer)
            expect(r.error).toBe('[HypaV3] Summarization failed: Error: boom')
            expect(r.chats).toBe(chats)
            expect(r.memory).toEqual({ summaries: [] })
            // 기본 구현은 요약한 채팅 토큰을 빼기 전, 실험 구현은 묶음을 모은 뒤라 뺀 값이다
            expect(r.currentTokens).toBe(exp ? 490 : 1090)
            if (exp) {
                expect(progress.at(-1)!.open).toBe(false)
            }
        })

        it(`${name}: 브라우저 안 요약 모델이면 지원하지 않는 기능 오류 결과`, async () => {
            const { env, req } = setup({ settings: { ...base, useExperimentalImpl: exp, summarizationModel: 'local-model' } })
            const r = await hypaMemoryV3(env, hundredChats(10), 1000, 900, room(), lengthTokenizer)
            expect(r.error).toContain('[HypaV3] Summarization failed: UnsupportedFeatureError: 지원하지 않는 기능')
            expect(req.calls.length).toBe(0)
        })

        it(`${name}: 더 요약할 수 없으면(질문용 채팅 수 이하) 오류 결과`, async () => {
            const { env, req } = setup({ settings: { memoryTokensRatio: 0.1, recentMemoryRatio: 0.5, similarMemoryRatio: 0, useExperimentalImpl: exp } })
            const chats = hundredChats(3)
            const r = await hypaMemoryV3(env, chats, 300, 100, room(), lengthTokenizer)
            expect(r.error).toBe('[HypaV3] Cannot summarize further: input token count (310) exceeds max context size (100), but minimum 3 messages required.')
            expect(r.currentTokens).toBe(310)
            expect(r.memory).toEqual({ summaries: [] })
            expect(req.calls.length).toBe(0)
        })
    }

    it('예시·새 채팅·빈 채팅·(설정 시) 사용자 채팅은 요약 글에서 빼지만 토큰은 센다', async () => {
        for (const { exp } of impls) {
            const { env, req } = setup({
                settings: { ...base, useExperimentalImpl: exp, doNotSummarizeUserMessage: true },
                answers: ['S1'],
            })
            const chats = hundredChats(10)
            chats[1].name = 'example_user'
            chats[2].memo = 'NewChatExample'
            chats[3].memo = 'NewChat'
            chats[4].content = '   '
            // c0 user(뺌), c1 예시, c2 예시, c3 새 채팅, c4 빈 채팅, c5 assistant → c5 만 남는다
            await hypaMemoryV3(env, chats, 1000, 900, room(), lengthTokenizer)
            expect(req.calls[0].arg.formated[0].content).toBe(`assistant: ${chats[5].content}`)
        }
    })
})

describe('hypaMemoryV3: 요약 고르기', () => {
    const summaries = (...items: [string, string, boolean?][]) => items.map(([text, memo, isImportant]) => ({
        text, chatMemos: [memo], isImportant: !!isImportant, tags: [] as string[],
    }))

    for (const { name, exp } of impls) {
        it(`${name}: 중요한 요약을 먼저, 남은 토큰의 비율만큼 최근 요약을 끝에서부터 고르고 시간 순서로 붙인다`, async () => {
            const { env, req } = setup({ settings: { useExperimentalImpl: exp, memoryTokensRatio: 0.2, recentMemoryRatio: 0.5, similarMemoryRatio: 0 } })
            // 요약 5개(각 4 글자 + 구분 2 = 6 토큰). A 는 중요. 메모 m0~m4 까지 요약돼 있다.
            const data: SerializableHypaV3Data = {
                summaries: summaries(['AAAA', 'm0', true], ['BBBB', 'm1'], ['CCCC', 'm2'], ['DDDD', 'm3'], ['EEEE', 'm4']),
            }
            const chats = makeChats(Array.from({ length: 10 }, () => 'x'.repeat(10)), 'm')
            const r = await hypaMemoryV3(env, chats, 100, 1000, room(data), lengthTokenizer)

            expect(r.error).toBeUndefined()
            expect(req.calls.length).toBe(0)
            const memory = memoryOf('AAAA\n\nBBBB\n\nCCCC\n\nDDDD\n\nEEEE')
            expect(r.chats).toEqual([{ role: 'system', content: memory, memo: 'supaMemory' }, ...chats.slice(5)])
            expect(r.memory!.metrics).toEqual({
                lastImportantSummaries: [0],
                lastRecentSummaries: [4, 3, 2, 1],
                lastSimilarSummaries: [],
                lastRandomSummaries: [],
            })
            // 100 - 50(요약된 m0~m4) + 200(예약) - 200 + 기억 토큰
            expect(r.currentTokens).toBe(50 + memory.length)
        })

        it(`${name}: 최근 몫이 모자라면 거기서 멈춘다`, async () => {
            const { env } = setup({ settings: { useExperimentalImpl: exp, memoryTokensRatio: 0.2, recentMemoryRatio: 0.1, similarMemoryRatio: 0 }, random: 0.99 })
            const data: SerializableHypaV3Data = {
                summaries: summaries(['AAAA', 'm0', true], ['BBBB', 'm1'], ['CCCC', 'm2'], ['DDDD', 'm3'], ['EEEE', 'm4']),
            }
            const chats = makeChats(Array.from({ length: 10 }, () => 'x'.repeat(10)), 'm')
            const r = await hypaMemoryV3(env, chats, 100, 1000, room(data), lengthTokenizer)
            // 남은 149 의 0.1 = 14 토큰: E, D 두 개(12)만. 무작위 몫(0.9)은 134 + 남은 2 = 136 이라 B, C 도 들어간다.
            expect(r.memory!.metrics!.lastRecentSummaries).toEqual([4, 3])
            expect(r.memory!.metrics!.lastRandomSummaries.slice().sort()).toEqual([1, 2])
        })

        it(`${name}: 무작위 고르기는 섞은 순서대로 넣고, 안 들어가면 건너뛰어 다음 것을 본다`, async () => {
            // 기억 토큰 66, 중요 A(6) 뒤 남은 15 가 전부 무작위 몫. B, C 는 12 토큰이라 하나만 들어간다.
            const data: SerializableHypaV3Data = {
                summaries: summaries(['AAAA', 'm0', true], ['B'.repeat(10), 'm1'], ['C'.repeat(10), 'm2']),
            }
            const chats = makeChats(Array.from({ length: 10 }, () => 'x'.repeat(5)), 'm')
            const settings = { useExperimentalImpl: exp, memoryTokensRatio: 0.5, recentMemoryRatio: 0, similarMemoryRatio: 0 }

            // 원본의 `.sort(() => Math.random() - 0.5)` 를 node 에서 [B, C] 에 돌린 결과: 난수 0 이면 [C, B], 0.99 이면 [B, C]
            const low = setup({ settings, random: 0 })
            const r1 = await hypaMemoryV3(low.env, chats, 50, 132, room(data), lengthTokenizer)
            expect(low.randomCalls.count).toBe(1)
            expect(r1.memory!.metrics!.lastRandomSummaries).toEqual([2])
            expect(r1.chats[0].content).toBe(memoryOf('AAAA\n\n' + 'C'.repeat(10)))
            expect(r1.currentTokens).toBe(101 - 66 + r1.chats[0].content.length)

            const high = setup({ settings, random: 0.99 })
            const r2 = await hypaMemoryV3(high.env, chats, 50, 132, room(data), lengthTokenizer)
            expect(r2.memory!.metrics!.lastRandomSummaries).toEqual([1])
            expect(r2.chats[0].content).toBe(memoryOf('AAAA\n\n' + 'B'.repeat(10)))
        })

        it(`${name}: 채팅에 없는 메모를 가진 요약은 지우고, preserveOrphanedMemory 이면 남긴다`, async () => {
            const chats = makeChats(['ab', 'ab', 'ab'], 'c')
            const data: SerializableHypaV3Data = {
                summaries: summaries(['XX', 'c0'], ['YY', 'gone']),
            }
            const a = setup({ settings: { useExperimentalImpl: exp, recentMemoryRatio: 0.5, similarMemoryRatio: 0 } })
            const r1 = await hypaMemoryV3(a.env, chats, 6, 1000, room(data), lengthTokenizer)
            expect(r1.memory!.summaries.map(s => s.text)).toEqual(['XX'])

            const b = setup({ settings: { useExperimentalImpl: exp, preserveOrphanedMemory: true, recentMemoryRatio: 0.5, similarMemoryRatio: 0 } })
            const r2 = await hypaMemoryV3(b.env, chats, 6, 1000, room(data), lengthTokenizer)
            expect(r2.memory!.summaries.map(s => s.text)).toEqual(['XX', 'YY'])
        })
    }
})

describe('hypaMemoryV3: 비슷한 요약 고르기', () => {
    // 요약 3개(9, 7, 8 글자)와 마지막 채팅이 같은 글(zzzzqqq). 비슷한 몫은 12 토큰이라 하나만 들어간다.
    const texts = ['apple pie', 'zzzzqqq', 'mmmm kkk']
    const data = (): SerializableHypaV3Data => ({
        summaries: texts.map((text, i) => ({ text, chatMemos: [`c${i}`], isImportant: false, tags: [] })),
    })
    const chats = () => makeChats(['one', 'two', 'tri', 'abc', 'def', 'zzzzqqq'], 'c')
    // 114 * 0.5 = 57 토큰이 기억 몫. 빈 기억(45)을 빼면 12
    const settings = { memoryTokensRatio: 0.5, recentMemoryRatio: 0, similarMemoryRatio: 1, queryChatCount: 1 }

    for (const { name, exp } of impls) {
        it(`${name}: 마지막 채팅과 같은 글의 요약을 고른다`, async () => {
            const { env, emb } = setup({ settings: { ...settings, useExperimentalImpl: exp } })
            const cs = chats()
            const r = await hypaMemoryV3(env, cs, 22, 114, room(data()), lengthTokenizer)

            expect(r.error).toBeUndefined()
            expect(emb.server.requests[0].body.input).toEqual(texts)
            expect(r.memory!.metrics!.lastSimilarSummaries).toEqual([1])
            expect(r.chats[0].content).toBe(memoryOf('zzzzqqq'))
            expect(r.chats.slice(1)).toEqual(cs.slice(3))
            // 22 - 9(요약된 c0~c2) + 57 - 57 + 기억 토큰
            expect(r.currentTokens).toBe(13 + memoryOf('zzzzqqq').length)
        })

        it(`${name}: 임베딩 요청이 실패하면 오류 결과를 돌려준다`, async () => {
            const { env, emb, progress } = setup({ settings: { ...settings, useExperimentalImpl: exp } })
            emb.server.control.fail = { status: 500, data: 'down' }
            const r = await hypaMemoryV3(env, chats(), 22, 114, room(data()), lengthTokenizer)
            expect(r.error).toMatch(/^\[HypaV3\] Similarity search failed: /)
            expect(r.memory!.summaries.length).toBe(3)
            if (exp) {
                expect(progress.at(-1)).toEqual({ open: false, miniMsg: '', msg: '', subMsg: '' })
            }
        })
    }

    it('기본 구현: enableSimilarityCorrection 이면 최근 채팅 요약도 질문에 더한다', async () => {
        const { env, req } = setup({
            settings: { ...settings, queryChatCount: 2, enableSimilarityCorrection: true },
            answers: ['zzzzqqq'],
        })
        const cs = chats()
        const r = await hypaMemoryV3(env, cs, 22, 114, room(data()), lengthTokenizer)
        expect(req.calls.length).toBe(1)
        expect(req.calls[0].arg.formated[0].content).toBe('user: def\nassistant: zzzzqqq')
        expect(r.memory!.metrics!.lastSimilarSummaries).toEqual([1])
    })

    it('기본 구현: 질문 요약이 실패하면 오류 결과', async () => {
        const { env } = setup({
            settings: { ...settings, queryChatCount: 2, enableSimilarityCorrection: true },
            answers: [{ fail: 'nope' }],
        })
        const r = await hypaMemoryV3(env, chats(), 22, 114, room(data()), lengthTokenizer)
        expect(r.error).toBe('[HypaV3] Summarization failed: Error: nope')
        expect(r.memory!.summaries.length).toBe(3)
    })

    it('실험 구현: 임베딩 대기열이 진행 표시로 나가고 마지막에 닫힌다', async () => {
        const { env, progress } = setup({ settings: { ...settings, useExperimentalImpl: true } })
        await hypaMemoryV3(env, chats(), 22, 114, room(data()), lengthTokenizer)
        expect(progress.some(p => p.open && p.msg === '[HypaV3] Similarity searching...')).toBe(true)
        expect(progress.at(-1)).toEqual({ open: false, miniMsg: '', msg: '', subMsg: '' })
    })

    it('실험 구현: 질문 채팅은 빈 줄로 나눠 가중치를 줘 검색한다', async () => {
        const { env } = setup({ settings: { ...settings, useExperimentalImpl: true } })
        const cs: OpenAIChat[] = chats()
        cs[5].content = 'zzzzqqq\n\nzzzzqqq'
        const r = await hypaMemoryV3(env, cs, 22, 114, room(data()), lengthTokenizer)
        // 같은 질문이 둘이어도 요약은 한 번만 고른다
        expect(r.memory!.metrics!.lastSimilarSummaries).toEqual([1])
    })
})
