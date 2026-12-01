// OpenAI 계열 요청 교차 확인 3: Responses API(원본 reference/src/ts/process/request/openAI/responses.ts). 원본을 requestChatData 로 그대로 실행해
// 이 프로젝트의 src/engine/llm/request/openai/responses 와 바깥으로 나가는 요청, 요청 횟수와 순서, 돌려받은 결과(스트림 조각 포함), 도구 호출, 알림을 비교한다.
// 모델 목록의 OpenAIResponseAPI 모델 전부의 요청 본문은 llmOpenaiModels.test.ts 가 비교한다.
import { describe, expect, it, vi } from 'vitest'
import { chatMultimodal, chatPlain, toolDef, toolDef2, JSON_SCHEMA_INTERFACE } from './fixtures/llmProvidersChats'
import { describeOutcome, runBoth } from './helpers/llmCoreRun'
import type { CoreScenario, Outcome } from './helpers/llmCoreRun'
import { chunkedRes, jsonRes, sseRes, textRes } from './helpers/llmCoreNet'

vi.mock('@mlc-ai/web-tokenizers', async () => {
  const { loadRealWebTokenizers } = await import('./helpers/tokenizerLibs')
  const { Tokenizer } = await loadRealWebTokenizers()
  return { Tokenizer, default: { Tokenizer } }
})

const origModels: any = await import('src/ts/model/modellist')
const F = origModels.LLMFormat

async function same(sc: CoreScenario, guard?: (o: Outcome) => void): Promise<Outcome> {
  const { original, project } = await runBoth(sc)
  guard?.(original)
  expect(describeOutcome(project)).toEqual(describeOutcome(original))
  return original
}

const RESP = 'gpt-5.4-response-api'
// 원본: reference/src/ts/process/mcp/mcp.ts:364 (도구 호출 기록의 id 와 이름을 가르는 글자 U+F100)
const SEP = String.fromCharCode(0xf100)
const BASE_DB = { openAIKey: 'OPENAI-KEY', requestRetrys: 0, nanogptKey: 'NANO-KEY', proxyKey: 'PK' }

function sc(model: string, responses: CoreScenario['responses'], db: Record<string, any> = {}, argOver: Record<string, any> = {}, over: Partial<CoreScenario> = {}): CoreScenario {
  return {
    name: model,
    model,
    db: { ...BASE_DB, ...db },
    arg: { formated: chatPlain, bias: {}, useStreaming: false, ...argOver },
    skipWaits: true,
    responses,
    ...over,
  }
}
const stream = (model: string, responses: CoreScenario['responses'], db: Record<string, any> = {}, argOver: Record<string, any> = {}, over: Partial<CoreScenario> = {}) =>
  sc(model, responses, { useStreaming: true, ...db }, { useStreaming: true, ...argOver }, over)

const outText = (text: string) => ({ type: 'message', role: 'assistant', content: [{ type: 'output_text', text }] })
const ok = (...output: any[]) => jsonRes({ id: 'resp_1', status: 'completed', output })
const fnCall = (callId: string, name: string, args: string, extra: Record<string, any> = {}) => ({ type: 'function_call', id: 'fc_' + callId, call_id: callId, name, arguments: args, status: 'completed', ...extra })
const reasoning = (...texts: string[]) => ({ type: 'reasoning', id: 'rs_1', summary: texts.map((t) => ({ type: 'summary_text', text: t })) })

