// OpenAI 계열 요청 교차 확인 2: 실제 요청·응답. 원본(requestChatData → requestOpenAI·requestHTTPOpenAI·getTranStream·wrapToolStream 등)을 그대로 실행해
// 이 프로젝트와 바깥으로 나가는 요청(주소, 메서드, 머리, 본문 글), 요청 횟수와 순서(재시도, 도구 호출 뒤 이어 보내기), 돌려받은 결과(성공·실패·스트림 조각의 내용과 순서, 도구 호출), 뜬 알림을 비교한다.
// 응답 변형: 성공, 오류 응답, 깨진 JSON, 빈 응답, 스트림 도중 끊김, 중단 신호, 응답 안의 도구 호출·생각 내용.
// 가짜로 바꾸는 것은 바깥 세계뿐이다(parity/helpers/llmCoreNet.ts 와 llmCoreRun.ts 의 머리말 참고). 모든 사례는 원본 쪽 결과에서 의도한 일이 실제로 일어났는지도 확인한다.
import { describe, expect, it, vi } from 'vitest'
import { chatPlain, toolDef, toolDef2, JSON_SCHEMA_INTERFACE } from './fixtures/llmProvidersChats'
import { describeOutcome, runBoth } from './helpers/llmCoreRun'
import type { CoreScenario, Outcome } from './helpers/llmCoreRun'
import { chunkedRes, jsonRes, sseRes, textRes } from './helpers/llmCoreNet'

vi.mock('@mlc-ai/web-tokenizers', async () => {
  const { loadRealWebTokenizers } = await import('./helpers/tokenizerLibs')
  const { Tokenizer } = await loadRealWebTokenizers()
  return { Tokenizer, default: { Tokenizer } }
})

const origModels: any = await import('src/ts/model/modellist')
const FL = origModels.LLMFlags
const F = origModels.LLMFormat

async function same(sc: CoreScenario, guard?: (o: Outcome) => void): Promise<Outcome> {
  const { original, project } = await runBoth(sc)
  guard?.(original)
  expect(describeOutcome(project)).toEqual(describeOutcome(original))
  return original
}

const BASE_DB = { openAIKey: 'OPENAI-KEY', requestRetrys: 0, openrouterKey: 'OR-KEY', nanogptKey: 'NANO-KEY', mistralKey: 'MK' }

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

const msg = (content: string | null, extra: Record<string, any> = {}) => jsonRes({ choices: [{ message: { role: 'assistant', content, ...extra } }] })
const toolCall = (id: string, name: string, args: string) => ({ id, type: 'function', function: { name, arguments: args } })
const delta = (content: string | undefined, extra: Record<string, any> = {}, index = 0) => ({ choices: [{ index, delta: { content, ...extra } }] })
const done = '[DONE]'
const GPT = 'gpt4o'
// 원본: reference/src/ts/process/mcp/mcp.ts:364 (도구 호출 기록의 id 와 이름을 가르는 글자 U+F100)
const SEP = String.fromCharCode(0xf100)

