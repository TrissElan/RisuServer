// OpenAI 계열 요청 교차 확인 1: 모델 목록의 OpenAI 계열 모델 전부(OpenAICompatible, Mistral, NanoGPT, NanoGPT*, OpenAILegacyInstruct, OpenAIResponseAPI)와
// 역프록시·OpenRouter·사용자 지정 모델의 요청 본문, 그리고 설정 변형(매개변수 범위 끝값, 추가 매개변수, 멀티모달, 도구 정의, 생각·추론 설정, 사용자 지정 주소·프록시)을
// 원본(requestChatData → requestOpenAI 등)과 이 프로젝트에서 같은 입력으로 돌려 비교한다.
// 미리보기(previewBody)는 바깥으로 나갈 주소·본문·머리를 그대로 돌려주므로, 나가는 요청을 요청 직전에 비교하는 데 쓴다. 실제 요청·응답은 llmOpenaiRequests.test.ts 에서 비교한다.
import { describe, expect, it, vi } from 'vitest'
import { PNG_DATA, JPEG_DATA, chatMultimodal, chatPlain, chatSameRole, chatWithToolCall, toolDef, toolDef2, JSON_SCHEMA_INTERFACE } from './fixtures/llmProvidersChats'
import { describeOutcome, runBoth } from './helpers/llmCoreRun'
import type { CoreScenario, Outcome } from './helpers/llmCoreRun'

vi.mock('@mlc-ai/web-tokenizers', async () => {
  const { loadRealWebTokenizers } = await import('./helpers/tokenizerLibs')
  const { Tokenizer } = await loadRealWebTokenizers()
  return { Tokenizer, default: { Tokenizer } }
})

const origModels: any = await import('src/ts/model/modellist')
const F = origModels.LLMFormat
const FL = origModels.LLMFlags

async function same(sc: CoreScenario, guard?: (o: Outcome) => void): Promise<Outcome> {
  const { original, project } = await runBoth(sc)
  guard?.(original)
  expect(describeOutcome(project)).toEqual(describeOutcome(original))
  return original
}

const FAMILY = [F.OpenAICompatible, F.Mistral, F.NanoGPT, F.NanoGPTResponses, F.NanoGPTMessages, F.NanoGPTLegacy, F.OpenAILegacyInstruct, F.OpenAIResponseAPI]
const familyIds: string[] = []
for (const m of origModels.LLMModels) {
  if (FAMILY.includes(m.format) && !familyIds.includes(m.id)) familyIds.push(m.id)
}

const BASE_DB = {
  openAIKey: 'OPENAI-KEY', openrouterKey: 'OR-KEY', mistralKey: 'MISTRAL-KEY', nanogptKey: 'NANO-KEY', proxyKey: 'PROXY-KEY',
  requestRetrys: 0, temperature: 85, maxResponse: 777,
}

function pv(model: string, db: Record<string, any> = {}, argOver: Record<string, any> = {}, over: Partial<CoreScenario> = {}): CoreScenario {
  return {
    name: model,
    model,
    db: { ...BASE_DB, ...db },
    arg: { formated: chatPlain, bias: {}, useStreaming: false, previewBody: true, ...argOver },
    skipWaits: true,
    ...over,
  }
}

function preview(o: Outcome): any {
  expect(o.thrown).toBeUndefined()
  expect(o.requests.length).toBe(0)
  expect(o.response?.type).toBe('success')
  return JSON.parse(o.response.result)
}

describe('OpenAI 계열 모델 전부의 요청 본문(미리보기)', () => {
  it('모델 목록에서 OpenAI 계열 모델을 찾았다', () => {
    expect(familyIds.length).toBeGreaterThan(50)
  })

  for (const id of familyIds) {
    it(id, async () => {
      // 스트리밍 끔
      await same(pv(id))
      // 스트리밍 켬
      await same(pv(id, { useStreaming: true }, { useStreaming: true }))
    })
  }
})

