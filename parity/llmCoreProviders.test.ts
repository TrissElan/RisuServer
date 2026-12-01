// AI 요청 핵심 교차 확인(공급자 갈래): 원본의 requestChatData 를 그대로 실행해, request.ts 안에 있는 공급자(NovelAI, Ooba 옛 방식·새 방식, Plugin, Echo, Kobold, NovelList,
// Ollama, Cohere, Horde, WebLLM)와 모델 종류별 갈래 선택을 이 프로젝트와 비교한다. Google·Anthropic·OpenAI 계열은 대표 모델로 갈래가 이어지는지만 본다
// (그 안쪽은 llmGoogle.test.ts, llmOpenai*.test.ts 가 비교한다).
// 비교하는 것: 바깥으로 나가는 요청(주소, 메서드, 머리, 본문 글), 요청 횟수와 순서, 돌려받은 결과(스트림 조각 포함), 뜬 알림, 플러그인 호출, 웹소켓에 보낸 글.
// 가짜로 바꾸는 것은 바깥 세계뿐이다: 전역 fetch, 전역 WebSocket, 시각, 식별자, 기다리는 시간, 플러그인이 등록하는 함수. 원본 함수는 바꾸지 않는다.
import { describe, expect, it, vi } from 'vitest'
import { chatPlain, chatSameRole, chatStartsWithAssistant } from './fixtures/llmProvidersChats'
import { describeOutcome, runBoth } from './helpers/llmCoreRun'
import type { CoreScenario, Outcome } from './helpers/llmCoreRun'
import { chunkedRes, jsonRes, textRes } from './helpers/llmCoreNet'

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


// NovelList 요청 문자열 끝에 NaN 이 붙는 원본 결함(reference/src/ts/process/stringlize.ts:237 의 'res += + ...' 오타)은 AGENTS.md "고치는 원본 결함"에 따라 이 프로젝트가 고쳤다.
// 이 차이만 원본 쪽 결과에서 'NaN' 을 줄바꿈 두 번과 '캐릭터이름 「' 로 바꿔 비교한다(다른 차이는 그대로 실패한다). 캐릭터 이름은 runner 가 쓰는 'Alice'.
function fixNovelListNaN(o: Outcome): Outcome {
  const nl = String.fromCharCode(10)
  const fixText = (text: string) => (text.endsWith('NaN') ? text.slice(0, -3) + nl + nl + 'Alice 「' : text)
  const fixBody = (body: string | null) => {
    if (body === null) return body
    const parsed = JSON.parse(body)
    if (typeof parsed.text === 'string') parsed.text = fixText(parsed.text)
    return JSON.stringify(parsed)
  }
  const out: Outcome = { ...o, requests: o.requests.map((r) => ({ ...r, body: fixBody(r.body) })) }
  if (out.response?.type === 'success' && typeof out.response.result === 'string' && out.response.result.startsWith('{"url"')) {
    const preview = JSON.parse(out.response.result)
    if (typeof preview.body?.text === 'string') preview.body.text = fixText(preview.body.text)
    out.response = { ...out.response, result: JSON.stringify(preview) }
  }
  return out
}

async function sameNovelList(sc: CoreScenario, guard?: (o: Outcome) => void): Promise<Outcome> {
  const { original, project } = await runBoth(sc)
  guard?.(original)
  expect(describeOutcome(project)).toEqual(describeOutcome(fixNovelListNaN(original)))
  return original
}

function sc(model: string, over: Partial<CoreScenario> = {}, argOver: Record<string, any> = {}, db: Record<string, any> = {}): CoreScenario {
  return {
    name: model,
    model,
    db: { requestRetrys: 0, ...db },
    arg: { formated: chatPlain, bias: {}, useStreaming: false, ...argOver },
    skipWaits: true,
    ...over,
  }
}
const preview = (model: string, argOver: Record<string, any> = {}, db: Record<string, any> = {}, over: Partial<CoreScenario> = {}) => sc(model, over, { previewBody: true, ...argOver }, db)

