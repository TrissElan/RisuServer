import { describe, expect, it } from 'vitest'
import { createRequestChatData } from './createRequestChatData'
import { baseArg, makeKit } from './requestDeps.testkit'
import type { requestDataResponse } from './types'

const ok = (result: string, extra: Record<string, any> = {}): requestDataResponse => ({ type: 'success', result, ...extra } as requestDataResponse)
const fail = (result: string, extra: Record<string, any> = {}): requestDataResponse => ({ type: 'fail', result, ...extra } as requestDataResponse)

describe('createRequestChatData (원본 request.ts:205-346)', () => {
    it('성공하면 그대로 돌려주고 공급자는 한 번만 부른다', async () => {
        const kit = makeKit()
        kit.providerResults.requestOpenAI = [ok('hi')]
        const run = createRequestChatData(kit.deps)
        const r = await run(baseArg(), 'model')
        expect(r).toEqual({ type: 'success', result: 'hi' })
        expect(kit.providerCalls).toHaveLength(1)
    })

    it('요청 전에 메시지 내용을 risuUnescape 한다', async () => {
        const kit = makeKit()
        const run = createRequestChatData(kit.deps)
        await run(baseArg(), 'model')
        const sent = kit.providerCalls[0].arg.formated
        expect(sent.map((m: any) => m.content)).toEqual(['UE(sys)', 'UE(hello)'])
    })

    it('시작 전에 중단 신호가 서 있으면 Aborted 로 끝낸다', async () => {
        const kit = makeKit()
        const ac = new AbortController()
        ac.abort()
        const r = await createRequestChatData(kit.deps)(baseArg(), 'model', ac.signal)
        expect(r).toEqual({ type: 'fail', result: 'Aborted' })
        expect(kit.providerCalls).toHaveLength(0)
    })

    it('요청 뒤에 중단 신호가 서면 결과를 버리고 Aborted', async () => {
        const kit = makeKit()
        const ac = new AbortController()
        kit.deps.providers.requestOpenAI = async () => { ac.abort(); return ok('late') }
        const r = await createRequestChatData(kit.deps)(baseArg(), 'model', ac.signal)
        expect(r).toEqual({ type: 'fail', result: 'Aborted' })
    })

    it('실패하면 requestRetrys 보다 많이(trys > requestRetrys) 부른 뒤 마지막 실패를 돌려준다', async () => {
        const kit = makeKit({ settings: { requestRetrys: 2 } })
        kit.providerResults.requestOpenAI = [fail('boom')]
        const r = await createRequestChatData(kit.deps)(baseArg(), 'model')
        expect(r).toEqual({ type: 'fail', result: 'boom' })
        expect(kit.providerCalls).toHaveLength(3)
        expect(kit.sleeps).toEqual([])
    })

    it('noRetry 실패는 다시 시도하지 않는다', async () => {
        const kit = makeKit()
        kit.providerResults.requestOpenAI = [fail('stop', { noRetry: true })]
        const r = await createRequestChatData(kit.deps)(baseArg(), 'model')
        expect(r).toEqual({ type: 'fail', result: 'stop', noRetry: true })
        expect(kit.providerCalls).toHaveLength(1)
    })

    it('failByServerError 면 1초 기다리고, antiServerOverloads 면 시도 횟수를 0.5 만 센다', async () => {
        const kit = makeKit({ settings: { requestRetrys: 1, antiServerOverloads: true } })
        kit.providerResults.requestOpenAI = [fail('5xx', { failByServerError: true })]
        await createRequestChatData(kit.deps)(baseArg(), 'model')
        // trys: -0.5+1 = 0.5 -> 1.0 -> 1.5 (>1) : 3번 부르고 3번 기다린다
        expect(kit.providerCalls).toHaveLength(3)
        expect(kit.sleeps).toEqual([1000, 1000, 1000])
    })

    it('대체 모델 목록: 목록의 모델을 차례로 쓰고(끝에 붙는 빈 칸은 건너뛴다) 성공한 모델 이름을 결과에 붙인다', async () => {
        const kit = makeKit({ settings: { requestRetrys: 0, fallbackModels: { memory: [], emotion: [], translate: [], otherAx: [], model: ['alt1', 'alt2'] } } })
        kit.providerResults.requestOpenAI = [fail('first'), ok('second')]
        const r = await createRequestChatData(kit.deps)(baseArg(), 'model')
        expect(r).toEqual({ type: 'success', result: 'second', model: 'alt2' })
        expect(kit.providerCalls.map(c => c.arg.aiModel)).toEqual(['alt1', 'alt2'])
    })

    it('대체 모델이 모두 실패하면 마지막 실패를 돌려준다', async () => {
        const kit = makeKit({ settings: { requestRetrys: 0, fallbackModels: { memory: [], emotion: [], translate: [], otherAx: [], model: ['alt1'] } } })
        kit.providerResults.requestOpenAI = [fail('only')]
        const r = await createRequestChatData(kit.deps)(baseArg(), 'model')
        expect(r).toEqual({ type: 'fail', result: 'only' })
        expect(kit.providerCalls).toHaveLength(1)
    })

    it('대체 모델이 없는 마지막 칸의 응답에 모델 이름이 있으면 그것을 붙인다', async () => {
        const kit = makeKit()
        kit.providerResults.requestOpenAI = [ok('x', { model: 'reported' })]
        const r = await createRequestChatData(kit.deps)(baseArg(), 'model')
        expect(r).toEqual({ type: 'success', result: 'x', model: 'reported' })
    })

    it('대체 모델이 있고 fallbackWhenBlankResponse 이면 빈 응답에서 대체 모델로 넘어간다', async () => {
        const kit = makeKit({ settings: { fallbackWhenBlankResponse: true, fallbackModels: { memory: [], emotion: [], translate: [], otherAx: [], model: ['alt1', 'alt2'] } } })
        kit.providerResults.requestOpenAI = [ok('   '), ok('real')]
        const r = await createRequestChatData(kit.deps)(baseArg(), 'model')
        expect(r).toMatchObject({ type: 'success', result: 'real', model: 'alt2' })
        expect(kit.providerCalls).toHaveLength(2)
    })

    it('빈 응답이라도 마지막 모델이면 그대로 돌려준다', async () => {
        const kit = makeKit({ settings: { fallbackWhenBlankResponse: true } })
        kit.providerResults.requestOpenAI = [ok('')]
        const r = await createRequestChatData(kit.deps)(baseArg(), 'model')
        expect(r).toEqual({ type: 'success', result: '' })
    })

    it('플러그인 모델 실패는 마지막 칸이 아니어도 재시도 한도 뒤 바로 돌려준다', async () => {
        const kit = makeKit({ settings: { requestRetrys: 0, fallbackModels: { memory: [], emotion: [], translate: [], otherAx: [], model: ['alt'] } } })
        kit.providerResults.requestOpenAI = [fail('p', { model: 'custom' })]
        const r = await createRequestChatData(kit.deps)(baseArg(), 'model')
        expect(r).toEqual({ type: 'fail', result: 'p', model: 'custom' })
        expect(kit.providerCalls).toHaveLength(1)
    })

    it('금지 문자 집합이 응답에 있으면 다시 요청한다', async () => {
        const kit = makeKit({ settings: { banCharacterset: ['Hangul'] } })
        kit.providerResults.requestOpenAI = [ok('안녕'), ok('hello')]
        const r = await createRequestChatData(kit.deps)(baseArg(), 'model')
        expect(r).toEqual({ type: 'success', result: 'hello' })
        expect(kit.providerCalls).toHaveLength(2)
    })

    it('escape 이면 스트리밍을 끄고 성공 결과를 risuEscape 한다', async () => {
        const kit = makeKit()
        kit.providerResults.requestOpenAI = [ok('r')]
        const arg = baseArg({ escape: true, useStreaming: true })
        const r = await createRequestChatData(kit.deps)(arg, 'model')
        expect(r).toEqual({ type: 'success', result: 'E(r)' })
        expect(kit.providerCalls[0].arg.useStreaming).toBeFalsy()
    })

    it('요청 전·후 플러그인 치환기를 순서대로 적용한다', async () => {
        const kit = makeKit()
        ;(kit as any).before.add(async (f: any[]) => [...f, { role: 'user', content: 'added' }])
        ;(kit as any).after.add((c: string) => c + '!')
        ;(kit as any).after.add(async (c: string) => c + '?')
        kit.providerResults.requestOpenAI = [ok('r')]
        const r = await createRequestChatData(kit.deps)(baseArg(), 'model')
        expect(r).toEqual({ type: 'success', result: 'r!?' })
        expect(kit.providerCalls[0].arg.formated.at(-1)).toEqual({ role: 'user', content: 'added' })
    })

    it("request 트리거를 부르고 돌려준 displayData 로 메시지를 바꾼다(그룹 채팅이면 부르지 않는다)", async () => {
        const kit = makeKit()
        kit.triggerResult.value = { displayData: JSON.stringify([{ role: 'user', content: 'from-trigger' }]) }
        await createRequestChatData(kit.deps)(baseArg(), 'model')
        expect(kit.triggerCalls[0].displayMode).toBe(true)
        expect(kit.providerCalls[0].arg.formated).toEqual([{ role: 'user', content: 'from-trigger' }])

        const kit2 = makeKit()
        kit2.currentChar.value = { type: 'group', name: 'G' }
        await createRequestChatData(kit2.deps)(baseArg(), 'model')
        expect(kit2.triggerCalls).toHaveLength(0)
    })

    it('트리거 결과가 배열이 아니면 오류만 남기고 원래 메시지로 계속한다', async () => {
        const kit = makeKit()
        kit.triggerResult.value = { displayData: '{"a":1}' }
        await createRequestChatData(kit.deps)(baseArg(), 'model')
        expect(kit.providerCalls[0].arg.formated.map((m: any) => m.content)).toEqual(['UE(sys)', 'UE(hello)'])
        expect(kit.logs.length).toBeGreaterThan(0)
    })

    it("도구 목록은 arg.tools 가 있으면 그것, 없으면 getTools() 결과를 넘긴다", async () => {
        const kit = makeKit()
        kit.deps.getTools = async () => [{ name: 'a', description: '', inputSchema: {} }]
        await createRequestChatData(kit.deps)(baseArg(), 'model')
        expect(kit.providerCalls[0].arg.tools).toEqual([{ name: 'a', description: '', inputSchema: {} }])
        await createRequestChatData(kit.deps)(baseArg({ tools: [] }), 'model')
        expect(kit.providerCalls[1].arg.tools).toEqual([])
    })

    it('스트리밍 응답은 그대로 돌려준다', async () => {
        const kit = makeKit()
        const stream = new ReadableStream()
        kit.providerResults.requestOpenAI = [{ type: 'streaming', result: stream } as requestDataResponse]
        const r = await createRequestChatData(kit.deps)(baseArg(), 'model')
        expect(r.type).toBe('streaming')
        expect((r as any).result).toBe(stream)
    })
})