describe('Responses API: 일반 응답', () => {
  it('성공', async () => {
    await same(sc(RESP, [ok(outText('hello'))]), (o) => {
      expect(o.requests.length).toBe(1)
      expect(o.response).toEqual({ type: 'success', result: 'hello' })
    })
  })
  it('output_text 최상위 필드', async () => {
    await same(sc(RESP, [jsonRes({ status: 'completed', output_text: 'top level', output: [outText('ignored')] })]), (o) => {
      expect(o.response.result).toBe('top level')
    })
  })
  it('여러 output_text 는 줄바꿈으로 이어진다', async () => {
    await same(sc(RESP, [ok(outText('one'), outText('two'))]))
  })
  it('reasoning 요약이 Thoughts 로 앞에 붙는다', async () => {
    await same(sc(RESP, [ok(reasoning('think a', 'think b'), outText('answer'))]), (o) => {
      expect(o.response.result).toContain('<Thoughts>')
    })
  })
  it('reasoning 의 content, text 필드', async () => {
    await same(sc(RESP, [ok({ type: 'reasoning', id: 'r', content: [{ type: 'reasoning_text', text: 'c1' }], text: 'direct' }, outText('x'))]))
  })
  it('거절(refusal)만 있는 응답', async () => {
    await same(sc(RESP, [ok({ type: 'message', role: 'assistant', content: [{ type: 'refusal', refusal: 'I cannot' }] })]), (o) => {
      expect(o.response.result).toBe('I cannot')
    })
  })
  it('글이 비어 있으면 응답 전체를 실패 글로', async () => {
    await same(sc(RESP, [ok()]), (o) => {
      expect(o.response.type).toBe('fail')
    })
  })
  it('status failed', async () => {
    await same(sc(RESP, [jsonRes({ status: 'failed', error: { message: 'model overloaded' } })]), (o) => {
      expect(o.response.type).toBe('fail')
    })
  })
  it('error 필드가 있는 성공 응답', async () => {
    await same(sc(RESP, [jsonRes({ status: 'completed', error: { code: 'x' }, output: [] })]))
  })
  it('status incomplete', async () => {
    await same(sc(RESP, [jsonRes({ status: 'incomplete', incomplete_details: { reason: 'max_output_tokens' }, output: [outText('partial')] })]), (o) => {
      expect(o.response.result).toContain('Incomplete response: max_output_tokens')
    })
    await same(sc(RESP, [jsonRes({ status: 'incomplete', output: [] })]))
  })
  it('HTTP 오류', async () => {
    await same(sc(RESP, [jsonRes({ error: { message: 'bad' } }, 400)]), (o) => {
      expect(o.response.type).toBe('fail')
    })
  })
  it('깨진 JSON', async () => {
    await same(sc(RESP, [textRes('{broken')]))
  })
  it('빈 응답', async () => {
    await same(sc(RESP, [textRes('')]))
  })
  it('구조화 출력(extractJson)', async () => {
    const json = JSON.stringify({ answer: 'hi', score: 2, tags: [] })
    await same(sc(RESP, [ok(outText(json))], { jsonSchemaEnabled: true }, { schema: JSON_SCHEMA_INTERFACE, extractJson: 'answer' }), (o) => {
      expect(o.response.result).toBe('hi')
    })
  })
  it('중단 신호', async () => {
    await same(sc(RESP, [ok(outText('x'))], {}, {}, { abort: { afterRequest: 1 } }), (o) => {
      expect(o.response.result).toBe('Aborted')
    })
  })
})

describe('Responses API: 요청 구성', () => {
  it('멀티모달', async () => {
    for (const q of ['low', 'high', undefined]) {
      await same(sc(RESP, [ok(outText('x'))], { gptVisionQuality: q }, { formated: chatMultimodal }))
    }
  })
  it('도구 정의와 검색 도구', async () => {
    await same(sc(RESP, [ok(outText('x'))], { modelTools: ['search'] }, { tools: [toolDef, toolDef2] }), (o) => {
      expect(o.requests[0].body).toContain('web_search')
    })
  })
  it('구조화 출력 요청', async () => {
    await same(sc(RESP, [ok(outText('{}'))], { jsonSchemaEnabled: true }, { schema: JSON_SCHEMA_INTERFACE }))
  })
  it('newOAIHandle 끔', async () => {
    await same(sc(RESP, [ok(outText('x'))], { newOAIHandle: false }, { formated: [{ role: 'user', content: '' }, ...chatPlain] }))
  })
  it('이전 대화의 도구 호출 기록', async () => {
    const chat = [
      { role: 'system', content: 'SYS' },
      { role: 'assistant', content: 'pre <tool_call>c9' + SEP + 'get_weather</tool_call> post' },
      { role: 'user', content: 'again' },
    ]
    const toolStore = { c9: { call: { id: 'c9', name: 'get_weather', arg: '{"city":"Seoul"}' }, response: [{ type: 'text', text: 'rainy' }] } }
    await same(sc(RESP, [ok(outText('x'))], {}, { formated: chat, tools: [toolDef] }, { toolStore }), (o) => {
      expect(o.requests[0].body).toContain('function_call_output')
    })
  })
  it('NanoGPT Responses', async () => {
    for (const sub of [true, false]) {
      await same(sc('nanogpt', [ok(outText('nano'))], { nanogptRequestModel: 'n/m', nanogptProvider: 'pp', nanogptUseSubscriptionEndpoint: sub }, {}, {}))
    }
    const id = origModels.LLMModels.find((m: any) => m.format === F.NanoGPTResponses)?.id as string
    if (id) await same(sc(id, [ok(outText('nano resp'))], { nanogptRequestModel: 'n/m' }))
  })
  it('역프록시(Responses 형식)', async () => {
    for (const url of ['https://p.example/v1', 'https://p.example/v1/', 'https://p.example', 'https://p.example/v1/responses', 'risu::https://p.example/v1/responses']) {
      await same(sc('reverse_proxy', [ok(outText('proxy'))], { customProxyRequestModel: 'm', forceReplaceUrl: url, customAPIFormat: F.OpenAIResponseAPI, autofillRequestUrl: true, additionalParams: [['extra', '1']] }))
    }
  })
  it('인자 customURL·key', async () => {
    await same(sc(RESP, [ok(outText('x'))], {}, { customURL: 'https://c.example/v1/responses', key: 'ARG-KEY' }))
  })
})