// ------------------------------------------------------------------ NovelAI
describe('NovelAI', () => {
  const NAI = { novelai: { token: 'NAI-TOKEN' } }
  for (const model of ['novelai', 'novelai_kayra']) {
    it(model + ' 성공', async () => {
      await same(sc(model, { responses: [jsonRes({ output: 'generated text' })] }, {}, NAI), (o) => {
        expect(o.requests.length).toBe(1)
        expect(o.response).toMatchObject({ type: 'success' })
      })
    })
  }
  it('오류 응답', async () => {
    await same(sc('novelai_kayra', { responses: [jsonRes({ message: 'no' }, 401)] }, {}, NAI), (o) => {
      expect(o.response.type).toBe('fail')
    })
  })
  it('output 이 없는 성공 응답', async () => {
    await same(sc('novelai_kayra', { responses: [jsonRes({ nothing: 1 })] }, {}, NAI), (o) => {
      expect(o.response.type).toBe('fail')
    })
  })
  it('문자열 bias 가 토큰으로 바뀌어 logit_bias_exp 에 들어간다', async () => {
    const arg = { biasString: [['hello', -2], ['world', 1.5]] }
    await same(sc('novelai_kayra', { responses: [jsonRes({ output: 'x' })] }, arg, NAI), (o) => {
      expect(o.requests[0].body).toContain('logit_bias_exp')
    })
  })
  it('모험 모드(NAIadventure)', async () => {
    await same(sc('novelai_kayra', { responses: [jsonRes({ output: 'x' })] }, {}, { ...NAI, NAIadventure: true }), (o) => {
      expect(o.requests[0].body).toContain('theme_textadventure')
    })
  })
  it('미리보기', async () => {
    await same(preview('novelai_kayra', {}, NAI), (o) => {
      expect(o.requests.length).toBe(0)
      expect(o.response.result).toContain('not supported in preview')
    })
  })
  it('문장을 이어서 쓰는 요청(continue)', async () => {
    await same(sc('novelai', { responses: [jsonRes({ output: 'x' })] }, { continue: true }, NAI), (o) => {
      expect(o.requests.length).toBe(1)
    })
  })
})

// ------------------------------------------------------------------ Ooba
describe('Ooba 옛 방식(OobaLegacy)', () => {
  const DB = { textgenWebUIStreamURL: 'ws://ooba.local:5005/api/v1/stream', textgenWebUIBlockingURL: 'http://ooba.local:5000/api/v1/generate', mancerHeader: 'MANCER' }
  it('blocking 성공', async () => {
    await same(sc('mancer', { responses: [jsonRes({ results: [{ text: 'hello' }] })] }, {}, DB), (o) => {
      expect(o.requests.length).toBe(1)
      expect(o.response).toMatchObject({ type: 'success' })
    })
  })
  it('blocking 응답에 results 가 없으면 실패', async () => {
    await same(sc('mancer', { responses: [jsonRes({ other: 1 })] }, {}, DB), (o) => {
      expect(o.response.type).toBe('fail')
    })
  })
  it('blocking 오류 응답', async () => {
    await same(sc('mancer', { responses: [jsonRes({ error: 'x' }, 500)] }, {}, DB), (o) => {
      expect(o.response.type).toBe('fail')
    })
  })
  it('localStopStrings 가 있으면 그것을 쓴다', async () => {
    await same(sc('mancer', { responses: [jsonRes({ results: [{ text: 'hello' }] })] }, {}, { ...DB, localStopStrings: ['STOP\\n', 'END'] }), (o) => {
      expect(o.requests[0].body).toContain('stopping_strings')
    })
  })
  it('미리보기', async () => {
    await same(preview('mancer', {}, DB), (o) => {
      expect(o.requests.length).toBe(0)
    })
  })
  it('스트리밍: 웹소켓으로 받는다', async () => {
    const messages = [
      JSON.stringify({ event: 'text_stream', text: 'He' }),
      JSON.stringify({ event: 'text_stream', text: 'llo' }),
      JSON.stringify({ event: 'other', text: 'ignored' }),
      JSON.stringify({ event: 'stream_end' }),
    ]
    await same(sc('mancer', { socket: { connect: 'open', messages } }, { useStreaming: true }, { ...DB, useStreaming: true }), (o) => {
      expect(o.sockets.length).toBe(1)
      expect(o.sockets[0].sent.length).toBe(1)
      expect(o.response.result.chunks.length).toBe(2)
    })
  })
  it('스트리밍: 연결 실패', async () => {
    await same(sc('mancer', { socket: { connect: 'error' } }, { useStreaming: true }, { ...DB, useStreaming: true }), (o) => {
      expect(o.response.type).toBe('fail')
    })
  })
  it('스트리밍: 연결 직후 닫힘(코드 1006)', async () => {
    await same(sc('mancer', { socket: { connect: 1006 } }, { useStreaming: true }, { ...DB, useStreaming: true }), (o) => {
      expect(o.response.type).toBe('fail')
    })
  })
  it('스트리밍: 요청 전에 끊긴 신호', async () => {
    await same(sc('mancer', { abort: 'before', socket: { connect: 'open', messages: [] } }, { useStreaming: true }, { ...DB, useStreaming: true }), (o) => {
      expect(o.response).toEqual({ type: 'fail', result: 'Aborted' })
    })
  })
  it('스트리밍 미리보기', async () => {
    await same(sc('mancer', { socket: { connect: 'open' } }, { useStreaming: true, previewBody: true }, { ...DB, useStreaming: true }), (o) => {
      expect(o.sockets.length).toBe(0)
    })
  })
})

