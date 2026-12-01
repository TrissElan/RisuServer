// 원본: reference/src/lib/Setting/Pages/PromptSettings.svelte (전체)
//
// 설정의 프롬프트 쪽(템플릿 목록과 설정 칸). 동작은 src/app/actions/Setting/Pages/Prompt/PromptSettingsActions.ts 에 있다(핸들러와 동작의 대응표가 그 파일 머리에 있다).
// 항목 하나(PromptDataItem)의 값 고치기는 src/app/actions/UI/PromptDataItemActions.ts 의 동작이다. 이 쪽은 항목 더하기·지우기·순서 바꾸기를 동작 참조로 넘긴다.
//
// 옮긴 방식
// - props: onGoBack(동작 참조), mode, subMenu, 그리고 서버만 쓰는 instance. 같은 쪽에 이 화면이 여럿일 수 있어(원본 BotSettings 가 둘 넣는다) 지역 상태와 영역과 입력 칸 식별자를 instance 로 가른다. 주지 않으면 'default'.
// - subMenu 는 $bindable 이지만 부모가 묶지 않으므로 이 화면의 지역 상태이다(처음 값은 prop). 독립 모드의 두 단추가 바꾼다. 안쪽(inline) 모드는 단추가 없어 prop 그대로이다.
// - draggedIndex, dragOverIndex, openedItemIndices 도 지역 상태이다. PromptDataItem 에는 값과 '바뀌면 부를 동작'(bind*)을 준다.
// - warns($effect.pre → templateCheck)와 tokens, extokens($effect.pre → executeTokenize)는 그리는 때 계산한다(DB 가 바뀌면 영역이 다시 그려진다).
// - {#key sorted} 의 sorted 는 원본에서 바뀌지 않는 값이라 옮기지 않았다.
// - onMount, onDestroy 의 document keydown(Ctrl+Alt+O 로 모든 항목 열기·닫기. 원본 111-126행)은 이 화면의 첫 요소에 단 dockeydown 이벤트(조건 ctrl+alt+o, 필드 key)가 대신한다.
//   요소가 화면에 있는 동안 문서 어디서든 그 키가 오면 동작 toggleAllOpened 가 불린다(서버가 key 가 'o' 인지 한 번 더 가린다). 화면에 새 요소를 더하지 않으려고 맨 앞 요소의 여는 태그에 단다.
// - 토큰 수: 원본 tokenizeAccurate 와 같다. ViewServices.tokenizeAccurate 가 {{slot}} 을 지우고 CBS 를 푼 뒤 센다('고정 토큰'은 consistantChar 를 켠다).
// - AuxModelSelectors(src/view/Setting/Pages/Model)는 auxModelUnderModelSettings 가 꺼져 있을 때만 그린다.
import { BOTPRESET_ACTION } from '../../../app/actions/Setting/preset/BotpresetActions'
import { CHAT_BINDING_ACTION } from '../../../app/actions/SideBars/ChatBindingActions'
import { PROMPT_SETTINGS, PROMPT_SETTINGS_ACTION as A, promptSettingsLocalState } from '../../../app/actions/Setting/Pages/Prompt/PromptSettingsActions'
import { FALLBACK_KINDS, fallbackModelsOf, getReorderedTemplate, promptFieldAction, promptTemplateOf } from '../../../app/actions/Setting/Pages/Prompt/promptSettingsModel'
import type { FallbackKind, PromptFieldKey } from '../../../app/actions/Setting/Pages/Prompt/promptSettingsModel'
import { instanceKey } from '../../../app/actions/UI/model/modelArgs'
import { defaultAutoSuggestPrompt } from '../../../domain/defaultPrompts'
import type { PromptItem } from '../../../domain/prompt'
import { templateCheck } from '../../../engine/prompt/templateCheck'
import { tokenizePreset } from '../../../engine/prompt/presetTokens'
import type { LanguageTable } from '../../../shared/lang'
import { act, classAttr, dep, each, EMPTY, Html, html, icon, regionId, when } from '../../core'
import type { ActRef, Component, ViewContext } from '../../core'
import { Help } from '../../Others/Help'
import { AuxModelSelectors } from './Model/AuxModelSelectors'
import { Accordion } from '../../UI/Accordion'
import { CheckInput } from '../../UI/GUI/CheckInput'
import { NumberInput } from '../../UI/GUI/NumberInput'
import { OptionInput } from '../../UI/GUI/OptionInput'
import { SelectInput } from '../../UI/GUI/SelectInput'
import { TextAreaInput } from '../../UI/GUI/TextAreaInput'
import { TextInput } from '../../UI/GUI/TextInput'
import { ModelList } from '../../UI/ModelList'
import { PromptDataItem } from '../../UI/PromptDataItem'