describe('Responses API: 도구 호출', () => {
  const ARGS = '{"city":"Seoul"}'
  it('도구를 부르고 이어서 요청한다', async () => {
    await same(sc(RESP, [ok(outText('checking'), fnCall('c1', 'get_weather', ARGS)), ok(outText('sunny'))], {}, { tools: [toolDef] }), (o) => {
      expect(o.requests.length).toBe(2)
      expect(o.toolCalls).toEqual([{ name: 'get_weather', args: { city: 'Seoul' } }])
    })
  })
  it('rememberToolUsage 와 simplifiedToolUse', async () => {
    await same(sc(RESP, [ok(outText('checking'), fnCall('c1', 'get_weather', ARGS)), ok(outText('sunny'))], {}, { tools: [toolDef], rememberToolUsage: true }), (o) => {
      expect(o.encoded.length).toBe(1)
    })
    await same(sc(RESP, [ok(outText('checking'), fnCall('c1', 'get_weather', ARGS)), ok(outText('sunny'))], { simplifiedToolUse: true }, { tools: [toolDef], rememberToolUsage: true }))
  })
  it('없는 도구, 깨진 인자, 글 없는 결과', async () => {
    const calls = [fnCall('c1', 'missing', '{}'), fnCall('c2', 'get_weather', '{bad'), fnCall('c3', 'roll', '{"sides":3}')]
    await same(sc(RESP, [ok(...calls), ok(outText('done'))], {}, { tools: [toolDef, toolDef2] }, { toolResults: { roll: [{ type: 'image', data: 'x' }] } }), (o) => {
      expect(o.requests.length).toBe(2)
    })
  })
  it('reasoning 항목이 이어서 보내는 요청에 포함된다', async () => {
    await same(sc(RESP, [ok(reasoning('plan'), fnCall('c1', 'get_weather', ARGS)), ok(outText('sunny'))], {}, { tools: [toolDef] }))
  })
  it('이어서 보낸 요청이 실패하면 그 실패를 돌려준다', async () => {
    await same(sc(RESP, [ok(fnCall('c1', 'get_weather', ARGS)), jsonRes({ error: { message: 'x' } }, 500)], {}, { tools: [toolDef] }), (o) => {
      expect(o.response.type).toBe('fail')
    })
  })
  it('이어서 보낸 요청의 재시도', async () => {
    await same(sc(RESP, [ok(fnCall('c1', 'get_weather', ARGS)), jsonRes({ error: { message: 'x' } }, 500), ok(outText('ok'))], { requestRetrys: 2 }, { tools: [toolDef] }), (o) => {
      expect(o.requests.length).toBe(3)
    })
  })
  it('도구 호출이 계속 이어진다', async () => {
    await same(sc(RESP, [ok(fnCall('c1', 'get_weather', ARGS)), ok(fnCall('c2', 'roll', '{"sides":6}')), ok(outText('final'))], {}, { tools: [toolDef, toolDef2] }), (o) => {
      expect(o.requests.length).toBe(3)
    })
  })
})

