// 원본: reference/src/lib/Setting/Pages/BotSettings.svelte
//
// 봇 설정 쪽(모델, 매개변수, 프롬프트, 기타). 동작은 src/app/actions/Setting/Pages/Bot/BotSettingsActions.ts 에 있다(핸들러와 동작의 대응표가 그 파일 머리에 있다).
//
// 옮긴 방식
// - props: goPromptTemplate 은 부모(Settings)의 동작 참조이다(원본은 콜백). 주지 않으면 단추에 동작이 없다(원본 기본값은 아무것도 안 하는 함수).
// - 원본의 $state submenu, nanogptInputMode 는 지역 상태이다(botSettingsModel.ts). $derived modelInfo, subModelInfo, usesOllamaLocal, usesOllamaCloud 는 그 자리에서 계산한다.
// - 원본의 $effect 들은 view 가 아니라 동작에 있다(botSettingsModel.ts 머리 주석: runBotSettingsEffects). 이 쪽이 열릴 때의 첫 실행은 BOT_SETTINGS_ACTION.open 이다.
// - 원본이 그리면서 보내던 바깥 요청({#await ...})은 동작이 받아 지역 상태에 둔 목록을 그린다. 받는 중이거나 지금 키로 받은 것이 없으면 원본의 pending 마크업(loading 인 ModelGrid)을 그린다.
//   pending 의 ModelGrid 와 목록이 온 뒤의 ModelGrid 는 원본에서 서로 다른 컴포넌트이므로 instance 를 다르게 준다.
// - 'Accordion' 칸은 원본처럼 열렸을 때만 안쪽을 만든다(Accordion 의 지역 상태를 읽는다). 그래서 RegexList 같은 자식은 칸이 열릴 때만 그린다.
// - 프롬프트 토큰 수: 원본의 loadTokenize 는 어디서도 불리지 않아 수는 언제나 0 이다. 서버판도 0 을 그린다.
// - 정규식 목록(RegexList, buttons)과 순서 목록(DropList)은 SideBars 의 화면을 그린다.
// - `hf:::` 로컬 모델의 판별 분기(aiModel.startsWith('hf:::'), 원본 497행)는 남긴다(AGENTS.md 제외하는 기능: 옛 세이브에 이 모델이 선택된 경우를 알아본다). 고를 수 있는 모델 목록에는 없다.
// - select 의 bind:value 가 undefined 일 때 svelte 가 첫 option 을 값으로 되써 넣는 일은 하지 않는다(PromptDataItem 과 같다).
import { ACCORDION, accordionLocalState } from '../../../app/actions/UI/AccordionActions'
import { instanceKey } from '../../../app/actions/UI/model/modelArgs'
import {
    BOT_NANOGPT_INSTANCE, BOT_SETTINGS, BOT_SETTINGS_ACTION, CUSTOM_FLAG_BUTTONS, OPENROUTER_LIST_KEY, OPENROUTER_PINNED_ITEMS, botSettingsLocalState,
    isNanogptSelected, isOpenrouterSelected, nanogptListKey, ollamaCloudListKey, usesOllamaCloud, usesOllamaLocal,
} from '../../../app/actions/Setting/Pages/Bot/botSettingsModel'
import { allBasicParameterItems } from '../../../app/setting/botSettingsParamsData'
import type { Database } from '../../../domain/database'
import { LLMFlags, LLMFormat } from '../../../domain/llm'
import { LLMProvider } from '../../../engine/llm/catalog/types'
import { tokenizerList } from '../../../engine/tokenizer/tokenizerList'
import { act, classAttr, dep, EMPTY, html, icon, item, regionId, when } from '../../core'
import type { ActRef, Component, Html, ViewContext } from '../../core'
import { Help } from '../../Others/Help'
import { DropList } from '../../SideBars/DropList'
import { RegexList } from '../../SideBars/Scripts/RegexList'
import { ChatFormatSettings } from './ChatFormatSettings'
import { PromptSettings } from './PromptSettings'
import { Accordion } from '../../UI/Accordion'
import { Button } from '../../UI/GUI/Button'
import { CheckInput } from '../../UI/GUI/CheckInput'
import { NumberInput } from '../../UI/GUI/NumberInput'
import { OptionInput } from '../../UI/GUI/OptionInput'
import { SegmentedControl } from '../../UI/GUI/SegmentedControl'
import { SelectInput } from '../../UI/GUI/SelectInput'
import { SliderInput } from '../../UI/GUI/SliderInput'
import { TextAreaInput } from '../../UI/GUI/TextAreaInput'
import { TextInput } from '../../UI/GUI/TextInput'
import { ModelGrid } from '../../UI/ModelGrid'
import { ModelList } from '../../UI/ModelList'
import { NanoGPTDashboard } from '../../UI/NanoGPTDashboard'
import { NanoGPTProviderPicker } from '../../UI/NanoGPTProviderPicker'
import { SettingRenderer } from '../SettingRenderer'
import { AuxModelSelectors } from './Model/AuxModelSelectors'
import { OobaSettings } from './OobaSettings'
import { OpenrouterSettings } from './OpenrouterSettings'
import { SeparateParametersSection } from './SeparateParametersSection'
import type { SeparateParametersSectionProps } from './SeparateParametersSection'

// 서버만 쓰는 prop: 자식을 바꿔 끼울 자리. 주지 않으면 아래 기본 함수가 진짜 화면을 그린다. 시험이 쓴다.
export interface BotSettingsUnmoved {
    chatFormatSettings?: (ctx: ViewContext) => Promise<Html>
    promptSettings?: (ctx: ViewContext) => Promise<Html>
    regexList?: (ctx: ViewContext) => Promise<Html>
    dropList?: (ctx: ViewContext) => Promise<Html>
    allSeparateParameters?: SeparateParametersSectionProps['allSeparateParameters']
}

export interface BotSettingsProps {
    goPromptTemplate?: ActRef
    unmoved?: BotSettingsUnmoved
}