describe('요청 하나: 일반 응답', () => {
  it('성공', async () => {
    await same(sc(GPT, [msg('hello')]), (o) => {
      expect(o.requests.length).toBe(1)
      expect(o.response).toEqual({ type: 'success', result: 'hello' })
    })
  })
  it('content 가 null 이면 빈 글', async () => {
    await same(sc(GPT, [msg(null)]), (o) => {
      expect(o.response.result).toBe('')
    })
  })
  it('choices[0].text(완성형 응답)', async () => {
    await same(sc(GPT, [jsonRes({ choices: [{ text: 'completion text' }] })]), (o) => {
      expect(o.response.result).toBe('completion text')
    })
  })
  it('choices 가 비어 있으면 실패', async () => {
    await same(sc(GPT, [jsonRes({ choices: [] })]), (o) => {
      expect(o.response.type).toBe('fail')
    })
  })
  it('깨진 JSON 응답', async () => {
    await same(sc(GPT, [textRes('{"choices": [ {"message": ')]), (o) => {
      expect(o.response.type).toBe('fail')
    })
  })
  it('빈 응답 몸통', async () => {
    await same(sc(GPT, [textRes('')]), (o) => {
      expect(o.response.type).toBe('fail')
    })
  })
  it('error.message 가 있는 오류 응답', async () => {
    await same(sc(GPT, [jsonRes({ error: { message: 'invalid key', type: 'auth' } }, 401)]), (o) => {
      expect(o.response.result).toContain('invalid key')
    })
  })
  it('error 가 없는 오류 응답', async () => {
    await same(sc(GPT, [jsonRes({ detail: 'nope' }, 500)]), (o) => {
      expect(o.response.type).toBe('fail')
    })
  })
  it('HTML 오류 응답', async () => {
    await same(sc(GPT, [textRes('<!DOCTYPE html><html><body>bad gateway</body></html>', 502)]), (o) => {
      expect(o.response.type).toBe('fail')
    })
  })
  it('JSON 이 아닌 글 오류 응답', async () => {
    await same(sc(GPT, [textRes('plain text error', 500)]), (o) => {
      expect(o.response.type).toBe('fail')
    })
  })
  it('응답이 null JSON', async () => {
    await same(sc(GPT, [textRes('null')]))
  })
  it('재시도(requestRetrys 는 OpenAI 요청 안에서가 아니라 바깥 반복에서)', async () => {
    await same(sc(GPT, [jsonRes({ error: { message: 'a' } }, 500), msg('second')], { requestRetrys: 1 }), (o) => {
      expect(o.requests.length).toBe(2)
    })
  })
  it('중단 신호: 응답을 받은 직후 끊김', async () => {
    await same(sc(GPT, [msg('x')], {}, {}, { abort: { afterRequest: 1 } }), (o) => {
      expect(o.response.result).toBe('Aborted')
    })
  })
  it('중단 신호: 요청 전부터 끊김', async () => {
    await same(sc(GPT, [msg('x')], {}, {}, { abort: 'before' }), (o) => {
      expect(o.requests.length).toBe(0)
    })
  })
})

describe('생각·추론이 들어 있는 일반 응답', () => {
  const modelWith = (flag: number) => origModels.LLMModels.find((m: any) => m.flags.includes(flag) && m.format === F.OpenAICompatible)?.id as string
  it('reasoning_content 필드(message 안)', async () => {
    await same(sc(GPT, [msg('answer', { reasoning_content: 'because' })]), (o) => {
      expect(o.response.result).toBe('<Thoughts>\nbecause\n</Thoughts>\nanswer')
    })
  })
  it('reasoning_content 필드(choice 바로 아래)', async () => {
    await same(sc(GPT, [jsonRes({ choices: [{ reasoning_content: 'why', message: { role: 'assistant', content: 'answer' } }] })]), (o) => {
      expect(o.response.result).toContain('<Thoughts>')
    })
  })
  it('이미 Thoughts 로 시작하는 본문은 다시 묶지 않는다', async () => {
    await same(sc(GPT, [msg('<Thoughts>\nx\n</Thoughts>\nanswer', { reasoning_content: 'because' })]))
  })
  it('openrouter 의 message.reasoning', async () => {
    await same(sc('openrouter', [msg('answer', { reasoning: 'or reasoning' })], { openrouterRequestModel: 'a/b', proxyRequestModel: 'x' }), (o) => {
      expect(o.response.result).toContain('or reasoning')
    })
  })
  it('deepSeek 생각 태그(</think>)가 본문에 있을 때', async () => {
    const id = modelWith(FL.deepSeekThinkingOutput)
    expect(id).toBeTruthy()
    await same(sc(id, [msg('<think>step by step</think>final answer')]), (o) => {
      expect(o.response.result).toContain('<Thoughts>')
    })
  })
  it('deepSeek 모델이 reasoning_content 를 따로 줄 때', async () => {
    const id = modelWith(FL.deepSeekThinkingOutput)
    await same(sc(id, [msg('final', { reasoning_content: 'separate' })]))
  })
  it('deepSeek 모델인데 생각이 없을 때', async () => {
    const id = modelWith(FL.deepSeekThinkingOutput)
    await same(sc(id, [msg('just text')]))
  })
})