describe('Responses API: 스트리밍', () => {
  const textDelta = (delta: string) => ({ type: 'response.output_text.delta', delta })
  const completed = (response: any) => ({ type: 'response.completed', response })
  const ARGS = '{"city":"Seoul"}'

  it('글 조각', async () => {
    await same(stream(RESP, [sseRes([textDelta('He'), textDelta('llo'), { type: 'response.output_text.done', text: 'Hello' }, completed({ status: 'completed', output: [outText('Hello')] })])]), (o) => {
      expect(o.response.type).toBe('streaming')
      expect(o.response.result.chunks.length).toBeGreaterThan(0)
    })
  })
  it('done 글이 조각과 다르면 done 글로 바꾼다', async () => {
    await same(stream(RESP, [sseRes([textDelta('He'), { type: 'response.output_text.done', text: 'Hello!' }])]))
  })
  it('거절 조각', async () => {
    await same(stream(RESP, [sseRes([{ type: 'response.refusal.delta', delta: 'no' }])]))
  })
  it('reasoning 조각', async () => {
    const ev = [
      { type: 'response.reasoning_summary_text.delta', delta: 'think 1' },
      { type: 'response.reasoning_summary_text.delta', delta: 'think 2' },
      { type: 'response.reasoning_summary_text.done', text: 'think 2' },
      { type: 'response.reasoning_text.delta', delta: 'raw' },
      { type: 'response.reasoning.delta', delta: 'legacy' },
      textDelta('answer'),
    ]
    await same(stream(RESP, [sseRes(ev)]), (o) => {
      expect(JSON.stringify(o.response.result.chunks)).toContain('Thoughts')
    })
  })
  it('response.completed 의 최종 글', async () => {
    await same(stream(RESP, [sseRes([completed({ status: 'completed', output: [reasoning('r'), outText('final text')] })])]))
  })
  it('오류 이벤트', async () => {
    for (const type of ['response.failed', 'response.error', 'error']) {
      await same(stream(RESP, [sseRes([textDelta('a'), { type, error: { message: 'boom' } }])]))
    }
  })
  it('깨진 줄과 [DONE]', async () => {
    await same(stream(RESP, [chunkedRes(['data: {"type": \n\n', 'data: ' + JSON.stringify(textDelta('ok')) + '\n\n', 'data: [DONE]\n\n'])]))
  })
  it('스트림 도중 끊김', async () => {
    await same(stream(RESP, [chunkedRes(['data: ' + JSON.stringify(textDelta('part')) + '\n\n'], { breakAfter: true })]))
  })
  it('상태 코드가 200 이 아니면 실패', async () => {
    await same(stream(RESP, [textRes('quota', 429)]), (o) => {
      expect(o.response.type).toBe('fail')
    })
  })
  it('content-type 이 event-stream 이 아니면 실패', async () => {
    await same(stream(RESP, [jsonRes({ error: 'x' })]), (o) => {
      expect(o.response.type).toBe('fail')
    })
  })
  it('도구 호출 뒤 이어서 스트리밍한다', async () => {
    const first = [
      textDelta('checking'),
      { type: 'response.function_call_arguments.delta', call_id: 'c1', delta: ARGS.slice(0, 6) },
      { type: 'response.function_call_arguments.delta', call_id: 'c1', delta: ARGS.slice(6) },
      { type: 'response.output_item.done', item: fnCall('c1', 'get_weather', ARGS) },
      completed({ status: 'completed', output: [outText('checking'), fnCall('c1', 'get_weather', ARGS)] }),
    ]
    await same(stream(RESP, [sseRes(first), sseRes([textDelta('sunny'), completed({ status: 'completed', output: [outText('sunny')] })])], {}, { tools: [toolDef] }), (o) => {
      expect(o.requests.length).toBe(2)
      expect(o.toolCalls.length).toBe(1)
    })
  })
  it('도구 호출 뒤 이어서 보낸 요청이 실패하면 알림', async () => {
    const first = [
      { type: 'response.output_item.done', item: fnCall('c1', 'get_weather', ARGS) },
      completed({ status: 'completed', output: [fnCall('c1', 'get_weather', ARGS)] }),
    ]
    await same(stream(RESP, [sseRes(first), textRes('boom', 500), textRes('boom', 500)], {}, { tools: [toolDef] }), (o) => {
      expect(o.alerts.length).toBe(1)
    })
  })
  it('rememberToolUsage 와 simplifiedToolUse(스트리밍)', async () => {
    const first = [textDelta('t'), { type: 'response.output_item.done', item: fnCall('c1', 'get_weather', ARGS) }]
    const next = sseRes([textDelta('sunny')])
    await same(stream(RESP, [sseRes(first), next], {}, { tools: [toolDef], rememberToolUsage: true }))
    await same(stream(RESP, [sseRes(first), next], { simplifiedToolUse: true }, { tools: [toolDef], rememberToolUsage: true }))
  })
  it('구조화 출력 스트림', async () => {
    const json = JSON.stringify({ answer: 'hi', score: 1, tags: [] })
    await same(stream(RESP, [sseRes([textDelta(json.slice(0, 8)), textDelta(json.slice(8))])], { jsonSchemaEnabled: true }, { schema: JSON_SCHEMA_INTERFACE, extractJson: 'answer' }))
  })
  it('중단 신호', async () => {
    await same(stream(RESP, [sseRes([textDelta('a')])], {}, {}, { abort: 'afterReturn' }))
  })
})
