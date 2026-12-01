import { describe, expect, it } from 'vitest'
import { BOT_SETTINGS_ACTION, OPENROUTER_LIST_KEY, botSettingsLocalState, nanogptListKey, ollamaCloudListKey } from '../../../app/actions/Setting/Pages/Bot/botSettingsModel'
import { ACCORDION_ACTION, accordionLocalState } from '../../../app/actions/UI/AccordionActions'
import { instanceKey } from '../../../app/actions/UI/model/modelArgs'
import { createFakeDb } from '../../../app/session/session.testkit'
import { html } from '../../core'
import { REGEX_LIST } from '../../../app/actions/SideBars/Scripts/RegexListActions'
import type { Html } from '../../core'
import { createTestView } from '../../core/view.testkit'
import { BotSettings } from './BotSettings'
import type { BotSettingsUnmoved } from './BotSettings'

// 기대값은 원본 reference/src/lib/Setting/Pages/BotSettings.svelte 의 {#if} 분기를 읽어 구했다.
// 원본과 같은 모양인지는 parity/viewSettingBot.test.ts 가 원본을 mount 해 견준다.
function dbWith(extra: Record<string, unknown> = {}) {
  return createFakeDb({
    aiModel: 'reverse_proxy', subModel: 'reverse_proxy', useLegacyGUI: true, hideApiKey: false,
    google: { accessToken: 'g-token', projectId: 'proj' }, novelai: { token: 'nai' }, hordeConfig: { apiKey: 'horde' }, OaiCompAPIKeys: {},
    ooba: { formating: { useName: false }, repetition_penalty: 1.1 }, NAIsettings: { starter: '', seperator: '' }, ainconfig: {},
    bias: [], additionalParams: [], customFlags: [], modelTools: [], localStopStrings: null, promptTemplate: undefined,
    botPresets: [{ name: 'p' }], botPresetsId: 0, mainPrompt: 'main', jailbreak: 'jb', globalNote: 'gn', moduleIntergration: '', customAPIFormat: 0,
    nanogptKey: '', nanogptRequestModel: '', nanogptRequestModelName: '', nanogptProvider: '', nanogptSubscriptionState: '', nanogptUseSubscriptionEndpoint: false,
    ollamaURL: 'http://o', ollamaApiKey: '', ollamaInputMode: 'list', ollamaCloudModel: '', ollamaCloudModelName: '', ollamaRequestFormat: 15, ollamaThinkingMode: 'auto', ollamaModel: '',
    vertexRegion: 'global', reverseProxyOobaArgs: { mode: 'instruct' }, openrouterProvider: { order: [], only: [], ignore: [] }, formatingOrder: [], customTokenizer: 'tik',
    seperateParametersEnabled: false, seperateParameters: { memory: {}, emotion: {}, translate: {}, otherAx: {}, overrides: {} }, seperateModels: { memory: '', emotion: '', translate: '', otherAx: '' },
    ...extra,
  } as never)
}

const stubs: BotSettingsUnmoved = {
  chatFormatSettings: async () => html`<i data-stub="ChatFormatSettings"></i>`,
  promptSettings: async () => html`<i data-stub="PromptSettings"></i>`,
  regexList: async () => html`<i data-stub="RegexList"></i>`,
  dropList: async () => html`<i data-stub="DropList"></i>`,
}

async function render(extra: Record<string, unknown> = {}, unmoved: BotSettingsUnmoved | undefined = stubs) {
  const t = createTestView({ db: dbWith(extra) as never })
  const view = async () => (await BotSettings({ unmoved }, t.ctx)).html
  return { ...t, view, got: await view() }
}

const has = (got: string, ...parts: string[]) => parts.forEach((p) => expect(got).toContain(p))
const lacks = (got: string, ...parts: string[]) => parts.forEach((p) => expect(got).not.toContain(p))

