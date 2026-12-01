// 프롬프트 영역 순수 함수의 원본 교차 확인: tokenizePreset, detectPromptJSONType, stChatConvert, promptConvertion.
// 원본: reference/src/ts/process/prompt.ts (68-91, 103-125, 156-253, 291-498). 원본 함수를 그대로 실행한다.
// 가짜로 바꾸는 것: 알림창(alert.ts), 토큰 파일 fetch('/token/...'), 원본 DB 에 넣는 값뿐이다.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { detectPromptJSONType, stChatConvert } from '../src/engine/prompt/promptJson'
import { promptConvertion } from '../src/engine/prompt/promptConvertion'
import { tokenizePreset } from '../src/engine/prompt/presetTokens'
import { createPresetTemplate } from '../src/domain/preset'
import { parityFetch } from './helpers/fetch'
import { tokenizerFetch } from './helpers/tokenizerLibs'
import { createProjectTokenizer } from './helpers/tokenizerProject'
import { prepareOriginalDb } from './helpers/originalDb'
import { plain } from './helpers/chatWorld'
import { captureConsoleLog, projectDialog, setOriginalWorld, settleAsync, settleSync, withOriginalDialog } from './helpers/pureWorld'

// 원본 tokenizer.ts:319 의 await import('@mlc-ai/web-tokenizers') 는 vitest 에서 Tokenizer 없는 모듈이 돌아온다. 같은 진짜 라이브러리를 Node 에서 평가하는 방법만 바꾼다.
vi.mock('@mlc-ai/web-tokenizers', async () => {
  const { loadRealWebTokenizers } = await import('./helpers/tokenizerLibs')
  const { Tokenizer } = await loadRealWebTokenizers()
  return { Tokenizer, default: { Tokenizer } }
})

const orig = await import('src/ts/process/prompt')
const origDb = await import('src/ts/storage/database.svelte')