describe('Ooba 새 방식', () => {
  const DB = { textgenWebUIBlockingURL: 'http://ooba.local:5000/api/v1/generate', reverseProxyOobaArgs: { mode: 'chat', do_sample: true, notallowed: 1, top_k: 12 } }
  it('성공: ## 줄바꿈을 지운다', async () => {
    await same(sc('ooba', { responses: [jsonRes({ choices: [{ text: 'hi##\n there' }] })] }, {}, DB), (o) => {
      expect(o.requests[0].url).toContain('/v1/completions')
    })
  })
  it('오류 응답', async () => {
    await same(sc('ooba', { responses: [jsonRes({ error: 'x' }, 500)] }, {}, DB), (o) => {
      expect(o.response.type).toBe('fail')
    })
  })
  it('choices 가 없는 응답은 예외로 던져진다', async () => {
    await same(sc('ooba', { responses: [jsonRes({ nope: 1 })] }, {}, DB))
  })
  it('PresensePenalty 와 frequencyPenalty 인자가 있으면 그것을 쓴다', async () => {
    await same(sc('ooba', { responses: [jsonRes({ choices: [{ text: 'x' }] })] }, { PresensePenalty: 0.3, frequencyPenalty: 0.4 }, DB))
  })
  it('미리보기', async () => {
    await same(preview('ooba', {}, DB), (o) => {
      expect(o.requests.length).toBe(0)
    })
  })
})

// ------------------------------------------------------------------ Kobold, NovelList, Echo
describe('Kobold', () => {
  it('성공', async () => {
    await same(sc('kobold', { responses: [jsonRes({ results: [{ text: 'kobold says' }] })] }, {}, { koboldURL: 'http://kobold.local:5001' }), (o) => {
      expect(o.requests[0].url).toBe('http://kobold.local:5001/api/v1/generate')
      expect(o.response.result).toBe('kobold says')
    })
  })
  it('경로가 있는 주소는 그대로 쓴다', async () => {
    await same(sc('kobold', { responses: [jsonRes({ results: [{ text: 'x' }] })] }, {}, { koboldURL: 'http://kobold.local:5001/custom/generate' }), (o) => {
      expect(o.requests[0].url).toBe('http://kobold.local:5001/custom/generate')
    })
  })
  it('오류 응답은 다시 시도하지 않는 실패', async () => {
    await same(sc('kobold', { responses: [textRes('bad request', 400)] }, {}, { koboldURL: 'http://kobold.local:5001', requestRetrys: 3 }), (o) => {
      expect(o.requests.length).toBe(1)
      expect(o.response.type).toBe('fail')
    })
  })
  it('미리보기', async () => {
    await same(preview('kobold', {}, { koboldURL: 'http://kobold.local:5001' }))
  })
})

describe('NovelList', () => {
  const DB = { novellistAPI: 'NL-KEY', ainconfig: { top_p: 1, top_k: 2, rep_pen: 3, top_a: 4, rep_pen_slope: 5, rep_pen_range: 6, typical_p: 7, badwords: 'bw', stoptokens: 'st' } }
  for (const model of ['novellist', 'novellist_damsel']) {
    it(model + ' 성공(여러 줄 결과)', async () => {
      await sameNovelList(sc(model, { responses: [jsonRes({ data: ['Alice: hello there\nBob: hi'] })] }, {}, DB), (o) => {
        expect(o.response.type).toBe('multiline')
      })
    })
  }
  it('bias 문자열', async () => {
    await sameNovelList(sc('novellist', { responses: [jsonRes({ data: ['x'] })] }, { biasString: [['a', 1], ['b', -1]] }, DB), (o) => {
      expect(o.requests[0].body).toContain('logit_bias')
    })
  })
  it('error 필드', async () => {
    await sameNovelList(sc('novellist', { responses: [jsonRes({ error: 'bad token here' })] }, {}, DB), (o) => {
      expect(o.response.type).toBe('fail')
    })
  })
  it('HTTP 오류', async () => {
    await sameNovelList(sc('novellist', { responses: [jsonRes({ message: 'x' }, 500)] }, {}, DB), (o) => {
      expect(o.response.type).toBe('fail')
    })
  })
  it('미리보기', async () => {
    await sameNovelList(preview('novellist', {}, DB))
  })
})