const ITEM_BUTTON = 'font-medium flex justify-center items-center h-full cursor-pointer hover:text-green-500 w-full'
const ADD_BUTTON = 'font-medium cursor-pointer hover:text-green-500 w-full flex justify-center items-center'

const field = (path: (string | number)[], hook?: string): ActRef => ({
    name: BOT_SETTINGS_ACTION.setField,
    args: hook ? { path, hook } : { path },
})

// 원본: reference/src/lib/Setting/Pages/BotSettings.svelte
export const BotSettings: Component<BotSettingsProps> = async (props, ctx) => {
    return ctx.region(regionId(BOT_SETTINGS), [dep.db, dep.local(BOT_SETTINGS), dep.local(ACCORDION), dep.shared('customProviderStore')], (c) => renderBotSettings(props, c))
}

// 자식의 기본값. 진짜 컴포넌트를 그린다(ChatFormatSettings, PromptSettings, RegexList, DropList).
// props.unmoved 로 바꿔 끼울 수 있다.
const unmovedDefaults = {
    // 원본 BotSettings.svelte:486, 560 의 <ChatFormatSettings />
    chatFormatSettings: (c: ViewContext): Promise<Html> => ChatFormatSettings({}, c),
    // 원본 BotSettings.svelte:722-728 의 <PromptSettings mode='inline' subMenu={1} />
    promptTemplateSettings: (c: ViewContext): Promise<Html> => PromptSettings({ mode: 'inline', subMenu: 1, instance: 'BotSettings/promptTemplate' }, c),
    // 원본 BotSettings.svelte:852-853 의 <PromptSettings mode='inline' />
    promptSettings: (c: ViewContext): Promise<Html> => PromptSettings({ mode: 'inline', instance: 'BotSettings/prompt' }, c),
    // 원본 BotSettings.svelte:796 의 <RegexList bind:value={DBState.db.presetRegex} buttons />
    regexList: (c: ViewContext): Promise<Html> => RegexList({ value: c.getDatabase()?.presetRegex, buttons: true, source: { kind: 'preset' } }, c),
    // 원본 BotSettings.svelte:848 의 <DropList bind:list={DBState.db.formatingOrder} />. 부모의 bind 는 formatingOrder 칸을 고치는 setField 이다.
    dropList: (c: ViewContext): Promise<Html> => DropList({ list: c.getDatabase()?.formatingOrder ?? [], bind: field(['formatingOrder']) }, c),
}

// 이 쪽 하나를 그리는 동안 함께 쓰는 값과 도우미
interface Env {
    ctx: ViewContext
    db: Database
    submenu: number
    state: ReturnType<typeof botSettingsLocalState>
    unmoved: BotSettingsUnmoved
    modelInfo: ReturnType<ViewContext['services']['getModelInfo']>
    subModelInfo: ReturnType<ViewContext['services']['getModelInfo']>
}

type TextProps = Parameters<typeof TextInput>[0]

async function renderBotSettings(props: BotSettingsProps, ctx: ViewContext): Promise<Html> {
    const db = ctx.getDatabase()!
    const state = botSettingsLocalState(ctx.local, db)
    const submenu = state.submenu.get()
    // 지역 상태는 쓰이는 곳이 아니어도 읽어 둔다(원본의 $state 는 컴포넌트가 사는 동안 남는다. 안 읽으면 그리기 구간이 끝날 때 지워진다).
    state.nanogptInputMode.get()
    const env: Env = { ctx, db, submenu, state, unmoved: props.unmoved ?? {}, modelInfo: ctx.services.getModelInfo(db.aiModel), subModelInfo: ctx.services.getModelInfo(db.subModel) }
    const language = ctx.language

    // 원본 140-163행
    const tabButton = (index: number, cls: string, text: string) => html`<button${act({ name: BOT_SETTINGS_ACTION.setSubmenu, args: { index } })}${classAttr(cls, { 'bg-darkbutton': submenu === index })}><span>${text}</span></button>`
    const tabs = submenu !== -1
        ? html`<div class="flex w-full rounded-md border border-darkborderc mb-4">${tabButton(0, 'p-2 flex-1 border-r border-darkborderc', language.model)}${tabButton(1, 'p2 flex-1 border-r border-darkborderc', language.parameters)}${tabButton(2, 'p-2 flex-1 border-r border-darkborderc', language.prompt)}${tabButton(3, 'p-2 flex-1', language.others)}</div>`
        : EMPTY

    const model = submenu === 0 || submenu === -1 ? await modelSection(env) : EMPTY
    const params = submenu === 1 || submenu === -1 ? await parametersSection(env) : EMPTY
    const others = submenu === 3 || submenu === -1 ? await othersSection(env) : EMPTY
    const prompt = submenu === 2 || submenu === -1 ? await promptSection(env) : EMPTY

    // 원본 858-865행
    const promptTemplateButton = db.promptTemplate && submenu === -1
        ? html`<div class="mt-2">${await Button({ onclick: props.goPromptTemplate, size: 'sm', children: html`${language.promptTemplate}` }, ctx)}</div>`
        : EMPTY
    const presets = submenu === -1 ? await Button({ onclick: { name: BOT_SETTINGS_ACTION.openPresetList }, className: 'mt-4', children: html`${language.presets}` }, ctx) : EMPTY

    return html`<h2 class="mb-2 text-2xl font-bold mt-2">${language.chatBot}</h2>${tabs}${model}${params}${others}${prompt}${promptTemplateButton}${presets}`
}

// 원본 <span class="..."> 한 줄
const label = (cls: string, content: Html | string) => html`<span class="${cls}">${content}</span>`