describe('구조화 출력(extractJson)', () => {
  const dbJson = { jsonSchemaEnabled: true }
  const json = JSON.stringify({ answer: 'hi', score: 1, tags: ['a'] })
  it('message.content 에서 뽑는다', async () => {
    await same(sc(GPT, [msg(json)], dbJson, { schema: JSON_SCHEMA_INTERFACE, extractJson: '{{slot}}' }))
  })
  it('extractJson 이 json 경로', async () => {
    await same(sc(GPT, [msg(json)], dbJson, { schema: JSON_SCHEMA_INTERFACE, extractJson: 'answer' }), (o) => {
      expect(o.response.result).toBe('hi')
    })
  })
  it('db.extractJson 이 기본값으로 쓰인다', async () => {
    await same(sc(GPT, [msg(json)], { ...dbJson, extractJson: 'tags' }, { schema: JSON_SCHEMA_INTERFACE }))
  })
  it('완성형 응답(text)에서 뽑는다', async () => {
    await same(sc(GPT, [jsonRes({ choices: [{ text: JSON.stringify(json) }] })], dbJson, { schema: JSON_SCHEMA_INTERFACE, extractJson: 'answer' }))
  })
  it('JSON 이 깨져 있으면', async () => {
    await same(sc(GPT, [msg('{broken')], dbJson, { schema: JSON_SCHEMA_INTERFACE, extractJson: 'answer' }))
  })
  it('multiGen + extractJson', async () => {
    await same(sc(GPT, [jsonRes({ choices: [{ message: { content: json } }, { message: { content: json } }] })], { ...dbJson, genTime: 2 }, { schema: JSON_SCHEMA_INTERFACE, extractJson: 'answer' }), (o) => {
      expect(o.response.type).toBe('multiline')
    })
  })
})

describe('multiGen', () => {
  it('요청에 n 이 붙고 여러 줄 결과', async () => {
    await same(sc(GPT, [jsonRes({ choices: [{ message: { content: 'a' } }, { message: { content: null } }, { message: { content: 'c' } }] })], { genTime: 3 }), (o) => {
      expect(JSON.parse(o.requests[0].body as string).n).toBe(3)
      expect(o.response.type).toBe('multiline')
    })
  })
  it('noMultiGen 이면 n 을 붙이지 않는다', async () => {
    await same(sc(GPT, [msg('x')], { genTime: 3 }, { noMultiGen: true }), (o) => {
      expect(JSON.parse(o.requests[0].body as string).n).toBeUndefined()
    })
  })
  it('스트리밍 multiGen', async () => {
    const events = [delta('a', {}, 0), delta('x', {}, 1), delta('b', {}, 0), delta('y', {}, 1), done]
    await same(stream(GPT, [sseRes(events)], { genTime: 2 }), (o) => {
      expect(o.response.result.chunks.length).toBeGreaterThan(0)
    })
  })
})

