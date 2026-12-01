import { describe, expect, it } from 'vitest'
import { UnsupportedFeatureError } from '../../../shared/unsupportedFeature'
import { summarize } from './summarize'
import { DEFAULT_PROMPT, setup } from './hypav3.testkit'

describe('summarize', () => {
    it('채팅을 "역할: 내용" 줄로 만들고 인레이 표기는 [Image] 로 바꿔 기본 프롬프트와 함께 보낸다', async () => {
        const { env, req } = setup({ answers: ['요약'] })
        const out = await summarize(env, [
            { role: 'user', content: 'hi' },
            { role: 'assistant', content: 'yo {{inlay::a.png}} {{inlayed::b}} {{inlayeddata::c}}' },
        ])
        expect(out).toBe('요약')
        expect(req.calls.length).toBe(1)
        expect(req.calls[0].model).toBe('memory')
        expect(req.calls[0].arg).toEqual({
            formated: [
                { role: 'user', content: 'user: hi\nassistant: yo [Image] [Image] [Image]' },
                { role: 'system', content: DEFAULT_PROMPT },
            ],
            bias: {},
            useStreaming: false,
            noMultiGen: true,
        })
    })
    it('다시 요약은 빈 프롬프트일 때 "Re-summarize this summaries." 를 쓴다', async () => {
        const { env, req } = setup({ answers: ['x'] })
        await summarize(env, [{ role: 'user', content: 'hi' }], true)
        expect(req.calls[0].arg.formated[1]).toEqual({ role: 'system', content: 'Re-summarize this summaries.' })
    })
    it('프롬프트가 공백뿐이어도 기본 프롬프트를 쓴다', async () => {
        const { env, req } = setup({ answers: ['x'], settings: { summarizationPrompt: '  \n', reSummarizationPrompt: ' ' } })
        await summarize(env, [{ role: 'user', content: 'hi' }])
        expect(req.calls[0].arg.formated[1].content).toBe(DEFAULT_PROMPT)
        await summarize(env, [{ role: 'user', content: 'hi' }], true)
        expect(req.calls[1].arg.formated[1].content).toBe('Re-summarize this summaries.')
    })
    it('{{slot}} 을 채팅 글로 바꾼 프롬프트를 ChatML 해석기에 넘기고, 해석되면 그 결과를 보낸다', async () => {
        const { env, req } = setup({ answers: ['x'], settings: { summarizationPrompt: '<|im_start|>system<|im_sep|>정리: {{slot}}<|im_end|>' } })
        const seen: string[] = []
        env.parseChatML = (d) => { seen.push(d); return [{ role: 'system', content: 'parsed' }] }
        await summarize(env, [{ role: 'user', content: 'hi' }])
        expect(seen).toEqual(['<|im_start|>system<|im_sep|>정리: user: hi<|im_end|>'])
        expect(req.calls[0].arg.formated).toEqual([{ role: 'system', content: 'parsed' }])
    })
    it('<Thoughts> 안의 글을 지우고 앞뒤 공백을 자른다', async () => {
        const { env } = setup({ answers: ['<Thoughts>생각\n줄</Thoughts>\n  진짜 요약  '] })
        expect(await summarize(env, [{ role: 'user', content: 'hi' }])).toBe('진짜 요약')
    })
    it('생각만 있으면 오류', async () => {
        const { env } = setup({ answers: ['<Thoughts>생각</Thoughts>'] })
        await expect(summarize(env, [{ role: 'user', content: 'hi' }])).rejects.toThrow('Empty summary after removing thoughts content')
    })
    it('빈 답은 오류', async () => {
        const { env } = setup({ answers: ['  '] })
        await expect(summarize(env, [{ role: 'user', content: 'hi' }])).rejects.toThrow('Empty summary returned')
    })
    it('요청이 실패하면 그 문구로 오류', async () => {
        const { env } = setup({ answers: [{ fail: 'boom' }] })
        await expect(summarize(env, [{ role: 'user', content: 'hi' }])).rejects.toThrow('boom')
    })
    it('스트리밍 응답이 오면 오류', async () => {
        const { env } = setup()
        env.requestChatData = async () => ({ type: 'streaming', result: new ReadableStream() })
        await expect(summarize(env, [{ role: 'user', content: 'hi' }])).rejects.toThrow('Unexpected response type')
    })
    it('브라우저 안 요약 모델은 지원하지 않는 기능 오류이고 요청을 보내지 않는다', async () => {
        const { env, req } = setup({ settings: { summarizationModel: 'Qwen3-0.6B-q4f16_1-MLC' } })
        const err = await summarize(env, [{ role: 'user', content: 'hi' }]).catch((e: unknown) => e)
        expect(err).toBeInstanceOf(UnsupportedFeatureError)
        expect((err as UnsupportedFeatureError).feature).toBe('localSummarization')
        expect((err as Error).message).toContain('지원하지 않는 기능')
        expect(req.calls.length).toBe(0)
    })
})