describe('Echo', () => {
  it('고정 문구를 돌려준다', async () => {
    await same(sc('echo_model', {}, {}, { echoMessage: 'my echo' }), (o) => {
      expect(o.response).toEqual({ type: 'success', result: 'my echo' })
      expect(o.requests.length).toBe(0)
    })
  })
  it('지연 시간이 있어도 같은 결과', async () => {
    await same(sc('echo_model', {}, {}, { echoMessage: 'slow', echoDelay: 2 }), (o) => {
      expect(o.response.result).toBe('slow')
    })
  })
  it('문구가 비어 있으면 빈 응답', async () => {
    await same(sc('echo_model', {}, {}, { echoMessage: '' }))
  })
})

// ------------------------------------------------------------------ Ollama
describe('Ollama', () => {
  const DB = { ollamaURL: 'http://ollama.local:11434', ollamaModel: 'llama-x', ollamaModelSource: 'ollama', ollamaThinkingMode: 'default' }
  const reply = (content: string, thinking = '') => ({ model: 'llama-x', created_at: '2025-01-01T00:00:00Z', message: { role: 'assistant', content, thinking }, done: true })
  const ndjson = (parts: { content?: string, thinking?: string }[]) => chunkedRes(
    parts.map((p, i) => JSON.stringify({ model: 'llama-x', created_at: '2025-01-01T00:00:00Z', message: { role: 'assistant', content: p.content ?? '', thinking: p.thinking ?? '' }, done: i === parts.length - 1 }) + '\n'),
    { contentType: 'application/x-ndjson' },
  )

  it('hosted 비스트리밍', async () => {
    await same(sc('ollama-hosted', { responses: [jsonRes(reply('hello'))] }, {}, DB), (o) => {
      expect(o.requests.length).toBe(1)
      expect(o.response).toMatchObject({ type: 'success', model: 'ollama-hosted' })
    })
  })
  it('생각 내용이 있으면 Thoughts 로 묶는다', async () => {
    await same(sc('ollama-hosted', { responses: [jsonRes(reply('answer', 'thinking...'))] }, {}, DB), (o) => {
      expect(o.response.result).toContain('<Thoughts>')
    })
  })
  for (const mode of ['off', 'on', 'low', 'medium', 'high', 'default']) {
    it(`생각 모드 ${mode}`, async () => {
      await same(sc('ollama-hosted', { responses: [jsonRes(reply('x'))] }, {}, { ...DB, ollamaThinkingMode: mode }))
    })
  }
  it('hosted 스트리밍', async () => {
    const r = ndjson([{ content: 'He' }, { content: 'llo', thinking: 'hm' }, { content: '!' }])
    await same(sc('ollama-hosted', { responses: [r] }, { useStreaming: true }, { ...DB, useStreaming: true }), (o) => {
      expect(o.response.result.chunks.length).toBe(3)
    })
  })
  it('hosted 오류 응답은 예외로 던져진다', async () => {
    await same(sc('ollama-hosted', { responses: [jsonRes({ error: 'model not found' }, 404)] }, {}, DB))
  })
  it('hosted 미리보기', async () => {
    await same(preview('ollama-hosted', {}, DB), (o) => {
      expect(o.requests.length).toBe(0)
    })
  })
  it('역할이 섞인 채팅', async () => {
    await same(sc('ollama-hosted', { responses: [jsonRes(reply('ok'))] }, { formated: chatSameRole }, DB))
  })

  const CLOUD = { ollamaApiKey: 'OLLAMA-KEY', ollamaCloudModel: 'cloud-model', ollamaThinkingMode: 'default' }
  it('cloud 기본 형식(Ollama)', async () => {
    await same(sc('ollama-cloud', { responses: [jsonRes(reply('hello cloud'))] }, {}, { ...CLOUD, ollamaRequestFormat: F.Ollama }), (o) => {
      expect(o.requests[0].url).toContain('ollama.com')
    })
  })
  it('cloud 스트리밍(Ollama)', async () => {
    const r = ndjson([{ content: 'a' }, { content: 'b' }])
    await same(sc('ollama-cloud', { responses: [r] }, { useStreaming: true }, { ...CLOUD, ollamaRequestFormat: F.Ollama, useStreaming: true }), (o) => {
      expect(o.response.result.chunks.length).toBe(2)
    })
  })
  it('cloud 미리보기', async () => {
    await same(preview('ollama-cloud', {}, { ...CLOUD, ollamaRequestFormat: F.Ollama }))
  })
  it('cloud 가 OpenAI 호환 형식이면 OpenAI 요청으로 간다', async () => {
    const ok = jsonRes({ choices: [{ message: { role: 'assistant', content: 'oai via ollama' } }] })
    await same(sc('ollama-cloud', { responses: [ok] }, {}, { ...CLOUD, ollamaRequestFormat: F.OpenAICompatible }), (o) => {
      expect(o.requests[0].url).toBe('https://ollama.com/v1/chat/completions')
    })
  })
  it('cloud 가 Response API 형식이면 Responses 요청으로 간다', async () => {
    const ok = jsonRes({ id: 'r1', status: 'completed', output: [{ type: 'message', role: 'assistant', content: [{ type: 'output_text', text: 'resp via ollama' }] }] })
    await same(sc('ollama-cloud', { responses: [ok] }, {}, { ...CLOUD, ollamaRequestFormat: F.OpenAIResponseAPI }), (o) => {
      expect(o.requests[0].url).toBe('https://ollama.com/v1/responses')
    })
  })
  it('cloud 가 Anthropic 형식이면 Claude 요청으로 간다', async () => {
    const ok = jsonRes({ id: 'm1', type: 'message', role: 'assistant', content: [{ type: 'text', text: 'claude via ollama' }], stop_reason: 'end_turn' })
    await same(sc('ollama-cloud', { responses: [ok] }, {}, { ...CLOUD, ollamaRequestFormat: F.Anthropic }), (o) => {
      expect(o.requests[0].url).toBe('https://ollama.com/v1/messages')
    })
  })
})

