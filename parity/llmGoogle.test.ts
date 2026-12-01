// Google 계열 요청 교차 확인: 원본(reference/src/ts/process/request/google.ts)을 requestChatDataMain 으로 그대로 실행해
// 이 프로젝트(src/engine/llm/request/google)와 바깥으로 나가는 요청, 요청 횟수·순서, 돌려받은 결과를 비교한다.
// 가짜로 바꾸는 것은 바깥 세계뿐이다(parity/helpers/llmProvidersNet.ts 와 llmProvidersRun.ts 의 머리말 참고).
// 비교 항목: 바깥 서버가 받는 요청(주소·메서드·머리·본문 글 — JSON 은 글 그대로라서 값과 키 순서 둘 다), 요청 횟수와 순서,
// 반환값(성공·실패·스트림 조각의 내용과 순서), 알림 문구, 도구 호출, 인레이 저장, 본문 가로채기 호출, 토큰 갱신으로 바뀐 DB 값.
import { generateKeyPairSync } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import {
  JSON_SCHEMA_INTERFACE, MP4_DATA, PNG_DATA, WAV_DATA,
  chatCache, chatEmptySystem, chatMultimodal, chatNoSystem, chatPlain, chatSameRole, chatStartsWithAssistant, chatSystemOnly, chatWithToolCall, sigModal, toolDef, toolDef2,
} from './fixtures/llmProvidersChats'
import { chunkedRes, jsonRes, networkFailureRes, sseRes, textRes } from './helpers/llmProvidersNet'
import { describeOutcome, runBoth } from './helpers/llmProvidersRun'
import type { ProviderScenario } from './helpers/llmProvidersRun'

const origModels: any = await import('src/ts/model/modellist')

async function same(sc: ProviderScenario): Promise<any> {
  const { original, project } = await runBoth(sc)
  expect(describeOutcome(project)).toEqual(describeOutcome(original))
  return original
}

const GKEY = { google: { accessToken: 'GKEY', projectId: 'proj-1' } }
const VERTEX_DB = { ...GKEY, vertexRegion: 'us-central1', vertexAccessToken: 'VTOKEN', vertexAccessTokenExpires: 4102444800000 }

function pv(model: string, formated: any[], over: Partial<ProviderScenario> = {}, argOver: Record<string, any> = {}, db: Record<string, any> = {}): ProviderScenario {
  return {
    name: model,
    model,
    db: { ...(model.endsWith('-vertex') ? VERTEX_DB : GKEY), ...db },
    arg: { formated, bias: [], useStreaming: false, previewBody: true, ...argOver },
    ...over,
  }
}

function net(model: string, formated: any[], responses: ProviderScenario['responses'], over: Partial<ProviderScenario> = {}, argOver: Record<string, any> = {}, db: Record<string, any> = {}): ProviderScenario {
  return pv(model, formated, { responses, ...over }, { previewBody: false, ...argOver }, db)
}

const part = (text: string, extra: Record<string, any> = {}) => ({ text, ...extra })
const candidate = (...parts: any[]) => ({ candidates: [{ content: { parts } }] })

// ------------------------------------------------------------------ 모든 모델의 요청 본문
const googleModelIds: string[] = []
for (const m of origModels.LLMModels) {
  if ((m.format === origModels.LLMFormat.GoogleCloud || m.format === origModels.LLMFormat.VertexAIGemini) && !googleModelIds.includes(m.id)) googleModelIds.push(m.id)
}

describe('Google·Vertex 모든 모델의 요청 본문(previewBody)', () => {
  it('모델 목록에 Google 계열이 있다', () => {
    expect(googleModelIds.length).toBeGreaterThan(30)
    expect(googleModelIds.some((id) => id.endsWith('-vertex'))).toBe(true)
  })
  for (const id of googleModelIds) {
    it(id, async () => {
      const o = await same(pv(id, chatPlain, {}, { tools: [toolDef] }))
      expect(o.response.type).toBe('success')
    })
  }
})

describe('비교 틀 점검', () => {
  it('입력이 다르면 결과가 다르다(비교가 차이를 잡는다)', async () => {
    const a = await runBoth(pv('gemini-2.5-pro', chatPlain, {}, {}, { temperature: 80 }))
    const b = await runBoth(pv('gemini-2.5-pro', chatPlain, {}, {}, { temperature: 90 }))
    expect(describeOutcome(a.project)).not.toEqual(describeOutcome(b.original))
    expect(describeOutcome(a.project)).toEqual(describeOutcome(a.original))
  })
})