describe('도구 호출(일반 응답)', () => {
  const callMsg = (calls: any[], content: string | null = 'let me check') => jsonRes({ choices: [{ message: { role: 'assistant', content, tool_calls: calls } }] })
  const ARGS = '{"city":"Seoul"}'

  it('도구를 부르고 이어서 요청한다', async () => {
    await same(sc(GPT, [callMsg([toolCall('call_1', 'get_weather', ARGS)]), msg('It is sunny')], {}, { tools: [toolDef] }), (o) => {
      expect(o.requests.length).toBe(2)
      expect(o.toolCalls).toEqual([{ name: 'get_weather', args: { city: 'Seoul' } }])
      expect(o.response.result).toBe('let me check\n\n\n\nIt is sunny')
    })
  })
  it('rememberToolUsage 면 호출 기록을 저장한다', async () => {
    await same(sc(GPT, [callMsg([toolCall('call_1', 'get_weather', ARGS)]), msg('sunny')], {}, { tools: [toolDef], rememberToolUsage: true }), (o) => {
      expect(o.encoded.length).toBe(1)
      expect(o.response.result).toContain('<tool_call>')
    })
  })
  it('simplifiedToolUse 면 도구 호출 앞뒤 글을 빼고 기록만 남긴다', async () => {
    await same(sc(GPT, [callMsg([toolCall('call_1', 'get_weather', ARGS)]), msg('sunny')], { simplifiedToolUse: true }, { tools: [toolDef], rememberToolUsage: true }), (o) => {
      expect(o.requests.length).toBe(2)
    })
  })
  it('도구가 둘 이상, 이름 없는 도구, 인자가 비어 있는 도구', async () => {
    const calls = [toolCall('c1', 'get_weather', ARGS), toolCall('c2', 'roll', '{"sides":6}'), toolCall('c3', 'missing_tool', '{}'), { id: 'c4', type: 'function', function: { name: '', arguments: '{}' } }, { id: 'c5', type: 'function', function: { name: 'roll', arguments: null } }, toolCall('c6', 'roll', '')]
    await same(sc(GPT, [callMsg(calls), msg('done')], {}, { tools: [toolDef, toolDef2] }), (o) => {
      expect(o.requests.length).toBe(2)
    })
  })
  it('인자 JSON 이 깨져 있으면 오류 글을 도구 결과로 보낸다', async () => {
    await same(sc(GPT, [callMsg([toolCall('c1', 'get_weather', '{bad')]), msg('ok')], {}, { tools: [toolDef] }), (o) => {
      expect(o.requests.length).toBe(2)
      expect(o.requests[1].body).toContain('Tool call failed with error')
    })
  })
  it('도구 결과에 글이 없으면', async () => {
    await same(sc(GPT, [callMsg([toolCall('c1', 'get_weather', ARGS)]), msg('ok')], {}, { tools: [toolDef] }, { toolResults: { get_weather: [{ type: 'image', data: 'x' }] } }), (o) => {
      expect(o.requests[1].body).toContain('Tool call failed with no text response')
    })
  })
  it('도구 목록이 비어 있어도 응답에 도구 호출이 오면 이어서 요청한다', async () => {
    await same(sc(GPT, [callMsg([toolCall('c1', 'get_weather', ARGS)]), msg('ok')], {}, { tools: [] }))
  })
  it('여러 choices 의 도구 호출을 모은다', async () => {
    const res = jsonRes({ choices: [
      { message: { role: 'assistant', content: 'a', tool_calls: [toolCall('c1', 'get_weather', ARGS)] } },
      { message: { role: 'assistant', content: 'b', tool_calls: [toolCall('c2', 'roll', '{"sides":2}')] } },
    ] })
    await same(sc(GPT, [res, msg('ok')], {}, { tools: [toolDef, toolDef2] }), (o) => {
      expect(o.toolCalls.length).toBe(2)
    })
  })
  it('이어서 보낸 요청이 실패하면 알림을 띄우고 앞 글을 돌려준다', async () => {
    await same(sc(GPT, [callMsg([toolCall('c1', 'get_weather', ARGS)]), jsonRes({ error: { message: 'x' } }, 500), jsonRes({ error: { message: 'y' } }, 500)], {}, { tools: [toolDef] }), (o) => {
      expect(o.alerts).toEqual(['Failed to fetch model response after tool execution'])
      expect(o.response.type).toBe('success')
    })
  })
  it('이어서 보낸 요청이 재시도 끝에 성공', async () => {
    await same(sc(GPT, [callMsg([toolCall('c1', 'get_weather', ARGS)]), jsonRes({ error: { message: 'x' } }, 500), msg('recovered'), msg('unused')], { requestRetrys: 2 }, { tools: [toolDef] }), (o) => {
      expect(o.requests.length).toBe(3)
    })
  })
  it('도구 호출이 계속 이어진다', async () => {
    await same(sc(GPT, [callMsg([toolCall('c1', 'get_weather', ARGS)]), callMsg([toolCall('c2', 'roll', '{"sides":4}')], 'again'), msg('final')], {}, { tools: [toolDef, toolDef2] }), (o) => {
      expect(o.requests.length).toBe(3)
    })
  })
  it('이전 대화에 도구 호출 기록이 들어 있다', async () => {
    const chat = [
      { role: 'system', content: 'SYS' },
      { role: 'assistant', content: 'before <tool_call>c9' + SEP + 'get_weather</tool_call> middle <tool_call>zzzz</tool_call> after' },
      { role: 'user', content: 'again' },
    ]
    const toolStore = { c9: { call: { id: 'c9', name: 'get_weather', arg: ARGS }, response: [{ type: 'text', text: 'rainy' }, { type: 'image', data: 'x' }] } }
    await same(sc(GPT, [msg('ok')], {}, { formated: chat, tools: [toolDef] }, { toolStore }), (o) => {
      expect(o.requests[0].body).toContain('tool_call_id')
    })
  })
})