export interface PromptSettingsProps {
    // 원본의 onGoBack 콜백. 동작 참조로 받는다.
    onGoBack?: ActRef
    mode?: 'independent' | 'inline'
    subMenu?: number
    // 서버만 쓰는 prop. 같은 쪽에 이 화면이 여럿일 때 서로 가르는 이름
    instance?: string
}

type HelpKey = keyof LanguageTable['help']

async function check(ctx: ViewContext, key: PromptFieldKey, value: unknown, name: string, children?: Html): Promise<Html> {
    return CheckInput({ check: value as boolean, bind: { name: promptFieldAction(key) }, name, className: 'mt-4', children }, ctx)
}

async function label(ctx: ViewContext, text: string, help?: HelpKey): Promise<Html> {
    return help
        ? html`<span class="text-textcolor mt-4">${text} ${await Help({ key: help }, ctx)}</span>`
        : html`<span class="text-textcolor mt-4">${text}</span>`
}

export const PromptSettings: Component<PromptSettingsProps> = async (props, ctx) => {
    const { onGoBack, mode = 'independent' } = props
    const instance = props.instance ?? 'default'
    const key = instanceKey(instance)
    return ctx.region(regionId(PROMPT_SETTINGS, key), [dep.db, dep.local(PROMPT_SETTINGS)], async (c) => {
        const language = c.language
        const db = c.getDatabase()!
        const s = promptSettingsLocalState(c.local, instance, props.subMenu ?? 0)
        const subMenuLocal = s.subMenu.get()
        const subMenu = mode === 'independent' ? subMenuLocal : (props.subMenu ?? 0)
        const draggedIndex = s.draggedIndex.get()
        const dragOverIndex = s.dragOverIndex.get()
        const opened = s.openedItemIndices.get()

        const presets = db.botPresets ?? []
        const presetId = db.botPresetsId ?? 0
        const presetBar = mode === 'independent'
            ? html`<div class="mb-3 rounded-md border border-darkborderc p-3 flex flex-wrap items-center justify-between gap-2"><div class="flex items-center gap-2 flex-1 min-w-0"><span class="text-xs font-medium text-textcolor2 shrink-0">현재 프리셋</span><select class="risu-select flex-1 min-w-0 rounded-md border border-darkborderc bg-transparent px-3 py-1.5 text-sm text-textcolor focus:border-borderc focus:ring-2 focus:ring-borderc focus:outline-hidden transition-colors duration-200"${act({ name: CHAT_BINDING_ACTION.selectPreset, event: 'change', value: 'self' })}>${each(presets, (p, i) => html`<option class="bg-darkbg appearance-none" value="${i}"${i === presetId ? html` selected` : EMPTY}>${p.name || `Preset ${i + 1}`}</option>`)}</select></div><div class="flex items-center gap-1.5 shrink-0"><button type="button" class="inline-flex items-center gap-1 rounded-md border border-darkborderc bg-darkbutton px-3 py-1.5 text-sm text-textcolor hover:bg-selected focus:outline-hidden focus:ring-2 focus:ring-selected transition-colors duration-200"${act({ name: BOTPRESET_ACTION.importPreset })}>${icon('HardDriveUploadIcon', { size: 14 })}<span>프리셋 파일 가져오기</span></button><button type="button" class="inline-flex items-center gap-1 rounded-md border border-darkborderc bg-transparent px-3 py-1.5 text-sm text-textcolor2 hover:bg-darkbg hover:text-textcolor focus:outline-hidden focus:ring-2 focus:ring-selected transition-colors duration-200"${act({ name: CHAT_BINDING_ACTION.openPresetList })}>${icon('FolderOpenIcon', { size: 14 })}<span>프리셋 관리</span></button></div></div>`
            : EMPTY

        const header = mode === 'independent'
            ? html`<h2 class="mb-2 text-2xl font-bold mt-2 items-center flex"><button class="mr-2 text-textcolor2 hover:text-textcolor"${onGoBack ? act({ ...onGoBack, event: 'click' }) : ''}>${icon('ArrowLeft')}</button> ${language.promptTemplate}</h2> ${presetBar} <div class="flex w-full rounded-md border border-selected"><button${act({ name: A.setSubMenu, args: { instance, value: 0 } })}${classAttr('p-2 flex-1', { 'bg-selected': subMenu === 0 })}><span>${language.template}</span></button> <button${act({ name: A.setSubMenu, args: { instance, value: 1 } })}${classAttr('p-2 flex-1', { 'bg-selected': subMenu === 1 })}><span>${language.settings}</span></button></div>`
            : EMPTY

        const warns = templateCheck(db)
        const warnBox = warns.length > 0 && subMenu === 0
            ? html`<div class="text-red-500 flex flex-col items-start p-2 rounded-md border-red-500 border mt-4"><h2 class="text-xl font-bold">Warning</h2><div class="border-b border-b-red-500 mt-1 mb-2 w-full"></div>${each(warns, (warn) => html`<span class="ml-4">${warn}</span>`)}</div>`
            : EMPTY

        const body = subMenu === 0 ? await templateBody(c, promptTemplateOf(db) ?? [], instance, draggedIndex, dragOverIndex, opened) : await settingsBody(c, instance, key)
        // 원본 svelte 는 마크업 줄바꿈을 한 칸 공백으로 남긴다(블록 사이도 같다). 쪽의 맨 바깥 조각 사이에 한 칸씩 둔다.
        // 원본 122행의 document.addEventListener('keydown', handleKeyDown) 자리. 맨 앞 요소(독립 모드는 머리 제목, 안쪽 모드는 경고 상자나 본문의 첫 요소)에 단다.
        const keyAct = act({ name: A.toggleAllOpened, event: 'dockeydown', args: { instance }, keys: ['ctrl+alt+o'], fields: ['key'] })
        return new Html(html`${header} ${warnBox} ${body}`.html.replace(/<[a-zA-Z][^\s>/]*/, (tag) => tag + keyAct.html))
    })
}

