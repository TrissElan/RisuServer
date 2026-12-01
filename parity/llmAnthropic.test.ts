// Anthropic 계열 요청 교차 확인: 원본(reference/src/ts/process/request/anthropic.ts)을 requestChatDataMain 으로 그대로 실행해
// 이 프로젝트(src/engine/llm/request/anthropic)와 바깥으로 나가는 요청, 요청 횟수·순서, 돌려받은 결과를 비교한다.
// 가짜로 바꾸는 것은 바깥 세계뿐이다(parity/helpers/llmProvidersNet.ts 와 llmProvidersRun.ts 의 머리말 참고).
// AWS 서명은 같은 시각(고정)·같은 키로 같은 서명이 나오는지 요청 머리(Authorization, X-Amz-Date)로 비교한다.
// 비교 항목: 바깥 서버가 받는 요청(주소·메서드·머리·본문 글 — JSON 은 글 그대로라서 값과 키 순서 둘 다), 요청 횟수와 순서,
// 반환값(성공·실패·스트림 조각의 내용과 순서), 도구 호출, 도구 호출 기록 저장, 관찰자 등록, 본문 가로채기 호출.
import { describe, expect, it, vi } from 'vitest'
import {
  JSON_SCHEMA_INTERFACE, PNG_DATA, JPEG_DATA,
  chatCache, chatEmptySystem, chatMultimodal, chatNoSystem, chatPlain, chatSameRole, chatStartsWithAssistant, chatSystemOnly, chatWithToolCall, toolDef, toolDef2,
} from './fixtures/llmProvidersChats'
import { chunkedRes, jsonRes, sseRes, textRes } from './helpers/llmProvidersNet'
import type { Responder } from './helpers/llmProvidersNet'
import { describeOutcome, runBoth } from './helpers/llmProvidersRun'
import type { ProviderScenario } from './helpers/llmProvidersRun'

const origModels: any = await import('src/ts/model/modellist')
const F = origModels.LLMFormat

async function same(sc: ProviderScenario): Promise<any> {
  const { original, project } = await runBoth(sc)
  expect(describeOutcome(project)).toEqual(describeOutcome(original))
  return original
}

const AKEY = { claudeAPIKey: 'sk-ant-test', proxyKey: 'PROXYKEY' }
const BEDROCK_KEY = 'AKIDEXAMPLE:SECRETKEYEXAMPLE:us-east-1'

function pv(model: string, formated: any[], over: Partial<ProviderScenario> = {}, argOver: Record<string, any> = {}, db: Record<string, any> = {}): ProviderScenario {
  const bedrock = model.startsWith('anthropic.')
  return {
    name: model,
    model,
    db: { ...AKEY, ...(bedrock ? { claudeAPIKey: BEDROCK_KEY } : {}), ...db },
    arg: { formated, bias: [], useStreaming: false, previewBody: true, ...argOver },
    ...over,
  }
}

function net(model: string, formated: any[], responses: ProviderScenario['responses'], over: Partial<ProviderScenario> = {}, argOver: Record<string, any> = {}, db: Record<string, any> = {}): ProviderScenario {
  return pv(model, formated, { responses, ...over }, { previewBody: false, ...argOver }, db)
}

const msg = (...content: any[]) => ({ content, role: 'assistant', type: 'message' })
const text = (t: string) => ({ type: 'text', text: t })

// ------------------------------------------------------------------ 모든 모델의 요청 본문
const claudeFormats = [F.Anthropic, F.AnthropicLegacy, F.AWSBedrockClaude, F.NanoGPTMessages]
const claudeModelIds: string[] = []
for (const m of origModels.LLMModels) {
  if (claudeFormats.includes(m.format) && !claudeModelIds.includes(m.id)) claudeModelIds.push(m.id)
}

describe('Anthropic·Bedrock 모든 모델의 요청 본문(previewBody)', () => {
  it('모델 목록에 Claude 계열이 있다', () => {
    expect(claudeModelIds.length).toBeGreaterThan(20)
    expect(claudeModelIds.some((id) => id.startsWith('anthropic.'))).toBe(true)
  })
  for (const id of claudeModelIds) {
    it(id, async () => {
      const o = await same(pv(id, chatPlain, {}, { tools: id.startsWith('anthropic.') ? undefined : [toolDef] }))
      expect(o.response.type).toBe('success')
    })
  }
})