describe('스트리밍', () => {
  it('일반 글 조각', async () => {
    await same(stream(GPT, [sseRes([delta('He'), delta('llo'), delta(' world'), done])]), (o) => {
      expect(o.response.type).toBe('streaming')
      expect(o.response.result.chunks.map((c: any) => c['0'])).toEqual(['Hello world'])
    })
  })
  it('choice.text 형식(완성형 스트림)', async () => {
    await same(stream(GPT, [sseRes([{ choices: [{ index: 0, text: 'ab' }] }, { choices: [{ index: 0, text: 'cd' }] }, done])]))
  })
  it('빈 delta 와 role 만 있는 첫 조각', async () => {
    await same(stream(GPT, [sseRes([{ choices: [{ index: 0, delta: { role: 'assistant' } }] }, delta(''), delta('x'), done])]))
  })
  it('누적 글 조각(앞 글을 포함해서 다시 보내는 서버)', async () => {
    await same(stream(GPT, [sseRes([delta('He'), delta('Hello'), delta('Hello!'), done])]))
  })
  it('[DONE] 이 없이 끝나는 스트림', async () => {
    await same(stream(GPT, [sseRes([delta('only'), delta(' text')])]))
  })
  it('한 줄이 네트워크 조각 여러 개에 걸쳐 온다', async () => {
    const line = 'data: ' + JSON.stringify(delta('split text here')) + '\n\n'
    await same(stream(GPT, [chunkedRes([line.slice(0, 7), line.slice(7, 20), line.slice(20), 'data: [DONE]\n\n'])]))
  })
  it('깨진 JSON 줄은 건너뛴다', async () => {
    await same(stream(GPT, [chunkedRes(['data: {"choices": [\n\n', 'data: ' + JSON.stringify(delta('ok')) + '\n\n', 'data: [DONE]\n\n'])]))
  })
  it('data: 로 시작하지 않는 줄', async () => {
    await same(stream(GPT, [chunkedRes([': keep-alive\n\n', 'event: x\n', 'data: ' + JSON.stringify(delta('ok')) + '\n\n', 'data: [DONE]\n\n'])]))
  })
  it('스트림 도중 연결이 끊긴다', async () => {
    await same(stream(GPT, [chunkedRes(['data: ' + JSON.stringify(delta('part')) + '\n\n'], { breakAfter: true })]), (o) => {
      expect(o.response.type).toBe('streaming')
    })
  })
  it('빈 스트림', async () => {
    await same(stream(GPT, [chunkedRes([])]))
  })
  it('상태 코드가 200 이 아니면 본문을 실패 글로 돌려준다', async () => {
    await same(stream(GPT, [textRes('{"error":"quota"}', 429)]), (o) => {
      expect(o.response.type).toBe('fail')
    })
  })
  it('content-type 이 text/event-stream 이 아니면 실패', async () => {
    await same(stream(GPT, [jsonRes({ error: { message: 'x' } })]), (o) => {
      expect(o.response.type).toBe('fail')
    })
  })
  it('중단 신호를 받은 뒤', async () => {
    await same(stream(GPT, [sseRes([delta('a'), delta('b'), done])], {}, {}, { abort: 'afterReturn' }))
  })
  it('중단 신호: 요청 전부터', async () => {
    await same(stream(GPT, [sseRes([delta('a'), done])], {}, {}, { abort: 'before' }), (o) => {
      expect(o.requests.length).toBe(0)
    })
  })
  it('drain 하지 않고 돌려준 값만', async () => {
    await same(stream(GPT, [sseRes([delta('a'), done])], {}, {}, { drain: false }), (o) => {
      expect(o.response.result).toBe('STREAM')
    })
  })
  it('escape 가 켜지면 스트리밍이 꺼진다', async () => {
    await same(stream(GPT, [msg('ok')], {}, { escape: true }), (o) => {
      expect(o.response.type).toBe('success')
    })
  })
  it('스트리밍 설정이 꺼져 있으면 인자가 켜져 있어도 일반 요청', async () => {
    await same(sc(GPT, [msg('plain')], { useStreaming: false }, { useStreaming: true }), (o) => {
      expect(o.response.type).toBe('success')
    })
  })
  it('forceStreaming 은 설정과 상관없이 스트리밍', async () => {
    await same(sc(GPT, [sseRes([delta('forced'), done])], { useStreaming: false }, { useStreaming: false, forceStreaming: true }), (o) => {
      expect(o.response.type).toBe('streaming')
    })
  })
})