describe('OpenAI 계열 대표 설정 변형', () => {
  const GPT = 'gpt4o'

  it('모델 id 별칭(내부 이름)이 실제 모델 이름으로 바뀐다', async () => {
    for (const id of ['gpt35', 'gpt35_16k', 'gpt4', 'gpt4_32k', 'gpt4_turbo', 'gpt4o', 'gpt4om', 'gpt4o1-mini', 'gpt45', 'gptvi4_1106', 'gpt35_0301']) {
      await same(pv(id))
    }
  })

  it('다른 모드(submodel, memory, emotion, translate, otherAx)', async () => {
    for (const mode of ['submodel', 'memory', 'emotion', 'translate', 'otherAx']) {
      await same(pv(GPT, { subModel: 'gpt4om' }, {}, { mode }))
    }
  })

  describe('매개변수 범위 끝값', () => {
    const extremes: [string, Record<string, any>, Record<string, any>][] = [
      ['temperature 0', { temperature: 0 }, {}],
      ['temperature 200', { temperature: 200 }, {}],
      ['인자 temperature 0', {}, { temperature: 0 }],
      ['인자 temperature 2', {}, { temperature: 2 }],
      ['maxResponse 1', { maxResponse: 1 }, {}],
      ['인자 maxTokens 0', {}, { maxTokens: 0 }],
      ['인자 maxTokens 큰 값', {}, { maxTokens: 1000000 }],
      ['top_p 0', { top_p: 0 }, {}],
      ['top_p 1', { top_p: 1 }, {}],
      ['PresensePenalty 인자', {}, { PresensePenalty: 0.9 }],
      ['frequencyPenalty 인자', {}, { frequencyPenalty: -0.5 }],
      ['PresensePenalty 설정 100', { PresensePenalty: 100, frequencyPenalty: -100 }, {}],
      ['seed', { generationSeed: 12345 }, {}],
      ['seed 0', { generationSeed: 0 }, {}],
      ['seed 음수', { generationSeed: -1 }, {}],
    ]
    for (const [name, db, arg] of extremes) {
      it(name, async () => {
        await same(pv(GPT, db, arg))
        await same(pv('claude-3-5-sonnet-20241022', db, arg))
        await same(pv('gpt-5.4', db, arg))
      })
    }
  })

  describe('추가 매개변수(additionalParams)', () => {
    it('추가 매개변수와 머리', async () => {
      const db = {
        enableCustomFlags: false,
        additionalParams: [['top_k', '40'], ['custom_flag', 'true'], ['name_str', 'abc'], ['header:X-Extra', 'yes'], ['nested.value', '3']],
      }
      await same(pv(GPT, db))
      await same(pv('reverse_proxy', { ...db, customProxyRequestModel: 'x', forceReplaceUrl: 'https://p.example/v1' }))
    })
    it('추가 매개변수 stream=true 는 스트리밍이 꺼져 있으면 되돌린다', async () => {
      await same(pv(GPT, { additionalParams: [['stream', 'true']] }))
    })
    it('추가 매개변수가 기존 키를 덮어쓴다', async () => {
      await same(pv(GPT, { additionalParams: [['model', 'overridden'], ['max_tokens', '5'], ['messages', '[]']] }))
    })
  })

  describe('멀티모달 메시지', () => {
    it('이미지(gptVisionQuality 별)', async () => {
      for (const q of ['low', 'high', 'auto']) {
        await same(pv(GPT, { gptVisionQuality: q }, { formated: chatMultimodal }))
      }
    })
    it('이미지 입력을 지원하지 않는 모델에서 logit_bias 처리', async () => {
      const arg = { formated: chatMultimodal, biasString: [['[[1234]]', 5]] }
      await same(pv('claude-3-5-sonnet-20241022', {}, arg))
      await same(pv('gemini-2.5-pro', {}, arg))
      await same(pv(GPT, {}, arg))
      await same(pv('reverse_proxy', { customProxyRequestModel: 'x', forceReplaceUrl: 'https://p.example/v1', proxyRequestModel: 'gpt4o' }, arg))
    })
    it('assistant 의 이미지는 그대로 둔다', async () => {
      const chat = [{ role: 'assistant', content: 'a', multimodals: [{ type: 'image', base64: PNG_DATA }] }, { role: 'user', content: 'b', multimodals: [{ type: 'image', base64: JPEG_DATA }] }]
      await same(pv(GPT, {}, { formated: chat }))
    })
  })

  describe('메시지 필드 정리', () => {
    const chat = [
      { role: 'system', content: 'sys', memo: 'NewChat' },
      { role: 'user', content: 'u', name: 'example_user', removable: true, attr: ['x'], thoughts: ['t'], cachePoint: true },
      { role: 'assistant', content: 'a', name: 'bob', memo: 'm' },
      { role: 'function', content: 'fn out', name: 'fn' },
      { role: 'user', content: '', memo: 'NewChat' },
      { role: 'user', content: 'last' },
    ]
    it('newOAIHandle 켬', async () => {
      await same(pv(GPT, { newOAIHandle: true }, { formated: chat }))
    })
    it('newOAIHandle 끔', async () => {
      await same(pv(GPT, { newOAIHandle: false }, { formated: chat }))
    })
    it('역할이 섞인 채팅', async () => {
      await same(pv(GPT, {}, { formated: chatSameRole }))
    })
    it('빈 채팅', async () => {
      await same(pv(GPT, {}, { formated: [] }))
    })
  })

  describe('도구 정의', () => {
    it('도구가 있으면 tools 가 붙는다', async () => {
      const o = await same(pv(GPT, {}, { tools: [toolDef, toolDef2] }))
      expect(preview(o).body.tools.length).toBe(2)
    })
    it('도구 스키마의 $schema, additionalProperties 정리', async () => {
      await same(pv(GPT, {}, { tools: [toolDef] }))
    })
    it('도구 호출이 들어 있는 이전 대화', async () => {
      await same(pv(GPT, {}, { formated: chatWithToolCall('call_1', 'get_weather'), tools: [toolDef] }), () => undefined)
    })
    it('도구가 있으면 multiGen 은 실패', async () => {
      await same(pv(GPT, { genTime: 2 }, { tools: [toolDef] }), (o) => {
        expect(o.response.type).toBe('fail')
      })
    })
    it('도구가 비어 있으면 tools 가 붙지 않는다', async () => {
      const o = await same(pv(GPT, {}, { tools: [] }))
      expect(preview(o).body.tools).toBeUndefined()
    })
  })

  describe('생각·추론 관련 설정', () => {
    const modelWithFlag = (flag: number, formats = [F.OpenAICompatible]) => origModels.LLMModels.find((m: any) => m.flags.includes(flag) && formats.includes(m.format))?.id as string
    it('deepSeek 생각 토글(deepseekThinkingType)', async () => {
      const id = modelWithFlag(FL.deepSeekThinkingToggle)
      expect(id).toBeTruthy()
      for (const type of ['enabled', 'disabled', undefined]) {
        for (const effort of ['high', 'max', undefined]) {
          await same(pv(id, { deepseekThinkingType: type, deepseekReasoningEffort: effort }))
        }
      }
    })
    it('deepSeek 접두사(prefix)', async () => {
      const id = modelWithFlag(FL.deepSeekPrefix)
      expect(id).toBeTruthy()
      await same(pv(id, {}, { formated: [...chatPlain, { role: 'assistant', content: 'prefix text' }] }))
    })
    it('deepSeek 생각 입력(reasoning_content)', async () => {
      const id = modelWithFlag(FL.deepSeekThinkingInput)
      expect(id).toBeTruthy()
      await same(pv(id, {}, { formated: [...chatPlain, { role: 'assistant', content: 'resp', thoughts: ['t1', 't2'] }] }))
    })
    it('developer 역할(DeveloperRole)', async () => {
      const id = modelWithFlag(FL.DeveloperRole)
      expect(id).toBeTruthy()
      await same(pv(id))
    })
    it('max_completion_tokens(OAICompletionTokens)', async () => {
      const id = modelWithFlag(FL.OAICompletionTokens)
      expect(id).toBeTruthy()
      const o = await same(pv(id))
      expect(preview(o).body.max_tokens).toBeUndefined()
    })
    it('구조화 출력 지원 안 함(noStructuredOutput)', async () => {
      const id = modelWithFlag(FL.noStructuredOutput)
      if (!id) return
      await same(pv(id, { jsonSchemaEnabled: true }, { schema: JSON_SCHEMA_INTERFACE }))
    })
    it('thinking_tokens 등 모델 매개변수 이름', async () => {
      for (const id of familyIds.slice(0, 20)) {
        await same(pv(id, { temperature: 123, top_p: 0.33, frequencyPenalty: 7, PresensePenalty: 9 }))
      }
    })
  })

  describe('구조화 출력(JSON 스키마)', () => {
    it('jsonSchemaEnabled', async () => {
      await same(pv(GPT, { jsonSchemaEnabled: true }))
    })
    it('arg.schema', async () => {
      const o = await same(pv(GPT, {}, { schema: JSON_SCHEMA_INTERFACE }))
      expect(preview(o).body.response_format.type).toBe('json_schema')
    })
    it('스키마 인터페이스가 아닌 값', async () => {
      await same(pv(GPT, {}, { schema: JSON.stringify({ type: 'object', properties: { a: { type: 'string' } } }) }))
    })
    it('OAIPrediction', async () => {
      await same(pv(GPT, { OAIPrediction: 'predicted content' }))
    })
  })

  describe('OpenRouter', () => {
    const OR = { openrouterRequestModel: 'anthropic/claude-x', proxyRequestModel: 'proxy-req-model' }
    it('기본', async () => {
      await same(pv('openrouter', OR))
    })
    it('fallback, middle-out, provider', async () => {
      await same(pv('openrouter', { ...OR, openrouterFallback: true, openrouterMiddleOut: true, openrouterProvider: { order: ['A', 'B'], only: ['C'], ignore: ['D'] } }))
    })
    it('provider 가 비어 있는 목록뿐이면 붙지 않는다', async () => {
      await same(pv('openrouter', { ...OR, openrouterProvider: { order: [], only: [], ignore: [] } }))
    })
    it('instruct 프롬프트', async () => {
      await same(pv('openrouter', { ...OR, useInstructPrompt: true, instructChatTemplate: 'chatml' }))
    })
    it('instruct 프롬프트(jinja)', async () => {
      await same(pv('openrouter', { ...OR, useInstructPrompt: true, instructChatTemplate: 'jinja', JinjaTemplate: '{% for m in messages %}{{ m.role }}:{{ m.content }}\n{% endfor %}' }))
    })
    it('스트리밍', async () => {
      await same(pv('openrouter', { ...OR, useStreaming: true }, { useStreaming: true }))
    })
    it.todo('risu/free 모델: 원본 getFreeOpenRouterModels(model/openrouter.ts:139)를 옮긴 구현이 src 에 아직 없다(RequestOpenAI 의 deps.getFreeOpenRouterModels 연결 쪽 일)')
  })

  describe('NanoGPT', () => {
    it('기본', async () => {
      await same(pv('nanogpt', { nanogptRequestModel: 'nano-model' }))
    })
    it('provider 머리와 구독 주소', async () => {
      await same(pv('nanogpt', { nanogptRequestModel: 'nano-model', nanogptProvider: 'prov', nanogptUseSubscriptionEndpoint: true }))
      await same(pv('nanogpt', { nanogptRequestModel: 'nano-model', nanogptProvider: 'prov', nanogptUseSubscriptionEndpoint: false }))
    })
  })

  describe('사용자 지정 주소·역프록시', () => {
    const RP = { customProxyRequestModel: 'my-model', forceReplaceUrl: 'https://proxy.example/v1', proxyKey: 'PK' }
    it('autofillRequestUrl 의 여러 주소 모양', async () => {
      for (const url of ['https://p.example/v1', 'https://p.example/v1/', 'https://p.example', 'https://p.example/', 'https://p.example/v1/chat/completions', 'https://p.example/v1/chat/completions/', 'https://p.example/openai']) {
        await same(pv('reverse_proxy', { ...RP, forceReplaceUrl: url, autofillRequestUrl: true }))
        await same(pv('reverse_proxy', { ...RP, forceReplaceUrl: url, autofillRequestUrl: false }))
      }
    })
    it('risu:: 접두사', async () => {
      await same(pv('reverse_proxy', { ...RP, forceReplaceUrl: 'risu::https://p.example/v1/chat/completions' }))
    })
    it('Ooba 모드(reverseProxyOobaMode)', async () => {
      await same(pv('reverse_proxy', { ...RP, reverseProxyOobaMode: true, reverseProxyOobaArgs: { mode: 'chat', top_k: 5, nope: null, keep: 0 } }))
    })
    it('proxyRequestModel 은 openrouter 와 reverse_proxy 에서 쓴다', async () => {
      await same(pv('reverse_proxy', { ...RP, proxyRequestModel: 'gpt4o', customProxyRequestModel: '' }))
      await same(pv('reverse_proxy', { ...RP, proxyRequestModel: 'custom', customProxyRequestModel: 'gpt-custom' }))
    })
    it('Flex 처리(openAIFlexProcessing)는 공식 OpenAI 주소에만', async () => {
      await same(pv(GPT, { openAIFlexProcessing: true }))
      await same(pv('reverse_proxy', { ...RP, openAIFlexProcessing: true, forceReplaceUrl: 'https://api.openai.com/v1/chat/completions' }))
      await same(pv('reverse_proxy', { ...RP, openAIFlexProcessing: true, forceReplaceUrl: 'https://api.openai.com.evil.example/v1/chat/completions' }))
      await same(pv('reverse_proxy', { ...RP, openAIFlexProcessing: true, forceReplaceUrl: 'https://proxy.example/v1/chat/completions' }))
      await same(pv('claude-3-5-sonnet-20241022', { openAIFlexProcessing: true }))
    })
    it('xcustom::: 사용자 모델(key, url, flags)', async () => {
      const customModels = [
        { id: 'xcustom:::a', name: 'A', internalId: 'a-internal', url: 'https://custom.example/v1/chat/completions', format: F.OpenAICompatible, tokenizer: 0, key: 'CK', flags: [] },
        { id: 'xcustom:::b', name: 'B', internalId: 'b-internal', url: 'https://api.openai.com/v1/chat/completions', format: F.OpenAICompatible, tokenizer: 0, key: '', flags: [FL.hasImageInput] },
        { id: 'xcustom:::c', name: 'C', internalId: 'c-internal', url: 'https://custom.example/v1/responses', format: F.OpenAIResponseAPI, tokenizer: 0, key: 'CK2', flags: [] },
      ]
      for (const id of ['xcustom:::a', 'xcustom:::b', 'xcustom:::c']) {
        await same(pv(id, { customModels, openAIFlexProcessing: true }))
      }
    })
    it('xcustom::: 목록에 없는 모델', async () => {
      await same(pv('xcustom:::missing', { customModels: [] }))
    })
    it('keyIdentifier 가 있는 모델', async () => {
      const m = origModels.LLMModels.find((x: any) => x.keyIdentifier && FAMILY.includes(x.format))
      if (m) await same(pv(m.id, { OaiCompAPIKeys: { [m.keyIdentifier]: 'IDENT-KEY' } }))
    })
    it('endpoint 가 있는 모델', async () => {
      const m = origModels.LLMModels.find((x: any) => x.endpoint && FAMILY.includes(x.format))
      if (m) await same(pv(m.id))
    })
  })

  describe('로컬 네트워크 모드', () => {
    for (const mode of [undefined, 'off', 'auto', 'on', 'local_network']) {
      it('localNetworkMode=' + String(mode), async () => {
        const RP = { customProxyRequestModel: 'my-model', proxyKey: 'PK' }
        for (const url of ['http://localhost:8000/v1/chat/completions', 'http://192.168.0.5:8000/v1/chat/completions', 'http://127.0.0.1:1234/v1/chat/completions', 'https://public.example/v1/chat/completions']) {
          await same(pv('reverse_proxy', { ...RP, forceReplaceUrl: url, localNetworkMode: mode, localNetworkTimeoutSec: 120 }))
          await same(pv('reverse_proxy', { ...RP, forceReplaceUrl: url, localNetworkMode: mode, localNetworkTimeoutSec: 120, useStreaming: true }, { useStreaming: true }))
        }
      })
    }
  })

  describe('Mistral 형식', () => {
    it('역할이 섞인 채팅 합치기', async () => {
      const chat = [
        { role: 'assistant', content: 'starts with assistant' },
        { role: 'user', content: 'u1' }, { role: 'user', content: 'u2' },
        { role: 'system', content: 's after user' }, { role: 'system', content: 's2' },
        { role: 'assistant', content: 'a' }, { role: 'system', content: 's after assistant' },
        { role: 'function', content: 'fn' },
      ]
      await same(pv('mistral-large-latest', {}, { formated: chat }))
      await same(pv('mistral-large-latest', {}, { formated: [{ role: 'system', content: 'sys' }, ...chatPlain.slice(1)] }))
    })
    it('사용자 지정 주소', async () => {
      await same(pv('mistral-small-latest', { mistralKey: 'MK' }, { customURL: 'https://my.mistral/v1/chat/completions', key: 'KEY-OVERRIDE' }))
    })
  })

  describe('옛 지시 모델', () => {
    it('instructgpt35 는 미리보기를 지원하지 않는다', async () => {
      await same(pv('instructgpt35'), (o) => {
        expect(o.response.result).toContain('not supported in preview')
      })
    })
  })

  describe('인자로 오는 주소·키', () => {
    it('customURL 과 key 인자', async () => {
      await same(pv(GPT, {}, { customURL: 'https://other.example/v1/chat/completions', key: 'ARG-KEY' }))
    })
  })

  describe('bias', () => {
    it('인자 bias 객체와 문자열 bias', async () => {
      await same(pv(GPT, {}, { bias: { 12: 5, 34: -100 }, biasString: [['[[56]]', 7], ['hello', -3]] }), (o) => {
        const body = preview(o).body
        expect(body.logit_bias['12']).toBe(5)
        expect(body.logit_bias['56']).toBe(7)
      })
    })
    it('bias 가 비어 있으면 logit_bias 가 빠진다', async () => {
      const o = await same(pv(GPT, {}, { bias: {} }))
      expect(preview(o).body.logit_bias).toBeUndefined()
    })
    it('강한 금지(-101)', async () => {
      await same(pv(GPT, {}, { biasString: [['Hello', -101]] }), (o) => {
        expect(Object.keys(preview(o).body.logit_bias ?? {}).length).toBeGreaterThan(0)
      })
    })
  })

  describe('캐시 지점·플러그인 인자', () => {
    it('cachePoint 가 있는 채팅', async () => {
      await same(pv(GPT, {}, { formated: [{ role: 'system', content: 's', cachePoint: true }, { role: 'user', content: 'u', cachePoint: true }] }))
    })
  })
})
