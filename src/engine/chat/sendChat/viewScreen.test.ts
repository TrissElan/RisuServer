// 응답이 알려 준 감정, 감정 고르기(submodel, embedding), 그림 만들기(원본 index.svelte.ts:1965-2191)를 sendChat 전체로 돌려 확인한다.
// 기대값은 원본 코드를 줄 단위로 읽어 손으로 구했다.
import { describe, expect, test } from 'vitest'
import type { requestDataResponse } from '../../contracts/llmRequest'
import { sendChat } from './sendChat'
import { setupSingleRoom as setup } from './sendChat.testkit'

const ok = (text: string): requestDataResponse => ({ type: 'success', result: text })
const images: [string, string][] = [['sad', 's.png'], ['happy', 'h.png']]
const emotionChar = { viewScreen: 'emotion' as const, emotionImages: images }
const now = 1000

describe('응답이 알려 준 감정 (special.emotion)', () => {
    test('캐릭터의 감정 그림에 있는 이름이면 기록에 더하고, 감정이 바뀌었으니 감정 고르기 요청은 하지 않는다', async () => {
        const s = setup({
            char: emotionChar,
            responses: [{ type: 'success', result: 'Hello.', special: { emotion: 'happy' } }],
        })
        expect(await sendChat(-1, {}, s.deps)).toBe(true)
        expect(s.stores.CharEmotion.get()).toEqual({ 'cha-alice': [['happy', 'h.png', now]] })
        expect(s.requests).toHaveLength(1)
    })

    test('감정 그림에 없는 이름이면 기록은 그대로이고 감정이 바뀌지 않아 감정 고르기 요청이 이어진다', async () => {
        const s = setup({
            char: emotionChar,
            responses: [{ type: 'success', result: 'Hello.', special: { emotion: 'angry' } }, ok('sad')],
        })
        await sendChat(-1, {}, s.deps)
        expect(s.requests).toHaveLength(2)
        expect(s.requests[1].model).toBe('emotion')
        expect(s.stores.CharEmotion.get()).toEqual({ 'cha-alice': [['sad', 's.png', now]] })
    })

    test('기록이 5개를 넘으면 가장 오래된 하나를 지운 뒤 더한다', async () => {
        const history: [string, string, number][] = [1, 2, 3, 4, 5].map((n) => ['sad', 's.png', n])
        const s = setup({
            char: emotionChar,
            responses: [{ type: 'success', result: 'Hello.', special: { emotion: 'happy' } }],
        })
        s.stores.CharEmotion.set({ 'cha-alice': history })
        await sendChat(-1, {}, s.deps)
        // 5개 -> 4개 -> 더해서 5개. 가장 오래된(시각 1) 것이 빠졌다
        expect(s.stores.CharEmotion.get()['cha-alice'].map((e) => e[2])).toEqual([2, 3, 4, 5, now])
    })
})