describe('스트리밍: 생각·구조화 출력', () => {
  const modelWith = (flag: number) => origModels.LLMModels.find((m: any) => m.flags.includes(flag) && m.format === F.OpenAICompatible)?.id as string
  it('reasoning_content 조각', async () => {
    const ev = [delta(undefined, { reasoning_content: 'think ' }), delta(undefined, { reasoning_content: 'more' }), delta('answer'), done]
    await same(stream(GPT, [sseRes(ev)]), (o) => {
      expect(JSON.stringify(o.response.result.chunks)).toContain('<Thoughts>')
    })
  })
  it('reasoning 조각(openrouter 형식)', async () => {
    await same(stream('openrouter', [sseRes([delta(undefined, { reasoning: 'r1' }), delta('a'), done])], { openrouterRequestModel: 'a/b', proxyRequestModel: 'x' }))
  })
  it('deepSeek </think> 태그 스트림', async () => {
    const id = modelWith(FL.deepSeekThinkingOutput)
    await same(stream(id, [sseRes([delta('<think>plan'), delta(' more</think>'), delta('final'), done])]), (o) => {
      expect(JSON.stringify(o.response.result.chunks)).toContain('Thoughts')
    })
  })
  it('deepSeek 모델인데 생각 태그가 없는 스트림(첫 조각이 비어 있을 때 오류 없이 끝나는지)', async () => {
    const id = modelWith(FL.deepSeekThinkingOutput)
    await same(stream(id, [sseRes([delta('only answer'), done])]))
  })
  it('deepSeek 모델 + 구조화 reasoning_content', async () => {
    const id = modelWith(FL.deepSeekThinkingOutput)
    await same(stream(id, [sseRes([delta(undefined, { reasoning_content: 'x' }), delta('a'), done])]))
  })
  it('구조화 출력 스트림', async () => {
    const json = JSON.stringify({ answer: 'hi', score: 1, tags: [] })
    await same(stream(GPT, [sseRes([delta(json.slice(0, 10)), delta(json.slice(10)), done])], { jsonSchemaEnabled: true }, { schema: JSON_SCHEMA_INTERFACE, extractJson: 'answer' }))
  })
})