// ---------------------------------------------------------------- tokenizePreset
describe('tokenizePreset', () => {
  const settings: any = {}
  let engine: ReturnType<typeof createProjectTokenizer>

  async function useModel(model: string) {
    const full = { aiModel: model, customTokenizer: 'tik', currentPluginProvider: '', googleClaudeTokenizing: false, useTokenizerCaching: false, gptVisionQuality: 'low', google: { accessToken: '', projectId: '' } }
    await prepareOriginalDb(full)
    for (const k of Object.keys(settings)) delete settings[k]
    Object.assign(settings, structuredClone(full))
  }

  beforeAll(async () => {
    vi.stubGlobal('fetch', tokenizerFetch)
    await useModel('gpt4o')
    const parser: any = await import('src/ts/parser/parser.svelte')
    engine = createProjectTokenizer(settings, { pluginOptions: new Map(), parse: (t, a) => parser.risuChatParser(t, a as any) })
  })
  afterAll(() => {
    vi.stubGlobal('fetch', parityFetch)
  })

  const cases: { name: string; items: any[] }[] = [
    { name: '빈 목록', items: [] },
    { name: 'plain 한 개', items: [{ type: 'plain', type2: 'main', text: 'You are a helpful assistant.', role: 'system' }] },
    { name: 'jailbreak 한 개', items: [{ type: 'jailbreak', type2: 'normal', text: 'Stay in character at all times.', role: 'system' }] },
    { name: 'plain 의 text 가 빈 글', items: [{ type: 'plain', type2: 'main', text: '', role: 'system' }] },
    { name: 'cot', items: [{ type: 'cot', type2: 'normal', text: 'Think step by step before you answer.', role: 'user' }] },
    { name: 'chatML', items: [{ type: 'chatML', text: '<|im_start|>system\nhello<|im_end|>' }] },
    { name: 'persona innerFormat 있음', items: [{ type: 'persona', innerFormat: 'Persona: {{slot}}' }] },
    { name: 'persona innerFormat 없음', items: [{ type: 'persona' }] },
    { name: 'description innerFormat 있음', items: [{ type: 'description', innerFormat: 'Description of the character: {{slot}}' }] },
    { name: 'description innerFormat 빈 글', items: [{ type: 'description', innerFormat: '' }] },
    { name: 'lorebook innerFormat 있음', items: [{ type: 'lorebook', innerFormat: 'World info {{slot}} end' }] },
    { name: 'postEverything innerFormat 있음', items: [{ type: 'postEverything', innerFormat: 'after everything' }] },
    { name: 'authornote innerFormat 있음', items: [{ type: 'authornote', innerFormat: "Author's note: {{slot}}" }] },
    { name: 'authornote innerFormat 없음', items: [{ type: 'authornote' }] },
    { name: 'memory innerFormat 있음', items: [{ type: 'memory', innerFormat: 'Memory: {{slot}}' }] },
    { name: 'chat', items: [{ type: 'chat', rangeStart: 0, rangeEnd: 'end' }] },
    { name: 'cache', items: [{ type: 'cache', name: 'c', depth: 1, role: 'all' }] },
    {
      name: '모든 종류 섞음',
      items: [
        { type: 'plain', type2: 'main', text: 'main prompt text here', role: 'system' },
        { type: 'jailbreak', type2: 'normal', text: 'jailbreak text', role: 'user' },
        { type: 'cot', type2: 'normal', text: 'cot text', role: 'user' },
        { type: 'persona', innerFormat: 'persona inner' },
        { type: 'description', innerFormat: 'description inner' },
        { type: 'lorebook', innerFormat: 'lorebook inner' },
        { type: 'postEverything', innerFormat: 'post inner' },
        { type: 'authornote', innerFormat: 'note inner' },
        { type: 'memory', innerFormat: 'memory inner' },
        { type: 'chat', rangeStart: 0, rangeEnd: 'end' },
        { type: 'chatML', text: 'chatml text' },
        { type: 'cache', name: 'c', depth: 1, role: 'all' },
      ],
    },
    { name: '한글과 특수 글자', items: [{ type: 'plain', type2: 'main', text: '안녕하세요 \u{1F600} 여러분', role: 'system' }, { type: 'persona', innerFormat: '사용자: {{slot}}' }] },
  ]

  for (const model of ['gpt4o', 'gpt35']) {
    for (const consti of [undefined, false, true]) {
      for (const c of cases) {
        it(`${model} consti=${consti}: ${c.name}`, async () => {
          await useModel(model)
          const o = await settleAsync(() => orig.tokenizePreset(structuredClone(c.items), consti))
          const p = await settleAsync(() => tokenizePreset(engine.tokenizeAccurate, structuredClone(c.items), consti))
          expect(p).toEqual(o)
          if ('ok' in o && c.items.length > 0 && c.name !== 'chat' && c.name !== 'cache' && c.name !== 'chatML' && c.name !== 'cot' && !c.name.includes('없음') && !c.name.includes('빈 글')) {
            expect(o.ok).toBeGreaterThan(0)
          }
        })
      }
    }
  }

  it('원본이 예외를 던지는 입력(text 가 없는 plain)도 같은 오류로 끝난다', async () => {
    await useModel('gpt4o')
    const items: any[] = [{ type: 'plain', type2: 'main', role: 'system' }]
    const o = await settleAsync(() => orig.tokenizePreset(structuredClone(items)))
    const p = await settleAsync(() => tokenizePreset(engine.tokenizeAccurate, structuredClone(items)))
    expect(p).toEqual(o)
  })
})

// ---------------------------------------------------------------- detectPromptJSONType
const stChat = {
  chat_completion_source: 'openai',
  temperature: 1,
  prompts: [{ identifier: 'main', role: 'system', content: 'main text' }],
  prompt_order: [{ character_id: 100000, order: [{ identifier: 'main', enabled: true }] }],
}
const parameters = { temp: 0.7, rep_pen: 1.1, min_length: 0, samplers: ['temp', 'rep_pen'] }
const context = { story_string: '{{system}}', chat_start: '***' }
const instruct = { input_sequence: '<U>', output_sequence: '<A>' }

describe('detectPromptJSONType', () => {
  const texts: [string, string][] = [
    ['ST 프리셋 JSON', JSON.stringify(stChat)],
    ['ST 프리셋인데 prompts 가 배열이 아님', JSON.stringify({ ...stChat, prompts: {} })],
    ['ST 프리셋인데 prompt_order 가 없음', JSON.stringify({ chat_completion_source: 'openai', prompts: [] })],
    ['parameters JSON', JSON.stringify(parameters)],
    ['parameters 인데 min_length 가 null', JSON.stringify({ ...parameters, min_length: null })],
    ['context JSON', JSON.stringify(context)],
    ['context 인데 chat_start 가 없음', JSON.stringify({ story_string: 'x' })],
    ['instruct JSON', JSON.stringify(instruct)],
    ['instruct 인데 output_sequence 가 null', JSON.stringify({ input_sequence: 'a', output_sequence: null })],
    ['sysprompt JSON', JSON.stringify({ name: 'sys', content: 'You are...', post_history: '' })],
    ['알 수 없는 JSON', JSON.stringify({ hello: 'world' })],
    ['여러 종류가 겹침(ST 가 먼저)', JSON.stringify({ ...stChat, ...parameters, ...context, ...instruct })],
    ['여러 종류가 겹침(parameters 가 context 보다 먼저)', JSON.stringify({ ...parameters, ...context })],
    ['빈 객체', '{}'],
    ['빈 배열', '[]'],
    ['null', 'null'],
    ['숫자', '123'],
    ['글자', '"abc"'],
    ['JSON 이 아닌 글', 'this is not json'],
    ['빈 글', ''],
    ['깨진 JSON', '{"input_sequence": "a", '],
  ]
  for (const [name, text] of texts) {
    it(name, () => {
      const o = settleSync(() => orig.detectPromptJSONType(text))
      const p = settleSync(() => detectPromptJSONType(text))
      expect(p).toEqual(o)
    })
  }
})