describe('Google 요청 본문 변형', () => {
  const g25 = 'gemini-2.5-pro'
  const g31 = 'gemini-3.1-pro-preview'
  const g20 = 'gemini-2.0-flash'

  describe('채팅 변환', () => {
    const chats: [string, any[]][] = [
      ['기본', chatPlain],
      ['시스템 없음', chatNoSystem],
      ['시스템만', chatSystemOnly],
      ['빈 시스템', chatEmptySystem],
      ['같은 역할 이어짐·중간 시스템·function 역할', chatSameRole],
      ['어시스턴트로 시작', chatStartsWithAssistant],
      ['멀티모달(이미지·오디오·영상)', chatMultimodal],
      ['캐시 지점', chatCache],
    ]
    for (const [label, chat] of chats) {
      for (const model of [g25, g31, g20, 'gemini-1.5-pro-002', 'gemini-2.5-pro-vertex']) {
        it(`${label} / ${model}`, async () => { await same(pv(model, chat)) })
      }
    }
    it('멀티모달이 assistant·중간 system·function 역할에 붙어 있다', async () => {
      const chat = [
        { role: 'system', content: 'SYS' },
        { role: 'user', content: 'u1' },
        { role: 'assistant', content: 'a1', multimodals: [{ type: 'image', base64: PNG_DATA }] },
        { role: 'system', content: 'mid', multimodals: [{ type: 'image', base64: PNG_DATA }] },
        { role: 'function', content: 'fn', name: 'f', multimodals: [{ type: 'audio', base64: WAV_DATA }] },
        { role: 'user', content: 'u2', multimodals: [] },
        { role: 'user', content: 'u3', multimodals: [{ type: 'image', base64: PNG_DATA }] },
      ]
      for (const model of [g25, 'gemini-pro', 'gemini-2.5-flash-image']) await same(pv(model, chat))
    })
    it('이미지 입력을 지원하지 않는 모델은 멀티모달을 건너뛴다', async () => {
      await same(pv('gemini-pro', chatMultimodal))
    })
    it('서명 멀티모달: db.saveSignatures 켬/끔, 출처가 같은 모델/다른 모델', async () => {
      const chat = [
        { role: 'system', content: 'SYS' },
        { role: 'user', content: 'u', multimodals: [sigModal('gemini-2.5-pro'), sigModal('gemini-2.5-pro', 'BYID'), sigModal('other-model')] },
      ]
      await same(pv(g25, chat, {}, {}, { saveSignatures: true }))
      await same(pv(g25, chat, {}, {}, { saveSignatures: false }))
    })
  })

  describe('도구 호출 되살리기·도구 선언', () => {
    const store = {
      ID1: { call: { id: 'ID1', name: 'get_weather', arg: { city: 'Seoul' } }, response: [{ type: 'text', text: 'sunny' }, { type: 'image', data: 'AAA', mimeType: 'image/png' }, { type: 'text', text: 'warm' }] },
      ID2: { call: { id: 'ID2', name: 'roll', arg: { sides: 6 } }, response: [{ type: 'text', text: '4' }] },
    }
    it('도구 선언만', async () => { await same(pv(g25, chatPlain, {}, { tools: [toolDef, toolDef2] })) })
    it('도구 호출 글을 functionCall·functionResponse 로 되살린다', async () => {
      await same(pv(g25, chatWithToolCall('ID1', 'get_weather'), { toolStore: store }, { tools: [toolDef, toolDef2] }))
    })
    it('arg.tools 에 없는 도구 호출은 건너뛴다', async () => {
      await same(pv(g25, chatWithToolCall('ID2', 'roll'), { toolStore: store }, { tools: [toolDef] }))
    })
    it('저장소에 없는 id 의 도구 호출', async () => {
      await same(pv(g25, chatWithToolCall('NOPE', 'get_weather'), { toolStore: store }, { tools: [toolDef] }))
    })
    it('도구 호출이 여러 개 이어진 글', async () => {
      const chat = [
        { role: 'system', content: 'SYS' },
        { role: 'user', content: 'go' },
        { role: 'assistant', content: 'a <tool_call>ID1\uF100get_weather</tool_call> b <tool_call>ID2\uF100roll</tool_call>' },
        { role: 'assistant', content: '<tool_call>ID1\uF100get_weather</tool_call>' },
        { role: 'user', content: 'end' },
      ]
      await same(pv(g25, chat, { toolStore: store }, { tools: [toolDef, toolDef2] }))
    })
  })

  describe('생성 매개변수', () => {
    const cases: [string, Record<string, any>][] = [
      ['기본', {}],
      ['온도 0', { temperature: 0 }],
      ['온도 200', { temperature: 200 }],
      ['온도 -1000(건너뜀)', { temperature: -1000 }],
      ['top_p 0, top_k 0', { top_p: 0, top_k: 0 }],
      ['top_p 1, top_k 100', { top_p: 1, top_k: 100 }],
      ['패널티 끝값', { PresensePenalty: 200, frequencyPenalty: -200 }],
      ['패널티 -1000', { PresensePenalty: -1000, frequencyPenalty: -1000 }],
      ['생각 토큰 0', { thinkingTokens: 0 }],
      ['생각 토큰 1', { thinkingTokens: 1 }],
      ['생각 토큰 최대', { thinkingTokens: 32768 }],
      ['생각 토큰 -1', { thinkingTokens: -1 }],
      ['추론 강도 -1', { reasoningEffort: -1 }],
      ['추론 강도 0', { reasoningEffort: 0 }],
      ['추론 강도 2', { reasoningEffort: 2 }],
      ['추론 강도 3', { reasoningEffort: 3 }],
      ['추론 강도 범위 밖', { reasoningEffort: 9 }],
      ['gptVisionQuality high', { gptVisionQuality: 'high' }],
    ]
    for (const [label, db] of cases) {
      for (const model of [g25, g31, g20, 'gemini-3-pro-preview', 'gemini-4-argon']) {
        it(`${label} / ${model}`, async () => { await same(pv(model, chatPlain, {}, { maxTokens: 1234 }, db)) })
      }
    }
    it('maxTokens 가 없으면 db.maxResponse', async () => { await same(pv(g25, chatPlain, {}, {}, { maxResponse: 777 })) })
    it('분리 매개변수: 모델별(없는 모델이면 오류)', async () => {
      await same(pv(g25, chatPlain, {}, {}, { seperateParametersEnabled: true, seperateParametersByModel: true, seperateParameters: { memory: {}, emotion: {}, translate: {}, otherAx: {}, overrides: {} } }))
      await same(pv(g25, chatPlain, {}, {}, {
        seperateParametersEnabled: true, seperateParametersByModel: true,
        seperateParameters: { memory: {}, emotion: {}, translate: {}, otherAx: {}, overrides: { 'gemini-2.5-pro': { temperature: 30, top_k: 0, top_p: 55, frequency_penalty: 3, presence_penalty: 4, thinking_tokens: 100, reasoning_effort: 1 } } },
      }))
    })
  })

  describe('스키마·주소·추가 매개변수', () => {
    it('jsonSchemaEnabled + jsonSchema(인터페이스)', async () => {
      await same(pv(g25, chatPlain, {}, {}, { jsonSchemaEnabled: true, jsonSchema: JSON_SCHEMA_INTERFACE }))
    })
    it('jsonSchemaEnabled + jsonSchema(JSON 글, 제외되는 키 포함)', async () => {
      await same(pv(g25, chatPlain, {}, {}, { jsonSchemaEnabled: true, jsonSchema: JSON.stringify({ $schema: 'x', type: 'object', additionalProperties: false, properties: { a: { type: 'string', additionalProperties: true } } }) }))
    })
    it('arg.schema 만', async () => { await same(pv(g25, chatPlain, {}, { schema: JSON_SCHEMA_INTERFACE })) })
    it('customURL(끝 슬래시 있음/없음), arg.key', async () => {
      await same(pv(g25, chatPlain, {}, { customURL: 'https://proxy.example/v1beta', key: 'ARGKEY' }))
      await same(pv(g25, chatPlain, {}, { customURL: 'https://proxy.example/v1beta/' }))
      await same(pv(g25, chatPlain, {}, { customURL: 'https://proxy.example/v1beta/', useStreaming: true }))
    })
    it('스트리밍 주소', async () => {
      await same(pv(g25, chatPlain, {}, { useStreaming: true }, { useStreaming: true }))
      await same(pv('gemini-2.5-pro-vertex', chatPlain, {}, { useStreaming: true }, { useStreaming: true }))
    })
    it('추가 매개변수(applyAdditionalParamsToAll)', async () => {
      await same(pv(g25, chatPlain, {}, {}, {
        applyAdditionalParamsToAll: true,
        additionalParams: [['generation_config.topK', '5'], ['header::X-Test', 'abc'], ['extra', 'json::{"a": True}'], ['quoted', '"q"'], ['flag', 'true'], ['gone', '{{none}}'], ['header::Content-Type', '{{none}}'], ['', 'x'], ['empty', '']],
      }))
    })
    it('추가 매개변수는 applyAdditionalParamsToAll 가 꺼져 있으면 쓰지 않는다', async () => {
      await same(pv(g25, chatPlain, {}, {}, { applyAdditionalParamsToAll: false, additionalParams: [['extra', '1']] }))
    })
    it('사용자 모델(xcustom)의 매개변수 줄', async () => {
      await same(pv('xcustom:::g1', chatPlain, {}, {}, {
        customModels: [{ id: 'xcustom:::g1', name: 'G1', internalId: 'gemini-custom', url: 'https://c.example/v1beta/', key: 'CKEY', format: origModels.LLMFormat.GoogleCloud, flags: [origModels.LLMFlags.hasImageInput], tokenizer: 0, params: 'foo=1\nheader::X-Y=z\nbar=a=b' }],
      }))
    })
    it('이미지 응답 인자', async () => { await same(pv(g25, chatPlain, {}, { imageResponse: true })) })
    it('이미지 출력 모델', async () => { await same(pv('gemini-2.5-flash-image', chatPlain, {}, { useStreaming: true }, { useStreaming: true })) })
  })

  describe('Vertex 인증', () => {
    const rsa = () => generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } }).privateKey
    it('토큰이 유효하면 Authorization 머리', async () => { await same(pv('gemini-2.5-pro-vertex', chatPlain)) })
    it('토큰이 만료됐는데 클라이언트 정보가 없으면 알림 후 실패', async () => {
      const o = await same(pv('gemini-2.5-pro-vertex', chatPlain, { watchDb: ['vertexAccessToken'] }, {}, { vertexAccessTokenExpires: 1, vertexClientEmail: '', vertexPrivateKey: '' }))
      expect(o.alerts.length).toBe(1)
    })
    it('만료됐고 이메일이 서비스 계정이 아니면 던진다', async () => {
      await same(pv('gemini-2.5-pro-vertex', chatPlain, {}, {}, { vertexAccessTokenExpires: 1, vertexClientEmail: 'a@b.com', vertexPrivateKey: '-----BEGIN PRIVATE KEY-----x-----END PRIVATE KEY-----' }))
    })
    it('만료됐고 개인 키 표시가 없으면 던진다', async () => {
      await same(pv('gemini-2.5-pro-vertex', chatPlain, {}, {}, { vertexAccessTokenExpires: 1, vertexClientEmail: 'a@x.gserviceaccount.com', vertexPrivateKey: 'nokey' }))
    })
    it('토큰 갱신: 같은 키와 같은 시각이면 같은 서명(JWT)으로 토큰을 받고 DB 에 적는다', async () => {
      const sc = net('gemini-2.5-pro-vertex', chatPlain, [jsonRes({ access_token: 'NEWTOKEN' }), jsonRes(candidate(part('ok')))], { watchDb: ['vertexAccessToken', 'vertexAccessTokenExpires'] }, {}, {
        vertexAccessTokenExpires: 1, vertexClientEmail: 'sa@proj.iam.gserviceaccount.com', vertexPrivateKey: rsa(),
      })
      const o = await same(sc)
      expect(o.requests.length).toBe(2)
      expect(o.requests[0].url).toBe('https://oauth2.googleapis.com/token')
      expect(o.db.vertexAccessToken).toBe('NEWTOKEN')
    })
    it('토큰 갱신 응답이 실패하면 던진다', async () => {
      const db = { vertexAccessTokenExpires: 1, vertexClientEmail: 'sa@proj.iam.gserviceaccount.com', vertexPrivateKey: rsa() }
      await same(net('gemini-2.5-pro-vertex', chatPlain, [jsonRes({ error: 'bad' }, 401)], {}, {}, db))
      await same(net('gemini-2.5-pro-vertex', chatPlain, [textRes('not json', 500)], {}, {}, db))
      await same(net('gemini-2.5-pro-vertex', chatPlain, [jsonRes({})], {}, {}, db))
    })
  })
})