// 모델 칸(원본 165-492행)
async function modelSection(env: Env): Promise<Html> {
    const { ctx, db, state, modelInfo, subModelInfo } = env
    const language = ctx.language
    const lang = language as unknown as Record<string, string | undefined>
    const hideKey = db.hideApiKey
    const ollamaLocal = usesOllamaLocal(db)
    const ollamaCloud = usesOllamaCloud(db)
    const nanogptInputMode = state.nanogptInputMode.get()
    const parts: Html[] = []
    const push = (...items: (Html | string)[]) => { parts.push(html`${items}`) }
    const text = (p: TextProps) => TextInput(p, ctx)
    const check = (p: Parameters<typeof CheckInput>[0]) => CheckInput(p, ctx)
    const help = (key: Parameters<typeof Help>[0]['key']) => Help({ key }, ctx)
    const both = (provider: number) => modelInfo.provider === provider || subModelInfo.provider === provider
    // 원본 <TextInput hideText={DBState.db.hideApiKey} marginBottom size="sm" placeholder="..." bind:value=...> 꼴
    const keyInput = (path: (string | number)[], value: string | undefined) => text({ hideText: hideKey, marginBottom: true, size: 'sm', placeholder: '...', value, bind: field(path) })
    const options = async (entries: [string, string][], current: unknown): Promise<Html> => {
        const out: Html[] = []
        for (const [value, name] of entries) {
            out.push(await OptionInput({ value, bound: value === String(current), children: html`${name}` }, ctx))
        }
        return html`${out}`
    }
    const inputModeOptions = [
        { value: 'list', label: lang.nanoGPTSelectFromList || 'Select from List' },
        { value: 'manual', label: lang.nanoGPTManualInput || 'Manual Input' },
    ]

    // 원본 166-170행
    push(label('text-textcolor mt-4', html`${language.model} ${await help('model')}`), await ModelList({ value: db.aiModel, bind: field(['aiModel']), instance: 'model' }, ctx))
    push(label('text-textcolor mt-2', html`${language.submodel} ${await help('submodel')}`), await ModelList({ value: db.subModel, bind: field(['subModel']), instance: 'submodel' }, ctx))

    // 원본 172-175행
    if (both(LLMProvider.GoogleCloud)) {
        push(label('text-textcolor', 'GoogleAI API Key'), await keyInput(['google', 'accessToken'], db.google.accessToken))
    }
    // 원본 176-198행
    if (both(LLMProvider.VertexAI)) {
        const vertex = (path: (string | number)[], value: string, hide: boolean) => text({ marginBottom: true, size: 'sm', placeholder: '...', value, bind: field(path, 'clearVertexToken'), ...(hide ? { hideText: hideKey } : {}) })
        push(label('text-textcolor', 'Project ID'), await vertex(['google', 'projectId'], db.google.projectId, false))
        push(label('text-textcolor', 'Vertex Client Email'), await vertex(['vertexClientEmail'], db.vertexClientEmail, false))
        push(label('text-textcolor', 'Vertex Private Key'), await vertex(['vertexPrivateKey'], db.vertexPrivateKey, true))
        push(label('text-textcolor', 'Region'), await SelectInput({
            value: db.vertexRegion,
            bind: field(['vertexRegion'], 'clearVertexToken'),
            children: await options([['global', 'global'], ['us-central1', 'us-central1'], ['us-west1', 'us-west1']], db.vertexRegion),
        }, ctx))
    }
    // 원본 199-219행
    if (both(LLMProvider.NovelList)) {
        push(label('text-textcolor', `NovelList ${language.apiKey}`), await keyInput(['novellistAPI'], db.novellistAPI))
    }
    if (db.aiModel.startsWith('mancer') || db.subModel.startsWith('mancer')) {
        push(label('text-textcolor', `Mancer ${language.apiKey}`), await keyInput(['mancerHeader'], db.mancerHeader))
    }
    if (both(LLMProvider.Anthropic) || both(LLMProvider.AWS)) {
        push(label('text-textcolor', `Claude ${language.apiKey}`), await keyInput(['claudeAPIKey'], db.claudeAPIKey))
    }
    if (both(LLMProvider.Mistral)) {
        push(label('text-textcolor', `Mistral ${language.apiKey}`), await keyInput(['mistralKey'], db.mistralKey))
    }
    if (both(LLMProvider.NovelAI)) {
        push(label('text-textcolor', 'NovelAI Bearer Token'), await text({ value: db.novelai.token, bind: field(['novelai', 'token']) }))
    }
    // 원본 220-250행
    if (db.aiModel === 'reverse_proxy' || db.subModel === 'reverse_proxy') {
        push(label('text-textcolor mt-2', html`URL ${await help('forceUrl')}`), await text({ marginBottom: false, size: 'sm', value: db.forceReplaceUrl, bind: field(['forceReplaceUrl']), placeholder: 'https//...' }))
        push(label('text-textcolor mt-4', ` ${language.proxyAPIKey}`), await text({ hideText: hideKey, marginBottom: false, size: 'sm', placeholder: "leave it blank if it hasn't password", value: db.proxyKey, bind: field(['proxyKey']) }))
        push(label('text-textcolor mt-4', ` ${language.proxyRequestModel}`), await text({ marginBottom: false, size: 'sm', value: db.customProxyRequestModel, bind: field(['customProxyRequestModel']), placeholder: 'Name' }))
        push(label('text-textcolor mt-4', ` ${language.format}`), await SelectInput({
            value: db.customAPIFormat.toString(),
            bind: field(['customAPIFormat']),
            children: await options([
                [LLMFormat.OpenAICompatible.toString(), 'OpenAI Compatible'],
                [LLMFormat.OpenAIResponseAPI.toString(), 'OpenAI Response API'],
                [LLMFormat.Anthropic.toString(), 'Anthropic Claude'],
                [LLMFormat.Mistral.toString(), 'Mistral'],
                [LLMFormat.GoogleCloud.toString(), 'Google Cloud'],
                [LLMFormat.Cohere.toString(), 'Cohere'],
            ], db.customAPIFormat),
        }, ctx))
    }
    // 원본 251-254행
    if (both(LLMProvider.Cohere)) {
        push(label('text-textcolor mt-4', `Cohere ${language.apiKey}`), await text({ hideText: hideKey, marginBottom: false, size: 'sm', value: db.cohereAPIKey, bind: field(['cohereAPIKey']) }))
    }
    // 원본 255-344행
    if (ollamaLocal || ollamaCloud) {
        if (ollamaLocal) {
            push(label('text-textcolor mt-4', 'Ollama URL'), await text({ marginBottom: false, size: 'sm', value: db.ollamaURL, bind: field(['ollamaURL']) }))
        }
        if (ollamaCloud) {
            push(label('text-textcolor mt-4', `Ollama ${language.model}`), await SegmentedControl({ value: db.ollamaInputMode, bind: field(['ollamaInputMode']), options: inputModeOptions, size: 'md' }, ctx))
            if (db.ollamaInputMode === 'manual') {
                push(await text({ marginBottom: false, size: 'sm', value: db.ollamaCloudModel, bind: field(['ollamaCloudModel'], 'clearOllamaCloudModelName'), placeholder: 'Model' }))
            } else {
                const slot = state.ollamaCloud.get()
                if (slot && slot.key === ollamaCloudListKey(db) && slot.status === 'done') {
                    push(await ModelGrid({
                        value: db.ollamaCloudModel,
                        bind: field(['ollamaCloudModel']),
                        items: slot.data ?? [],
                        selectedLabelOverride: db.ollamaCloudModel ? `Cloud / ${db.ollamaCloudModelName || db.ollamaCloudModel}` : undefined,
                        onselect: { name: BOT_SETTINGS_ACTION.selectOllamaCloudModel },
                        instance: 'ollamaCloud',
                    }, ctx))
                } else {
                    push(await ModelGrid({ value: db.ollamaCloudModel, bind: field(['ollamaCloudModel']), loading: true, instance: 'ollamaCloud/loading' }, ctx))
                }
            }
            push(label('text-textcolor mt-4', `Ollama ${language.apiKey}`), await text({ hideText: hideKey, marginBottom: false, size: 'sm', value: db.ollamaApiKey, bind: field(['ollamaApiKey']) }))
            push(label('text-textcolor mt-4', `Ollama ${language.format}`), await SelectInput({
                value: db.ollamaRequestFormat.toString(),
                bind: field(['ollamaRequestFormat']),
                children: await options([
                    [LLMFormat.Ollama.toString(), 'Ollama SDK'],
                    [LLMFormat.OpenAICompatible.toString(), 'OpenAI Compatible'],
                    [LLMFormat.OpenAIResponseAPI.toString(), 'OpenAI Response API'],
                    [LLMFormat.Anthropic.toString(), 'Anthropic Claude'],
                ], db.ollamaRequestFormat),
            }, ctx))
            push(html`<div class="mt-2">${await check({ check: db.useStreaming, bind: field(['useStreaming']), name: `Response ${language.streaming}` })}</div>`)
        }
        if (ollamaLocal) {
            push(label('text-textcolor mt-4', 'Ollama Model'), await text({ marginBottom: false, size: 'sm', value: db.ollamaModel, bind: field(['ollamaModel'], 'ollamaLocalModel'), placeholder: 'Model' }))
        }
        if (ollamaLocal || (ollamaCloud && db.ollamaRequestFormat === LLMFormat.Ollama)) {
            push(label('text-textcolor mt-4', 'Ollama Thinking'), await SelectInput({
                value: db.ollamaThinkingMode,
                bind: field(['ollamaThinkingMode']),
                children: await options([['auto', 'Auto'], ['off', 'Off'], ['on', 'On'], ['low', 'Low'], ['medium', 'Medium'], ['high', 'High']], db.ollamaThinkingMode),
            }, ctx))
        }
    }
    // 원본 345-389행
    if (isNanogptSelected(db)) {
        push(label('text-textcolor mt-4', `NanoGPT ${language.apiKey}`), await text({ hideText: hideKey, marginBottom: false, size: 'sm', value: db.nanogptKey, bind: field(['nanogptKey']) }))
        push(await NanoGPTDashboard({ apiKey: db.nanogptKey, instance: BOT_NANOGPT_INSTANCE }, ctx))
        if (db.nanogptSubscriptionState === 'active' || db.nanogptSubscriptionState === 'grace') {
            push(html`<div class="flex items-center mt-3">${await check({ check: db.nanogptUseSubscriptionEndpoint, bind: field(['nanogptUseSubscriptionEndpoint']), name: language.nanoGPTUseSubscriptionEndpoint })}</div>`)
        }
        push(label('text-textcolor mt-4', `NanoGPT ${language.model}`), await SegmentedControl({ value: nanogptInputMode, bind: { name: BOT_SETTINGS_ACTION.setNanogptInputMode }, options: inputModeOptions, size: 'md' }, ctx))
        if (nanogptInputMode === 'manual') {
            push(await text({ marginBottom: false, size: 'sm', value: db.nanogptRequestModel, bind: field(['nanogptRequestModel'], 'clearNanogptModelName'), placeholder: lang.nanoGPTManualModelSelect || 'Manual Model Select' }))
        } else {
            const slot = state.nanogpt.get()
            if (slot && slot.key === nanogptListKey(db) && slot.status === 'done') {
                push(await ModelGrid({
                    value: db.nanogptRequestModel,
                    bind: field(['nanogptRequestModel']),
                    items: db.nanogptUseSubscriptionEndpoint ? slot.data.sub : slot.data.regular,
                    showSubBadge: db.nanogptUseSubscriptionEndpoint,
                    selectedLabelOverride: db.nanogptRequestModel && !db.nanogptRequestModelName ? db.nanogptRequestModel : undefined,
                    onselect: { name: BOT_SETTINGS_ACTION.selectNanogptModel },
                    instance: 'nanogpt',
                }, ctx))
                if (!db.nanogptUseSubscriptionEndpoint) {
                    push(await NanoGPTProviderPicker({
                        apiKey: db.nanogptKey, modelId: db.nanogptRequestModel, value: db.nanogptProvider, bind: field(['nanogptProvider']), instance: BOT_NANOGPT_INSTANCE,
                    }, ctx))
                }
            } else {
                push(await ModelGrid({ value: db.nanogptRequestModel, bind: field(['nanogptRequestModel']), loading: true, instance: 'nanogpt/loading' }, ctx))
            }
        }
    }
    // 원본 390-400행
    if (isOpenrouterSelected(db)) {
        push(label('text-textcolor mt-4', `OpenRouter ${language.apiKey}`), await text({ hideText: hideKey, marginBottom: false, size: 'sm', value: db.openrouterKey, bind: field(['openrouterKey']) }))
        push(label('text-textcolor mt-4', `OpenRouter ${language.model}`))
        const slot = state.openrouter.get()
        const pinnedItems = OPENROUTER_PINNED_ITEMS.map((p) => ({ ...p }))
        if (slot && slot.key === OPENROUTER_LIST_KEY && slot.status === 'done') {
            push(await ModelGrid({ value: db.openrouterRequestModel, bind: field(['openrouterRequestModel']), items: slot.data, pinnedItems, instance: 'openrouter' }, ctx))
        } else {
            push(await ModelGrid({ value: db.openrouterRequestModel, bind: field(['openrouterRequestModel']), pinnedItems, loading: true, instance: 'openrouter/loading' }, ctx))
        }
    }
    // 원본 401-422행
    if (db.aiModel === 'openrouter' || db.aiModel === 'reverse_proxy') {
        push(label('text-textcolor', language.tokenizer), await SelectInput({
            value: db.customTokenizer,
            bind: field(['customTokenizer']),
            children: await options(tokenizerList.map((entry): [string, string] => [entry[0], entry[1]]), db.customTokenizer),
        }, ctx))
    }
    if (both(LLMProvider.OpenAI)) {
        push(label('text-textcolor', html`OpenAI ${language.apiKey} ${await help('oaiapikey')}`), await text({ hideText: hideKey, marginBottom: false, size: 'sm', value: db.openAIKey, bind: field(['openAIKey']), placeholder: 'sk-XXXXXXXXXXXXXXXXXXXX' }))
    }
    if (modelInfo.keyIdentifier) {
        push(label('text-textcolor', `${modelInfo.name} ${language.apiKey}`), await text({ hideText: hideKey, marginBottom: false, size: 'sm', value: db.OaiCompAPIKeys[modelInfo.keyIdentifier], bind: field(['OaiCompAPIKeys', modelInfo.keyIdentifier]), placeholder: '...' }))
    }
    if (subModelInfo.keyIdentifier && subModelInfo.keyIdentifier !== modelInfo.keyIdentifier) {
        push(label('text-textcolor', `${subModelInfo.name} ${language.apiKey}`), await text({ hideText: hideKey, marginBottom: false, size: 'sm', value: db.OaiCompAPIKeys[subModelInfo.keyIdentifier], bind: field(['OaiCompAPIKeys', subModelInfo.keyIdentifier]), placeholder: '...' }))
    }

    // 원본 424-441행
    const checks: Html[] = []
    if (!ollamaCloud && (modelInfo.flags.includes(LLMFlags.hasStreaming) || subModelInfo.flags.includes(LLMFlags.hasStreaming))) {
        checks.push(await check({ check: db.useStreaming, bind: field(['useStreaming']), name: `Response ${language.streaming}` }))
        if (db.useStreaming && (modelInfo.flags.includes(LLMFlags.geminiThinking) || subModelInfo.flags.includes(LLMFlags.geminiThinking))) {
            checks.push(await check({ check: db.streamGeminiThoughts, bind: field(['streamGeminiThoughts']), name: 'Stream Gemini Thoughts' }))
        }
    }
    if (db.aiModel === 'reverse_proxy' || db.subModel === 'reverse_proxy') {
        checks.push(await check({ check: db.reverseProxyOobaMode, bind: field(['reverseProxyOobaMode']), name: `${language.reverseProxyOobaMode}` }))
    }
    if (both(LLMProvider.NovelAI)) {
        checks.push(await check({ check: db.NAIadventure, bind: field(['NAIadventure']), name: language.textAdventureNAI }))
        checks.push(await check({ check: db.NAIappendName, bind: field(['NAIappendName']), name: language.appendNameNAI }))
    }
    push(html`<div class="py-2 flex flex-col gap-2 mb-4">${checks}</div>`)

    // 원본 443-492행
    if (db.aiModel === 'custom' || db.subModel === 'custom') {
        const plugins = ctx.stores.customProviderStore.get()
        push(label('text-textcolor mt-2', language.plugin), await SelectInput({
            className: 'mt-2 mb-4',
            value: db.currentPluginProvider,
            bind: field(['currentPluginProvider']),
            children: html`${await OptionInput({ value: '', bound: db.currentPluginProvider === '', children: html`None` }, ctx)}${await options(plugins.map((plugin): [string, string] => [plugin, plugin]), db.currentPluginProvider)}`,
        }, ctx))
    }
    if (db.aiModel === 'kobold' || db.subModel === 'kobold') {
        push(label('text-textcolor', 'Kobold URL'), await text({ marginBottom: true, value: db.koboldURL, bind: field(['koboldURL']) }))
    }
    if (db.aiModel === 'echo_model' || db.subModel === 'echo_model') {
        push(label('text-textcolor mt-2', 'Echo Message'), await TextAreaInput({
            margin: 'bottom',
            value: db.echoMessage,
            bind: field(['echoMessage']),
            instance: 'echoMessage',
            placeholder: "The message you want to receive as the bot's response\n(e.g., Lumi tilts her head, her white hair sliding down as her pretty green and aqua eyes sparkle…)",
        }, ctx))
        push(label('text-textcolor mt-2', 'Echo Delay (Seconds)'), await NumberInput({ marginBottom: true, value: db.echoDelay, bind: field(['echoDelay']), min: 0 }, ctx))
    }
    if (db.aiModel.startsWith('horde') || db.subModel.startsWith('horde')) {
        push(label('text-textcolor', `Horde ${language.apiKey}`), await text({ hideText: hideKey, marginBottom: true, value: db.hordeConfig.apiKey, bind: field(['hordeConfig', 'apiKey']) }))
    }
    if (db.aiModel === 'textgen_webui' || db.subModel === 'textgen_webui' || db.aiModel === 'mancer' || db.subModel === 'mancer') {
        push(label('text-textcolor mt-2', `Blocking ${language.providerURL}`), await text({ marginBottom: true, value: db.textgenWebUIBlockingURL, bind: field(['textgenWebUIBlockingURL']), placeholder: 'https://...' }))
        push(label('text-draculared text-xs mb-2', 'You must use textgen webui with --public-api'))
        push(label('text-textcolor mt-2', `Stream ${language.providerURL}`), await text({ marginBottom: true, value: db.textgenWebUIStreamURL, bind: field(['textgenWebUIStreamURL']), placeholder: 'wss://...' }))
        // 원본 476-478행 {#if !isTauri}: Node 서버판의 동작(isTauri 거짓)을 따른다.
        push(label('text-draculared text-xs mb-2', 'You are using web version. you must use ngrok or other tunnels to use your local webui.'))
        push(label('text-draculared text-xs mb-2', 'Warning: For Ooba version over 1.7, use "Ooba" as model, and use url like http://127.0.0.1:5000/v1/chat/completions'))
    }
    if (db.aiModel === 'ooba' || db.subModel === 'ooba') {
        push(label('text-textcolor mt-2', `Ooba ${language.providerURL}`), await text({ marginBottom: true, value: db.textgenWebUIBlockingURL, bind: field(['textgenWebUIBlockingURL']), placeholder: 'https://...' }))
    }
    if (db.aiModel.startsWith('horde') || db.aiModel === 'kobold') {
        push(await (env.unmoved.chatFormatSettings ?? unmovedDefaults.chatFormatSettings)(ctx))
    }
    if (db.auxModelUnderModelSettings) {
        push(await AuxModelSelectors({}, ctx))
    }
    return html`${parts}`
}