describe('Anthropic 요청 본문 변형', () => {
  const sonnet45 = 'claude-sonnet-4-5-20250929'
  const opus46 = 'claude-opus-4-6'
  const opus47 = 'claude-opus-4-7'
  const opus48 = 'claude-opus-4-8'
  const opus5 = 'claude-opus-5'
  const s37 = 'claude-3-7-sonnet-20250219'
  const h35 = 'claude-3-5-haiku-20241022'

  describe('채팅 변환', () => {
    const chats: [string, any[]][] = [
      ['기본', chatPlain],
      ['시스템 없음', chatNoSystem],
      ['시스템만(Start 삽입)', chatSystemOnly],
      ['빈 시스템', chatEmptySystem],
      ['같은 역할 이어짐·중간 시스템·function 역할', chatSameRole],
      ['어시스턴트로 시작(Start 삽입)', chatStartsWithAssistant],
      ['멀티모달', chatMultimodal],
      ['캐시 지점', chatCache],
    ]
    for (const [label, chat] of chats) {
      for (const model of [sonnet45, opus5, 'claude-2.1', 'anthropic.claude-sonnet-4-5-20250929-v1:0']) {
        it(`${label} / ${model}`, async () => { await same(pv(model, chat)) })
      }
    }
    it('캐시 지점 + claude1HourCaching', async () => {
      await same(pv(sonnet45, chatCache, {}, {}, { claude1HourCaching: true }))
      await same(pv(sonnet45, [{ role: 'user', content: 'x', cachePoint: true }, { role: 'user', content: 'y', cachePoint: true, multimodals: [{ type: 'image', base64: PNG_DATA }] }], {}, {}, { claude1HourCaching: true }))
    })
    it('멀티모달이 같은 역할 이어 붙이기와 섞인다(이미지 여러 장, 오디오는 건너뜀)', async () => {
      const chat = [
        { role: 'user', content: 'a' },
        { role: 'user', content: 'b', multimodals: [{ type: 'image', base64: PNG_DATA }, { type: 'audio', base64: 'data:audio/wav;base64,AAAA' }] },
        { role: 'user', content: 'c', multimodals: [{ type: 'image', base64: JPEG_DATA }] },
        { role: 'assistant', content: 'd', multimodals: [{ type: 'image', base64: PNG_DATA }] },
        { role: 'assistant', content: 'e' },
      ]
      await same(pv(sonnet45, chat))
    })
  })

  describe('도구 호출 되살리기·도구 선언', () => {
    const store = {
      ID1: { call: { id: 'ID1', name: 'get_weather', arg: { city: 'Seoul' } }, response: [{ type: 'text', text: 'sunny' }, { type: 'image', data: 'AAA', mimeType: 'image/png' }, { type: 'audio', data: 'BBB', mimeType: 'audio/wav' }] },
      ID2: { call: { id: 'ID2', name: 'roll', arg: { sides: 6 } }, response: [{ type: 'text', text: '4' }] },
    }
    it('도구 선언', async () => { await same(pv(sonnet45, chatPlain, {}, { tools: [toolDef, toolDef2] })) })
    it('도구 호출 글을 tool_use·tool_result 로 되살린다', async () => {
      await same(pv(sonnet45, chatWithToolCall('ID1', 'get_weather'), { toolStore: store }, { tools: [toolDef] }))
    })
    it('저장소에 없는 id 의 도구 호출은 글에서 빼기만 한다', async () => {
      await same(pv(sonnet45, chatWithToolCall('NOPE', 'get_weather'), { toolStore: store }, { tools: [toolDef] }))
    })
    it('도구 호출이 한 글에 여러 번', async () => {
      const chat = [
        { role: 'system', content: 'SYS' },
        { role: 'user', content: 'go' },
        { role: 'assistant', content: 'a <tool_call>ID1\uF100get_weather</tool_call> b <tool_call>ID2\uF100roll</tool_call> c' },
        { role: 'user', content: 'end' },
      ]
      await same(pv(sonnet45, chat, { toolStore: store }, { tools: [toolDef, toolDef2] }))
    })
    it('역프록시(문자열 본문)에서의 도구 호출', async () => {
      await same(pv('reverse_proxy', chatWithToolCall('ID1', 'get_weather'), { toolStore: store }, { tools: [toolDef] }, { customAPIFormat: F.Anthropic, forceReplaceUrl: 'https://rp.example/v1/messages', customProxyRequestModel: 'rp-model', autofillRequestUrl: false }))
    })
  })

  describe('생성 매개변수·생각 설정', () => {
    const cases: [string, Record<string, any>][] = [
      ['기본', {}],
      ['온도 0', { temperature: 0 }],
      ['온도 200', { temperature: 200 }],
      ['온도 -1000', { temperature: -1000 }],
      ['top_p 0, top_k 0', { top_p: 0, top_k: 0 }],
      ['top_p 1, top_k 100', { top_p: 1, top_k: 100 }],
      ['생각 토큰 0', { thinkingTokens: 0 }],
      ['생각 토큰 1024', { thinkingTokens: 1024 }],
      ['생각 토큰 -1', { thinkingTokens: -1 }],
      ['thinkingType off', { thinkingType: 'off', thinkingTokens: 2048 }],
      ['thinkingType adaptive', { thinkingType: 'adaptive', thinkingTokens: 2048 }],
      ['thinkingType adaptive effort low', { thinkingType: 'adaptive', adaptiveThinkingEffort: 'low' }],
      ['thinkingType adaptive effort xhigh', { thinkingType: 'adaptive', adaptiveThinkingEffort: 'xhigh' }],
      ['thinkingType adaptive effort 없음', { thinkingType: 'adaptive', adaptiveThinkingEffort: undefined }],
      ['thinkingType budget', { thinkingType: 'budget', thinkingTokens: 4096 }],
      ['claudeRetrivalCaching', { claudeRetrivalCaching: true }],
      ['usePlainFetch', { usePlainFetch: true }],
      ['claude1HourCaching(베타 머리)', { claude1HourCaching: true }],
    ]
    for (const [label, db] of cases) {
      for (const model of [sonnet45, opus46, opus47, opus48, opus5, s37, h35, 'claude-2.1']) {
        it(`${label} / ${model}`, async () => { await same(pv(model, chatPlain, {}, { maxTokens: 2000 }, db)) })
      }
    }
    it('max_tokens 가 8192 를 넘으면 베타 머리', async () => {
      await same(pv(sonnet45, chatPlain, {}, { maxTokens: 8193 }))
      await same(pv(sonnet45, chatPlain, {}, { maxTokens: 8192 }, { claude1HourCaching: true }))
      await same(pv(sonnet45, chatPlain, {}, { maxTokens: 20000 }, { claude1HourCaching: true, additionalParams: [['header::Anthropic-Beta', 'custom-beta']], applyAdditionalParamsToAll: true }))
    })
    it('분리 매개변수', async () => {
      await same(pv(sonnet45, chatPlain, {}, {}, { seperateParametersEnabled: true, seperateParametersByModel: true, seperateParameters: { memory: {}, emotion: {}, translate: {}, otherAx: {}, overrides: { [sonnet45]: { temperature: 10, top_k: 3, top_p: 40, frequency_penalty: 0, presence_penalty: 0, thinking_tokens: 2000, reasoning_effort: 0 } } } }))
    })
  })

  describe('주소·키·추가 매개변수', () => {
    const rp = { customAPIFormat: F.Anthropic, customProxyRequestModel: 'rp-model' }
    for (const [label, url] of [
      ['v1 로 끝남', 'https://rp.example/v1'],
      ['v1/ 로 끝남', 'https://rp.example/v1/'],
      ['messages 로 끝남', 'https://rp.example/v1/messages'],
      ['messages/ 로 끝남', 'https://rp.example/v1/messages/'],
      ['/ 로 끝남', 'https://rp.example/'],
      ['그 밖', 'https://rp.example/api'],
    ] as const) {
      it(`역프록시 주소 보충: ${label}`, async () => {
        await same(pv('reverse_proxy', chatPlain, {}, {}, { ...rp, forceReplaceUrl: url, autofillRequestUrl: true }))
        await same(pv('reverse_proxy', chatPlain, {}, {}, { ...rp, forceReplaceUrl: url, autofillRequestUrl: false }))
      })
    }
    it('역프록시: 첫 글이 글이 아닌 채팅(이미지 포함)과 키', async () => {
      await same(pv('reverse_proxy', chatMultimodal, {}, {}, { ...rp, forceReplaceUrl: 'https://rp.example/v1', autofillRequestUrl: true }))
    })
    it('arg.customURL, arg.key', async () => {
      await same(pv(sonnet45, chatPlain, {}, { customURL: 'https://c.example/v1/messages', key: 'ARGKEY' }))
    })
    it('추가 매개변수(applyAdditionalParamsToAll)', async () => {
      await same(pv(sonnet45, chatPlain, {}, {}, {
        applyAdditionalParamsToAll: true,
        additionalParams: [['top_k', '5'], ['header::X-Test', 'abc'], ['metadata.user_id', '"u1"'], ['x', 'json::{"a": None}'], ['gone', '{{none}}'], ['', 'x']],
      }))
    })
    it('사용자 모델(xcustom) + 매개변수 줄', async () => {
      await same(pv('xcustom:::c1', chatPlain, {}, {}, {
        customModels: [{ id: 'xcustom:::c1', name: 'C1', internalId: 'claude-custom', url: 'https://c.example/v1/messages', key: 'CKEY', format: F.Anthropic, flags: [origModels.LLMFlags.hasImageInput], tokenizer: 0, params: 'foo=1\nheader::X-Y=z' }],
      }))
    })
    it('Ollama 클라우드(Anthropic 형식)', async () => {
      await same(pv('ollama-cloud', chatPlain, {}, {}, { ollamaRequestFormat: F.Anthropic, ollamaCloudModel: 'gpt-oss', ollamaApiKey: 'OKEY' }))
    })
    it('Ollama 클라우드 + 스트리밍 + 배치 설정(배치는 쓰지 않는다)', async () => {
      await same(pv('ollama-cloud', chatPlain, {}, { useStreaming: true }, { ollamaRequestFormat: F.Anthropic, ollamaCloudModel: 'gpt-oss', ollamaApiKey: 'OKEY', claudeBatching: true, useStreaming: true }))
    })
    it('스트리밍 본문', async () => { await same(pv(sonnet45, chatPlain, {}, { useStreaming: true }, { useStreaming: true })) })
    it('도구 + schema 는 본문에 영향이 없다', async () => { await same(pv(sonnet45, chatPlain, {}, { tools: [toolDef], schema: JSON_SCHEMA_INTERFACE })) })
  })

  describe('Bedrock', () => {
    const ids = [
      'anthropic.claude-opus-4-6-v1',
      'anthropic.claude-opus-4-5-20251101-v1:0',
      'anthropic.claude-3-5-sonnet-20241022-v2:0',
      'anthropic.claude-3-5-sonnet-20240620-v1:0',
    ]
    for (const id of ids) {
      it(`${id}: 서명된 머리`, async () => {
        await same(pv(id, chatPlain))
        await same(pv(id, chatPlain, {}, {}, { thinkingTokens: 2048 }))
        await same(pv(id, chatPlain, {}, { maxTokens: 9000 }, { thinkingType: 'budget', thinkingTokens: 4096, top_k: 5, top_p: 70 }))
      })
    }
    it('다른 시각이면 서명이 달라진다(시각을 바꿔도 두 쪽이 같다)', async () => {
      await same(pv(ids[0], chatPlain, { nowMs: Date.UTC(2031, 0, 2, 3, 4, 5) }))
    })
    // 고정 시각·고정 키의 서명 머리 전체를 고정 문자열로 단언한다. 기대값은 원본(reference/src/ts/process/request/anthropic.ts:406-561)을 실행해 얻은 값이다.
    // 같은 값을 src/engine/llm/request/anthropic/anthropic.test.ts 의 Bedrock 시험도 단언한다.
    it('고정 시각·고정 키의 본문과 서명(Authorization)을 고정 문자열로 단언한다', async () => {
      const original = await same(pv('anthropic.claude-3-5-sonnet-20240620-v1:0', chatPlain, { nowMs: Date.UTC(2023, 10, 14, 22, 13, 20) }, { key: 'AKID:SECRET:us-east-1' }))
      const preview = JSON.parse(original.response.result)
      expect(JSON.stringify(preview.body)).toBe('{"messages":[{"role":"user","content":[{"type":"text","text":"Hello there."}]},{"role":"assistant","content":[{"type":"text","text":"Hi! How can I help?"}]},{"role":"user","content":[{"type":"text","text":"Tell me a story."}]}],"system":"You are a helpful roleplay partner.","max_tokens":500,"temperature":0.8,"top_k":0,"top_p":1,"anthropic_version":"bedrock-2023-05-31"}')
      expect(preview.headers.authorization).toBe('AWS4-HMAC-SHA256 Credential=AKID/20231114/us-east-1/bedrock/aws4_request, SignedHeaders=accept;content-type;host;x-amz-content-sha256;x-amz-date, Signature=2b8e07ba6d4f5456605353f02cb9c68461511b445c68e235a01d38d4365cb17a')
    })
    it('키 형식이 틀리면 던진다', async () => {
      await same(pv(ids[0], chatPlain, {}, {}, { claudeAPIKey: 'nocolons' }))
      await same(pv(ids[0], chatPlain, {}, { key: 'a:b' }))
      await same(pv(ids[0], chatPlain, {}, { key: 'AK:SK:eu-west-1' }))
    })
    it('추가 매개변수·머리', async () => {
      await same(pv(ids[0], chatPlain, {}, {}, { applyAdditionalParamsToAll: true, additionalParams: [['top_k', '9'], ['header::X-Extra', 'v']] }))
    })
    it('시스템 없는 채팅, 도구 호출 되살리기', async () => {
      await same(pv(ids[0], chatNoSystem))
    })
  })
})

