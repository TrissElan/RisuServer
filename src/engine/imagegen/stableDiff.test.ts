import { describe, expect, it } from 'vitest'
import { createImageGeneration } from './index'
import { makeChar, makeKit, ok } from './imagegen.testkit'
import { stableDiff } from './stableDiff'
import type { RequestChatData, requestDataArgument, requestDataResponse } from '../contracts/llmRequest'

const newGenData = { prompt: 'masterpiece, {{slot}}, {{slot}}', negative: 'bad', instructions: 'make a prompt', emotionInstructions: '' }
const char = makeChar({ newGenData })

function fakeChat(res: requestDataResponse) {
    const calls: [requestDataArgument, string][] = []
    const fn: RequestChatData = async (arg, mode) => { calls.push([arg, mode]); return res }
    return { fn, calls }
}

// 원본: reference/src/ts/process/stableDiff.ts:12-62
describe('stableDiff', () => {
    it('sdProvider 가 비었으면 알리고 false. AI 요청은 하지 않는다', async () => {
        const k = makeKit({ sdProvider: '' })
        const c = fakeChat({ type: 'success', result: 'x' })
        expect(await stableDiff(k.ctx, c.fn, char, 'hi')).toBe(false)
        expect(k.errors).toEqual(['Stable diffusion is not set in settings.'])
        expect(c.calls).toEqual([])
    })

    it('부 모델에 요청을 보내고, Thoughts 를 지운 답을 {{slot}} 자리에 모두 넣어 그림을 만든다', async () => {
        const k = makeKit({ sdProvider: 'webui' })
        k.fetchResults.push(ok({ images: ['AAA'] }))
        const c = fakeChat({ type: 'success', result: '<Thoughts>생각\n줄</Thoughts>  1girl, smile \n' })
        expect(await stableDiff(k.ctx, c.fn, char, 'hello')).toBe('')
        expect(c.calls).toEqual([[{
            formated: [{ role: 'system', content: 'make a prompt' }, { role: 'user', content: 'Chat:\nhello' }],
            currentChar: char, temperature: 0.2, maxTokens: 300, bias: {}, useStreaming: false, noMultiGen: true,
        }, 'submodel']])
        expect(k.calls[0].arg.body.prompt).toBe('masterpiece, 1girl, smile, 1girl, smile')
        expect(k.calls[0].arg.body.negative_prompt).toBe('bad')
        expect(k.emotions[0].chaId).toBe('cha1')
    })

    it('AI 요청이 fail 이면 그 글을 알리고 false', async () => {
        const k = makeKit({ sdProvider: 'webui' })
        const c = fakeChat({ type: 'fail', result: 'no key' })
        expect(await stableDiff(k.ctx, c.fn, char, 'x')).toBe(false)
        expect(k.errors).toEqual(['no key'])
        expect(k.calls).toEqual([])
    })

    it('streaming, multiline 이면 Unexpected response type', async () => {
        for (const type of ['streaming', 'multiline'] as const) {
            const k = makeKit({ sdProvider: 'webui' })
            const c = fakeChat(type === 'streaming' ? { type, result: new ReadableStream() } : { type, result: [] })
            expect(await stableDiff(k.ctx, c.fn, char, 'x')).toBe(false)
            expect(k.errors).toEqual(['Unexpected response type'])
        }
    })

    it('묶음 함수는 같은 동작을 계약 모양으로 준다', async () => {
        const k = makeKit({ sdProvider: 'webui' })
        k.fetchResults.push(ok({ images: ['AAA'] }), ok({ images: ['BBB'] }))
        const c = fakeChat({ type: 'success', result: 'r' })
        const g = createImageGeneration(k.ctx, c.fn)
        expect(await g.generateAIImage('p', char, 'n', 'inlay')).toBe('data:image/png;base64,AAA')
        expect(await g.stableDiff(char, 'x')).toBe('')
        expect(k.calls[1].arg.body.prompt).toBe('masterpiece, r, r')
    })
})