// ------------------------------------------------------------------ 일반(스트리밍 아님) 응답
describe('Google 일반 응답', () => {
  const g25 = 'gemini-2.5-pro'
  it('성공: 글 한 조각', async () => { await same(net(g25, chatPlain, [jsonRes(candidate(part('hello back')))])) })
  it('성공: 글 여러 조각은 빈 줄로 잇는다', async () => { await same(net(g25, chatPlain, [jsonRes(candidate(part('one'), part('two'), part('three')))])) })
  it('생각 조각은 <Thoughts> 로 묶는다', async () => {
    await same(net(g25, chatPlain, [jsonRes(candidate(part('think 1', { thought: true }), part('think 2', { thought: true }), part('answer')))]))
  })
  it('응답이 배열(여러 덩어리)', async () => {
    await same(net(g25, chatPlain, [jsonRes([candidate(part('A')), candidate(part('B', { thought: true })), { usageMetadata: { promptTokenCount: 3 } }])]))
  })
  it('usageMetadata 가 있으면 본문 가로채기를 meta_gemini 로 부른다', async () => {
    const o = await same(net(g25, chatPlain, [jsonRes({ ...candidate(part('x')), usageMetadata: { total: 1 }, modelStatus: 'ok', promptFeedback: { blockReason: 'NONE' } })], { interceptors: 2 }))
    expect(o.interceptions.length).toBeGreaterThanOrEqual(2)
  })
  it('본문 가로채기가 요청 본문을 고친다(fetchNative 의 interceptor)', async () => {
    await same(net(g25, chatPlain, [jsonRes(candidate(part('x')))], { interceptors: 1, interceptEdit: true }))
  })
  it('빈 응답', async () => { await same(net(g25, chatPlain, [jsonRes({ candidates: [{ finishReason: 'SAFETY' }] })])) })
  it('빈 글 조각', async () => { await same(net(g25, chatPlain, [jsonRes(candidate(part('')))])) })
  it('오류 응답(JSON 본문)', async () => { await same(net(g25, chatPlain, [jsonRes({ error: { message: 'bad request' } }, 400)])) })
  it('오류 응답(글 본문)', async () => { await same(net(g25, chatPlain, [textRes('plain error', 500)])) })
  it('RESOURCE_EXHAUSTED + antiServerOverloads 꺼짐', async () => {
    await same(net(g25, chatPlain, [jsonRes({ error: { status: 'RESOURCE_EXHAUSTED' } }, 429)], {}, {}, { antiServerOverloads: false }))
  })
  it('RESOURCE_EXHAUSTED + antiServerOverloads 켜짐: 같은 요청을 다시 보낸다', async () => {
    const o = await same(net(g25, chatPlain, [jsonRes({ error: { status: 'RESOURCE_EXHAUSTED' } }, 429), jsonRes(candidate(part('later')))], {}, {}, { antiServerOverloads: true }))
    expect(o.requests.length).toBe(2)
  })
  it('RESOURCE_EXHAUSTED + antiServerOverloads 켜짐 + 중단 신호 인자', async () => {
    await same(net(g25, chatPlain, [jsonRes({ error: { status: 'RESOURCE_EXHAUSTED' } }, 429), jsonRes(candidate(part('later')))], { withAbortSignal: true }, {}, { antiServerOverloads: true }))
  })
  it('Vertex 는 RESOURCE_EXHAUSTED 에서 다시 보내지 않는다', async () => {
    await same(net('gemini-2.5-pro-vertex', chatPlain, [jsonRes({ error: { status: 'RESOURCE_EXHAUSTED' } }, 429), jsonRes(candidate(part('later')))], {}, {}, { antiServerOverloads: true }))
  })
  it('깨진 JSON 응답', async () => { await same(net(g25, chatPlain, [textRes('{"candidates": [')])) })
  it('jsonSchemaEnabled + extractJson: 응답에서 값을 뽑는다', async () => {
    await same(net(g25, chatPlain, [jsonRes(candidate(part('{"answer":"A1","score":3}')))], {}, { extractJson: 'answer' }, { jsonSchemaEnabled: true, jsonSchema: JSON_SCHEMA_INTERFACE }))
    await same(net(g25, chatPlain, [jsonRes(candidate(part('not json')))], {}, { extractJson: 'answer', schema: JSON_SCHEMA_INTERFACE }))
  })
  it('서명이 있는 글 조각은 saveSignatures 면 저장하고 표시를 앞에 붙인다', async () => {
    const res = jsonRes(candidate(part('signed text', { thoughtSignature: 'SIG123' }), part('plain')))
    await same(net(g25, chatPlain, [res], {}, { saveSignatures: true }))
    await same(net(g25, chatPlain, [res], {}, { saveSignatures: false }))
  })
  it('인라인 이미지·오디오·영상 응답', async () => {
    const o = await same(net('gemini-2.5-flash-image', chatPlain, [jsonRes(candidate(
      part('caption'),
      { inlineData: { mimeType: 'image/png', data: PNG_DATA.split(',')[1] } },
      { inlineData: { mimeType: 'audio/wav', data: WAV_DATA.split(',')[1] } },
      { inlineData: { mimeType: 'video/mp4', data: MP4_DATA.split(',')[1] } },
    ))]))
    expect(o.inlay.length).toBe(3)
  })
  it('중단 신호 인자', async () => { await same(net(g25, chatPlain, [jsonRes(candidate(part('x')))], { withAbortSignal: true })) })
  it('요청이 던지면(네트워크 오류) 그대로 던진다', async () => {
    // 원본은 브라우저 fetch(google.ts:650 fetchNative → globalApi.svelte.ts:1935-1943)라 Chromium 의 오류를 받고, 이 프로젝트는 Node 의 오류를 어댑터가 바꾼다.
    const o = await same(net(g25, chatPlain, [networkFailureRes()]))
    expect(o.thrown).toBe('TypeError: Failed to fetch')
  })
  it('Vertex 응답', async () => { await same(net('gemini-2.5-pro-vertex', chatPlain, [jsonRes(candidate(part('vertex ok')))])) })
  it('Vertex: 세계 전용 모델은 global 주소', async () => {
    await same(net('gemini-3-pro-preview-vertex', chatPlain, [jsonRes(candidate(part('vertex ok')))]))
    await same(net('gemini-3.8-flash-vertex', chatPlain, [jsonRes(candidate(part('vertex ok')))], {}, {}, { vertexRegion: 'us-west1' }))
  })
})

