// 원본: reference/src/lib/Setting/Pages/Advanced/CustomModelsSettings.svelte (전체)
//
// 사용자 지정 모델 목록. 동작과 지역 상태(openedModels)는 src/app/actions/Setting/Pages/Advanced/CustomModelsSettingsActions.ts 에 있다.
// - props: noAccordion. 주면 접이식 칸 없이 본문만 그린다.
// - 단추마다 모델의 번호(index)와 id 를 동작 인자로 싣는다(어긋난 단추를 서버가 가린다).
// - 위·아래·지우기 단추의 e.stopPropagation()은 동작 표시의 stop 이다(바깥 머리 단추의 펼침 동작이 함께 일어나지 않게 한다).
// - 원본은 머리 <button> 안에 Button(<button>)을 넣는다. HTML 파서가 허용하지 않는 중첩이므로 머리 단추는 nested('button')으로 내고,
//   브라우저 JS 가 진짜 button 으로 바꾼다(UI/Accordion.ts 와 같은 규약).
import {
    CUSTOM_MODEL_FLAG_BUTTONS, CUSTOM_MODEL_FORMAT_OPTIONS, CUSTOM_MODEL_TOKENIZER_OPTIONS, CUSTOM_MODELS_SETTINGS, CUSTOM_MODELS_SETTINGS_ACTION as A, customModelsLocalState,
} from '../../../../app/actions/Setting/Pages/Advanced/CustomModelsSettingsActions'
import type { CustomModelTextField } from '../../../../app/actions/Setting/Pages/Advanced/CustomModelsSettingsActions'
import type { Database } from '../../../../domain/database'
import { act, classAttr, dep, EMPTY, html, icon, regionId } from '../../../core'
import type { ActRef, Component, Html, ViewContext } from '../../../core'
import { nested } from '../../../core/clientElements'
import { Accordion } from '../../../UI/Accordion'
import { Button } from '../../../UI/GUI/Button'
import { OptionInput } from '../../../UI/GUI/OptionInput'
import { SelectInput } from '../../../UI/GUI/SelectInput'
import { TextAreaInput } from '../../../UI/GUI/TextAreaInput'
import { TextInput } from '../../../UI/GUI/TextInput'

export interface CustomModelsSettingsProps {
    noAccordion?: boolean
}

type CustomModel = Database['customModels'][number]

// 원본 CustomModelsSettings.svelte:129-134 의 placeholder(둘째 줄부터 앞의 네 칸은 원본 글 그대로이다)
const PARAMS_PLACEHOLDER = `temperature=0.7
    max_tokens=2000
    reasoning_effort="high"
    header::anthropic-dangerous-direct-browser-access=true
    stop=json::["</s>", "\\n\\n"]
    frequency_penalty={{none}}`

// 원본 CustomModelsSettings.svelte:13-24 (snippet CustomFlagButton)
async function flagButton(model: CustomModel, index: number, name: string, flag: number, c: ViewContext): Promise<Html> {
    return Button({
        className: 'mt-2',
        onclick: { name: A.toggleFlag, args: { index, id: model.id, flag } },
        styled: (model.flags as number[]).includes(flag) ? 'primary' : 'outlined',
        children: html`${name}`,
    }, c)
}