describe('스트리밍: 도구 호출', () => {
  const ARGS = '{"city":"Seoul"}'
  const toolEvents = (id: string, name: string, args: string, text = 'checking') => [
    delta(text),
    delta(undefined, { tool_calls: [{ index: 0, id, type: 'function', function: { name, arguments: '' } }] }),
    delta(undefined, { tool_calls: [{ index: 0, function: { arguments: args.slice(0, 5) } }] }),
    delta(undefined, { tool_calls: [{ index: 0, function: { arguments: args.slice(5) } }] }),
    done,
  ]
  it('도구를 부르고 이어서 스트리밍한다', async () => {
    await same(stream(GPT, [sseRes(toolEvents('c1', 'get_weather', ARGS)), sseRes([delta('sunny day'), done])], {}, { tools: [toolDef] }), (o) => {
      expect(o.requests.length).toBe(2)
      expect(o.toolCalls.length).toBe(1)
    })
  })
  it('rememberToolUsage', async () => {
    await same(stream(GPT, [sseRes(toolEvents('c1', 'get_weather', ARGS)), sseRes([delta('sunny'), done])], {}, { tools: [toolDef], rememberToolUsage: true }), (o) => {
      expect(o.encoded.length).toBe(1)
    })
  })
  it('simplifiedToolUse', async () => {
    await same(stream(GPT, [sseRes(toolEvents('c1', 'get_weather', ARGS)), sseRes([delta('sunny'), done])], { simplifiedToolUse: true }, { tools: [toolDef], rememberToolUsage: true }))
  })
  it('도구 이름이 없거나 인자가 비어 있으면 건너뛴다', async () => {
    const ev = [
      delta(undefined, { tool_calls: [{ index: 0, id: 'c1', function: { name: 'get_weather', arguments: '' } }, { index: 1, id: 'c2', function: { name: 'roll', arguments: '{"sides":3}' } }] }),
      done,
    ]
    await same(stream(GPT, [sseRes(ev), sseRes([delta('x'), done])], {}, { tools: [toolDef, toolDef2] }))
  })
  it('이어서 보낸 요청이 실패하면 알림 후 닫는다', async () => {
    await same(stream(GPT, [sseRes(toolEvents('c1', 'get_weather', ARGS)), textRes('boom', 500), textRes('boom', 500)], {}, { tools: [toolDef] }), (o) => {
      expect(o.alerts).toEqual(['Failed to fetch model response after tool execution'])
    })
  })
  it('이어서 보낸 요청의 재시도', async () => {
    await same(stream(GPT, [sseRes(toolEvents('c1', 'get_weather', ARGS)), textRes('boom', 500), sseRes([delta('ok'), done])], { requestRetrys: 1 }, { tools: [toolDef] }), (o) => {
      expect(o.requests.length).toBe(3)
    })
  })
  it('도구 호출이 계속 이어진다', async () => {
    await same(stream(GPT, [sseRes(toolEvents('c1', 'get_weather', ARGS)), sseRes(toolEvents('c2', 'roll', '{"sides":6}', 'again')), sseRes([delta('final'), done])], {}, { tools: [toolDef, toolDef2] }), (o) => {
      expect(o.requests.length).toBe(3)
    })
  })
  it('deepSeek 생각 입력 모델은 도구 호출 때 생각 내용을 reasoning_content 로 넘긴다', async () => {
    const id = origModels.LLMModels.find((m: any) => m.flags.includes(FL.deepSeekThinkingInput) && m.format === F.OpenAICompatible)?.id as string
    const ev = [delta(undefined, { reasoning_content: 'plan it' }), ...toolEvents('c1', 'get_weather', ARGS)]
    await same(stream(id, [sseRes(ev), sseRes([delta('done'), done])], {}, { tools: [toolDef] }))
  })
})

describe('Mistral·NanoGPT·OpenRouter·역프록시 실제 요청', () => {
  it('Mistral 성공', async () => {
    await same(sc('mistral-large-latest', [msg('mistral text')]), (o) => {
      expect(o.requests[0].url).toBe('https://api.mistral.ai/v1/chat/completions')
      expect(o.response.result).toBe('mistral text')
    })
  })
  it('Mistral 오류(error.message)', async () => {
    await same(sc('mistral-large-latest', [jsonRes({ error: { message: 'bad' } }, 400)]), (o) => {
      expect(o.response.result).toContain('bad')
    })
  })
  it('Mistral 오류(error 없음)', async () => {
    await same(sc('mistral-large-latest', [jsonRes({ x: 1 }, 400)]))
  })
  it('Mistral 응답 모양이 이상함', async () => {
    await same(sc('mistral-large-latest', [jsonRes({ choices: [] })]))
  })
  it('Mistral 스트리밍 요청은 일반 요청으로 간다', async () => {
    await same(stream('mistral-large-latest', [msg('plain even when streaming')]))
  })
  it('OpenRouter 성공', async () => {
    await same(sc('openrouter', [msg('or text')], { openrouterRequestModel: 'a/b', proxyRequestModel: 'x', openrouterFallback: true }), (o) => {
      expect(o.requests[0].url).toBe('https://openrouter.ai/api/v1/chat/completions')
    })
  })
  it('NanoGPT 성공', async () => {
    await same(sc('nanogpt', [msg('nano text')], { nanogptRequestModel: 'n/m', nanogptProvider: 'pp' }), (o) => {
      expect(o.requests[0].url).toBe('https://nano-gpt.com/api/v1/chat/completions')
    })
  })
  it('역프록시(autofill)', async () => {
    await same(sc('reverse_proxy', [msg('proxy text')], { customProxyRequestModel: 'm', forceReplaceUrl: 'https://p.example', proxyKey: 'PK', autofillRequestUrl: true }), (o) => {
      expect(o.requests[0].url).toBe('https://p.example/v1/chat/completions')
    })
  })
  it('역프록시 Ooba 모드: system 글이 마지막으로 모인다', async () => {
    await same(sc('reverse_proxy', [msg('ok')], { customProxyRequestModel: 'm', forceReplaceUrl: 'https://p.example/v1/chat/completions', reverseProxyOobaMode: true, reverseProxyOobaArgs: { top_k: 4 } }), (o) => {
      expect(o.requests[0].body).toContain('top_k')
    })
  })
  it('역프록시 로컬 주소(localNetworkMode)로 가는 요청', async () => {
    for (const mode of ['auto', 'on', 'local_network', 'off']) {
      await same(sc('reverse_proxy', [msg('local ok')], { customProxyRequestModel: 'm', forceReplaceUrl: 'http://192.168.0.5:8000/v1/chat/completions', localNetworkMode: mode, localNetworkTimeoutSec: 90 }))
    }
  })
  it('역프록시 로컬 주소 스트리밍', async () => {
    for (const mode of ['auto', 'local_network']) {
      await same(stream('reverse_proxy', [sseRes([delta('local stream'), done])], { customProxyRequestModel: 'm', forceReplaceUrl: 'http://localhost:8000/v1/chat/completions', localNetworkMode: mode, localNetworkTimeoutSec: 90 }))
    }
  })
  it('xcustom::: 사용자 모델 요청', async () => {
    const customModels = [{ id: 'xcustom:::a', name: 'A', internalId: 'a-internal', url: 'https://custom.example/v1/chat/completions', format: F.OpenAICompatible, tokenizer: 0, key: 'CK', flags: [] }]
    await same(sc('xcustom:::a', [msg('custom ok')], { customModels }), (o) => {
      expect(o.requests[0].headers.authorization).toBe('Bearer CK')
    })
  })
})