// ------------------------------------------------------------------ 일반 응답
describe('Anthropic 일반 응답', () => {
  const sonnet45 = 'claude-sonnet-4-5-20250929'
  it('성공', async () => { await same(net(sonnet45, chatPlain, [jsonRes(msg(text('hello back')))])) })
  it('성공: 글이 여러 블록', async () => { await same(net(sonnet45, chatPlain, [jsonRes(msg(text('A'), text('B')))])) })
  it('생각 블록·redacted 블록', async () => {
    await same(net(sonnet45, chatPlain, [jsonRes(msg({ type: 'thinking', thinking: 'hmm' }, { type: 'thinking', thinking: ' more' }, { type: 'redacted_thinking', data: 'x' }, text('answer')))]))
    await same(net(sonnet45, chatPlain, [jsonRes(msg({ type: 'thinking', thinking: 'only thinking' }))]))
    await same(net(sonnet45, chatPlain, [jsonRes(msg({ type: 'thinking' }, text('t')))]))
  })
  it('빈 content', async () => { await same(net(sonnet45, chatPlain, [jsonRes({ content: [] })])) })
  it('content 없음', async () => { await same(net(sonnet45, chatPlain, [jsonRes({ id: 'x' })])) })
  it('오류 객체 응답', async () => { await same(net(sonnet45, chatPlain, [jsonRes({ type: 'error', error: { type: 'invalid_request_error', message: 'bad' } })])) })
  it('오류 응답(overloaded)', async () => {
    const o = await same(net(sonnet45, chatPlain, [jsonRes({ type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } }, 529)]))
    expect(o.response.failByServerError).toBe(true)
  })
  it('상태 오류 + JSON 본문', async () => { await same(net(sonnet45, chatPlain, [jsonRes({ error: { message: 'rate' } }, 429)])) })
  it('상태 오류 + HTML 본문', async () => { await same(net(sonnet45, chatPlain, [textRes('<!DOCTYPE html><html></html>', 502)])) })
  it('상태 오류 + 글 본문', async () => { await same(net(sonnet45, chatPlain, [textRes('upstream down', 503)])) })
  it('깨진 JSON(200)', async () => { await same(net(sonnet45, chatPlain, [textRes('{"content": [', 200)])) })
  it('네트워크 오류는 오류 값으로 돌려준다', async () => { await same(net(sonnet45, chatPlain, [() => { throw new TypeError('fetch failed') }])) })
  it('jsonSchemaEnabled + extractJson', async () => {
    await same(net(sonnet45, chatPlain, [jsonRes(msg(text('{"answer":"A1"}')))], {}, { extractJson: 'answer' }, { jsonSchemaEnabled: true, jsonSchema: JSON_SCHEMA_INTERFACE }))
    await same(net(sonnet45, chatPlain, [jsonRes(msg(text('plain')))], {}, { extractJson: 'answer' }, { jsonSchemaEnabled: false, jsonSchema: JSON_SCHEMA_INTERFACE }))
  })
  it('본문 가로채기(anthropic_http)', async () => {
    const o = await same(net(sonnet45, chatPlain, [jsonRes(msg(text('x')))], { interceptors: 2 }))
    expect(o.interceptions.length).toBe(2)
  })
  it('claudeRetrivalCaching 이면 관찰자를 등록한다', async () => {
    const o = await same(net(sonnet45, chatPlain, [jsonRes(msg(text('x')))], {}, {}, { claudeRetrivalCaching: true }))
    expect(o.observer.length).toBe(1)
  })
  it('usePlainFetch 일 때 머리', async () => { await same(net(sonnet45, chatPlain, [jsonRes(msg(text('x')))], {}, {}, { usePlainFetch: true })) })
  it('역프록시 응답', async () => {
    await same(net('reverse_proxy', chatPlain, [jsonRes(msg(text('rp ok')))], {}, {}, { customAPIFormat: F.Anthropic, forceReplaceUrl: 'https://rp.example/v1', autofillRequestUrl: true, customProxyRequestModel: 'm' }))
  })
  it('Ollama 클라우드 응답(Authorization 머리)', async () => {
    await same(net('ollama-cloud', chatPlain, [jsonRes(msg(text('cloud ok')))], {}, {}, { ollamaRequestFormat: F.Anthropic, ollamaCloudModel: 'gpt-oss', ollamaApiKey: 'OKEY' }))
  })
  it('중단 신호 인자', async () => { await same(net(sonnet45, chatPlain, [jsonRes(msg(text('x')))], { withAbortSignal: true })) })

  describe('도구 호출 반복', () => {
    const toolUse = (id: string, name: string, input: any) => ({ type: 'tool_use', id, name, input })
    const argTools = { tools: [toolDef, toolDef2] }
    const first = jsonRes(msg(text('checking'), toolUse('tu1', 'get_weather', { city: 'Seoul' })))
    const final = jsonRes(msg(text('sunny')))
    it('도구를 부르고 다시 요청한다', async () => {
      const o = await same(net(sonnet45, chatPlain, [first, final], {}, argTools))
      expect(o.requests.length).toBe(2)
      expect(o.toolCalls.length).toBe(1)
    })
    it('rememberToolUsage: additionalOutput 에 기록을 붙인다', async () => {
      await same(net(sonnet45, chatPlain, [first, final], {}, { ...argTools, rememberToolUsage: true }))
    })
    it('도구 결과가 이미지·오디오·글', async () => {
      await same(net(sonnet45, chatPlain, [first, final], { toolResults: { get_weather: [{ type: 'text', text: 'ok' }, { type: 'image', data: 'AAA', mimeType: 'image/png' }, { type: 'audio', data: 'BBB', mimeType: 'audio/wav' }] } }, argTools))
    })
    it('도구 호출이 여러 개 + 재귀', async () => {
      await same(net(sonnet45, chatPlain, [
        jsonRes(msg(toolUse('a', 'get_weather', {}), toolUse('b', 'roll', { sides: 6 }))),
        jsonRes(msg(toolUse('c', 'roll', { sides: 20 }))),
        final,
      ], {}, { ...argTools, rememberToolUsage: true }))
    })
    it('역프록시(문자열 본문)에서 도구', async () => {
      await same(net('reverse_proxy', chatPlain, [first, final], {}, argTools, { customAPIFormat: F.Anthropic, forceReplaceUrl: 'https://rp.example/v1/messages', autofillRequestUrl: false, customProxyRequestModel: 'm' }))
    })
    it('도구 뒤 요청이 오류', async () => {
      await same(net(sonnet45, chatPlain, [first, jsonRes({ error: { message: 'boom' } }, 500)], {}, argTools))
    })
  })

  describe('Bedrock 응답', () => {
    const id = 'anthropic.claude-sonnet-4-5-20250929-v1:0'
    it('성공', async () => { await same(net(id, chatPlain, [jsonRes(msg(text('bedrock ok')))])) })
    it('생각 블록', async () => {
      await same(net(id, chatPlain, [jsonRes(msg({ type: 'thinking', thinking: 'hmm' }, { type: 'redacted_thinking' }, text('A'), { type: 'thinking', thinking: 'end' }))]))
    })
    it('오류 응답들', async () => {
      await same(net(id, chatPlain, [jsonRes({ message: 'denied' }, 403)]))
      await same(net(id, chatPlain, [jsonRes({ error: { type: 'x' } })]))
      await same(net(id, chatPlain, [jsonRes({ content: [] })]))
      await same(net(id, chatPlain, [jsonRes({})]))
    })
    it('jsonSchemaEnabled + extractJson', async () => {
      await same(net(id, chatPlain, [jsonRes(msg(text('{"answer":"A1"}')))], {}, { extractJson: 'answer' }, { jsonSchemaEnabled: true, jsonSchema: JSON_SCHEMA_INTERFACE }))
    })
    it('본문 가로채기(anthropic_bedrock), 서명 머리', async () => {
      const o = await same(net(id, chatPlain, [jsonRes(msg(text('x')))], { interceptors: 1 }))
      expect(o.requests[0].headers.authorization).toContain('AWS4-HMAC-SHA256')
      expect(o.requests[0].headers.authorization).toMatch(/Signature=[0-9a-f]{64}$/)
      expect(o.requests[0].headers['x-amz-date']).toBe('20250615T102030Z')
    })
    it('다른 시각', async () => { await same(net(id, chatPlain, [jsonRes(msg(text('x')))], { nowMs: Date.UTC(2030, 11, 31, 23, 59, 59) })) })
  })
})