async function modelBody(model: CustomModel, index: number, c: ViewContext): Promise<Html> {
    const language = c.language
    const ref = (name: string, extra: Record<string, string> = {}): ActRef => ({ name, args: { index, id: model.id, ...extra } })
    const text = (field: CustomModelTextField): ActRef => ref(A.setText, { field })
    const nameInput = await TextInput({ size: 'sm', value: model.name, bind: text('name') }, c)
    const internalIdInput = await TextInput({ size: 'sm', value: model.internalId, bind: text('internalId') }, c)
    const urlInput = await TextInput({ size: 'sm', value: model.url, bind: text('url') }, c)
    const tokenizerOptions = await Promise.all(CUSTOM_MODEL_TOKENIZER_OPTIONS.map(([value, label]) =>
        OptionInput({ value: String(value), bound: model.tokenizer.toString() === String(value), children: html`${label}` }, c)))
    const tokenizerSelect = await SelectInput({ size: 'sm', value: model.tokenizer.toString(), onchange: ref(A.setTokenizer), children: html`${tokenizerOptions}` }, c)
    const formatOptions = await Promise.all(CUSTOM_MODEL_FORMAT_OPTIONS.map(([value, label]) =>
        OptionInput({ value: String(value), bound: model.format.toString() === String(value), children: html`${label}` }, c)))
    const formatSelect = await SelectInput({ size: 'sm', value: model.format.toString(), onchange: ref(A.setFormat), children: html`${formatOptions}` }, c)
    const keyInput = await TextInput({ size: 'sm', value: model.key, bind: text('key') }, c)
    const params = await TextAreaInput({ value: model.params, bind: text('params'), placeholder: PARAMS_PLACEHOLDER, instance: `customModelParams:${model.id}` }, c)
    const flags = await Promise.all(CUSTOM_MODEL_FLAG_BUTTONS.map(([name, flag]) => flagButton(model, index, name, flag, c)))
    const flagsAccordion = await Accordion({ styled: true, name: language.flags, instance: `customModelFlags:${model.id}`, children: html`${flags}` }, c)
    return html`<div class="flex flex-col border border-selected p-2 rounded-b-md overflow-x-auto"><span class="text-textcolor mt-4">${language.name}</span>${nameInput}<span class="text-textcolor mt-4">${language.proxyRequestModel}</span>${internalIdInput}<span class="text-textcolor mt-4">URL</span>${urlInput}<span class="text-textcolor mt-4">${language.tokenizer}</span>${tokenizerSelect}<span class="text-textcolor">${language.format}</span>${formatSelect}<span class="text-textcolor">${language.proxyAPIKey}</span>${keyInput}<span class="text-textcolor">${language.additionalParams}</span>${params}${flagsAccordion}</div>`
}

export const CustomModelsSettings: Component<CustomModelsSettingsProps> = async (props, ctx) => {
    const { noAccordion = false } = props
    return ctx.region(regionId(CUSTOM_MODELS_SETTINGS), [dep.db, dep.local(CUSTOM_MODELS_SETTINGS)], async (c) => {
        const db = c.getDatabase()!
        const opened = customModelsLocalState(c.local).openedModels.get()
        const rows = await Promise.all(db.customModels.map(async (model, index) => {
            const isOpen = opened.has(model.id)
            const ref = (name: string): ActRef => ({ name, args: { index, id: model.id }, stop: true })
            const up = await Button({ size: 'sm', styled: 'outlined', onclick: ref(A.moveUp), children: icon('ArrowUp') }, c)
            const down = await Button({ size: 'sm', styled: 'outlined', onclick: ref(A.moveDown), children: icon('ArrowDown') }, c)
            const remove = await Button({ size: 'sm', styled: 'outlined', onclick: ref(A.remove), children: icon('TrashIcon') }, c)
            const body = isOpen ? await modelBody(model, index, c) : EMPTY
            const head = nested('button', html`${classAttr('hover:bg-selected px-6 py-2 text-lg rounded-t-md border-selected border flex justify-between items-center', { 'bg-selected': isOpen, 'rounded-b-md': !isOpen })}${act({ name: A.toggleOpen, args: { id: model.id } })}`, html`<span class="text-left">${model.name ?? 'Unnamed'}</span> <div class="flex items-center gap-1">${up} ${down} ${remove}</div>`)
            return html`<div class="flex flex-col mt-2">${head}${body}</div>`
        }))
        const add = html`<div class="flex flex-col mt-2"><button class="hover:bg-selected px-6 py-2 text-lg rounded-md border-selected border flex justify-center items-center cursor-pointer"${act({ name: A.add })}>${icon('PlusIcon')}</button></div>`
        const main = html`${rows}${add}`
        if (noAccordion) {
            return main
        }
        return Accordion({ styled: true, name: c.language.customModels, className: 'overflow-x-auto', children: main }, c)
    })
}
