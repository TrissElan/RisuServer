// AI 요청 핵심 교차 확인: 원본의 requestChatData(reference/src/ts/process/request/request.ts:205-346)를 그대로 실행해
// 이 프로젝트의 createRequestChatData 와 비교한다. 재시도, 서버 오류 대기, 대체 모델, 빈 응답 대체, 금지 문자, escape, 플러그인 치환기, 요청 트리거, 중단 신호를 본다.
// 비교하는 것: 바깥으로 나가는 요청(주소, 메서드, 머리, 본문 글 - JSON 은 글 그대로라서 값과 키 순서 둘 다), 요청 횟수와 순서, 돌려받은 결과, 뜬 알림, 도구 호출, 트리거 호출, 플러그인 호출, 호출 뒤 인자의 모습.
// 가짜로 바꾸는 것은 바깥 세계뿐이다(parity/helpers/llmCoreNet.ts 와 llmCoreRun.ts 의 머리말 참고). 비교 대상인 원본 함수는 바꾸지 않는다.
// 모든 사례는 원본 쪽 결과에 대해서도 의도한 일이 실제로 일어났는지 확인한다(양쪽이 같은 오류로 끝나 우연히 같아지는 것을 막는다).
import { describe, expect, it, vi } from 'vitest'
import { chatPlain } from './fixtures/llmProvidersChats'
import { describeOutcome, runBoth } from './helpers/llmCoreRun'
import type { CoreScenario, Outcome } from './helpers/llmCoreRun'
import { jsonRes, textRes } from './helpers/llmCoreNet'

// 원본 tokenizer.ts:319 의 await import('@mlc-ai/web-tokenizers') 는 vitest 에서 Tokenizer 없는 모듈이 돌아온다. 같은 진짜 라이브러리 파일을 Node 에서 평가하게만 바꾼다(parity/tokenizer.test.ts 와 같다).
vi.mock('@mlc-ai/web-tokenizers', async () => {
  const { loadRealWebTokenizers } = await import('./helpers/tokenizerLibs')
  const { Tokenizer } = await loadRealWebTokenizers()
  return { Tokenizer, default: { Tokenizer } }
})

async function same(sc: CoreScenario, guard?: (o: Outcome) => void): Promise<Outcome> {
  const { original, project } = await runBoth(sc)
  guard?.(original)
  expect(describeOutcome(project)).toEqual(describeOutcome(original))
  return original
}

const oaiOk = (text: string) => jsonRes({ choices: [{ message: { role: 'assistant', content: text } }] })
const oaiErr = (message: string, status = 400) => jsonRes({ error: { message } }, status)
const base = (over: Partial<CoreScenario> = {}, argOver: Record<string, any> = {}): CoreScenario => ({
  name: 'core',
  model: 'gpt4o',
  db: { openAIKey: 'KEY', requestRetrys: 2 },
  arg: { formated: chatPlain, bias: {}, useStreaming: false, ...argOver },
  skipWaits: true,
  ...over,
})
const withDb = (sc: CoreScenario, db: Record<string, any>): CoreScenario => ({ ...sc, db: { ...sc.db, ...db } })