// ------------------------------------------------------------------ 스트리밍
describe('Anthropic 스트리밍 응답', () => {
  const sonnet45 = 'claude-sonnet-4-5-20250929'
  const st = (chat: any[], responses: ProviderScenario['responses'], over: Partial<ProviderScenario> = {}, argOver: Record<string, any> = {}, db: Record<string, any> = {}) =>
    net(sonnet45, chat, responses, over, { useStreaming: true, ...argOver }, { useStreaming: true, ...db })
  const delta = (d: any) => ({ type: 'content_block_delta', index: 0, delta: d })
  const t = (s: string) => delta({ type: 'text_delta', text: s })
  const th = (s: string) => delta({ type: 'thinking_delta', thinking: s })

  it('글 조각', async () => { await same(st(chatPlain, [sseRes([{ type: 'message_start' }, t('Hel'), t('lo'), { type: 'message_stop' }])])) })
  it('delta.type 이 text / thinking / redacted_thinking', async () => {
    await same(st(chatPlain, [sseRes([delta({ type: 'thinking', thinking: 'a' }), delta({ type: 'redacted_thinking' }), delta({ type: 'text', text: 'b' }), th('c'), t('d')])]))
  })
  it('생각만 있다가 끝남', async () => { await same(st(chatPlain, [sseRes([th('only'), th(' more')])])) })
  it('조각 경계에서 잘린 이벤트', async () => {
    const a = `data: ${JSON.stringify(t('first'))}\n\ndata: ${JSON.stringify(t('second'))}\n\n`
    await same(st(chatPlain, [chunkedRes([a.slice(0, 15), a.slice(15, 70), a.slice(70)])]))
  })
  it('event: 줄과 깨진 JSON 이 섞인다', async () => {
    await same(st(chatPlain, [chunkedRes([`event: content_block_delta\ndata: ${JSON.stringify(t('x'))}\n\n`, 'data: {broken\n\n', `data: ${JSON.stringify(t('y'))}\n\n`])]))
  })
  it('error 이벤트', async () => {
    await same(st(chatPlain, [sseRes([t('a'), { type: 'error', error: { type: 'api_error', message: 'Internal' } }])]))
  })
  it('overload 오류 이벤트 + antiServerOverloads', async () => {
    await same(st(chatPlain, [sseRes([t('a'), { type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } }]), sseRes([t('retry ok')])], {}, {}, { antiServerOverloads: true }))
    await same(st(chatPlain, [sseRes([t('a'), { type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } }])], {}, {}, { antiServerOverloads: false }))
  })
  it('상태가 200 이 아니면 본문을 실패로 돌려준다', async () => { await same(st(chatPlain, [textRes('stream down', 500)])) })
  it('빈 응답', async () => { await same(st(chatPlain, [chunkedRes([])])) })
  it('스트림이 도중에 끊긴다', async () => {
    await same(st(chatPlain, [chunkedRes([`data: ${JSON.stringify(t('partial'))}\n\n`], { breakAfter: true })]))
  })
  it('본문 가로채기(anthropic_streaming), 역프록시, 관찰자', async () => {
    await same(st(chatPlain, [sseRes([t('x')])], { interceptors: 1 }))
    await same(st(chatPlain, [sseRes([t('x')])], {}, {}, { claudeRetrivalCaching: true }))
  })
  it('Ollama 클라우드 스트리밍', async () => {
    await same(net('ollama-cloud', chatPlain, [sseRes([t('x')])], {}, { useStreaming: true }, { useStreaming: true, ollamaRequestFormat: F.Anthropic, ollamaCloudModel: 'gpt-oss', ollamaApiKey: 'OKEY' }))
  })
  it('중단 신호 인자', async () => { await same(st(chatPlain, [sseRes([t('x')])], { withAbortSignal: true })) })
  it('읽는 도중 중단', async () => { await same(st(chatPlain, [sseRes([t('x'), t('y')])], { withAbortSignal: true, abortBeforeDrain: true })) })
})