// ---------------------------------------------------------------- stChatConvert
describe('stChatConvert', () => {
  const order = (...items: [string, boolean?][]) => items.map(([identifier, enabled]) => ({ identifier, enabled: enabled ?? true }))
  const prompts = [
    { identifier: 'main', role: 'system', content: 'main text' },
    { identifier: 'nsfw', role: 'assistant', content: 'nsfw text' },
    { identifier: 'jailbreak', role: 'char', content: 'jb text' },
    { identifier: 'dialogueExamples', content: 'ex' },
    { identifier: 'charPersonality', content: 'pers' },
    { identifier: 'scenario', content: 'scn' },
    { identifier: 'chatHistory' },
    { identifier: 'worldInfoBefore' },
    { identifier: 'worldInfoAfter' },
    { identifier: 'charDescription' },
    { identifier: 'personaDescription' },
    { identifier: 'custom1', role: 'user', content: 'custom one' },
    { identifier: 'custom2', role: 'weird', content: undefined },
    { identifier: 'custom3', content: 'no role' },
  ]
  const allOrder = order(['main'], ['nsfw'], ['jailbreak'], ['dialogueExamples'], ['charPersonality'], ['scenario'], ['chatHistory'], ['worldInfoBefore'], ['worldInfoAfter'], ['charDescription'], ['personaDescription'], ['custom1'], ['custom2'], ['custom3'])

  const cases: [string, any][] = [
    ['모든 항목', { ...stChat, prompts, prompt_order: [{ order: allOrder }] }],
    ['enabled 가 거짓인 항목은 건너뜀', { ...stChat, prompts, prompt_order: [{ order: order(['main', false], ['custom1'], ['chatHistory', false]) }] }],
    ['prompts 에 없는 identifier', { ...stChat, prompts, prompt_order: [{ order: order(['missing'], ['main']) }] }],
    ['assistant_prefill', { ...stChat, prompts, assistant_prefill: 'Sure,', prompt_order: [{ order: order(['main']) }] }],
    ['assistant_prefill 가 빈 글', { ...stChat, prompts, assistant_prefill: '', prompt_order: [{ order: order(['main']) }] }],
    ['prompt_order 가 여러 개(첫째만 쓴다)', { ...stChat, prompts, prompt_order: [{ order: order(['main']) }, { order: order(['custom1'], ['custom2']) }] }],
    ['prompt_order 가 빈 배열', { ...stChat, prompts, prompt_order: [] }],
    ['첫 prompt_order 에 order 가 없음', { ...stChat, prompts, prompt_order: [{ character_id: 1 }] }],
    ['order 항목에 identifier 가 없음', { ...stChat, prompts, prompt_order: [{ order: [{ enabled: true }] }] }],
    ['order 항목이 null', { ...stChat, prompts, prompt_order: [{ order: [null, { identifier: 'main', enabled: true }] }] }],
    ['prompt_order 필드 없음', { chat_completion_source: 'x', prompts }],
    ['prompts 필드 없음(항목이 있으면 오류)', { chat_completion_source: 'x', prompt_order: [{ order: order(['main']) }] }],
    ['prompts 필드 없고 order 도 비어 있음', { chat_completion_source: 'x', prompt_order: [{ order: [] }] }],
    ['prompts 안 항목이 null', { chat_completion_source: 'x', prompts: [null, { identifier: 'main', content: 'a' }], prompt_order: [{ order: order(['main']) }] }],
    ['빈 객체', {}],
    ['null 이 아니고 order 의 identifier 가 숫자', { ...stChat, prompts: [{ identifier: 5, content: 'five' }], prompt_order: [{ order: [{ identifier: 5, enabled: true }] }] }],
  ]
  for (const [name, data] of cases) {
    it(name, async () => {
      const input = structuredClone(data)
      const o = await captureConsoleLog(() => settleSync(() => orig.stChatConvert(structuredClone(input))))
      const logs: unknown[][] = []
      const p = settleSync(() => stChatConvert(structuredClone(input), { info: (...a: unknown[]) => void logs.push(structuredClone(a)) }))
      expect(p).toEqual(o.value)
      expect(logs).toEqual(o.logs)
    })
  }

  it('logger 를 주지 않아도 결과는 같다', async () => {
    const input = { ...stChat, prompts, prompt_order: [{ order: allOrder }] }
    const o = await captureConsoleLog(() => orig.stChatConvert(structuredClone(input)))
    expect(stChatConvert(structuredClone(input))).toEqual(o.value)
  })
})