// 슬라이더 한 줄(원본의 <span class="text-textcolor">이름</span><SliderInput min max step marginBottom fixed bind:value=.../>)
async function sliderRow(env: Env, name: string, min: number, max: number, step: number, path: string[], fixed?: number): Promise<Html> {
    const value = path.reduce<unknown>((o, k) => (o as Record<string, unknown>)[k], env.db) as number
    return html`${label('text-textcolor', name)}${await SliderInput({ min, max, step, marginBottom: true, ...(fixed === undefined ? {} : { fixed }), value, bind: field(path) }, env.ctx)}`
}

// 매개변수 칸(원본 494-627행)
async function parametersSection(env: Env): Promise<Html> {
    const { ctx, db, modelInfo, subModelInfo } = env
    const language = ctx.language
    const parts: Html[] = []
    const push = (...items: (Html | string)[]) => { parts.push(html`${items}`) }
    const row = (name: string, min: number, max: number, step: number, path: string[], fixed?: number) => sliderRow(env, name, min, max, step, path, fixed)

    // 원본 495-496행
    push(await SettingRenderer({ items: allBasicParameterItems, modelInfo, subModelInfo }, ctx))

    if (db.aiModel === 'textgen_webui' || db.aiModel === 'mancer' || db.aiModel.startsWith('local_') || db.aiModel.startsWith('hf:::')) {
        // 원본 497-562행
        push(
            await row('Repetition Penalty', 1, 1.5, 0.01, ['ooba', 'repetition_penalty'], 2),
            await row('Length Penalty', -5, 5, 0.05, ['ooba', 'length_penalty'], 2),
            await row('Top K', 0, 100, 1, ['ooba', 'top_k']),
            await row('Top P', 0, 1, 0.01, ['ooba', 'top_p'], 2),
            await row('Typical P', 0, 1, 0.01, ['ooba', 'typical_p'], 2),
            await row('Top A', 0, 1, 0.01, ['ooba', 'top_a'], 2),
            await row('No Repeat n-gram Size', 0, 20, 1, ['ooba', 'no_repeat_ngram_size']),
        )
        const oobaChecks: [string, string][] = [['do_sample', 'Do Sample'], ['add_bos_token', 'Add BOS Token'], ['ban_eos_token', 'Ban EOS Token'], ['skip_special_tokens', 'Skip Special Tokens']]
        for (const [key, name] of oobaChecks) {
            push(html`<div class="flex items-center mt-4">${await CheckInput({ check: (db.ooba as unknown as Record<string, boolean>)[key], bind: field(['ooba', key]), name }, ctx)}</div>`)
        }
        push(html`<div class="flex items-center mt-4">${await CheckInput({ check: !!db.localStopStrings, name: language.customStopWords, onChange: { name: BOT_SETTINGS_ACTION.toggleStopStrings } }, ctx)}</div>`)
        if (db.localStopStrings) {
            const rows = await Promise.all(db.localStopStrings.map(async (stopString, i) => html`<div class="flex w-full"${item(i)}><div class="grow">${await TextInput({
                marginBottom: true, value: stopString, fullwidth: true, fullh: true, bind: field(['localStopStrings', i]),
            }, ctx)}</div><div><button class="${ITEM_BUTTON}"${act({ name: BOT_SETTINGS_ACTION.removeStopString, args: { index: i } })}>${icon('TrashIcon')}</button></div></div>`))
            push(html`<div class="flex flex-col p-2 rounded-sm border border-selected mt-2 gap-1"><div class="p-2"><button class="${ITEM_BUTTON}"${act({ name: BOT_SETTINGS_ACTION.addStopString })}>${icon('PlusIcon')}</button></div>${rows}</div>`)
        }
        push(html`<div class="flex flex-col p-3 rounded-md border-selected border mt-4">${await (env.unmoved.chatFormatSettings ?? unmovedDefaults.chatFormatSettings)(ctx)}</div>`)
        push(await CheckInput({ check: db.ooba.formating.useName, bind: field(['ooba', 'formating', 'useName']), name: language.useNamePrefix }, ctx))
    } else if (modelInfo.format === LLMFormat.NovelAI) {
        // 원본 564-596행
        const nai = (key: string) => ['NAIsettings', key]
        push(html`<div class="flex flex-col p-3 bg-darkbg mt-4">${label('text-textcolor', 'Starter')}${await TextInput({ value: db.NAIsettings.starter, bind: field(nai('starter')), placeholder: '⁂' }, ctx)}${label('text-textcolor', 'Seperator')}${await TextInput({ value: db.NAIsettings.seperator, bind: field(nai('seperator')), placeholder: '\\n' }, ctx)}</div>`)
        push(
            await row('Top P', 0, 1, 0.01, nai('topP'), 2),
            await row('Top K', 0, 100, 1, nai('topK')),
            await row('Top A', 0, 1, 0.01, nai('topA'), 2),
            await row('Tailfree Sampling', 0, 1, 0.001, nai('tailFreeSampling'), 3),
            await row('Typical P', 0, 1, 0.01, nai('typicalp'), 2),
            await row('Repetition Penalty', 0, 3, 0.01, nai('repetitionPenalty'), 2),
            await row('Repetition Penalty Range', 0, 8192, 1, nai('repetitionPenaltyRange'), 0),
            await row('Repetition Penalty Slope', 0, 10, 0.01, nai('repetitionPenaltySlope'), 2),
            await row('Frequency Penalty', -2, 2, 0.01, nai('frequencyPenalty'), 2),
            await row('Presence Penalty', -2, 2, 0.01, nai('presencePenalty'), 2),
            await row('Mirostat LR', 0, 1, 0.01, nai('mirostat_lr'), 2),
            await row('Mirostat Tau', 0, 6, 0.01, nai('mirostat_tau'), 2),
            await row('Cfg Scale', 1, 3, 0.01, nai('cfg_scale'), 2),
        )
    } else if (modelInfo.format === LLMFormat.NovelList) {
        // 원본 598-612행
        const ain = (key: string) => ['ainconfig', key]
        push(
            await row('Top P', 0, 2, 0.01, ain('top_p'), 2),
            await row('Reputation Penalty', 0, 2, 0.01, ain('rep_pen'), 2),
            await row('Reputation Penalty Range', 0, 2048, 1, ain('rep_pen_range'), 2),
            await row('Reputation Penalty Slope', 0, 10, 0.1, ain('rep_pen_slope'), 2),
            await row('Top K', 1, 500, 1, ain('top_k'), 2),
            await row('Top A', 0, 1, 0.01, ain('top_a'), 2),
            await row('Typical P', 0, 1, 0.01, ain('typical_p'), 2),
        )
    }

    // 원본 617-627행
    if ((db.reverseProxyOobaMode && db.aiModel === 'reverse_proxy') || db.aiModel === 'ooba') {
        push(await OobaSettings({ instructionMode: db.aiModel === 'ooba', chatFormatSettings: env.unmoved.chatFormatSettings }, ctx))
    }
    if (db.aiModel.startsWith('openrouter')) {
        push(await OpenrouterSettings({ chatFormatSettings: env.unmoved.chatFormatSettings }, ctx))
    }
    push(await SeparateParametersSection({ allSeparateParameters: env.unmoved.allSeparateParameters }, ctx))
    return html`${parts}`
}