// ------------------------------------------------------------------ 배치
describe('Anthropic 배치(claudeBatching)', () => {
  const sonnet45 = 'claude-sonnet-4-5-20250929'
  const bt = (responses: ProviderScenario['responses'], over: Partial<ProviderScenario> = {}, argOver: Record<string, any> = {}, db: Record<string, any> = {}) =>
    net(sonnet45, chatPlain, responses, { skipWaits: true, ...over }, argOver, { claudeBatching: true, ...db })
  const created = jsonRes({ id: 'batch_1', processing_status: 'in_progress' })
  const ended = jsonRes({ processing_status: 'ended' })
  const inProgress = jsonRes({ processing_status: 'in_progress' })
  const line = (o: any) => JSON.stringify(o)
  const succeeded = (...content: any[]) => textRes([line({ custom_id: 'x', result: { type: 'succeeded', message: { content } } })].join('\n'))

  it('본문(previewBody)은 배치 전의 일반 본문이다', async () => {
    await same(pv(sonnet45, chatPlain, {}, { useStreaming: true }, { claudeBatching: true, useStreaming: true }))
  })
  it('성공: 만들기 → 상태 확인 → 결과', async () => {
    const o = await same(bt([created, ended, succeeded(text('batch ok'))]))
    expect(o.requests.length).toBe(3)
  })
  it('성공: 상태가 몇 번 진행 중이다가 끝남', async () => {
    await same(bt([created, inProgress, inProgress, ended, succeeded(text('later'))]))
  })
  it('성공: 생각 블록과 redacted 블록', async () => {
    await same(bt([created, ended, succeeded({ type: 'thinking', thinking: 'hmm' }, { type: 'redacted_thinking' }, text('A'), { type: 'thinking', thinking: 't2' })]))
  })
  it('스트리밍 인자가 켜져 있어도 본문의 stream 을 뺀다', async () => {
    await same(bt([created, ended, succeeded(text('x'))], {}, { useStreaming: true }, { useStreaming: true }))
  })
  it('결과에 깨진 줄과 빈 줄이 섞인다', async () => {
    await same(bt([created, ended, textRes(['', 'not json', line({ result: { type: 'succeeded', message: { content: [text('ok')] } } })].join('\n'))]))
  })
  it('errored 결과', async () => {
    await same(bt([created, ended, textRes(line({ result: { type: 'errored', error: { error: { type: 'invalid_request_error', message: 'bad' } } } }))]))
    await same(bt([created, ended, textRes(line({ result: { type: 'errored', error: { type: 'x' } } }))]))
  })
  it('canceled / expired 결과', async () => {
    await same(bt([created, ended, textRes(line({ result: { type: 'canceled' } }))]))
    await same(bt([created, ended, textRes(line({ result: { type: 'expired' } }))]))
  })
  it('만들기 요청이 실패한다', async () => {
    await same(bt([textRes('create failed', 500)]))
  })
  it('id 가 없다', async () => { await same(bt([jsonRes({ processing_status: 'x' })])) })
  it('상태 확인이 실패한다', async () => { await same(bt([created, textRes('status failed', 500)])) })
  it('결과 요청이 실패한다', async () => { await same(bt([created, ended, textRes('results failed', 500)])) })
  it('본문 가로채기: 만들기·상태·결과 각각의 이름', async () => {
    await same(bt([created, ended, succeeded(text('x'))], { interceptors: 1 }))
  })
  it('역프록시 배치 주소', async () => {
    await same(net('reverse_proxy', chatPlain, [created, ended, succeeded(text('x'))], { skipWaits: true }, {}, { claudeBatching: true, customAPIFormat: F.Anthropic, forceReplaceUrl: 'https://rp.example/v1', autofillRequestUrl: true, customProxyRequestModel: 'm' }))
  })
  it('Ollama 클라우드는 배치를 쓰지 않는다', async () => {
    await same(net('ollama-cloud', chatPlain, [jsonRes(msg(text('x')))], {}, {}, { claudeBatching: true, ollamaRequestFormat: F.Anthropic, ollamaCloudModel: 'gpt-oss', ollamaApiKey: 'OKEY' }))
  })
  it('읽기 전에 중단되면 취소 요청을 보낸다', async () => {
    await same(bt([created, textRes('{}'), ended, textRes(line({ result: { type: 'canceled' } }))], { withAbortSignal: true, abortBeforeDrain: true }))
  })
})