describe('BotSettings: 모델 칸의 분기', () => {
  it('reverse_proxy: 주소, 키, 요청 모델, 형식, 토크나이저, Ooba 모드 체크', async () => {
    const { got } = await render()
    has(got, 'URL', 'Key/Password', 'Request Model', 'Format', 'OpenAI Response API', 'Tokenizer', 'Ooba Mode')
    has(got, BOT_SETTINGS_ACTION.setField, '&quot;path&quot;:[&quot;forceReplaceUrl&quot;]')
    lacks(got, 'Cohere API Key', 'Ollama URL', 'NanoGPT API Key', 'OpenRouter API Key')
  })

  it('공급자마다 키 칸이 나온다(주 모델이나 보조 모델 어느 쪽이든)', async () => {
    const cases: [Record<string, unknown>, string[], string[]][] = [
      [{ aiModel: 'gemini-1.5-pro-latest', subModel: 'gemini-1.5-pro-latest' }, ['GoogleAI API Key', 'g-token'], ['Project ID']],
      [{ aiModel: 'gemini-1.5-pro-latest-vertex', subModel: 'gemini-1.5-pro-latest-vertex' }, ['Project ID', 'Vertex Client Email', 'Vertex Private Key', 'Region', 'us-central1'], ['GoogleAI API Key']],
      [{ aiModel: 'claude-3-5-sonnet-20241022', subModel: 'reverse_proxy' }, ['Claude API Key'], ['Mistral API Key']],
      [{ aiModel: 'reverse_proxy', subModel: 'claude-3-5-sonnet-20241022' }, ['Claude API Key'], []],
      [{ aiModel: 'gpt4o', subModel: 'gpt4o_mini' }, ['OpenAI API Key', 'sk-XXXXXXXXXXXXXXXXXXXX'], []],
      [{ aiModel: 'novelai', subModel: 'novelai' }, ['NovelAI Bearer Token', 'nai', 'Text Adventure', 'Append Name'], []],
      [{ aiModel: 'mancer', subModel: 'mancer' }, ['Mancer API Key', 'Blocking', 'Stream', 'You must use textgen webui with --public-api'], []],
      [{ aiModel: 'kobold', subModel: 'kobold' }, ['Kobold URL', 'data-stub="ChatFormatSettings"'], []],
      [{ aiModel: 'horde:::auto', subModel: 'horde:::auto' }, ['Horde API Key', 'horde', 'data-stub="ChatFormatSettings"'], []],
      [{ aiModel: 'ooba', subModel: 'ooba' }, ['Ooba'], []],
      [{ aiModel: 'echo_model', subModel: 'echo_model' }, ['Echo Message', 'Echo Delay (Seconds)'], []],
      [{ aiModel: 'custom', subModel: 'custom', currentPluginProvider: 'mine' }, ['None'], []],
      [{ aiModel: 'deepseek-v4-pro', subModel: 'reverse_proxy' }, ['DeepSeek V4 Pro API Key'], []],
    ]
    for (const [dbExtra, present, absent] of cases) {
      const { got } = await render(dbExtra)
      has(got, ...present)
      lacks(got, ...absent)
    }
  })

  it('웹판 안내: 서버판은 isTauri 가 거짓이라 안내가 나온다', async () => {
    const { got } = await render({ aiModel: 'textgen_webui', subModel: 'textgen_webui' })
    has(got, 'You are using web version. you must use ngrok or other tunnels to use your local webui.', 'For Ooba version over 1.7')
  })

  it('사용자 지정 공급자 칸은 서버의 플러그인 공급자 목록을 쓴다', async () => {
    const t = createTestView({ db: dbWith({ aiModel: 'custom', subModel: 'custom', currentPluginProvider: 'b <x>' }) as never })
    t.ctx.stores.customProviderStore.set(['a', 'b <x>'])
    const got = (await BotSettings({ unmoved: stubs }, t.ctx)).html
    has(got, '<option value="a" class="bg-darkbg appearance-none">a</option>', 'b &lt;x&gt;')
  })

  it('Ollama: 로컬은 주소·모델·생각 방식, 클라우드는 입력 방식·키·형식·스트리밍', async () => {
    const local = (await render({ aiModel: 'ollama-hosted', subModel: 'ollama-hosted' })).got
    has(local, 'Ollama URL', 'Ollama Model', 'Ollama Thinking')
    lacks(local, 'Ollama API Key')
    const cloud = (await render({ aiModel: 'ollama-cloud', subModel: 'ollama-cloud', ollamaInputMode: 'manual', ollamaCloudModel: 'llama' })).got
    has(cloud, 'Ollama Model', 'Select from List', 'Manual Input', 'Ollama API Key', 'Ollama Format', 'Ollama SDK', 'Response Streaming', 'Ollama Thinking')
    lacks(cloud, 'Ollama URL')
    // 클라우드 + Ollama SDK 가 아닌 형식이면 생각 방식 칸이 없다. 그때 스트리밍 체크는 위 클라우드 칸 안의 것 하나뿐이다.
    const other = (await render({ aiModel: 'ollama-cloud', subModel: 'ollama-cloud', ollamaInputMode: 'manual', ollamaRequestFormat: 0 })).got
    lacks(other, 'Ollama Thinking')
    expect(other.split('alt="Response Streaming"').length - 1).toBe(1)
  })

  it('Ollama 클라우드 목록: 받는 중이면 loading 격자, 받은 뒤에는 목록', async () => {
    const t = await render({ aiModel: 'ollama-cloud', subModel: 'ollama-cloud', ollamaCloudModel: 'llama', ollamaCloudModelName: 'Llama 3' })
    has(t.got, 'animate-spin')
    const state = botSettingsLocalState(t.session.local, t.db)
    state.ollamaCloud.set({ key: ollamaCloudListKey(t.db), status: 'done', data: [{ id: 'llama', displayName: 'Llama 3', providerName: 'Ollama', description: '', prices: [], context_length: 0, sortPrice: 1 }] })
    const after = await t.view()
    lacks(after, 'animate-spin')
    has(after, 'Cloud / Llama 3', BOT_SETTINGS_ACTION.selectOllamaCloudModel)
    // 다른 키로 받은 것은 쓰지 않는다
    state.ollamaCloud.set({ key: 'other', status: 'done', data: [] })
    has(await t.view(), 'animate-spin')
  })

  it('NanoGPT: 키, 대시보드, 모델 입력 방식, 목록과 공급자 고르기, 구독 체크', async () => {
    const t = await render({ aiModel: 'nanogpt', subModel: 'nanogpt', nanogptKey: 'k', nanogptRequestModel: 'm', nanogptRequestModelName: 'M' })
    has(t.got, 'NanoGPT API Key', 'NanoGPT Model', 'Select from List', 'animate-spin')
    lacks(t.got, 'Use subscription endpoint &amp; models')
    const state = botSettingsLocalState(t.session.local, t.db)
    const item = { id: 'm', displayName: 'M', providerName: 'N', description: '', prices: [], context_length: 0, sortPrice: 0 }
    state.nanogpt.set({ key: nanogptListKey(t.db), status: 'done', data: { regular: [item], sub: [{ ...item, id: 's', displayName: 'S' }] } })
    let got = await t.view()
    has(got, BOT_SETTINGS_ACTION.selectNanogptModel)
    expect(got).toContain('lib/UI/NanoGPTProviderPicker.svelte')
    lacks(got, '>SUB<')
    // 구독 주소를 쓰면 구독 목록, SUB 표시, 공급자 고르기 없음
    t.db.nanogptSubscriptionState = 'active'
    t.db.nanogptUseSubscriptionEndpoint = true
    got = await t.view()
    has(got, 'SUB', 'S')
    expect(got).not.toContain('lib/UI/NanoGPTProviderPicker.svelte')
    t.db.nanogptSubscriptionState = 'grace'
    has(await t.view(), 'Use subscription endpoint &amp; models')
    t.db.nanogptSubscriptionState = 'none'
    lacks(await t.view(), 'Use subscription endpoint &amp; models')
  })

  it('NanoGPT 직접 입력 방식(모델만 있고 이름이 없으면 처음부터)', async () => {
    const { got } = await render({ aiModel: 'nanogpt', subModel: 'reverse_proxy', nanogptKey: 'k', nanogptRequestModel: 'raw/model', nanogptRequestModelName: '' })
    has(got, 'Manual Model Select', 'raw/model', BOT_SETTINGS_ACTION.setNanogptInputMode)
    lacks(got, 'animate-spin')
  })

  it('OpenRouter: 키, 고정 항목 둘이 있는 격자, 토크나이저', async () => {
    const t = await render({ aiModel: 'openrouter', subModel: 'reverse_proxy', openrouterRequestModel: 'x/y' })
    has(t.got, 'OpenRouter API Key', 'OpenRouter Model', 'animate-spin', 'Tokenizer')
    const state = botSettingsLocalState(t.session.local, t.db)
    state.openrouter.set({ key: OPENROUTER_LIST_KEY, status: 'done', data: [{ id: 'x/y', displayName: 'XY', providerName: 'X', description: '', prices: [], context_length: 0, sortPrice: 0 }] })
    const got = await t.view()
    lacks(got, 'animate-spin')
    has(got, 'X / XY', 'Free Auto', 'OpenRouter Auto')
    // 보조 모델만 openrouter 이면 격자는 나오지만 토크나이저는 aiModel 기준이다
    const sub = await render({ aiModel: 'gpt4o', subModel: 'openrouter' })
    has(sub.got, 'OpenRouter API Key')
    lacks(sub.got, 'Tokenizer')
  })

  it('스트리밍 체크: 모델이 스트리밍을 지원할 때만, Gemini 생각 보이기는 켜졌을 때만', async () => {
    const off = (await render({ aiModel: 'gpt4o', subModel: 'gpt4o_mini', useStreaming: false })).got
    has(off, 'Response Streaming')
    lacks(off, 'Stream Gemini Thoughts')
    const on = (await render({ aiModel: 'gemini-2.5-pro', subModel: 'gemini-2.5-pro', useStreaming: true })).got
    has(on, 'Stream Gemini Thoughts')
    const none = (await render({ aiModel: 'echo_model', subModel: 'echo_model' })).got
    lacks(none, 'Response Streaming')
  })

  it('보조 모델 선택은 db.auxModelUnderModelSettings 일 때만', async () => {
    lacks((await render({ auxModelUnderModelSettings: false })).got, 'Memory')
    has((await render({ auxModelUnderModelSettings: true })).got, 'Separate Models for Auxiliary Models', 'lib/Setting/Pages/Model/AuxModelSelectors.svelte')
  })

  it('API 키 칸은 hideApiKey 이면 password 로 가린다', async () => {
    const shown = (await render({ aiModel: 'gpt4o', subModel: 'gpt4o_mini', hideApiKey: false })).got
    const hidden = (await render({ aiModel: 'gpt4o', subModel: 'gpt4o_mini', hideApiKey: true })).got
    expect(shown).not.toContain('type="password"')
    expect(hidden).toContain('type="password"')
  })
})

