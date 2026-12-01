import { describe, expect, it } from 'vitest'
import { CLAUDE_THINKING_ACTION } from '../../../app/actions/Setting/Pages/Bot/ClaudeThinkingSeparateParamsActions'
import { OPENROUTER_PROVIDERS_KEY, OPENROUTER_SETTINGS_ACTION, openrouterSettingsLocalState } from '../../../app/actions/Setting/Pages/Bot/OpenrouterSettingsActions'
import { OOBA_SETTINGS_ACTION } from '../../../app/actions/Setting/Pages/Bot/OobaSettingsActions'
import { AUX_MODEL_SELECTORS_ACTION } from '../../../app/actions/Setting/Pages/Bot/AuxModelSelectorsActions'
import { SEPARATE_PARAMETERS_SECTION_ACTION } from '../../../app/actions/Setting/Pages/Bot/SeparateParametersSectionActions'
import { ALL_SEPARATE_PARAMETERS_ACTION } from '../../../app/actions/Others/AllSeperateParametersActions'
import { accordionLocalState } from '../../../app/actions/UI/AccordionActions'
import { instanceKey } from '../../../app/actions/UI/model/modelArgs'
import { createFakeDb } from '../../../app/session/session.testkit'
import { html } from '../../core'
import { createTestView } from '../../core/view.testkit'
import { ClaudeThinkingSeparateParams } from './ClaudeThinkingSeparateParams'
import { AuxModelSelectors } from './Model/AuxModelSelectors'
import { OobaSettings } from './OobaSettings'
import { OpenrouterSettings } from './OpenrouterSettings'
import { SeparateParametersSection } from './SeparateParametersSection'

// 기대값은 원본 reference/src/lib/Setting/Pages 의 각 컴포넌트를 읽어 구했다. 원본과 같은 모양인지는 parity/viewSettingBot*.test.ts 가 원본을 mount 해 견준다.
function setup(extra: Record<string, unknown> = {}) {
  return createTestView({
    db: createFakeDb({
      aiModel: 'gpt4o', subModel: 'gpt4o_mini', localStopStrings: null, reverseProxyOobaArgs: { mode: 'instruct' },
      openrouterProvider: { order: ['one'], only: [], ignore: [] }, openrouterFallback: true, openrouterMiddleOut: false, useInstructPrompt: false,
      seperateParametersEnabled: true, seperateModelsForAxModels: false, doNotChangeSeperateModels: false,
      seperateModels: { memory: '', emotion: '', translate: '', otherAx: '' },
      seperateParameters: { memory: {}, emotion: {}, translate: {}, otherAx: {}, overrides: {} },
      ...extra,
    } as never) as never,
  })
}
const openAccordion = (t: ReturnType<typeof setup>, instance: string) => accordionLocalState(t.session.local, instanceKey(instance)).open.set(true)
const has = (got: string, ...parts: string[]) => parts.forEach((p) => expect(got).toContain(p))
const lacks = (got: string, ...parts: string[]) => parts.forEach((p) => expect(got).not.toContain(p))

describe('OpenrouterSettings', () => {
  const providers = [{ name: 'Provider <One>', slug: 'one' }, { name: 'Two', slug: 'two' }]

  it('닫혀 있으면 머리 단추만', async () => {
    const t = setup()
    const got = (await OpenrouterSettings({}, t.ctx)).html
    has(got, 'OpenRouter Settings')
    lacks(got, 'Use Fallback')
  })

  it('받는 중에는 세 칸 모두 불러오는 중, 받은 뒤에는 공급자 고르기와 더하기·지우기 단추', async () => {
    const t = setup()
    openAccordion(t, 'OpenrouterSettings')
    let got = (await OpenrouterSettings({}, t.ctx)).html
    has(got, 'Use Fallback', 'Use Middle Out', 'Use Instruction Prompt', 'Provider Preference Order', 'Allowed Providers', 'Ignored Providers')
    openAccordion(t, 'OpenrouterSettings/order/loading')
    got = (await OpenrouterSettings({}, t.ctx)).html
    has(got, 'Loading...')
    lacks(got, OPENROUTER_SETTINGS_ACTION.addProvider)
    openrouterSettingsLocalState(t.session.local).providers.set({ key: OPENROUTER_PROVIDERS_KEY, status: 'done', data: providers })
    openAccordion(t, 'OpenrouterSettings/order')
    got = (await OpenrouterSettings({}, t.ctx)).html
    has(got, 'Provider 1', OPENROUTER_SETTINGS_ACTION.addProvider, OPENROUTER_SETTINGS_ACTION.removeProvider, 'lib/UI/OpenrouterProviderList.svelte#open')
    lacks(got, 'Loading...')
    // 받는 중 칸과 받은 뒤 칸은 서로 다른 칸이라 열림이 이어지지 않는다(원본의 {#await} 가지)
    lacks(got, 'Provider 2')
  })

  it('지시 프롬프트를 쓰면 서식 설정 자식을 그린다(주지 않으면 진짜 ChatFormatSettings)', async () => {
    const t = setup({ useInstructPrompt: true })
    openAccordion(t, 'OpenrouterSettings')
    has((await OpenrouterSettings({}, t.ctx)).html, '<!--r:lib/Setting/SettingRenderer.svelte/')
    const got = (await OpenrouterSettings({ chatFormatSettings: async () => html`<i data-stub="CF"></i>` }, t.ctx)).html
    has(got, 'data-stub="CF"')
  })
})