// 원본 {#if subMenu === 0} 안(155-258행)
async function templateBody(c: ViewContext, template: PromptItem[], instance: string, draggedIndex: number, dragOverIndex: number, opened: number[]): Promise<Html> {
    const language = c.language
    const items = await Promise.all(getReorderedTemplate(template, draggedIndex, dragOverIndex).map(({ originalIndex, displayIndex }) => {
        const itemRef = (name: string): ActRef => ({ name, args: { instance, index: originalIndex } })
        return PromptDataItem({
            promptItem: template[originalIndex],
            isDragging: draggedIndex === originalIndex,
            isOpened: opened.includes(originalIndex),
            draggedIndex,
            dragOverIndex,
            openedItemIndices: opened,
            bindDraggedIndex: { name: A.bindDraggedIndex, args: { instance } },
            bindDragOverIndex: { name: A.bindDragOverIndex, args: { instance } },
            bindOpenedItemIndices: { name: A.bindOpenedItemIndices, args: { instance } },
            currentIndex: originalIndex,
            displayIndex,
            onDrop: { name: A.drop, args: { instance } },
            onRemove: itemRef(A.removeItem),
            moveDown: itemRef(A.moveDown),
            moveUp: itemRef(A.moveUp),
        }, c)
    }))
    // 원본의 tokenizeAccurate(reference/src/ts/tokenizer.ts:399-406): {{slot}} 을 지우고 CBS 를 푼 뒤 센다. consti 는 CBS 에 consistantChar 로 간다.
    const count = (text: string, consti?: boolean) => c.services.tokenizeAccurate(text, consti)
    const tokens = await tokenizePreset(count, template, true)
    const extokens = await tokenizePreset(count, template, false)
    return html`<div class="contain w-full max-w-full mt-4 flex flex-col p-3 rounded-md">${when(template.length === 0, () => html`<div class="text-textcolor2">No Format</div>`)}${items}</div> <button class="font-medium cursor-pointer hover:text-green-500"${act({ name: A.addItem })}>${icon('PlusIcon')}</button> <span class="text-textcolor2 text-sm mt-2">${tokens} ${language.fixedTokens}</span> <span class="text-textcolor2 mb-6 text-sm mt-2">${extokens} ${language.exactTokens}</span>`
}