// ------------------------------------------------------------------ 도구 호출 반복(일반)
describe('Google 도구 호출 반복(일반 응답)', () => {
  const g25 = 'gemini-2.5-pro'
  const call = (name: string, args: any, extra: Record<string, any> = {}) => ({ functionCall: { name, args, ...extra } })
  const first = jsonRes(candidate(part('let me check'), call('get_weather', { city: 'Seoul' }, { id: 'CALL1' })))
  const final = jsonRes(candidate(part('It is sunny.')))
  const argTools = { tools: [toolDef, toolDef2] }

  it('도구를 부르고 다음 요청을 보낸다', async () => {
    const o = await same(net(g25, chatPlain, [first, final], {}, argTools))
    expect(o.requests.length).toBe(2)
    expect(o.toolCalls.length).toBe(1)
  })
  it('simplifiedToolUse', async () => { await same(net(g25, chatPlain, [first, final], {}, argTools, { simplifiedToolUse: true })) })
  it('rememberToolUsage: 도구 호출 기록을 글로 붙인다', async () => {
    await same(net(g25, chatPlain, [first, final], {}, { ...argTools, rememberToolUsage: true }))
    await same(net(g25, chatPlain, [first, final], {}, { ...argTools, rememberToolUsage: true }, { simplifiedToolUse: true }))
  })
  it('없는 도구', async () => {
    await same(net(g25, chatPlain, [jsonRes(candidate(call('unknown_tool', {}))), final], {}, argTools))
  })
  it('도구가 글 아닌 결과만 돌려준다', async () => {
    await same(net(g25, chatPlain, [first, final], { toolResults: { get_weather: [{ type: 'image', data: 'A', mimeType: 'image/png' }] } }, argTools))
  })
  it('도구 결과가 JSON 글/일반 글/여러 개', async () => {
    await same(net(g25, chatPlain, [first, final], { toolResults: { get_weather: [{ type: 'text', text: '{"t":20}' }, { type: 'text', text: 'plain' }] } }, argTools))
  })
  it('도구 호출이 여러 개 + 생각 조각', async () => {
    await same(net(g25, chatPlain, [
      jsonRes(candidate(part('hmm', { thought: true }), part('go'), call('get_weather', { city: 'A' }), call('roll', { sides: 6 }))),
      final,
    ], {}, { ...argTools, rememberToolUsage: true }))
  })
  it('두 번째 응답에도 도구 호출(재귀)', async () => {
    await same(net(g25, chatPlain, [first, jsonRes(candidate(call('roll', { sides: 20 }))), final], {}, { ...argTools, rememberToolUsage: true }))
  })
  it('도구 뒤 요청이 실패하면 requestRetrys 만큼 다시 보내고, 끝내 실패하면 그때까지의 글만 돌려준다', async () => {
    const bad = jsonRes({ error: { message: 'oops' } }, 500)
    const o = await same(net(g25, chatPlain, [first, bad, bad, bad, bad], {}, argTools, { requestRetrys: 2 }))
    expect(o.alerts.length).toBeGreaterThan(0)
  })
  it('도구 뒤 요청이 한 번 실패했다가 성공', async () => {
    await same(net(g25, chatPlain, [first, jsonRes({ error: { message: 'oops' } }, 500), final], {}, argTools, { requestRetrys: 3 }))
  })
  it('도구 호출 응답 + 서명 저장', async () => {
    await same(net(g25, chatPlain, [jsonRes(candidate(part('s', { thoughtSignature: 'SIG' }), call('get_weather', {}, { id: 'X' }))), final], {}, { ...argTools, saveSignatures: true }))
  })
  it('채팅이 model 차례로 끝나면 이어 붙인다', async () => {
    const chat = [{ role: 'system', content: 'SYS' }, { role: 'user', content: 'u' }, { role: 'assistant', content: 'prefill' }]
    await same(net(g25, chat, [first, final], {}, argTools))
  })
})