describe('requestChatData 재시도', () => {
  it('첫 요청 성공', async () => {
    await same(base({ responses: [oaiOk('hello')] }), (o) => {
      expect(o.requests.length).toBe(1)
      expect(o.response).toEqual({ type: 'success', result: 'hello' })
    })
  })

  it('실패 뒤 재시도로 성공', async () => {
    await same(base({ responses: [oaiErr('bad'), oaiOk('second')] }), (o) => {
      expect(o.requests.length).toBe(2)
      expect(o.response.result).toBe('second')
    })
  })

  for (const retrys of [0, 1, 2, 3]) {
    it(`requestRetrys=${retrys} 이면 계속 실패해도 ${retrys + 1}번 요청하고 마지막 실패를 돌려준다`, async () => {
      const responses = Array.from({ length: retrys + 3 }, (_, i) => oaiErr('fail' + i))
      await same(withDb(base({ responses }), { requestRetrys: retrys }), (o) => {
        expect(o.requests.length).toBe(retrys + 1)
        expect(o.response.type).toBe('fail')
      })
    })
  }

  it('requestRetrys 가 소수여도 같은 횟수', async () => {
    const responses = Array.from({ length: 6 }, (_, i) => oaiErr('fail' + i))
    await same(withDb(base({ responses }), { requestRetrys: 1.5 }), (o) => {
      expect(o.requests.length).toBe(2)
    })
  })

  it('noRetry 실패는 바로 돌려준다(Kobold 의 오류)', async () => {
    await same({
      name: 'kobold', model: 'kobold', db: { koboldURL: 'http://kobold.local:5001', requestRetrys: 3 },
      arg: { formated: chatPlain, bias: {}, useStreaming: false },
      responses: [jsonRes({ error: 'x' }, 500), oaiOk('never')],
      skipWaits: true,
    }, (o) => {
      expect(o.requests.length).toBe(1)
      expect(o.response.type).toBe('fail')
    })
  })

  it('서버 과부하 오류: 1초 기다리고 antiServerOverloads 가 켜지면 두 배로 재시도한다', async () => {
    const overloaded = jsonRes({ type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } }, 529)
    for (const anti of [false, true]) {
      const sc: CoreScenario = {
        name: 'overload', model: 'claude-3-5-sonnet-20241022', db: { requestRetrys: 2, antiServerOverloads: anti, claudeAPIKey: 'CK' },
        arg: { formated: chatPlain, bias: {}, useStreaming: false },
        responses: Array.from({ length: 8 }, () => overloaded),
        skipWaits: true,
      }
      await same(sc, (o) => {
        expect(o.requests.length).toBe(anti ? 5 : 3)
        expect(o.response.type).toBe('fail')
      })
    }
  })
})

describe('requestChatData 대체 모델', () => {
  // 원본은 db.fallbackModels[종류] 의 항목을 앞에서부터 차례로 쓰고, 목록 끝에 빈 문자열을 덧붙인다.
  // 0번째가 아닌 빈 문자열은 건너뛰므로 목록이 있으면 기본 모델은 쓰지 않는다(request.ts:206-216, 225-227).
  const fb = (list: string[], mode = 'model') => ({ fallbackModels: { memory: [], emotion: [], translate: [], otherAx: [], model: [], [mode]: list } })
  const modelsOf = (o: Outcome) => o.requests.map((r) => JSON.parse(r.body as string).model)

  it('목록의 앞 모델이 재시도를 다 쓰고 실패하면 다음 모델로 넘어간다', async () => {
    const sc = withDb(base({ responses: [oaiErr('a'), oaiErr('b'), oaiErr('c'), oaiOk('from fallback')] }), { ...fb(['gpt35', 'gpt4']), requestRetrys: 2 })
    await same(sc, (o) => {
      expect(modelsOf(o)).toEqual(['gpt-3.5-turbo', 'gpt-3.5-turbo', 'gpt-3.5-turbo', 'gpt-4'])
      expect(o.response).toMatchObject({ type: 'success', result: 'from fallback', model: 'gpt4' })
    })
  })

  it('목록의 모델이 모두 실패하면 마지막 모델의 실패를 돌려준다', async () => {
    const sc = withDb(base({ responses: Array.from({ length: 12 }, (_, i) => oaiErr('f' + i)) }), { ...fb(['gpt35', 'gpt4']), requestRetrys: 1 })
    await same(sc, (o) => {
      expect(modelsOf(o)).toEqual(['gpt-3.5-turbo', 'gpt-3.5-turbo', 'gpt-4', 'gpt-4'])
      expect(o.response.type).toBe('fail')
    })
  })

  it('목록에 모델이 하나뿐이면 그 모델만 쓴다', async () => {
    const sc = withDb(base({ responses: [oaiErr('a'), oaiOk('ok')] }), { ...fb(['gpt35']), requestRetrys: 0 })
    await same(sc, (o) => {
      expect(modelsOf(o)).toEqual(['gpt-3.5-turbo'])
    })
  })

  it('빈 응답 대체: 켜져 있으면 빈 응답에서 다음 모델로 넘어간다', async () => {
    const sc = withDb(base({ responses: [oaiOk('   '), oaiOk('real')] }), { ...fb(['gpt35', 'gpt4']), fallbackWhenBlankResponse: true })
    await same(sc, (o) => {
      expect(modelsOf(o)).toEqual(['gpt-3.5-turbo', 'gpt-4'])
      expect(o.response).toMatchObject({ result: 'real', model: 'gpt4' })
    })
  })

  it('빈 응답 대체: 꺼져 있으면 빈 응답을 그대로 돌려준다', async () => {
    const sc = withDb(base({ responses: [oaiOk('   '), oaiOk('real')] }), { ...fb(['gpt35', 'gpt4']), fallbackWhenBlankResponse: false })
    await same(sc, (o) => {
      expect(o.requests.length).toBe(1)
      expect(o.response.model).toBe('gpt35')
    })
  })

  it('빈 응답 대체: 마지막 모델의 빈 응답은 그대로 돌려준다', async () => {
    const sc = withDb(base({ responses: [oaiOk(''), oaiOk('')] }), { ...fb(['gpt35', 'gpt4']), fallbackWhenBlankResponse: true })
    await same(sc, (o) => {
      expect(modelsOf(o)).toEqual(['gpt-3.5-turbo', 'gpt-4'])
      expect(o.response.result).toBe('')
    })
  })

  it('목록 안의 빈 문자열(0번째 아님)은 건너뛴다', async () => {
    const sc = withDb(base({ responses: [oaiErr('a'), oaiErr('b'), oaiOk('ok')] }), { ...fb(['gpt35', '', 'gpt4']), requestRetrys: 0 })
    await same(sc, (o) => {
      expect(o.requests.length).toBeGreaterThanOrEqual(1)
    })
  })

  it('submodel 은 submodel 목록을 읽지 않고 model 목록을 읽는다', async () => {
    const sc = withDb(base({ mode: 'submodel', responses: [oaiOk('ok')] }), { ...fb(['gpt35'], 'model'), subModel: 'gpt4om', requestRetrys: 0 })
    await same(sc, (o) => {
      expect(o.requests.length).toBe(1)
    })
  })

  it('otherAx 목록 사용', async () => {
    const sc = withDb(base({ mode: 'otherAx', responses: [oaiErr('a'), oaiOk('ok')] }), { ...fb(['gpt35', 'gpt4'], 'otherAx'), subModel: 'gpt4om', requestRetrys: 0 })
    await same(sc, (o) => {
      expect(modelsOf(o)).toEqual(['gpt-3.5-turbo', 'gpt-4'])
    })
  })

  it('플러그인 모델이 재시도를 다 쓰면 다음 모델로 넘어가지 않고 실패를 돌려준다', async () => {
    const sc = withDb({
      name: 'plug-fail', model: 'gpt4o',
      arg: { formated: chatPlain, bias: {}, useStreaming: false },
      plugins: (log) => ({ providers: { plug: async (a: any) => { log.push({ call: 'plug', mode: a.mode }); return { success: false, content: 'plugin broke' } } } }),
      skipWaits: true,
      responses: [oaiOk('should not be asked')],
    }, { currentPluginProvider: 'plug', requestRetrys: 1, ...fb(['custom', 'gpt35']) })
    await same(sc, (o) => {
      expect(o.pluginLog.length).toBe(2)
      expect(o.requests.length).toBe(0)
      expect(o.response).toMatchObject({ type: 'fail', model: 'custom' })
    })
  })
})