describe('BotSettings: 탭과 매개변수 칸의 분기', () => {
  it('옛 GUI(-1)는 모든 칸이 한꺼번에, 아니면 탭 단추가 있고 그 탭만', async () => {
    const legacy = (await render({ useLegacyGUI: true })).got
    expect(legacy).not.toContain('p2 flex-1')
    has(legacy, 'Bias', 'Main Prompt', 'Max Context Size', 'Presets')
    const modern = await render({ useLegacyGUI: false })
    has(modern.got, 'p2 flex-1', 'Model', 'Parameters', 'Prompt', 'Others')
    lacks(modern.got, 'Max Context Size', 'Bias', 'Main Prompt', 'Presets')
    const state = botSettingsLocalState(modern.session.local, modern.db)
    state.submenu.set(1)
    const params = await modern.view()
    has(params, 'Max Context Size')
    lacks(params, 'Request Model', 'Bias')
    state.submenu.set(2)
    has(await modern.view(), 'Main Prompt')
    state.submenu.set(3)
    const others = await modern.view()
    has(others, 'Bias', 'Presets')
    lacks(others, 'Max Context Size')
  })

  it('탭 단추는 눌린 탭에 bg-darkbutton 이 붙고 탭 번호를 동작 인자로 단다', async () => {
    const { got } = await render({ useLegacyGUI: false })
    expect(got).toContain('class="p-2 flex-1 border-r border-darkborderc bg-darkbutton"')
    expect(got).toContain(`${BOT_SETTINGS_ACTION.setSubmenu}`)
    expect(got).toContain('&quot;index&quot;:3')
  })

  it('textgen_webui·local_·hf::: 모델은 Ooba 매개변수 슬라이더와 체크, 서식 설정을 그린다', async () => {
    for (const aiModel of ['textgen_webui', 'mancer', 'local_x', 'hf:::x/y']) {
      const { got } = await render({ aiModel, subModel: 'reverse_proxy', localStopStrings: ['a'] })
      has(got, 'Repetition Penalty', 'Length Penalty', 'No Repeat n-gram Size', 'Do Sample', 'Add BOS Token', 'Ban EOS Token', 'Skip Special Tokens', 'Custom Stop Words', 'data-stub="ChatFormatSettings"', 'Use Name Prefix')
      has(got, BOT_SETTINGS_ACTION.addStopString, BOT_SETTINGS_ACTION.removeStopString)
    }
    const none = (await render({ aiModel: 'textgen_webui', subModel: 'reverse_proxy', localStopStrings: null })).got
    lacks(none, BOT_SETTINGS_ACTION.addStopString)
    const plain = (await render({ aiModel: 'gpt4o', subModel: 'gpt4o_mini' })).got
    lacks(plain, 'Length Penalty', 'Tailfree Sampling', 'Reputation Penalty')
  })

  it('NovelAI 와 NovelList 는 자기 슬라이더를 그린다', async () => {
    const nai = (await render({ aiModel: 'novelai', subModel: 'novelai' })).got
    has(nai, 'Starter', 'Seperator', 'Tailfree Sampling', 'Repetition Penalty Slope', 'Mirostat LR', 'Cfg Scale', '⁂', 'placeholder="\\n"')
    const list = (await render({ aiModel: 'novellist', subModel: 'novellist' })).got
    has(list, 'Reputation Penalty', 'Reputation Penalty Range', 'Reputation Penalty Slope')
    lacks(list, 'Tailfree Sampling')
  })

  it('reverse_proxy + Ooba 모드이거나 aiModel 이 ooba 이면 Ooba 설정 칸, openrouter 이면 OpenRouter 설정 칸', async () => {
    has((await render({ aiModel: 'reverse_proxy', reverseProxyOobaMode: true })).got, 'Ooba Settings')
    lacks((await render({ aiModel: 'reverse_proxy', reverseProxyOobaMode: false })).got, 'Ooba Settings')
    has((await render({ aiModel: 'ooba' })).got, 'Ooba Settings')
    lacks((await render({ aiModel: 'reverse_proxy', subModel: 'ooba' })).got, 'Ooba Settings')
    has((await render({ aiModel: 'openrouter' })).got, 'OpenRouter Settings')
    lacks((await render({ aiModel: 'reverse_proxy', subModel: 'openrouter' })).got, 'OpenRouter Settings')
    has((await render()).got, 'Separate Parameters')
  })
})