// ------------------------------------------------------------------ 스트리밍
describe('Google 스트리밍 응답', () => {
  const g25 = 'gemini-2.5-pro'
  const st = (m: string, chat: any[], responses: ProviderScenario['responses'], over: Partial<ProviderScenario> = {}, argOver: Record<string, any> = {}, db: Record<string, any> = {}) =>
    net(m, chat, responses, over, { useStreaming: true, ...argOver }, { useStreaming: true, ...db })
  const ev = (text: string, extra: Record<string, any> = {}) => candidate(part(text, extra))
  const call = (name: string, args: any, extra: Record<string, any> = {}) => ({ functionCall: { name, args, ...extra } })
  const argTools = { tools: [toolDef, toolDef2] }

  it('여러 이벤트', async () => { await same(st(g25, chatPlain, [sseRes([ev('Hel'), ev('lo '), ev('world')])])) })
  it('[DONE] 이벤트', async () => { await same(st(g25, chatPlain, [sseRes([ev('a'), '[DONE]', ev('b')])])) })
  it('이벤트가 조각 경계에서 잘린다', async () => {
    const a = `data: ${JSON.stringify(ev('first'))}\n\ndata: ${JSON.stringify(ev('second'))}`
    await same(st(g25, chatPlain, [chunkedRes([a.slice(0, 20), a.slice(20, 60), a.slice(60), '\n\n'])]))
  })
  it('깨진 JSON 이벤트', async () => {
    await same(st(g25, chatPlain, [chunkedRes([`data: ${JSON.stringify(ev('ok'))}\n\n`, 'data: {"candidates": [\n\n', `data: ${JSON.stringify(ev('after'))}\n\n`])]))
  })
  it('빈 응답 본문', async () => { await same(st(g25, chatPlain, [chunkedRes([])])) })
  it('생각 조각: streamGeminiThoughts 켬/끔', async () => {
    const events = [ev('t1', { thought: true }), ev('t2', { thought: true }), ev('A'), ev('B')]
    await same(st(g25, chatPlain, [sseRes(events)], {}, {}, { streamGeminiThoughts: true }))
    await same(st(g25, chatPlain, [sseRes(events)], {}, {}, { streamGeminiThoughts: false }))
  })
  it('usageMetadata·modelStatus 는 끝에 meta_gemini_stream 으로 가로채기에 보낸다', async () => {
    const o = await same(st(g25, chatPlain, [sseRes([ev('x'), { ...ev('y'), usageMetadata: { n: 1 }, modelStatus: 'ok' }])], { interceptors: 1 }))
    expect(o.interceptions.length).toBeGreaterThan(0)
  })
  it('서명이 있는 글 조각 + saveSignatures', async () => {
    const events = [ev('s1', { thoughtSignature: 'SIGA' }), ev('s2')]
    await same(st(g25, chatPlain, [sseRes(events)], {}, { saveSignatures: true }))
    await same(st(g25, chatPlain, [sseRes(events)], {}, { saveSignatures: false }))
  })
  it('jsonSchema + extractJson', async () => {
    await same(st(g25, chatPlain, [sseRes([ev('{"answer":'), ev('"A1"}')])], {}, { extractJson: 'answer' }, { jsonSchemaEnabled: true, jsonSchema: JSON_SCHEMA_INTERFACE }))
  })
  it('상태가 200 이 아니면 본문을 실패로 돌려준다', async () => {
    await same(st(g25, chatPlain, [textRes('stream failed', 500)]))
  })
  it('RESOURCE_EXHAUSTED + antiServerOverloads', async () => {
    await same(st(g25, chatPlain, [textRes('{"error":{"status":"RESOURCE_EXHAUSTED"}}', 429), sseRes([ev('later')])], {}, {}, { antiServerOverloads: true }))
    await same(st(g25, chatPlain, [textRes('{"error":{"status":"RESOURCE_EXHAUSTED"}}', 429), sseRes([ev('later')])], {}, {}, { antiServerOverloads: false }))
  })
  it('스트림이 도중에 끊긴다', async () => {
    await same(st(g25, chatPlain, [chunkedRes([`data: ${JSON.stringify(ev('partial'))}\n\n`], { breakAfter: true })]))
  })
  it('Vertex 스트리밍', async () => { await same(st('gemini-2.5-pro-vertex', chatPlain, [sseRes([ev('v1'), ev('v2')])])) })
  it('이미지 출력 모델은 스트리밍을 끄고 일반 요청을 보낸다', async () => {
    await same(st('gemini-2.5-flash-image', chatPlain, [jsonRes(candidate(part('img')))]))
  })

  describe('도구 호출(스트리밍)', () => {
    const toolEvents = [ev('checking'), candidate(call('get_weather', { city: 'Seoul' }, { id: 'S1' }))]
    const answer = sseRes([ev('It is '), ev('sunny.')])
    it('도구를 부르고 다음 스트림으로 이어 간다', async () => {
      const o = await same(st(g25, chatPlain, [sseRes(toolEvents), answer], {}, argTools))
      expect(o.requests.length).toBe(2)
    })
    it('simplifiedToolUse / rememberToolUsage', async () => {
      await same(st(g25, chatPlain, [sseRes(toolEvents), answer], {}, argTools, { simplifiedToolUse: true }))
      await same(st(g25, chatPlain, [sseRes(toolEvents), answer], {}, { ...argTools, rememberToolUsage: true }))
      await same(st(g25, chatPlain, [sseRes(toolEvents), answer], {}, { ...argTools, rememberToolUsage: true }, { simplifiedToolUse: true }))
    })
    it('streamGeminiThoughts + 생각 조각 + 도구', async () => {
      const events = [ev('thinking', { thought: true }), ev('go'), candidate(call('roll', { sides: 6 }))]
      await same(st(g25, chatPlain, [sseRes(events), answer], {}, argTools, { streamGeminiThoughts: true }))
    })
    it('도구 호출이 서명과 함께 온다', async () => {
      const events = [ev('s', { thoughtSignature: 'SIGT' }), candidate({ functionCall: { name: 'get_weather', args: {} }, thoughtSignature: 'SIGF' })]
      await same(st(g25, chatPlain, [sseRes(events), answer], {}, { ...argTools, saveSignatures: true }))
      await same(st(g25, chatPlain, [sseRes(events), answer], {}, argTools))
    })
    it('없는 도구', async () => {
      await same(st(g25, chatPlain, [sseRes([candidate(call('nope', {}))]), answer], {}, argTools))
    })
    it('도구 뒤 요청이 실패하면 requestRetrys 만큼 다시 보내고, 끝내 실패하면 알린 뒤 닫는다', async () => {
      const bad = textRes('down', 500)
      const o = await same(st(g25, chatPlain, [sseRes(toolEvents), bad, bad, bad], {}, argTools, { requestRetrys: 1 }))
      expect(o.alerts.length).toBeGreaterThan(0)
    })
    it('도구 뒤 요청이 한 번 실패했다가 성공', async () => {
      await same(st(g25, chatPlain, [sseRes(toolEvents), textRes('down', 500), answer], {}, argTools, { requestRetrys: 2 }))
    })
    it('도구 호출이 이어진다(재귀)', async () => {
      await same(st(g25, chatPlain, [sseRes(toolEvents), sseRes([candidate(call('roll', { sides: 6 }))]), answer], {}, { ...argTools, rememberToolUsage: true }))
    })
  })
})