// 표 한 줄 묶음(원본 631-667, 684-718행)이 쓰는 더하기·지우기 단추
const plusButton = (name: string) => html`<button class="${ADD_BUTTON}"${act({ name })}>${icon('PlusIcon')}</button>`
const trashButton = (name: string, index: number) => html`<button class="${ITEM_BUTTON}"${act({ name, args: { index } })}>${icon('TrashIcon')}</button>`

// 기타 칸(원본 629-834행)
async function othersSection(env: Env): Promise<Html> {
    const { ctx, db, submenu } = env
    const language = ctx.language
    const open = (instance: string) => accordionLocalState(ctx.local, instanceKey(instance)).open.get()
    // 칸 하나. 원본처럼 열렸을 때만 안쪽을 만든다.
    const accordion = async (instance: string, name: string, build: () => Promise<Html>, extra: { help?: Parameters<typeof Accordion>[0]['help'] } = {}): Promise<Html> =>
        Accordion({ name, styled: true, instance, ...extra, children: open(instance) ? await build() : EMPTY }, ctx)
    const parts: Html[] = []

    // 원본 630-681행
    parts.push(await accordion('BotSettings/bias', 'Bias ', async () => {
        const rows = await Promise.all(db.bias.map(async (_bias, i) => html`<tr${item(i)}><td class="font-medium truncate">${await TextInput({ value: db.bias[i][0], bind: field(['bias', i, 0]), size: 'lg', fullwidth: true }, ctx)}</td><td class="font-medium truncate">${await NumberInput({ value: db.bias[i][1], bind: field(['bias', i, 1]), max: 100, min: -101, size: 'lg', fullwidth: true }, ctx)}</td><td>${trashButton(BOT_SETTINGS_ACTION.removeBias, i)}</td></tr>`))
        return html`<table class="contain w-full max-w-full tabler"><tbody><tr><th class="font-medium">Bias</th><th class="font-medium">${language.value}</th><th>${plusButton(BOT_SETTINGS_ACTION.addBias)}</th></tr>${
            when(db.bias.length === 0, () => html`<tr><td colspan="3" class="text-textcolor2">${language.noBias}</td></tr>`)
        }${rows}</tbody></table><div class="text-textcolor2 mt-2 flex items-center gap-2"><button class="font-medium cursor-pointer hover:text-textcolor gap-2"${act({ name: BOT_SETTINGS_ACTION.downloadBias })}>${icon('DownloadIcon')}</button><button class="font-medium cursor-pointer hover:text-textcolor"${act({ name: BOT_SETTINGS_ACTION.uploadBias })}>${icon('HardDriveUploadIcon')}</button></div>`
    }, { help: 'bias' }))

    // 원본 683-719행
    parts.push(await accordion('BotSettings/additionalParams', `${language.additionalParams} `, async () => {
        const rows = await Promise.all(db.additionalParams.map(async (_param, i) => html`<tr${item(i)}><td class="font-medium truncate">${await TextInput({ value: db.additionalParams[i][0], bind: field(['additionalParams', i, 0]), size: 'lg', fullwidth: true }, ctx)}</td><td class="font-medium truncate">${await TextInput({ value: db.additionalParams[i][1], bind: field(['additionalParams', i, 1]), size: 'lg', fullwidth: true }, ctx)}</td><td>${trashButton(BOT_SETTINGS_ACTION.removeAdditionalParam, i)}</td></tr>`))
        return html`<table class="contain w-full max-w-full tabler"><tbody><tr><th class="font-medium">${language.key}</th><th class="font-medium">${language.value}</th><th>${plusButton(BOT_SETTINGS_ACTION.addAdditionalParam)}</th></tr>${
            when(db.additionalParams.length === 0, () => html`<tr class="text-textcolor2"><td colspan="3">${language.noData}</td></tr>`)
        }${rows}</tbody></table>`
    }, { help: 'additionalParams' }))

    // 원본 722-732행
    parts.push(await accordion('BotSettings/promptTemplate', language.promptTemplate, async () => {
        if (db.promptTemplate) {
            return submenu !== -1 ? (env.unmoved.promptSettings ?? unmovedDefaults.promptTemplateSettings)(ctx) : EMPTY
        }
        return CheckInput({ check: false, name: language.usePromptTemplate, onChange: { name: BOT_SETTINGS_ACTION.enablePromptTemplate } }, ctx)
    }))

    // 원본 734-778행
    parts.push(await accordion('BotSettings/customFlags', language.customFlags, async () => {
        const enable = await CheckInput({ check: db.enableCustomFlags, bind: field(['enableCustomFlags']), name: language.enableCustomFlags }, ctx)
        const buttons = db.enableCustomFlags
            ? await Promise.all(CUSTOM_FLAG_BUTTONS.map((f) => Button({
                className: 'mt-2',
                onclick: { name: BOT_SETTINGS_ACTION.toggleCustomFlag, args: { flag: f.flag } },
                styled: db.customFlags.includes(f.flag as never) ? 'primary' : 'outlined',
                children: html`${f.name}`,
            }, ctx)))
            : []
        return html`${enable}${buttons}`
    }))

    // 원본 780-782행
    parts.push(await accordion('BotSettings/moduleIntergration', language.moduleIntergration, () => TextAreaInput({
        fullwidth: true, height: '32', autocomplete: 'off', value: db.moduleIntergration, bind: field(['moduleIntergration']), instance: 'moduleIntergration',
    }, ctx), { help: 'moduleIntergration' }))

    // 원본 784-793행
    parts.push(await accordion('BotSettings/tools', language.tools, () => CheckInput({
        name: language.search, check: db.modelTools.includes('search'), onChange: { name: BOT_SETTINGS_ACTION.toggleSearchTool },
    }, ctx)))

    // 원본 795-797행
    parts.push(await accordion('BotSettings/regexScript', language.regexScript, () => (env.unmoved.regexList ?? unmovedDefaults.regexList)(ctx)))

    // 원본 799-830행
    parts.push(await accordion('BotSettings/icon', language.icon, async () => {
        const preset = db.botPresets[db.botPresetsId]
        const preview = preset?.image
            ? html`<img src="${preset.image}" alt="icon" class="w-6 h-6 rounded-md" decoding="async"><span class="text-textcolor2">${preset.name}</span>`
            : html`<span class="text-textcolor2">${language.noImages}</span>`
        return html`<div class="p-2 rounded-md border border-darkborderc flex flex-col items-center gap-2"><span>${language.preview}</span><div class="flex items-center justify-center gap-2">${preview}</div></div><button class="mt-2 text-textcolor2 hover:text-textcolor focus-within:text-textcolor"${act({ name: BOT_SETTINGS_ACTION.uploadIcon })}>${icon('UploadIcon')}</button>`
    }))

    // 원본 831-833행
    if (submenu !== -1) {
        parts.push(await Button({ onclick: { name: BOT_SETTINGS_ACTION.openPresetList }, className: 'mt-4', children: html`${language.presets}` }, ctx))
    }
    return html`${parts}`
}