describe('OobaSettings', () => {
  it('모드에 따라 칸이 다르다', async () => {
    const t = setup()
    openAccordion(t, 'OobaSettings')
    const instruct = (await OobaSettings({}, t.ctx)).html
    has(instruct, 'Ooba Mode', 'user prefix', 'bot prefix', 'system prefix', 'system message', 'tokenizer', 'min_p', 'grammar_string', 'temperature_last', 'skip_special_tokens', 'Using default')
    lacks(instruct, 'start message', 'chat_instruct_command', 'Custom Stop Words')
    t.db.reverseProxyOobaArgs.mode = 'chat'
    const chat = (await OobaSettings({}, t.ctx)).html
    has(chat, 'start message')
    lacks(chat, 'system message', 'chat_instruct_command')
    t.db.reverseProxyOobaArgs.mode = 'chat-instruct'
    has((await OobaSettings({}, t.ctx)).html, 'start message', 'chat_instruct_command')
  })

  it('입력 칸은 setField 를 달고 값이 있으면 그 종류의 칸이 된다', async () => {
    const t = setup({ reverseProxyOobaArgs: { mode: 'instruct', min_p: 0.5, do_sample: true, name1_instruct: 'U <1>' } })
    openAccordion(t, 'OobaSettings')
    const got = (await OobaSettings({}, t.ctx)).html
    has(got, OOBA_SETTINGS_ACTION.setField, 'U &lt;1&gt;', 'value="0.5"', '>True</button>')
  })

  it('지시 모드: 서식 설정과 중단 글, 아니면 중단 글 칸이 없다', async () => {
    const t = setup({ localStopStrings: ['a', 'b'] })
    openAccordion(t, 'OobaSettings')
    has((await OobaSettings({ instructionMode: true }, t.ctx)).html, '<!--r:lib/Setting/SettingRenderer.svelte/')
    const got = (await OobaSettings({ instructionMode: true, chatFormatSettings: async () => html`<i data-stub="CF"></i>` }, t.ctx)).html
    has(got, 'data-stub="CF"', 'Custom Stop Words', OOBA_SETTINGS_ACTION.addStopString, OOBA_SETTINGS_ACTION.removeStopString)
    lacks(got, 'Ooba Mode')
    lacks((await OobaSettings({}, t.ctx)).html, 'Custom Stop Words')
  })
})

describe('AuxModelSelectors', () => {
  it('끄면 체크 하나, 켜면 체크와 보조 모델 정의 칸(열면 모델 고르기 넷)', async () => {
    const t = setup()
    let got = (await AuxModelSelectors({}, t.ctx)).html
    has(got, 'Separate Models for Auxiliary Models', AUX_MODEL_SELECTORS_ACTION.setField)
    lacks(got, 'Ax Models Definition')
    t.db.seperateModelsForAxModels = true
    got = (await AuxModelSelectors({}, t.ctx)).html
    has(got, 'Do Not Change Separate Models on Preset Change', 'Ax Models Definition')
    lacks(got, 'Translations')
    openAccordion(t, 'AuxModelSelectors')
    t.db.seperateModels.translate = 'gpt4o'
    got = (await AuxModelSelectors({}, t.ctx)).html
    has(got, 'Memory', 'Translations', 'Emotion', 'OtherAx', 'GPT-4o')
    expect(got.split('lib/UI/ModelList.svelte#open').length - 1).toBe(4)
  })
})