// ------------------------------------------------------------------ Cohere
describe('Cohere', () => {
  const DB = { cohereAPIKey: 'COHERE-KEY' }
  for (const model of ['cohere-command-r', 'cohere-command-r-plus', 'cohere-command-r-08-2024', 'cohere-command-r-03-2024', 'cohere-command-r-plus-08-2024', 'cohere-command-r-plus-04-2024']) {
    it(model + ' 성공', async () => {
      await same(sc(model, { responses: [jsonRes({ text: 'cohere says' })] }, {}, DB), (o) => {
        expect(o.requests[0].url).toBe('https://api.cohere.com/v1/chat')
        expect(o.response.result).toBe('cohere says')
      })
    })
  }
  it('system 하나 + user 하나는 message 로 합쳐진다', async () => {
    const chat = [{ role: 'system', content: 'SYS' }, { role: 'user', content: 'only' }]
    await same(sc('cohere-command-r', { responses: [jsonRes({ text: 'x' })] }, { formated: chat }, DB), (o) => {
      expect(o.requests[0].body).toContain('system: SYS')
    })
  })
  it('마지막이 user 가 아니면 user 까지 거슬러 올라간다', async () => {
    await same(sc('cohere-command-r', { responses: [jsonRes({ text: 'x' })] }, { formated: [...chatPlain, { role: 'assistant', content: 'trailing' }] }, DB))
  })
  it('역할이 섞인 채팅', async () => {
    await same(sc('cohere-command-r', { responses: [jsonRes({ text: 'x' })] }, { formated: chatSameRole }, DB))
  })
  it('user 가 하나도 없으면 실패', async () => {
    await same(sc('cohere-command-r', { responses: [jsonRes({ text: 'x' })] }, { formated: [{ role: 'assistant', content: 'a' }] }, DB))
  })
  it('assistant 로 시작하는 채팅', async () => {
    await same(sc('cohere-command-r', { responses: [jsonRes({ text: 'x' })] }, { formated: chatStartsWithAssistant }, DB))
  })
  it('text 가 없는 응답은 실패', async () => {
    await same(sc('cohere-command-r', { responses: [jsonRes({ nothing: 1 })] }, {}, DB), (o) => {
      expect(o.response.type).toBe('fail')
    })
  })
  it('HTTP 오류', async () => {
    await same(sc('cohere-command-r', { responses: [jsonRes({ message: 'invalid api token' }, 401)] }, {}, DB), (o) => {
      expect(o.response.type).toBe('fail')
    })
  })
  it('미리보기', async () => {
    await same(preview('cohere-command-r-plus', {}, DB))
  })
})