describe('BotSettings: 기타 탭과 프롬프트 탭', () => {
  const open = async (t: Awaited<ReturnType<typeof render>>, ...names: string[]) => {
    for (const name of names) {
      accordionLocalState(t.session.local, instanceKey(`BotSettings/${name}`)).open.set(true)
    }
    return t.view()
  }

  it('칸은 닫혀 있으면 안쪽(아직 옮겨지지 않은 RegexList 포함)을 만들지 않는다. 열면 만든다', async () => {
    const t = await render({ botPresets: [{ name: 'p <1>', image: 'data:image/jpeg;base64,AA' }] })
    lacks(t.got, 'data-stub="RegexList"', 'No Bias', 'p &lt;1&gt;')
    has(t.got, ACCORDION_ACTION.toggle)
    const got = await open(t, 'regexScript', 'bias', 'icon')
    has(got, 'data-stub="RegexList"', 'No Bias', 'p &lt;1&gt;', 'src="data:image/jpeg;base64,AA"')
  })

  it('바꿔 끼우지 않으면 칸을 열 때 실제 RegexList 를 그린다', async () => {
    const t = await render({ useLegacyGUI: false }, {})
    botSettingsLocalState(t.session.local, t.db).submenu.set(3)
    expect(await t.view()).toContain('Bias')
    accordionLocalState(t.session.local, instanceKey('BotSettings/regexScript')).open.set(true)
    expect(await t.view()).toContain('<!--r:' + REGEX_LIST)
  })

  it('Bias 표: 줄마다 글 칸과 숫자 칸(범위 -101~100)과 지우기 단추', async () => {
    const t = await render({ bias: [['a <b>', 5], ['c', -1]] })
    const got = await open(t, 'bias')
    has(got, 'a &lt;b&gt;', 'min="-101"', 'max="100"', BOT_SETTINGS_ACTION.addBias, BOT_SETTINGS_ACTION.removeBias, BOT_SETTINGS_ACTION.downloadBias, BOT_SETTINGS_ACTION.uploadBias)
    expect(got.split(BOT_SETTINGS_ACTION.removeBias).length - 1).toBe(2)
    lacks(got, 'No Bias')
  })

  it('프롬프트 템플릿 칸: 템플릿이 없으면 켜는 체크, 있으면 PromptSettings(옛 GUI 가 아닐 때만)', async () => {
    const off = await render({ promptTemplate: undefined })
    has(await open(off, 'promptTemplate'), 'Use Prompt Template', BOT_SETTINGS_ACTION.enablePromptTemplate)
    const legacy = await render({ promptTemplate: [] })
    lacks(await open(legacy, 'promptTemplate'), 'data-stub="PromptSettings"', 'Use Prompt Template')
    const modern = await render({ promptTemplate: [], useLegacyGUI: false })
    botSettingsLocalState(modern.session.local, modern.db).submenu.set(3)
    has(await open(modern, 'promptTemplate'), 'data-stub="PromptSettings"')
  })

  it('사용자 지정 깃발: 켜야 단추가 나오고 고른 것은 primary, 아닌 것은 outlined', async () => {
    const t = await render({ enableCustomFlags: false })
    const closed = await open(t, 'customFlags')
    lacks(closed, 'hasImageInput')
    t.db.enableCustomFlags = true
    t.db.customFlags = [0]
    const got = await t.view()
    has(got, 'hasImageInput', 'deepSeekThinkingToggle', 'claudeThinking')
    lacks(got, 'poolSupported')
    expect(got.split(BOT_SETTINGS_ACTION.toggleCustomFlag).length - 1).toBe(24)
    expect(got).toMatch(/hover:bg-selected focus:ring-selected border-darkborderc[^>]*>hasImageInput/)
    expect(got).toMatch(/bg-transparent hover:bg-darkbg[^>]*>hasAudioInput/)
  })

  it('도구 체크는 modelTools 에 search 가 있을 때 켜진다', async () => {
    const t = await render({ modelTools: ['search'] })
    has(await open(t, 'tools'), ' checked=""', BOT_SETTINGS_ACTION.toggleSearchTool)
  })

  it('아이콘 칸: 그림이 없으면 없음 글', async () => {
    const t = await render({ botPresets: [{ name: 'p' }] })
    has(await open(t, 'icon'), 'No Images', BOT_SETTINGS_ACTION.uploadIcon)
  })

  it('프리셋 단추는 옛 GUI 에서는 맨 끝에 하나, 탭 화면에서는 기타 탭 맨 끝에만', async () => {
    const legacy = (await render({ useLegacyGUI: true })).got
    expect(legacy.split(BOT_SETTINGS_ACTION.openPresetList).length - 1).toBe(1)
    const modern = await render({ useLegacyGUI: false })
    lacks(modern.got, BOT_SETTINGS_ACTION.openPresetList)
    botSettingsLocalState(modern.session.local, modern.db).submenu.set(3)
    expect((await modern.view()).split(BOT_SETTINGS_ACTION.openPresetList).length - 1).toBe(1)
  })

  it('프롬프트 탭: 템플릿이 없으면 글 칸 셋과 토큰 수 0(원본 loadTokenize 는 불리지 않는다), 서식 순서', async () => {
    const t = await render({ promptTemplate: undefined })
    has(t.got, 'Main Prompt', 'Jailbreak Prompt', 'Global Note', '0 Tokens', 'data-stub="DropList"', 'Use Prompt Preprocess')
    expect(t.got.split('0 Tokens').length - 1).toBe(3)
    const withTemplate = await render({ promptTemplate: [], useLegacyGUI: false })
    botSettingsLocalState(withTemplate.session.local, withTemplate.db).submenu.set(2)
    const got = await withTemplate.view()
    has(got, 'data-stub="PromptSettings"')
    lacks(got, 'Main Prompt')
  })

  it('옛 GUI 에서 템플릿이 있으면 템플릿 단추가 있고 부모 동작을 단다', async () => {
    const t = createTestView({ db: dbWith({ promptTemplate: [] }) as never })
    const got = (await BotSettings({ unmoved: stubs, goPromptTemplate: { name: 'lib/Setting/Settings.svelte#goPromptTemplate' } }, t.ctx)).html
    expect(got).toContain('<div class="mt-2"><button data-act="lib/Setting/Settings.svelte#goPromptTemplate"')
    lacks(got, 'Main Prompt')
  })

  it('사용자 값은 이스케이프된다', async () => {
    const t = await render({ aiModel: 'reverse_proxy', forceReplaceUrl: 'x"><script>', mainPrompt: '' })
    expect(t.got).not.toContain('<script>')
    has(t.got, 'x&quot;&gt;&lt;script&gt;')
  })
})

void (null as Html | null)