describe('감정 고르기: AI 요청 (emotionProcesser 가 embedding 이 아닐 때)', () => {
    test('요청 인자: 목록은 섞어서(난수 0 이면 마지막과 처음이 바뀐다) 프롬프트에 넣고 토큰 편향을 준다', async () => {
        const tokens: Record<string, number[]> = { sad: [1], happy: [2] }
        const s = setup({
            char: emotionChar,
            responses: [ok('Hello.'), ok(' Happy \n')],
            deps: { tokenizeNum: async (t) => tokens[t] ?? [] },
        })
        await sendChat(-1, {}, s.deps)
        const call = s.requests[1]
        expect(call.model).toBe('emotion')
        expect(call.arg.maxTokens).toBe(30)
        expect(call.arg.currentChar).toBe(s.char)
        expect(call.arg.bias).toEqual({ 1: 10, 2: 10 })
        expect(call.arg.formated).toEqual([
            {
                role: 'system',
                content: "From the list below, choose a word that best represents a character's outfit description, action, or emotion in their dialogue. Prioritize selecting words related to outfit first, then action, and lastly emotion. Print out the chosen word.\n\n list: happy, sad \noutput only one word.",
            },
            { role: 'user', content: `"Good morning, Master! Is there anything I can do for you today?"` },
            { role: 'assistant', content: 'happy' },
            { role: 'user', content: 'Hello.' },
        ])
        // 공백과 줄바꿈을 없애고 소문자로 바꾼 'happy' 가 골라진다
        expect(s.stores.CharEmotion.get()).toEqual({ 'cha-alice': [['happy', 'h.png', now]] })
    })

    test('설정의 emotionPrompt2 가 있으면 기본 안내 대신 쓴다', async () => {
        const s = setup({ char: emotionChar, db: { emotionPrompt2: 'PICK' }, responses: [ok('Hello.'), ok('happy')] })
        await sendChat(-1, {}, s.deps)
        expect(s.requests[1].arg.formated[0].content).toBe('PICK\n\n list: happy, sad \noutput only one word.')
    })

    test('최근 기록의 감정은 편향을 깎는다: 기록 하나(i=0, 길이 1)면 modifier = 20 - 0 = 20', async () => {
        const tokens: Record<string, number[]> = { sad: [1], happy: [2] }
        const s = setup({ char: emotionChar, responses: [ok('Hello.'), ok('happy')], deps: { tokenizeNum: async (t) => tokens[t] ?? [] } })
        s.stores.CharEmotion.set({ 'cha-alice': [['sad', 's.png', 1]] })
        await sendChat(-1, {}, s.deps)
        // sad 편향 10 - 20 = -10, happy 는 10
        expect(s.requests[1].arg.bias).toEqual({ 1: -10, 2: 10 })
    })

    test('기록이 5개를 넘으면 가장 오래된 하나를 지운 4개로 편향을 깎는다', async () => {
        const history: [string, string, number][] = [['sad', 's', 1], ['sad', 's', 2], ['sad', 's', 3], ['sad', 's', 4], ['sad', 's', 5]]
        const s = setup({ char: emotionChar, responses: [ok('Hello.'), ok('sad')], deps: { tokenizeNum: async (t) => t === 'sad' ? [1] : [2] } })
        s.stores.CharEmotion.set({ 'cha-alice': history })
        await sendChat(-1, {}, s.deps)
        // 길이 5 -> 4 로 줄어든 기록 4개: 깎는 값 20-3*5=5, 20-2*5=10, 20-5=15, 20 => 10-5-10-15-20 = -40
        expect(s.requests[1].arg.bias[1]).toBe(-40)
    })

    test('완전히 같은 이름이 없으면 응답이 감정 이름을 포함하는 것을 고른다', async () => {
        const s = setup({ char: emotionChar, responses: [ok('Hello.'), ok('I feel happy!')] })
        await sendChat(-1, {}, s.deps)
        expect(s.stores.CharEmotion.get()['cha-alice'][0].slice(0, 2)).toEqual(['happy', 'h.png'])
    })

    test('그것도 없고 neutral 이 있으면 neutral 을 고른다', async () => {
        const s = setup({
            char: { ...emotionChar, emotionImages: [['sad', 's.png'], ['neutral', 'n.png']] },
            responses: [ok('Hello.'), ok('zzz')],
        })
        await sendChat(-1, {}, s.deps)
        expect(s.stores.CharEmotion.get()['cha-alice'][0].slice(0, 2)).toEqual(['neutral', 'n.png'])
    })

    test('아무것도 못 고르면 기록은 그대로이고 true', async () => {
        const s = setup({ char: emotionChar, responses: [ok('Hello.'), ok('zzz')] })
        expect(await sendChat(-1, {}, s.deps)).toBe(true)
        expect(s.stores.CharEmotion.get()).toEqual({})
    })

    test('요청이 실패하면 오류를 알리고 true (원본 2110-2116)', async () => {
        const s = setup({ char: emotionChar, responses: [ok('Hello.'), { type: 'fail', result: 'emo failed' }] })
        expect(await sendChat(-1, {}, s.deps)).toBe(true)
        expect(s.calls.log.filter((l) => l[0] === 'alertError')).toEqual([['alertError', 'emo failed']])
    })

    test('요청이 실패했는데 이미 중단됐으면 오류를 알리지 않고 true', async () => {
        const controller = new AbortController()
        const s = setup({
            char: emotionChar,
            responses: [ok('Hello.'), () => { controller.abort(); return { type: 'fail', result: 'emo failed' } }],
        })
        expect(await sendChat(-1, { signal: controller.signal }, s.deps)).toBe(true)
        expect(s.calls.log.filter((l) => l[0] === 'alertError')).toEqual([])
    })

    test('응답이 스트리밍이나 multiline 이면 "Unexpected response type" 을 알리고 true', async () => {
        const s = setup({ char: emotionChar, responses: [ok('Hello.'), { type: 'multiline', result: [['char', 'x']] }] })
        expect(await sendChat(-1, {}, s.deps)).toBe(true)
        expect(s.calls.log.filter((l) => l[0] === 'alertError')).toEqual([['alertError', 'Unexpected response type']])
    })

    test('감정 고르기로 끝나면 마무리 단계 시간은 기록하지 않는다(원본은 여기서 return true)', async () => {
        const s = setup({
            char: emotionChar,
            db: { notification: true },
            responses: [(c) => { s.clock.value = 1500; return ok('Hello.') }, ok('happy')],
            deps: { showNotification: async () => { s.clock.value = 1800 } },
        })
        await sendChat(-1, {}, s.deps)
        // stage3 는 기록되지만(1500-1000) stage4 는 감정 고르기에서 끝나 기록되지 않아 처음 값 0 이다
        expect(s.messages()[1].generationInfo?.stageTiming).toEqual({ stage1: 0, stage2: 0, stage3: 500, stage4: 0 })
    })

    test('inlayViewScreen 이 켜져 있으면 감정 처리를 하지 않는다', async () => {
        const s = setup({ char: { ...emotionChar, inlayViewScreen: true, newGenData: { emotionInstructions: 'E: {{slot}}', instructions: 'I' } as never }, responses: [ok('Hello.')] })
        expect(await sendChat(-1, {}, s.deps)).toBe(true)
        expect(s.requests).toHaveLength(1)
        // 인레이 방식이면 감정 목록 안내가 요청 끝에 붙는다(원본 568-573)
        const sent = s.requests[0].arg.formated
        expect(sent[sent.length - 1].content).toContain('E: sad, happy')
    })

    test('viewScreen 이 none 이면 감정 처리를 하지 않는다', async () => {
        const s = setup({ char: { ...emotionChar, viewScreen: 'none' }, responses: [ok('Hello.')] })
        await sendChat(-1, {}, s.deps)
        expect(s.requests).toHaveLength(1)
    })

    test('이미 중단됐으면(스트리밍이 끝난 뒤 중단) 감정 고르기를 건너뛴다', async () => {
        const controller = new AbortController()
        const s = setup({
            char: emotionChar,
            responses: [ok('Hello.')],
            deps: { sayTTS: async () => {} },
            db: { notification: true },
        })
        s.deps.showNotification = async () => { controller.abort() }
        expect(await sendChat(-1, { signal: controller.signal }, s.deps)).toBe(true)
        expect(s.requests).toHaveLength(1)
    })
})