// 원본 {:else} 안(258-352행)
async function settingsBody(c: ViewContext, instance: string, key: string): Promise<Html> {
    const language = c.language
    const db = c.getDatabase()!
    const ps = db.promptSettings
    const ref = (k: PromptFieldKey): ActRef => ({ name: promptFieldAction(k) })
    const area = (k: PromptFieldKey, value: string | undefined, id: string, placeholder?: string) =>
        TextAreaInput({ value, bind: ref(k), instance: `${key}/${id}`, placeholder }, c)
    const select = async (k: PromptFieldKey, value: string | undefined, entries: [string, string][]) => {
        const options = await Promise.all(entries.map(([v, text]) => OptionInput({ value: v, bound: v === value, children: html`${text}` }, c)))
        return SelectInput({ value: value as string, bind: ref(k), children: html`${options}` }, c)
    }

    const parts: Html[] = []
    parts.push(html`<span class="text-textcolor mt-4">${language.postEndInnerFormat}</span>`)
    parts.push(await TextInput({ value: ps.postEndInnerFormat, bind: ref('postEndInnerFormat') }, c))
    parts.push(await check(c, 'sendChatAsSystem', ps.sendChatAsSystem, language.sendChatAsSystem))
    parts.push(await check(c, 'sendName', ps.sendName, language.formatGroupInSingle))
    parts.push(await check(c, 'trimStartNewChat', ps.trimStartNewChat, language.trimStartNewChat))
    parts.push(await check(c, 'utilOverride', ps.utilOverride, language.utilOverride))
    parts.push(await check(c, 'jsonSchemaEnabled', db.jsonSchemaEnabled, language.enableJsonSchema))
    parts.push(await check(c, 'outputImageModal', db.outputImageModal, language.outputImageModal))
    parts.push(await check(c, 'strictJsonSchema', db.strictJsonSchema, language.strictJsonSchema))
    if (db.showUnrecommended) {
        parts.push(await check(c, 'customChainOfThought', ps.customChainOfThought, language.customChainOfThought, await Help({ unrecommended: true, key: 'customChainOfThought' }, c)))
    }
    parts.push(html`<span class="text-textcolor mt-4">${language.maxThoughtTagDepth}</span>`)
    parts.push(await NumberInput({ value: ps.maxThoughtTagDepth, bind: ref('maxThoughtTagDepth') }, c))
    parts.push(await label(c, language.groupOtherBotRole, 'groupOtherBotRole'))
    parts.push(await select('groupOtherBotRole', db.groupOtherBotRole, [['user', 'User'], ['system', 'System'], ['assistant', 'assistant']]))
    parts.push(await label(c, language.customPromptTemplateToggle, 'customPromptTemplateToggle'))
    parts.push(await area('customPromptTemplateToggle', db.customPromptTemplateToggle, 'customPromptTemplateToggle'))
    parts.push(await label(c, language.defaultVariables, 'defaultVariables'))
    parts.push(await area('templateDefaultVariables', db.templateDefaultVariables, 'templateDefaultVariables'))
    parts.push(html`<span class="text-textcolor mt-4">${language.predictedOutput}</span>`)
    parts.push(await area('OAIPrediction', db.OAIPrediction, 'OAIPrediction'))
    parts.push(await label(c, language.autoSuggest, 'autoSuggest'))
    parts.push(await area('autoSuggestPrompt', db.autoSuggestPrompt, 'autoSuggestPrompt', defaultAutoSuggestPrompt))
    parts.push(await label(c, language.groupInnerFormat, 'groupInnerFormat'))
    parts.push(await area('groupTemplate', db.groupTemplate, 'groupTemplate', `<{{char}}'s Message>\n{{slot}}\n</{{char}}'s Message>`))
    parts.push(await label(c, language.systemContentReplacement, 'systemContentReplacement'))
    parts.push(await area('systemContentReplacement', db.systemContentReplacement, 'systemContentReplacement'))
    parts.push(await label(c, language.systemRoleReplacement, 'systemRoleReplacement'))
    parts.push(await select('systemRoleReplacement', db.systemRoleReplacement, [['user', 'User'], ['assistant', 'assistant']]))
    if (db.jsonSchemaEnabled) {
        parts.push(await label(c, language.jsonSchema, 'jsonSchema'))
        parts.push(await area('jsonSchema', db.jsonSchema, 'jsonSchema'))
        parts.push(await label(c, language.extractJson, 'extractJson'))
        parts.push(await TextInput({ value: db.extractJson, bind: ref('extractJson') }, c))
    }
    if (!db.auxModelUnderModelSettings) {
        parts.push(await AuxModelSelectors({}, c))
    }

    // 원본 snippet fallbackModelList(310-332행)
    const fallbackModelList = async (arg: FallbackKind): Promise<Html> => {
        const list = fallbackModelsOf(db)[arg]
        const rows = await Promise.all((list ?? []).map(async (model, i) => html`<span class="text-textcolor mt-4">${language.model} ${i + 1}</span>${await ModelList({
            value: model, bind: { name: A.setFallbackModel, args: { kind: arg, index: i } }, blankable: true, instance: `${key}/fallback/${arg}/${i}`,
        }, c)}`))
        return html`${rows}<div class="flex gap-2"><button class="bg-selected text-textcolor p-2 rounded-md"${act({ name: A.addFallbackModel, args: { kind: arg } })}>${icon('PlusIcon')}</button><button class="bg-red-500 text-white p-2 rounded-md"${act({ name: A.removeFallbackModel, args: { kind: arg } })}>${icon('TrashIcon')}</button></div>`
    }
    const names: Record<FallbackKind, string> = { model: language.model, memory: 'Memory', translate: 'Translations', emotion: 'Emotion', otherAx: 'OtherAx' }
    const accordions = await Promise.all(FALLBACK_KINDS.map(async (arg) =>
        Accordion({ name: names[arg], styled: true, children: await fallbackModelList(arg), instance: `${key}/fallback/${arg}` }, c)))
    parts.push(await Accordion({
        name: language.fallbackModel,
        styled: true,
        instance: `${key}/fallback`,
        children: html`${await check(c, 'fallbackWhenBlankResponse', db.fallbackWhenBlankResponse, language.fallbackWhenBlankResponse)}${await check(c, 'doNotChangeFallbackModels', db.doNotChangeFallbackModels, language.doNotChangeFallbackModels)}${accordions}`,
    }, c))
    return html`${parts.flatMap((part, i) => (i === 0 ? [part] : [' ', part]))}`
}