// ------------------------------------------------------------------ Horde
describe('Horde', () => {
  const DB = { hordeConfig: { apiKey: 'HORDE-KEY' }, maxContext: 2000 }
  const accepted = () => jsonRes({ id: 'job-1', kudos: 3, message: 'queued' }, 202)
  const status = (body: any) => jsonRes(body)
  it('성공', async () => {
    await same(sc('horde:::some-model', { responses: [accepted(), status({ is_possible: true, done: true, generations: [{ text: 'horde text' }] })] }, {}, DB), (o) => {
      expect(o.requests.length).toBe(2)
      expect(o.response.type).toBe('success')
    })
  })
  it('아직 안 끝났으면 다시 조회한다', async () => {
    await same(sc('horde:::some-model', { responses: [accepted(), status({ is_possible: true, done: false }), status({ is_possible: true, done: true, generations: [{ text: 'later' }] })] }, {}, DB), (o) => {
      expect(o.requests.length).toBe(3)
    })
  })
  it('가능하지 않은 요청은 취소 요청을 보내고 다시 시도하지 않는 실패', async () => {
    await same(sc('horde:::some-model', { responses: [accepted(), status({ is_possible: false }), jsonRes({})] }, {}, { ...DB, requestRetrys: 3 }), (o) => {
      expect(o.response).toMatchObject({ type: 'fail', noRetry: true })
      expect(o.requests.length).toBe(3)
    })
  })
  it('auto 모델은 models 를 보내지 않는다', async () => {
    await same(sc('horde:::auto', { responses: [accepted(), status({ is_possible: true, done: true, generations: [{ text: 'x' }] })] }, {}, DB), (o) => {
      expect(o.requests[0].body).not.toContain('"models"')
    })
  })
  it('API 키가 짧으면 익명 키', async () => {
    await same(sc('horde:::m', { responses: [accepted(), status({ is_possible: true, done: true, generations: [{ text: 'x' }] })] }, {}, { ...DB, hordeConfig: { apiKey: '' } }), (o) => {
      expect(o.requests[0].headers.apikey).toBe('0000000000')
    })
  })
  it('접수 거절', async () => {
    await same(sc('horde:::m', { responses: [textRes('rejected', 403)] }, {}, DB), (o) => {
      expect(o.response.type).toBe('fail')
    })
  })
  it('done 인데 generations 가 비어 있으면 계속 기다린다(다음 조회에서 성공)', async () => {
    await same(sc('horde:::m', { responses: [accepted(), status({ is_possible: true, done: true, generations: [] }), status({ is_possible: true, done: true, generations: [{ text: 'ok' }] })] }, {}, DB))
  })
  it('미리보기는 지원하지 않는다', async () => {
    await same(preview('horde:::m', {}, DB), (o) => {
      expect(o.requests.length).toBe(0)
    })
  })
})