describe('requestChatData 금지 문자', () => {
  const korean = '안녕하세요'
  it('금지 문자가 있으면 다시 요청한다', async () => {
    const sc = withDb(base({ responses: [oaiOk(korean), oaiOk('plain english')] }), { banCharacterset: ['Hangul'] })
    await same(sc, (o) => {
      expect(o.requests.length).toBe(2)
      expect(o.response.result).toBe('plain english')
    })
  })

  it('금지 문자가 나온 횟수는 재시도 횟수에 더해진다(금지 문자 응답 둘 뒤의 오류는 바로 실패)', async () => {
    const sc = withDb(base({ responses: [oaiOk(korean), oaiOk(korean), oaiErr('boom'), oaiOk('never')] }), { banCharacterset: ['Hangul'], requestRetrys: 2 })
    await same(sc, (o) => {
      expect(o.requests.length).toBe(3)
      expect(o.response.type).toBe('fail')
    })
  })

  it('여러 문자 집합', async () => {
    const sc = withDb(base({ responses: [oaiOk('ひらがな'), oaiOk(korean), oaiOk('ok')] }), { banCharacterset: ['Hiragana', 'Hangul'], requestRetrys: 3 })
    await same(sc, (o) => {
      expect(o.requests.length).toBe(3)
    })
  })

  it('금지 문자가 없는 응답은 통과', async () => {
    const sc = withDb(base({ responses: [oaiOk('plain')] }), { banCharacterset: ['Hangul'] })
    await same(sc, (o) => {
      expect(o.requests.length).toBe(1)
    })
  })
})