// ---------------------------------------------------------------- promptConvertion
type PFile = { name: string; content: string; type: string }
const f = (type: string, data: unknown, name = type + '.json'): PFile => ({ name, type, content: typeof data === 'string' ? data : JSON.stringify(data) })

const stInst = {
  name: 'MyInst',
  system_prompt: 'SYS PROMPT',
  input_sequence: '<|user|>',
  input_suffix: '</user>',
  output_sequence: '<|assistant|>',
  output_suffix: '</assistant>',
  system_sequence: '<|system|>',
  system_sequence_prefix: 'SPRE',
  system_sequence_suffix: 'SSUF',
  system_suffix: '</system>',
  system_same_as_user: false,
}
const stContext = { story_string: '{{system}}\n\n\n\nHello {{user}}{{#if foo}}x{{/if}} {{other}} {{system_prompt}}', chat_start: 'START' }
const stParams = {
  temp: 0.8,
  top_p: 0.9,
  top_k: 40,
  top_a: 0.1,
  min_p: 0.05,
  rep_pen: 1.15,
  freq_pen: 0.2,
  presence_penalty: 0.3,
  typical_p: 0.95,
  tfs: 0.9,
  mirostat_mode: 2,
  seed: 5,
  samplers: ['temp', 'top_k', 'min_p', 'rep_pen', 'freq_pen', 'typical_p', 'tfs', 'mirostat_mode', 'seed'],
  min_length: 0,
}
const stChatFull = {
  chat_completion_source: 'openai',
  temperature: 0.9,
  top_p: 0.8,
  top_k: 30,
  top_a: 0.2,
  min_p: 0.07,
  repetition_penalty: 1.2,
  frequency_penalty: 0.4,
  presence_penalty: 0.5,
  prompts: [
    { identifier: 'main', role: 'system', content: 'main text' },
    { identifier: 'chatHistory' },
    { identifier: 'custom', role: 'user', content: 'custom text' },
  ],
  assistant_prefill: 'Prefill',
  prompt_order: [{ order: [{ identifier: 'main', enabled: true }, { identifier: 'chatHistory', enabled: true }, { identifier: 'custom', enabled: true }] }],
}