// 프롬프트 칸(원본 836-855행)
async function promptSection(env: Env): Promise<Html> {
    const { ctx, db, submenu } = env
    const language = ctx.language
    if (db.promptTemplate) {
        return submenu === 2 ? (env.unmoved.promptSettings ?? unmovedDefaults.promptSettings)(ctx) : EMPTY
    }
    const help = (key: Parameters<typeof Help>[0]['key']) => Help({ key }, ctx)
    // 토큰 수: 원본 loadTokenize 는 불리지 않아 언제나 0 이다.
    const tokens = 0
    const area = (key: 'mainPrompt' | 'jailbreak' | 'globalNote', title: string, helpKey: Parameters<typeof Help>[0]['key']) => async () => html`${label('text-textcolor', html`${title} ${await help(helpKey)}`)}${await TextAreaInput({
        fullwidth: true, autocomplete: 'off', height: '32', value: db[key], bind: field([key]), instance: key,
    }, ctx)}<span class="text-textcolor2 mb-6 text-sm mt-2">${tokens} ${language.tokens}</span>`
    return html`${await area('mainPrompt', language.mainPrompt, 'mainprompt')()}${await area('jailbreak', language.jailbreakPrompt, 'jailbreak')()}${await area('globalNote', language.globalNote, 'globalNote')()}${label('text-textcolor mb-2 mt-4', html`${language.formatingOrder} ${await help('formatOrder')}`)}${await (env.unmoved.dropList ?? unmovedDefaults.dropList)(ctx)}<div class="flex items-center mt-4">${await CheckInput({ check: db.promptPreprocess, bind: field(['promptPreprocess']), name: language.promptPreprocess }, ctx)}</div>`
}