describe('requestChatData escape', () => {
  const chat = [
    { role: 'system', content: 'sys \uE9B8 braces \uE9B9' },
    { role: 'user', content: 'hello \uE9BA\uE9BB' },
  ]
  it('escape 가 켜지면 스트리밍을 끄고 결과를 escape 한다', async () => {
    const sc = base({ responses: [oaiOk('answer {{char}} (x) <y>')] }, { formated: chat, escape: true, useStreaming: true })
    sc.db = { ...sc.db, useStreaming: true }
    await same(sc, (o) => {
      expect(o.requests.length).toBe(1)
      expect(JSON.parse(o.requests[0].body as string).stream).toBe(false)
    })
  })

  it('escape 가 꺼져 있어도 보내는 글은 unescape 한다', async () => {
    await same(base({ responses: [oaiOk('ok')] }, { formated: chat }), (o) => {
      expect(o.requests[0].body).not.toContain('\uE9B8')
    })
  })
})

describe('requestChatData 플러그인 치환기', () => {
  it('요청 전 치환기가 순서대로 보낼 글을 바꾼다', async () => {
    const sc = base({
      responses: [oaiOk('ok')],
      plugins: (log) => ({
        before: [
          async (f, t) => { log.push({ before: 1, t, n: f.length }); return [...f, { role: 'user', content: 'added by 1' }] },
          (f, t) => { log.push({ before: 2, t, n: f.length }); return f.map((m) => ({ ...m, content: m.content + '!' })) },
        ],
      }),
    })
    await same(sc, (o) => {
      expect(o.pluginLog.length).toBe(2)
      expect(o.requests[0].body).toContain('added by 1!')
    })
  })

  it('재시도할 때마다 요청 전 치환기가 처음 글에서 다시 돈다(같은 모델 안에서는 이어서)', async () => {
    const sc = base({
      responses: [oaiErr('a'), oaiOk('ok')],
      plugins: (log) => ({ before: [(f) => { log.push({ n: f.length }); return [...f, { role: 'user', content: 'x' }] }] }),
    })
    await same(sc, (o) => {
      expect(o.pluginLog.length).toBe(2)
    })
  })

  it('요청 후 치환기는 성공 결과에만 적용된다', async () => {
    const okSc = base({
      responses: [oaiOk('answer')],
      plugins: (log) => ({ after: [async (c, t) => { log.push({ a: 1, c, t }); return c + ' [1]' }, (c) => c + ' [2]'] }),
    })
    await same(okSc, (o) => {
      expect(o.response.result).toBe('answer [1] [2]')
    })
    const failSc = withDb(base({
      responses: [oaiErr('a')],
      plugins: (log) => ({ after: [(c) => { log.push({ c }); return c + '!' }] }),
    }), { requestRetrys: 0 })
    await same(failSc, (o) => {
      expect(o.pluginLog.length).toBe(0)
    })
  })

  it('치환기가 예외를 던지면 그대로 던져진다', async () => {
    const sc = base({
      responses: [oaiOk('ok')],
      plugins: () => ({ before: [() => { throw new Error('before broke') }] }),
    })
    await same(sc, (o) => {
      expect(o.thrown).toContain('before broke')
    })
  })

  it('blockPlugins 가 켜지면 플러그인 모델 요청을 막는다', async () => {
    const model = {
      id: 'pluginmodel:::demo', name: 'Demo', shortName: 'Demo', fullName: 'Demo', internalID: 'demo', provider: 0, format: 0, flags: [], parameters: [], tokenizer: 0,
    }
    // 원본의 LLMFormat.Plugin 값은 숫자라서 실제 값을 불러와 넣는다
    const modellist: any = await import('src/ts/model/modellist')
    const sc: CoreScenario = {
      name: 'block', model: 'pluginmodel:::demo', db: { requestRetrys: 1 },
      arg: { formated: chatPlain, bias: {}, useStreaming: false, blockPlugins: true },
      plugins: () => ({ models: [{ ...model, format: modellist.LLMFormat.Plugin }] }),
      skipWaits: true,
    }
    await same(sc, (o) => {
      expect(o.response).toMatchObject({ type: 'fail', result: 'Plugin calls are blocked by the caller.' })
    })
  })
})