describe('SeparateParametersSection', () => {
  it('닫혀 있으면 머리 단추만, 열면 켜기 체크, 켜져 있으면 매개변수 칸들', async () => {
    const t = setup({ seperateParametersEnabled: false })
    let got = (await SeparateParametersSection({}, t.ctx)).html
    has(got, 'Separate Parameters')
    lacks(got, SEPARATE_PARAMETERS_SECTION_ACTION.setField)
    openAccordion(t, 'SeparateParametersSection')
    got = (await SeparateParametersSection({}, t.ctx)).html
    has(got, SEPARATE_PARAMETERS_SECTION_ACTION.setField, 'Enable Separate Parameters')
    lacks(got, 'Long Term Memory')
    t.db.seperateParametersEnabled = true
    got = (await SeparateParametersSection({}, t.ctx)).html
    has(got, 'Long Term Memory', 'Emotion Image', 'Translator', 'Others', 'overrides')
    // 칸이 펼쳐질 때 AllSeperateParameters.svelte#mount 를 부른다(그 동작이 ClaudeThinkingSeparateParams 의 mount 를 먼저 부른다)
    has(got, ALL_SEPARATE_PARAMETERS_ACTION.mount, '&quot;key&quot;:&quot;memory&quot;')
  })

  it('매개변수 칸을 열면 안쪽 AllSeperateParameters 가 그려진다(값을 고치는 동작이 달린다)', async () => {
    const t = setup()
    openAccordion(t, 'SeparateParametersSection')
    await SeparateParametersSection({}, t.ctx)
    openAccordion(t, 'SeparateParametersSection/memory')
    const got = (await SeparateParametersSection({}, t.ctx)).html
    has(got, 'Top K', ALL_SEPARATE_PARAMETERS_ACTION.setField)
  })

  it('안쪽 칸을 바꿔 끼울 자리(allSeparateParameters)가 주어지면 그것을 쓴다', async () => {
    const t = setup()
    openAccordion(t, 'SeparateParametersSection')
    await SeparateParametersSection({}, t.ctx)
    openAccordion(t, 'SeparateParametersSection/memory')
    const seen: unknown[] = []
    const got = (await SeparateParametersSection({ allSeparateParameters: async (props) => { seen.push(props); return html`<i data-stub="ASP"></i>` } }, t.ctx)).html
    has(got, 'data-stub="ASP"')
    expect(seen).toEqual([{ value: {}, paramKey: 'memory' }])
  })

  it('바깥 칸을 닫으면 안쪽 칸의 열림 상태를 읽지 않는다(그리기 구간이 끝나면 사라진다)', async () => {
    const t = setup()
    openAccordion(t, 'SeparateParametersSection')
    await SeparateParametersSection({}, t.ctx)
    accordionLocalState(t.session.local, instanceKey('SeparateParametersSection')).open.set(false)
    const got = (await SeparateParametersSection({}, t.ctx)).html
    lacks(got, 'Long Term Memory')
  })
})

describe('ClaudeThinkingSeparateParams', () => {
  const render = async (extra: Record<string, unknown>, props: { value: Record<string, unknown>, paramKey?: string, override?: boolean }) => {
    const t = setup(extra)
    return (await ClaudeThinkingSeparateParams(props as never, t.ctx)).html
  }

  it('값이 없으면 Off 만 보인다. 방식마다 칸이 달라진다', async () => {
    const off = await render({}, { value: {}, paramKey: 'memory' })
    has(off, 'Thinking Mode', 'Budget (Manual Tokens)', 'Adaptive', CLAUDE_THINKING_ACTION.setField)
    lacks(off, 'Adaptive Thinking Effort', 'DeepSeek')
    const budget = await render({}, { value: { thinking_type: 'budget', thinking_tokens: 2000 }, paramKey: 'memory' })
    has(budget, 'Thinking Tokens', 'role="slider"', 'aria-valuetext="2000"')
    const adaptive = await render({}, { value: { thinking_type: 'adaptive', adaptive_thinking_effort: 'max' }, paramKey: 'memory' })
    has(adaptive, 'Adaptive Thinking Effort', '<option value="max"')
    lacks(adaptive, 'XHigh')
    const deepseek = await render({}, { value: { deepseek_thinking_type: 'enabled', deepseek_reasoning_effort: 'max' }, paramKey: 'memory' })
    has(deepseek, 'DeepSeek Thinking Mode', 'DeepSeek Reasoning Effort')
    const deepseekOff = await render({}, { value: { deepseek_thinking_type: 'off' }, paramKey: 'memory' })
    has(deepseekOff, 'DeepSeek Thinking Mode')
    lacks(deepseekOff, 'DeepSeek Reasoning Effort')
  })

  it('XHigh 선택지는 효과 모델(보조 모델 설정 또는 보조 모델)이 xhigh 깃발을 가질 때만 있다', async () => {
    const value = { thinking_type: 'adaptive', adaptive_thinking_effort: 'low' }
    lacks(await render({ subModel: 'gpt4o' }, { value, paramKey: 'memory' }), 'XHigh')
    has(await render({ subModel: 'claude-opus-4-8' }, { value, paramKey: 'memory' }), 'XHigh')
    // 보조 모델을 따로 쓰면 그 모델, 모델 id 를 paramKey 로 주면 그 모델
    has(await render({ subModel: 'gpt4o', seperateModelsForAxModels: true, seperateModels: { memory: 'claude-opus-4-8', emotion: '', translate: '', otherAx: '' } }, { value, paramKey: 'memory' }), 'XHigh')
    has(await render({ subModel: 'gpt4o' }, { value, paramKey: 'claude-opus-4-8', override: true }), 'XHigh')
    has(await render({ subModel: 'claude-opus-4-8' }, { value }), 'XHigh')
  })

  it('고치는 칸의 경로: 이름이면 seperateParameters.<이름>, override 이면 .overrides.<모델>. paramKey 가 없으면 동작이 없다', async () => {
    const plainValue = await render({}, { value: {}, paramKey: 'memory' })
    has(plainValue, '&quot;path&quot;:[&quot;seperateParameters&quot;,&quot;memory&quot;,&quot;thinking_type&quot;]')
    const override = await render({}, { value: {}, paramKey: 'claude-x', override: true })
    has(override, '&quot;path&quot;:[&quot;seperateParameters&quot;,&quot;overrides&quot;,&quot;claude-x&quot;,&quot;thinking_type&quot;]')
    lacks(await render({}, { value: {} }), CLAUDE_THINKING_ACTION.setField)
  })
})