describe('감정 고르기: 임베딩 (emotionProcesser === embedding)', () => {
    test('후보는 "emotion:" 을 붙여 넘기고, 최근 기록의 감정은 점수를 깎아 순서를 바꾼다', async () => {
        const candidates: string[][] = []
        const queries: string[] = []
        const s = setup({
            char: emotionChar,
            db: { emotionProcesser: 'embedding' },
            responses: [ok('Hello.')],
            deps: {
                createScoredSimilarityIndex: async (c) => {
                    candidates.push(c)
                    return { similaritySearchScored: async (q) => { queries.push(q); return [['emotion:sad', 0.41], ['emotion:happy', 0.4]] } }
                },
            },
        })
        s.stores.CharEmotion.set({ 'cha-alice': [['sad', 's.png', 1]] })
        expect(await sendChat(-1, {}, s.deps)).toBe(true)
        expect(candidates).toEqual([['emotion:sad', 'emotion:happy']])
        expect(queries).toEqual(['Hello.'])
        // 기록 하나(길이 1, i=0): modifier = (5 - 0) / 200 = 0.025. sad 0.41 - 0.025 = 0.385 < 0.4 라서 happy 가 앞선다
        const history = s.stores.CharEmotion.get()['cha-alice']
        expect(history.map((e) => e[0])).toEqual(['sad', 'happy'])
        expect(s.requests).toHaveLength(1)
    })

    test('기록이 없으면 점수가 가장 높은 것을 고른다', async () => {
        const s = setup({
            char: emotionChar,
            db: { emotionProcesser: 'embedding' },
            responses: [ok('Hello.')],
            deps: { createScoredSimilarityIndex: async () => ({ similaritySearchScored: async () => [['emotion:sad', 0.2], ['emotion:happy', 0.9]] }) },
        })
        await sendChat(-1, {}, s.deps)
        expect(s.stores.CharEmotion.get()).toEqual({ 'cha-alice': [['happy', 'h.png', now]] })
    })
})

describe('그림 만들기 (viewScreen === imggen)', () => {
    test('마지막 사용자 메시지부터 끝까지를 줄바꿈 없이 이어 stableDiff 에 준다', async () => {
        const calls: unknown[][] = []
        const s = setup({
            char: { viewScreen: 'imggen' as const },
            messages: [
                { role: 'char', data: 'older' },
                { role: 'user', data: 'hi there\nx' },
            ],
            responses: [ok('Hello.\nWorld')],
            deps: { stableDiff: async (c, p) => { calls.push([c, p]); return false } },
        })
        expect(await sendChat(-1, {}, s.deps)).toBe(true)
        expect(calls).toEqual([[s.char, 'user: hi there x \ncharacter: Hello. World \n']])
        // 그림 처리 뒤에는 마무리 시간도 기록된다
        expect(s.messages()[2].generationInfo?.stageTiming).toEqual({ stage1: 0, stage2: 0, stage3: 0, stage4: 0 })
    })
})