describe('requestChatData 요청 트리거', () => {
  const trig = (extra: Partial<CoreScenario> = {}): CoreScenario => base({ responses: [oaiOk('ok'), oaiOk('ok2'), oaiOk('ok3')], ...extra })
  const newFormated = [{ role: 'system', content: 'from trigger' }, { role: 'user', content: 'edited' }]

  it('트리거가 보낼 글을 바꾼다', async () => {
    await same(trig({ trigger: [{ displayData: JSON.stringify(newFormated) }] }), (o) => {
      expect(o.triggerCalls.length).toBe(1)
      expect(o.triggerCalls[0]).toMatchObject({ mode: 'request', displayMode: true, hasChat: true })
      expect(o.requests[0].body).toContain('from trigger')
    })
  })

  it('트리거가 null 을 돌려주면 글은 그대로', async () => {
    await same(trig({ trigger: [null] }), (o) => {
      expect(o.requests[0].body).toContain('Tell me a story.')
    })
  })

  it('트리거가 예외를 던지면 글은 그대로', async () => {
    await same(trig({ trigger: ['throw'] }), (o) => {
      expect(o.requests[0].body).toContain('Tell me a story.')
    })
  })

  it('트리거가 배열이 아닌 JSON 을 돌려주면 글은 그대로', async () => {
    await same(trig({ trigger: [{ displayData: JSON.stringify({ a: 1 }) }] }), (o) => {
      expect(o.requests[0].body).toContain('Tell me a story.')
    })
  })

  it('트리거가 JSON 이 아닌 글을 돌려주면 글은 그대로', async () => {
    await same(trig({ trigger: [{ displayData: 'not json' }] }), (o) => {
      expect(o.requests[0].body).toContain('Tell me a story.')
    })
  })

  it('트리거가 null 값 JSON 을 돌려주면 글은 그대로', async () => {
    await same(trig({ trigger: [{ displayData: 'null' }] }), (o) => {
      expect(o.requests[0].body).toContain('Tell me a story.')
    })
  })

  it('재시도마다 트리거가 다시 불린다', async () => {
    const sc = trig({ responses: [oaiErr('a'), oaiOk('ok')], trigger: [null, { displayData: JSON.stringify(newFormated) }] })
    await same(sc, (o) => {
      expect(o.triggerCalls.length).toBe(2)
    })
  })

  it('그룹 채팅이면 트리거를 부르지 않는다', async () => {
    await same(trig({ groupChat: true, trigger: [{ displayData: JSON.stringify(newFormated) }] }), (o) => {
      expect(o.triggerCalls.length).toBe(0)
    })
  })

  it('트리거가 없는 캐릭터에서는 원본의 진짜 runTrigger 가 글을 바꾸지 않는다', async () => {
    await same(trig({}), (o) => {
      expect(o.requests[0].body).toContain('Tell me a story.')
    })
  })
})

describe('requestChatData 중단 신호', () => {
  it('요청 전에 이미 끊겨 있으면 요청하지 않는다', async () => {
    await same(base({ abort: 'before', responses: [oaiOk('x')] }), (o) => {
      expect(o.requests.length).toBe(0)
      expect(o.response).toEqual({ type: 'fail', result: 'Aborted' })
    })
  })

  it('첫 응답을 받은 직후 끊기면 Aborted 를 돌려준다', async () => {
    await same(base({ abort: { afterRequest: 1 }, responses: [oaiOk('x')] }), (o) => {
      expect(o.requests.length).toBe(1)
      expect(o.response).toEqual({ type: 'fail', result: 'Aborted' })
    })
  })

  it('실패 뒤 재시도 사이에 끊기면 Aborted', async () => {
    await same(base({ abort: { afterRequest: 1 }, responses: [oaiErr('a'), oaiOk('x')] }), (o) => {
      expect(o.requests.length).toBe(1)
      expect(o.response).toEqual({ type: 'fail', result: 'Aborted' })
    })
  })

  it('끊기지 않은 신호는 영향이 없다', async () => {
    const sc = base({ abort: { afterRequest: 99 }, responses: [oaiOk('x')] })
    await same(sc, (o) => {
      expect(o.response.result).toBe('x')
    })
  })
})