describe('promptConvertion', () => {
  const cases: [string, PFile[], string[]?][] = [
    ['STINST 하나', [f('STINST', stInst)]],
    ['STINST 의 system_same_as_user 가 참', [f('STINST', { ...stInst, system_same_as_user: true })]],
    ['STINST 의 name 이 빈 글', [f('STINST', { ...stInst, name: '' })]],
    ['STINST 에 name 이 없음', [f('STINST', { input_sequence: 'a', output_sequence: 'b' })]],
    ['STCONTEXT 하나', [f('STCONTEXT', stContext)]],
    ['STCONTEXT 에 story_string 이 없음', [f('STCONTEXT', { chat_start: 'x' })]],
    ['PARAMETERS 하나', [f('PARAMETERS', stParams)]],
    ['PARAMETERS 의 samplers 가 비어 있음', [f('PARAMETERS', { ...stParams, samplers: [] })]],
    ['PARAMETERS 에 samplers 가 없음(오류)', [f('PARAMETERS', { temp: 1, rep_pen: 1, min_length: 0 })]],
    ['PARAMETERS 의 샘플러 값이 null', [f('PARAMETERS', { ...stParams, typical_p: null, top_k: null, samplers: ['top_k', 'typical_p', 'temp'] })]],
    ['STINST + STCONTEXT + PARAMETERS(입력 순서가 섞임)', [f('PARAMETERS', stParams), f('STCONTEXT', stContext), f('STINST', stInst)]],
    ['STINST + STCONTEXT + PARAMETERS(종류 순서대로)', [f('STINST', stInst), f('PARAMETERS', stParams), f('STCONTEXT', stContext)]],
    ['STINST + STCONTEXT', [f('STCONTEXT', stContext), f('STINST', stInst)]],
    ['STINST + PARAMETERS', [f('PARAMETERS', stParams), f('STINST', stInst)]],
    ['STCONTEXT + PARAMETERS', [f('PARAMETERS', stParams), f('STCONTEXT', stContext)]],
    ['NOTSUPPORTED 는 걸러진다', [f('NOTSUPPORTED', { x: 1 }), f('STINST', stInst)]],
    ['NOTSUPPORTED 만 있음', [f('NOTSUPPORTED', { x: 1 })]],
    ['파일이 없음', []],
    ['처음 보는 type', [f('FOO', { a: 1 }), f('STINST', stInst)]],
    ['처음 보는 type 만 있음', [f('FOO', { a: 1 })]],
    ['처음 보는 type(ban_eos_token)과 STCONTEXT', [f('ban_eos_token', { a: 1 }), f('STCONTEXT', stContext)]],
    ['STCHAT 하나', [f('STCHAT', stChatFull)]],
    ['STCHAT 에 샘플러 값이 없음', [f('STCHAT', { chat_completion_source: 'x', prompts: [], prompt_order: [] })]],
    ['STCHAT + PARAMETERS', [f('STCHAT', stChatFull), f('PARAMETERS', stParams)]],
    ['PARAMETERS + STCHAT(입력 순서 반대)', [f('PARAMETERS', stParams), f('STCHAT', stChatFull)]],
    ['STCHAT + STCONTEXT', [f('STCHAT', stChatFull), f('STCONTEXT', stContext)]],
    ['STCHAT 둘', [f('STCHAT', stChatFull, 'a.json'), f('STCHAT', { ...stChatFull, temperature: 0.1 }, 'b.json')]],
    ['STCHAT 와 STINST 를 함께(오류)', [f('STCHAT', stChatFull), f('STINST', stInst)]],
    ['STINST 와 STCHAT 를 함께(오류, 입력 순서 반대)', [f('STINST', stInst), f('STCHAT', stChatFull)]],
    ['STCHAT 와 STINST 와 PARAMETERS 를 함께(오류)', [f('STCHAT', stChatFull), f('PARAMETERS', stParams), f('STINST', stInst)]],
    ['깨진 JSON(오류)', [f('STINST', '{not json')]],
    ['STINST 가 null JSON', [f('STINST', 'null')]],
  ]

  for (const [name, files] of cases) {
    it(name, async () => {
      await setOriginalWorld({ botPresets: [] }, 0)
      const origRun = await withOriginalDialog([], () => settleSync(() => orig.promptConvertion(structuredClone(files))))
      const origPresets = plain(origDb.getDatabase().botPresets)

      const db = { botPresets: [] as any[] }
      const pd = projectDialog()
      const projRun = settleSync(() => promptConvertion({ db, presetTemplate: createPresetTemplate(), dialog: pd.dialog }, structuredClone(files)))

      expect({ result: projRun, dialog: pd.calls }).toEqual({ result: origRun.value, dialog: origRun.calls })
      expect(plain(db.botPresets)).toEqual(origPresets)
    })
  }

  it('이미 있는 프리셋 뒤에 더한다', async () => {
    const existing = { name: 'Existing', temperature: 1 }
    await setOriginalWorld({ botPresets: [structuredClone(existing)] }, 0)
    await withOriginalDialog([], () => orig.promptConvertion([f('STINST', stInst)]))
    // 원본 setDatabase 는 기존 프리셋에 빠진 기본 필드를 채운다(그 값은 이 비교 대상이 아니다). 더해진 마지막 항목과 개수만 비교한다.
    const origPresets = plain(origDb.getDatabase().botPresets)

    const db = { botPresets: [structuredClone(existing)] as any[] }
    const pd = projectDialog()
    promptConvertion({ db, presetTemplate: createPresetTemplate(), dialog: pd.dialog }, [f('STINST', stInst)])
    expect(db.botPresets).toHaveLength(origPresets.length)
    expect(plain(db.botPresets[1])).toEqual(origPresets[1])
    expect(db.botPresets[0]).toEqual(existing)
  })

  it('같은 틀을 두 번 넘겨도 틀이 고쳐지지 않는다(원본도 매번 새 복사본을 쓴다)', async () => {
    const template = createPresetTemplate()
    const before = structuredClone(template)
    const db = { botPresets: [] as any[] }
    const pd = projectDialog()
    promptConvertion({ db, presetTemplate: template, dialog: pd.dialog }, [f('STINST', stInst)])
    promptConvertion({ db, presetTemplate: template, dialog: pd.dialog }, [f('PARAMETERS', stParams)])
    expect(template).toEqual(before)
    expect(db.botPresets).toHaveLength(2)
  })
})