// ------------------------------------------------------------------ 분기 보강: 위에 사례가 없던 원본의 분기
describe('Anthropic 분기 보강', () => {
  const sonnet45 = 'claude-sonnet-4-5-20250929'
  const delta = (d: any) => ({ type: 'content_block_delta', index: 0, delta: d })
  const t = (s: string) => delta({ type: 'text_delta', text: s })
  const st = (chat: any[], responses: ProviderScenario['responses'], over: Partial<ProviderScenario> = {}, argOver: Record<string, any> = {}, db: Record<string, any> = {}) =>
    net(sonnet45, chat, responses, over, { useStreaming: true, ...argOver }, { useStreaming: true, ...db })

  describe('Bedrock 모델 주소(us. / global. 고르기)', () => {
    const cases: [string, 'us.' | 'global.'][] = [
      ['claude-sonnet-4-4', 'us.'],
      ['claude-sonnet-4-5', 'global.'],
      ['claude-opus-5-0', 'global.'],
      ['claude-3-7-sonnet', 'us.'],
      ['claude-instant', 'us.'],
      ['claude-sonnet-4-5-20250928', 'us.'],
      ['claude-sonnet-4-5-20250929', 'global.'],
      ['claude-sonnet-4-0-20251001', 'global.'],
      ['claude-opus-4-5-20250101', 'us.'],
    ]
    for (const [internalId, prefix] of cases) {
      it(`${internalId} -> ${prefix}`, async () => {
        const o = await same(pv('xcustom:::b1', chatPlain, {}, {}, {
          claudeAPIKey: BEDROCK_KEY,
          customModels: [{ id: 'xcustom:::b1', name: 'B1', internalId, url: '', key: BEDROCK_KEY, format: F.AWSBedrockClaude, flags: [], tokenizer: 0, params: '' }],
        }))
        expect(JSON.parse(o.response.result).url).toBe(`https://bedrock-runtime.us-east-1.amazonaws.com/model/${prefix}${internalId}/invoke`)
      })
    }
    it('생각 모드 adaptive 와 budget 은 온도를 1 로 하고 top_k·top_p 를 뺀다', async () => {
      const id = 'anthropic.claude-opus-4-6-v1'
      await same(pv(id, chatPlain, {}, {}, { thinkingType: 'adaptive', top_k: 5, top_p: 70 }))
      await same(pv(id, chatPlain, {}, {}, { thinkingType: 'off', top_k: 5, top_p: 70 }))
    })
    it('역프록시가 Bedrock 형식이면 서명하지 않고 일반 Anthropic 요청을 보낸다', async () => {
      const o = await same(pv('reverse_proxy', chatPlain, {}, {}, { customAPIFormat: F.AWSBedrockClaude, forceReplaceUrl: 'https://rp.example/v1', autofillRequestUrl: true, customProxyRequestModel: 'anthropic.claude-x', claudeAPIKey: BEDROCK_KEY }))
      expect(JSON.parse(o.response.result).headers['x-api-key']).toBeTruthy()
    })
  })

  describe('채팅 변환', () => {
    it('멀티모달이 있는 새 메시지에 캐시 지점이 붙는다(이미지가 앞에 끼어든다)', async () => {
      const chat = [{ role: 'user', content: 'x', cachePoint: true, multimodals: [{ type: 'image', base64: PNG_DATA }] }]
      await same(pv(sonnet45, chat))
      await same(pv(sonnet45, chat, {}, {}, { claude1HourCaching: true }))
    })
  })

  describe('도구 호출 되살리기: 저장소 항목이 온전하지 않을 때', () => {
    const store = {
      NORESP: { call: { id: 'NORESP', name: 'get_weather', arg: {} } },
      BADRESP: { call: { id: 'BADRESP', name: 'get_weather', arg: {} }, response: { a: 1 } },
      ID1: { call: { id: 'ID1', name: 'get_weather', arg: { city: 'Seoul' } }, response: [{ type: 'text', text: 'sunny' }] },
    }
    it('응답이 없는 항목은 글에서 빼기만 한다', async () => {
      await same(pv(sonnet45, chatWithToolCall('NORESP', 'get_weather'), { toolStore: store }, { tools: [toolDef] }))
    })
    it('응답이 배열이 아닌 항목(map 이 던져 삼켜진다)', async () => {
      await same(pv(sonnet45, chatWithToolCall('BADRESP', 'get_weather'), { toolStore: store }, { tools: [toolDef] }))
    })
    it('id 가 빈 도구 호출', async () => {
      await same(pv(sonnet45, chatWithToolCall('', 'get_weather'), { toolStore: store }, { tools: [toolDef] }))
    })
    it('앞 메시지와 같은 역할로 이어진 글 안의 도구 호출', async () => {
      const chat = [
        { role: 'user', content: 'a' },
        { role: 'user', content: 'b <tool_call>ID1get_weather</tool_call> c' },
      ]
      await same(pv(sonnet45, chat, { toolStore: store }, { tools: [toolDef] }))
    })
  })

  describe('일반 응답: 도구 호출 반복', () => {
    const toolUse = (id: string, name: string, input: any) => ({ type: 'tool_use', id, name, input })
    const argTools = { tools: [toolDef, toolDef2] }
    const first = jsonRes(msg(text('checking'), toolUse('tu1', 'get_weather', { city: 'Seoul' })))
    const final = jsonRes(msg(text('sunny')))
    const chatEndsWithAssistant = [{ role: 'system', content: 'SYS' }, { role: 'user', content: 'u' }, { role: 'assistant', content: 'prefill' }]
    it('채팅이 어시스턴트로 끝나면 새 어시스턴트 메시지를 만들지 않고 이어 붙인다', async () => {
      await same(net(sonnet45, chatEndsWithAssistant, [first, final], {}, argTools))
    })
    it('역프록시(문자열 본문)에서 채팅이 어시스턴트로 끝난다', async () => {
      await same(net('reverse_proxy', chatEndsWithAssistant, [first, final], {}, argTools, { customAPIFormat: F.Anthropic, forceReplaceUrl: 'https://rp.example/v1/messages', autofillRequestUrl: false, customProxyRequestModel: 'm' }))
    })
    it('도구 호출 응답이 두 번 이어진다(도구 호출 사이의 글 블록)', async () => {
      await same(net(sonnet45, chatPlain, [
        jsonRes(msg(text('a'), toolUse('x1', 'roll', {}), text('b'), toolUse('x2', 'get_weather', {}), text('c'))),
        final,
      ], {}, { ...argTools, rememberToolUsage: true }))
    })
  })

  describe('스트리밍 응답: 이벤트 모양', () => {
    it('overload 오류 이벤트({error:{message:"Overloaded"}}) + antiServerOverloads 켬: 다시 요청하지 않고 오류 글도 붙지 않는다', async () => {
      const o = await same(st(chatPlain, [
        sseRes([t('a'), { type: 'error', error: { message: 'Overloaded' } }]),
        sseRes([t('retry ok')]),
      ], {}, {}, { antiServerOverloads: true }))
      expect(o.requests.length).toBe(1)
      expect(o.response.type).toBe('streaming')
      const chunks = o.response.result.chunks
      expect(chunks[chunks.length - 1]).toEqual({ '0': 'a' })
      expect(JSON.stringify(chunks)).not.toContain('Error:')
      expect(JSON.stringify(chunks)).not.toContain('Overload detected')
    })
    it('overload 가 아닌 오류, 메시지가 없거나 글이 아닌 오류', async () => {
      await same(st(chatPlain, [sseRes([t('a'), { type: 'error' }])]))
      await same(st(chatPlain, [sseRes([t('a'), { type: 'error', error: {} }])]))
      await same(st(chatPlain, [sseRes([t('a'), { type: 'error', error: { message: 5 } }])]))
      await same(st(chatPlain, [sseRes([t('a'), { type: 'error', error: { message: 'Rate' } }, t('b')])]))
    })
    it('delta 에 글이 없거나 모르는 종류', async () => {
      await same(st(chatPlain, [sseRes([
        delta({ type: 'text_delta' }),
        delta({ type: 'thinking_delta' }),
        delta({ type: 'input_json_delta', partial_json: '{}' }),
        { type: 'content_block_start', index: 0 },
        { type: 'ping' },
        t('x'),
      ])]))
    })
    it('생각 뒤에 글, 다시 생각으로 끝난다', async () => {
      await same(st(chatPlain, [sseRes([
        delta({ type: 'thinking_delta', thinking: 'a' }), t('b'), delta({ type: 'thinking_delta', thinking: 'c' }),
      ])]))
    })
    it('data: 가 아닌 줄과 CRLF 줄바꿈', async () => {
      await same(st(chatPlain, [chunkedRes([`data: ${JSON.stringify(t('x'))}\r\n\r\n`, `: comment\r\nid: 1\r\ndata: ${JSON.stringify(t('y'))}\r\n\r\n`])]))
    })
  })

  describe('배치: 오류와 시간 초과', () => {
    const bt = (responses: ProviderScenario['responses'], over: Partial<ProviderScenario> = {}, argOver: Record<string, any> = {}, db: Record<string, any> = {}) =>
      net(sonnet45, chatPlain, responses, { skipWaits: true, ...over }, argOver, { claudeBatching: true, ...db })
    const created = jsonRes({ id: 'batch_1', processing_status: 'in_progress' })
    const ended = jsonRes({ processing_status: 'ended' })
    const line = (o: any) => JSON.stringify(o)
    const succeeded = (...content: any[]) => textRes(line({ custom_id: 'x', result: { type: 'succeeded', message: { content } } }))
    it('상태 확인 요청이 던지면 삼키고 다시 확인한다', async () => {
      await same(bt([created, () => { throw new TypeError('fetch failed') }, ended, succeeded(text('ok'))]))
    })
    it('결과 요청이 던지면 삼키고 처음부터 다시 확인한다', async () => {
      await same(bt([created, ended, () => { throw new TypeError('fetch failed') }, ended, succeeded(text('ok'))]))
    })
    it('24시간 10분이 지나면 시간 초과 오류로 끝난다', async () => {
      const advance: Responder = () => {
        vi.setSystemTime(Date.now() + (24 * 60 * 60 + 601) * 1000)
        return new Response(JSON.stringify({ processing_status: 'in_progress' }), { status: 200 })
      }
      const o = await same(bt([created, advance]))
      expect(JSON.stringify(o.response)).toContain('timed out after 24 hours')
    })
    it('취소 요청이 던져도 삼키고 계속 확인한다', async () => {
      await same(bt([created, () => { throw new TypeError('cancel failed') }, ended, textRes(line({ result: { type: 'canceled' } }))], { withAbortSignal: true, abortBeforeDrain: true }))
    })
    it('succeeded 에 content 가 없다', async () => {
      await same(bt([created, ended, textRes(line({ result: { type: 'succeeded', message: {} } }))]))
    })
  })
})