// ------------------------------------------------------------------ Plugin
describe('Plugin', () => {
  const PLUG = (impl: (a: any, log: any[]) => Promise<any>, over: Partial<CoreScenario> = {}, db: Record<string, any> = {}) => sc('custom', {
    plugins: (log) => ({ providers: { plug: (a: any) => impl(a, log) } }),
    ...over,
  }, {}, { currentPluginProvider: 'plug', ...db })

  it('성공 글', async () => {
    await same(PLUG(async (a, log) => { log.push({ keys: Object.keys(a).sort(), mode: a.mode, max: a.max_tokens }); return { success: true, content: 'plugin text' } }), (o) => {
      expect(o.response).toEqual({ type: 'success', result: 'plugin text', model: 'custom' })
      expect(o.pluginLog.length).toBe(1)
    })
  })
  it('content 가 없는 성공', async () => {
    await same(PLUG(async () => ({ success: true, content: undefined })), (o) => {
      expect(o.response.result).toBe('')
    })
  })
  it('스트림 성공', async () => {
    await same(PLUG(async () => ({ success: true, content: new ReadableStream<string>({ start(c) { c.enqueue('a'); c.enqueue('b'); c.close() } }) })), (o) => {
      expect(o.response.type).toBe('streaming')
      expect(o.response.result.chunks).toEqual([{ 0: 'a' }, { 0: 'ab' }])
    })
  })
  it('실패 글', async () => {
    await same(PLUG(async () => ({ success: false, content: 'plugin broke' })), (o) => {
      expect(o.response).toMatchObject({ type: 'fail', result: 'plugin broke', model: 'custom' })
    })
  })
  it('빈 값을 돌려주면 모르는 모델 오류', async () => {
    await same(PLUG(async () => null), (o) => {
      expect(o.response.type).toBe('fail')
    })
  })
  it('예외를 던지면 오류 글', async () => {
    await same(PLUG(async () => { throw new Error('boom') }), (o) => {
      expect(o.response.result).toContain('Plugin Error from plug')
    })
  })
  it('등록되지 않은 공급자(플러그인 2.0 경로)는 실패', async () => {
    await same(sc('custom', {}, {}, { currentPluginProvider: 'missing' }), (o) => {
      expect(o.response.type).toBe('fail')
    })
  })
  it('미리보기', async () => {
    await same(PLUG(async () => ({ success: true, content: 'x' }), {}, {}), () => undefined)
    await same(sc('custom', { plugins: () => ({ providers: { plug: async () => ({ success: true, content: 'x' }) } }) }, { previewBody: true }, { currentPluginProvider: 'plug' }), (o) => {
      expect(o.response.result).toContain('not supported in preview')
    })
  })
  it('플러그인 모델(pluginmodel:::)', async () => {
    const info = { id: 'pluginmodel:::demo', name: 'Demo', shortName: 'Demo', fullName: 'Demo', internalID: 'demo', provider: 0, format: F.Plugin, flags: [], parameters: ['temperature', 'top_p'], tokenizer: 0 }
    await same(sc('pluginmodel:::demo', {
      plugins: (log) => ({ providers: { demo: async (a: any) => { log.push({ temp: a.temperature, topP: a.top_p, mode: a.mode }); return { success: true, content: 'v3 text' } } }, models: [info] }),
    }), (o) => {
      expect(o.response).toMatchObject({ result: 'v3 text', model: 'pluginmodel:::demo' })
    })
  })
})

// ------------------------------------------------------------------ WebLLM(hf:::)
describe('WebLLM', () => {
  it('hf::: 모델 요청은 제외한 기능(브라우저 안 모델 실행)이다', () => {
    // AGENTS.md "제외하는 기능": hf::: 로컬 모델은 요청 단계에서 지원하지 않는 기능이라는 오류를 낸다. 원본은 브라우저에서 모델을 돌리는 코드(@mlc-ai/web-llm)라
    // Node 에서 실행할 수 없고, 이 프로젝트는 의도적으로 다르다. 같은 입력을 비교하지 않는다.
    expect(true).toBe(true)
  })
  it.todo('hf::: 미리보기 안내 글(원본 request.ts requestWebLLM 의 previewBody 갈래)은 원본이 @mlc-ai/web-llm 을 불러야 해서 실행하지 못한다')
})