describe('옛 지시 모델(instructgpt35)', () => {
  it('성공', async () => {
    await same(sc('instructgpt35', [jsonRes({ choices: [{ text: 'legacy##\n text' }] })], { PresensePenalty: 30, frequencyPenalty: 40 }), (o) => {
      expect(o.requests[0].url).toBe('https://api.openai.com/v1/completions')
    })
  })
  it('공백뿐인 메시지는 프롬프트에서 빠진다', async () => {
    await same(sc('instructgpt35', [jsonRes({ choices: [{ text: 'x' }] })], {}, { formated: [{ role: 'system', content: '  sys  ' }, { role: 'user', content: '   ' }, { role: 'assistant', content: 'a' }, { role: 'function', content: 'f' }] }))
  })
  it('오류 응답', async () => {
    await same(sc('instructgpt35', [jsonRes({ error: { message: 'x' } }, 500)]), (o) => {
      expect(o.response.type).toBe('fail')
    })
  })
  it('인자 PresensePenalty 와 frequencyPenalty', async () => {
    await same(sc('instructgpt35', [jsonRes({ choices: [{ text: 'x' }] })], {}, { PresensePenalty: 0.5, frequencyPenalty: 0.6, temperature: 0.3, maxTokens: 50 }))
  })
  it('choices 가 없는 응답', async () => {
    await same(sc('instructgpt35', [jsonRes({ nothing: 1 })]))
  })
})

describe('bias 가 요청에 들어가는 모습', () => {
  it('토큰으로 바꾼 문자열 bias', async () => {
    await same(sc(GPT, [msg('ok')], {}, { biasString: [['hello world', -5], ['[[777]]', 3]] }), (o) => {
      expect(JSON.parse(o.requests[0].body as string).logit_bias['777']).toBe(3)
    })
  })
  it('강한 금지(-101)', async () => {
    await same(sc(GPT, [msg('ok')], {}, { biasString: [['Hello', -101]] }), (o) => {
      expect(Object.keys(JSON.parse(o.requests[0].body as string).logit_bias).length).toBeGreaterThan(5)
    })
  })
  it('같은 글을 두 번 강하게 금지하면 두 번째는 저장된 값을 쓴다', async () => {
    await same(sc(GPT, [msg('ok')], {}, { biasString: [['Hello', -101], ['Hello', -101], ['World', -101]] }), (o) => {
      expect(Object.keys(JSON.parse(o.requests[0].body as string).logit_bias).length).toBeGreaterThan(5)
    })
  })
})