describe('requestChatData 모델 고르기', () => {
  it('submodel 은 db.subModel 을 쓴다', async () => {
    await same(withDb(base({ mode: 'submodel', responses: [oaiOk('sub')] }), { subModel: 'gpt4om' }), (o) => {
      expect(o.requests[0].body).toContain('"model":"gpt-4o-mini"')
    })
  })

  it('seperateModelsForAxModels 가 켜지면 종류별 모델을 쓴다', async () => {
    const db = { seperateModelsForAxModels: true, seperateModels: { memory: 'gpt35', emotion: '', translate: '', otherAx: '' } }
    await same(withDb(base({ mode: 'memory', responses: [oaiOk('mem')] }), db), (o) => {
      expect(o.requests[0].body).toContain('"model":"gpt-3.5-turbo"')
    })
  })

  it('seperateModelsForAxModels 가 켜져도 비어 있는 종류는 기본 모델', async () => {
    const db = { seperateModelsForAxModels: true, seperateModels: { memory: '', emotion: '', translate: '', otherAx: '' }, subModel: 'gpt4om' }
    await same(withDb(base({ mode: 'emotion', responses: [oaiOk('emo')] }), db), (o) => {
      expect(o.requests[0].body).toContain('"model":"gpt-4o-mini"')
    })
  })

  it('대체 모델을 부르는 중에는 종류별 모델을 쓰지 않는다(staticModel)', async () => {
    const db = { seperateModelsForAxModels: true, seperateModels: { memory: 'gpt4om', emotion: '', translate: '', otherAx: '' }, fallbackModels: { memory: ['gpt35', 'gpt4'], emotion: [], translate: [], otherAx: [], model: [] }, requestRetrys: 0 }
    await same(withDb(base({ mode: 'memory', responses: [oaiErr('a'), oaiErr('b'), oaiOk('ok')] }), db), (o) => {
      expect(o.requests.map((r) => JSON.parse(r.body as string).model)).toEqual(['gpt-3.5-turbo', 'gpt-4'])
    })
  })
})

describe('requestChatData 인자 처리', () => {
  it('arg.tools 가 있으면 getTools 를 쓰지 않는다', async () => {
    const argTool = { name: 'from_arg', description: 'd', inputSchema: { type: 'object', properties: {} } }
    const defTool = { name: 'from_default', description: 'd', inputSchema: { type: 'object', properties: {} } }
    await same(base({ tools: [defTool], responses: [oaiOk('ok')] }, { tools: [argTool] }), (o) => {
      expect(o.requests[0].body).toContain('from_arg')
      expect(o.requests[0].body).not.toContain('from_default')
    })
  })

  it('arg.tools 가 없으면 getTools 의 도구를 쓴다', async () => {
    const defTool = { name: 'from_default', description: 'd', inputSchema: { type: 'object', properties: {} } }
    await same(base({ tools: [defTool], responses: [oaiOk('ok')] }), (o) => {
      expect(o.requests[0].body).toContain('from_default')
    })
  })

  it('호출한 쪽의 formated 가 처리 중 바뀐 모습', async () => {
    const chat = [{ role: 'system', content: 'a \uE9B8' }, { role: 'user', content: 'b' }]
    await same(base({ responses: [oaiOk('ok')] }, { formated: chat }), (o) => {
      expect(o.argAfter.formated).toBeTruthy()
    })
  })

  it('바깥 서버에 닿지 못하면(프록시가 500 HTML 을 돌려준다) 실패로 끝난다', async () => {
    await same(base({ responses: [] }), (o) => {
      expect(o.response.type).toBe('fail')
      expect(o.requests.length).toBe(3)
    })
  })

  it('바깥 서버가 HTML 로 응답하면 실패로 돌려준다', async () => {
    await same(withDb(base({ responses: [textRes('<!DOCTYPE html><html></html>', 502)] }), { requestRetrys: 0 }), (o) => {
      expect(o.response.type).toBe('fail')
    })
  })
})

describe('requestChatData 여러 번 생성', () => {
  it('genTime>1 이고 gpt 모델이면 multiGen', async () => {
    const sc = withDb(base({ responses: [jsonRes({ choices: [{ message: { content: 'one' } }, { message: { content: 'two' } }] })] }), { genTime: 2 })
    await same(sc, (o) => {
      expect(o.response.type).toBe('multiline')
    })
  })

  it('continue 인자가 있으면 multiGen 하지 않는다', async () => {
    const sc = withDb(base({ responses: [oaiOk('x')] }, { continue: true }), { genTime: 2 })
    await same(sc, (o) => {
      expect(o.response.type).toBe('success')
    })
  })
})