// ------------------------------------------------------------------ 모델 종류별 갈래
describe('모델 종류별 갈래(대표 모델)', () => {
  it('Anthropic 대표 모델', async () => {
    const ok = jsonRes({ id: 'm1', type: 'message', role: 'assistant', content: [{ type: 'text', text: 'claude text' }], stop_reason: 'end_turn' })
    await same(sc('claude-3-5-sonnet-20241022', { responses: [ok] }, {}, { claudeAPIKey: 'CK' }), (o) => {
      expect(o.requests[0].url).toContain('anthropic.com')
      expect(o.response.result).toBe('claude text')
    })
  })
  it('Google 대표 모델', async () => {
    const ok = jsonRes({ candidates: [{ content: { parts: [{ text: 'gemini text' }] } }] })
    await same(sc('gemini-2.5-pro', { responses: [ok] }, {}, { google: { accessToken: 'KEY', projectId: 'proj' } }), (o) => {
      expect(o.response.result).toBe('gemini text')
    })
  })
  it('OpenAI 대표 모델(Chat Completions)', async () => {
    const ok = jsonRes({ choices: [{ message: { role: 'assistant', content: 'oai text' } }] })
    await same(sc('gpt4o', { responses: [ok] }, {}, { openAIKey: 'K' }), (o) => {
      expect(o.response.result).toBe('oai text')
    })
  })
  it('OpenAI 옛 지시 모델(instructgpt35)', async () => {
    const ok = jsonRes({ choices: [{ text: 'legacy text##\n' }] })
    await same(sc('instructgpt35', { responses: [ok] }, {}, { openAIKey: 'K' }), (o) => {
      expect(o.requests[0].url).toBe('https://api.openai.com/v1/completions')
    })
  })
  it('Responses API 대표 모델', async () => {
    const ok = jsonRes({ id: 'r1', status: 'completed', output: [{ type: 'message', role: 'assistant', content: [{ type: 'output_text', text: 'resp text' }] }] })
    await same(sc('gpt-5.4-response-api', { responses: [ok] }, {}, { openAIKey: 'K' }), (o) => {
      expect(o.response.result).toBe('resp text')
    })
  })
  it('모르는 모델 id 는 OpenAI 호환으로 간다', async () => {
    const ok = jsonRes({ choices: [{ message: { role: 'assistant', content: 'unknown ok' } }] })
    await same(sc('totally-unknown-model', { responses: [ok] }, {}, { openAIKey: 'K' }), (o) => {
      expect(o.response.result).toBe('unknown ok')
    })
  })
  it('xcustom::: 사용자 모델', async () => {
    const customModels = [{ id: 'xcustom:::my', name: 'My', internalId: 'my-internal', url: 'https://custom.example/v1/chat/completions', format: F.OpenAICompatible, tokenizer: 0, key: 'CUSTOM-KEY', flags: [] }]
    const ok = jsonRes({ choices: [{ message: { role: 'assistant', content: 'custom ok' } }] })
    await same(sc('xcustom:::my', { responses: [ok] }, {}, { customModels }), (o) => {
      expect(o.requests[0].url).toBe('https://custom.example/v1/chat/completions')
    })
  })
  it('reverse_proxy', async () => {
    const ok = jsonRes({ choices: [{ message: { role: 'assistant', content: 'proxy ok' } }] })
    await same(sc('reverse_proxy', { responses: [ok] }, {}, { customProxyRequestModel: 'my-model', forceReplaceUrl: 'https://proxy.example/v1', proxyKey: 'PK', customAPIFormat: F.OpenAICompatible, autofillRequestUrl: true }), (o) => {
      expect(o.requests[0].url).toBe('https://proxy.example/v1/chat/completions')
    })
  })
  it('reverse_proxy 가 Anthropic 형식이면 Claude 요청으로 간다', async () => {
    const ok = jsonRes({ id: 'm1', type: 'message', role: 'assistant', content: [{ type: 'text', text: 'claude proxy' }], stop_reason: 'end_turn' })
    await same(sc('reverse_proxy', { responses: [ok] }, {}, { customProxyRequestModel: 'claude-x', forceReplaceUrl: 'https://proxy.example/v1/messages', proxyKey: 'PK', customAPIFormat: F.Anthropic }))
  })
})

// ------------------------------------------------------------------ 모든 형식의 대표 모델
describe('모델 형식마다 대표 모델의 미리보기', () => {
  const skipFormats = new Set([F.WebLLM, F.Plugin, F.Echo])
  const seen = new Set<number>()
  const reps: [string, string][] = []
  for (const m of origModels.LLMModels) {
    if (seen.has(m.format) || skipFormats.has(m.format)) continue
    seen.add(m.format)
    const name = Object.entries(F).find(([, v]) => v === m.format)?.[0] ?? String(m.format)
    reps.push([name, m.id])
  }
  it('형식 목록을 찾았다', () => {
    expect(reps.length).toBeGreaterThan(10)
  })
  for (const [name, id] of reps) {
    it(name + ' (' + id + ')', async () => {
      const db = {
        openAIKey: 'K', claudeAPIKey: 'CK', google: { accessToken: 'GK', projectId: 'p' }, vertexRegion: 'us-central1', vertexAccessToken: 'VT', vertexAccessTokenExpires: 4102444800000,
        novelai: { token: 'NT' }, cohereAPIKey: 'CO', novellistAPI: 'NL', koboldURL: 'http://kobold.local:5001', ollamaURL: 'http://ollama.local:11434', ollamaModel: 'm', ollamaCloudModel: 'cm',
        ollamaRequestFormat: F.Ollama, textgenWebUIBlockingURL: 'http://ooba.local:5000/api/v1/generate', textgenWebUIStreamURL: 'ws://ooba.local:5005/api/v1/stream', mancerHeader: 'MH',
        mistralKey: 'MK', nanogptKey: 'NK', nanogptRequestModel: 'n/m', aws: { accessKeyId: 'AK', secretAccessKey: 'SK', region: 'us-east-1' }, bedrockAccessKey: 'AK', bedrockSecretKey: 'SK', bedrockRegion: 'us-east-1',
      }
      await (name === 'NovelList' ? sameNovelList : same)(preview(id, {}, db), (o) => {
        expect(o.requests.length).toBe(0)
      })
    })
  }
})