// ------------------------------------------------------------------ 분기 보강: 위에 사례가 없던 원본의 분기
describe('Google 분기 보강', () => {
  const g25 = 'gemini-2.5-pro'
  const ev = (text: string, extra: Record<string, any> = {}) => candidate(part(text, extra))
  const call = (name: string, args: any, extra: Record<string, any> = {}) => ({ functionCall: { name, args, ...extra } })
  const argTools = { tools: [toolDef, toolDef2] }
  const st = (m: string, chat: any[], responses: ProviderScenario['responses'], over: Partial<ProviderScenario> = {}, argOver: Record<string, any> = {}, db: Record<string, any> = {}) =>
    net(m, chat, responses, over, { useStreaming: true, ...argOver }, { useStreaming: true, ...db })

  describe('요청 본문·주소', () => {
    it('Vertex 모델에 customURL 이 있으면 customURL 이 먼저다', async () => {
      await same(pv('gemini-2.5-pro-vertex', chatPlain, {}, { customURL: 'https://proxy.example/v1beta', key: 'ARGKEY' }))
      await same(pv('gemini-2.5-pro-vertex', chatPlain, {}, { customURL: 'https://proxy.example/v1beta/', useStreaming: true }, { useStreaming: true }))
    })
    it('Vertex 지역이 global 로 설정돼 있다', async () => {
      await same(pv('gemini-2.5-pro-vertex', chatPlain, {}, {}, { vertexRegion: 'global' }))
      await same(pv('gemini-2.5-pro-vertex', chatPlain, {}, { useStreaming: true }, { vertexRegion: 'global', useStreaming: true }))
    })
    it('Vertex 사용자 모델: 세계 전용 이름 규칙의 경계(3.4 flash 는 아님, 3-…-preview 가 아닌 3-pro 는 아님)', async () => {
      const cases: [string, string][] = [
        ['gemini-3.4-flash', 'us-central1'], ['gemini-3.5-flash-lite', 'global'], ['gemini-3-pro', 'us-central1'],
        ['gemini-3-pro-preview', 'global'], ['gemini-3-pro-preview-0101', 'us-central1'], ['gemini-3.9-flash', 'us-central1'],
      ]
      for (const [internalId, region] of cases) {
        const o = await same(pv('xcustom:::v1', chatPlain, {}, {}, {
          ...VERTEX_DB,
          customModels: [{ id: 'xcustom:::v1', name: 'V1', internalId, url: '', key: '', format: origModels.LLMFormat.VertexAIGemini, flags: [], tokenizer: 0, params: '' }],
        }))
        const url: string = JSON.parse(o.response.result).url
        expect(url).toContain(`/locations/${region}/publishers/google/models/${internalId}:generateContent`)
      }
    })
  })

  describe('도구 호출 되살리기: 저장소 항목이 온전하지 않을 때', () => {
    const store = {
      NORESP: { call: { id: 'NORESP', name: 'get_weather', arg: {} } },
      BADRESP: { call: { id: 'BADRESP', name: 'get_weather', arg: {} }, response: { a: 1 } },
      ID1: { call: { id: 'ID1', name: 'get_weather', arg: { city: 'Seoul' } }, response: [{ type: 'text', text: 'sunny' }] },
    }
    it('닫히지 않은 <tool_call> 은 그대로 둔다', async () => {
      const chat = [{ role: 'system', content: 'SYS' }, { role: 'user', content: 'x <tool_call>ID1get_weather and no close' }]
      await same(pv(g25, chat, { toolStore: store }, { tools: [toolDef] }))
    })
    it('응답이 없는 항목은 던진다', async () => {
      await same(pv(g25, chatWithToolCall('NORESP', 'get_weather'), { toolStore: store }, { tools: [toolDef] }))
    })
    it('응답이 배열이 아닌 항목은 던진다', async () => {
      await same(pv(g25, chatWithToolCall('BADRESP', 'get_weather'), { toolStore: store }, { tools: [toolDef] }))
    })
    it('id 가 빈 도구 호출', async () => {
      await same(pv(g25, chatWithToolCall('', 'get_weather'), { toolStore: store }, { tools: [toolDef] }))
    })
    it('arg.tools 가 없다', async () => {
      await same(pv(g25, chatWithToolCall('ID1', 'get_weather'), { toolStore: store }, {}))
    })
    it('도구 호출만 있는 글이 사용자 역할이다(되살린 뒤 같은 역할이 이어진다)', async () => {
      const chat = [
        { role: 'system', content: 'SYS' },
        { role: 'user', content: '<tool_call>ID1get_weather</tool_call>' },
        { role: 'user', content: 'after' },
      ]
      await same(pv(g25, chat, { toolStore: store }, { tools: [toolDef] }))
    })
  })

  describe('일반 응답', () => {
    it('part 가 없는 후보와 usageMetadata 만 있는 응답', async () => {
      await same(net(g25, chatPlain, [jsonRes({ candidates: [{}], usageMetadata: { n: 1 } })], { interceptors: 1 }))
      await same(net(g25, chatPlain, [jsonRes({})]))
      await same(net(g25, chatPlain, [jsonRes(null)]))
    })
    it('본문 가로채기가 던진다', async () => {
      await same(net(g25, chatPlain, [jsonRes({ ...candidate(part('x')), usageMetadata: { n: 1 } })], { interceptors: 1, interceptThrows: true }))
    })
    it('서명이 있는데 글이 비어 있다', async () => {
      await same(net(g25, chatPlain, [jsonRes(candidate(part('', { thoughtSignature: 'S' }), part('b')))], {}, { saveSignatures: true }))
    })
    it('도구 호출 뒤 요청이 실패했을 때 requestRetrys 가 0 이다', async () => {
      const first = jsonRes(candidate(part('let me check'), call('get_weather', { city: 'Seoul' }, { id: 'CALL1' })))
      await same(net(g25, chatPlain, [first, jsonRes({ error: { message: 'oops' } }, 500)], {}, argTools, { requestRetrys: 0 }))
    })
    it('도구 호출 뒤 응답이 RESOURCE_EXHAUSTED 이고 antiServerOverloads 가 켜져 있다', async () => {
      const first = jsonRes(candidate(part('let me check'), call('get_weather', { city: 'Seoul' }, { id: 'CALL1' })))
      await same(net(g25, chatPlain, [first, jsonRes({ error: { status: 'RESOURCE_EXHAUSTED' } }, 429), jsonRes(candidate(part('later')))], {}, argTools, { antiServerOverloads: true }))
    })
  })

  describe('스트리밍 응답', () => {
    const RE = textRes('{"error":{"status":"RESOURCE_EXHAUSTED"}}', 429)
    it('Vertex 는 RESOURCE_EXHAUSTED 에서 다시 보내지 않는다', async () => {
      await same(st('gemini-2.5-pro-vertex', chatPlain, [RE, sseRes([ev('later')])], {}, {}, { antiServerOverloads: true }))
    })
    it('RESOURCE_EXHAUSTED + antiServerOverloads 켬 + 중단 신호 인자', async () => {
      await same(st(g25, chatPlain, [RE, sseRes([ev('later')])], { withAbortSignal: true }, {}, { antiServerOverloads: true }))
    })
    it('CRLF 줄바꿈, data: 가 아닌 줄, 앞뒤 공백', async () => {
      await same(st(g25, chatPlain, [chunkedRes([`data: ${JSON.stringify(ev('x'))}\r\n\r\n`, `: comment\r\nevent: message\r\ndata:  ${JSON.stringify(ev('y'))} \r\n\r\n`])]))
    })
    it('candidates 가 없는 이벤트와 빈 글 조각', async () => {
      await same(st(g25, chatPlain, [sseRes([{ usageMetadata: { n: 1 } }, ev(''), { candidates: [{}] }, ev('z')])], { interceptors: 1 }))
    })
    it('생각 조각 뒤에 글 조각이 이어지고 서명이 붙는다', async () => {
      await same(st(g25, chatPlain, [sseRes([ev('t1', { thought: true, thoughtSignature: 'TS' }), ev('a', { thoughtSignature: 'AS' })])], {}, { saveSignatures: true }))
    })
    it('본문 가로채기가 던진다', async () => {
      await same(st(g25, chatPlain, [sseRes([{ ...ev('y'), usageMetadata: { n: 1 }, modelStatus: 'ok' }])], { interceptors: 1, interceptThrows: true }))
    })
    it('도구 호출이 글 없이 오고 서명이 함수에만 있다', async () => {
      const events = [candidate({ functionCall: { name: 'get_weather', args: {} }, thoughtSignature: 'SIGF' })]
      await same(st(g25, chatPlain, [sseRes(events), sseRes([ev('done')])], {}, { ...argTools, saveSignatures: true }))
    })
    it('도구 호출이 두 개 한 이벤트에 온다', async () => {
      const events = [candidate(call('get_weather', {}), call('roll', { sides: 6 }))]
      await same(st(g25, chatPlain, [sseRes(events), sseRes([ev('done')])], {}, { ...argTools, rememberToolUsage: true }))
    })
    it('도구 호출 뒤 요청의 응답이 도구를 또 부르고 jsonSchema 로 뽑는다', async () => {
      await same(st(g25, chatPlain, [sseRes([ev('{"answer":"A'), candidate(call('roll', {}))]), sseRes([ev('1"}')])], {}, { ...argTools, extractJson: 'answer' }, { jsonSchemaEnabled: true, jsonSchema: JSON_SCHEMA_INTERFACE }))
    })
    it('도구 호출 뒤 요청이 던진다', async () => {
      const o = await same(st(g25, chatPlain, [sseRes([candidate(call('roll', {}))]), networkFailureRes()], {}, argTools))
      // 스트림이 끊기면 원본이 낸 오류 글이 drainStream 결과의 error 에 담긴다(o 는 원본 결과)
      expect(o.response.result.error).toBe('TypeError: Failed to fetch')
    })
  })
})
