// 원본: reference/src/lib/SideBars/Scripts/TriggerV1Data.svelte
//
// 트리거 V1 편집 줄 하나(조건·효과 양식). 동작은 src/app/actions/SideBars/Scripts/TriggerV1DataActions.ts 에 있다(핸들러와 동작의 대응표가 그 파일 머리에 있다).
//
// 옮긴 방식
// - props: value(그릴 트리거), lowLevelAble, onRemove·onClose·onOpen(부모의 동작 참조), idx(배열 안의 순번).
//   서버만 쓰는 prop locator 는 이 트리거가 DB 어디에 있는지(동작이 DB 를 고칠 때 찾는다)이다.
// - 원본의 value 는 부모가 bind:value={value[i]} 로 묶은 DB 의 트리거다. 서버판은 영역을 그릴 때 locator+idx 로 DB 에서 다시 읽는다
//   (영역이 다시 그려질 때 처음 받은 낡은 prop 을 쓰지 않는다). DB 에 그 자리가 없으면 받은 value 로 그린다.
// - 원본의 $state open 은 항목마다 따로이므로 지역 상태의 항목 식별자를 locator+idx 로 준다.
// - <style> 의 범위 class(svelte-mkzv15)는 원본 svelte 가 단 요소(.seperator div, endflex valuer 단추, valuer 단추)에만 단다.
// - 조건·효과의 종류 칸은 원본이 bind:value 와 onchange 를 함께 쓴다(종류가 바뀌면 객체를 새로 만든다). 서버판은 onchange 하나로 그 둘을 한다.
import {
    TRIGGER_V1_DATA, TRIGGER_V1_DATA_ACTION, resolveTriggerV1Data, triggerV1DataItemKey, triggerV1DataLocalState,
} from '../../../app/actions/SideBars/Scripts/TriggerV1DataActions'
import type { TriggerV1DataLocator } from '../../../app/actions/SideBars/Scripts/TriggerV1DataActions'
import type { triggerscript, triggerEffect } from '../../../domain/script'
import { act, attr, classAttr, dep, EMPTY, html, icon, regionId, scopeClass } from '../../core'
import type { ActRef, Component, Html, ViewContext } from '../../core'
import { refArg } from '../../core/refArg'
import { Help } from '../../Others/Help'
import { NumberInput } from '../../UI/GUI/NumberInput'
import { OptionInput } from '../../UI/GUI/OptionInput'
import { SelectInput } from '../../UI/GUI/SelectInput'
import { TextAreaInput } from '../../UI/GUI/TextAreaInput'
import { TextInput } from '../../UI/GUI/TextInput'

const SCOPE = scopeClass('lib/SideBars/Scripts/TriggerV1Data.svelte')

export interface TriggerV1DataProps {
    value: triggerscript
    lowLevelAble?: boolean
    onRemove?: ActRef
    onClose?: ActRef
    onOpen?: ActRef
    idx: number
    // 서버만 쓰는 값: 이 트리거가 DB 어디에 있는지(동작이 DB 를 고칠 때 찾는다)
    locator: TriggerV1DataLocator
}

type Args = {
    locator: TriggerV1DataLocator
    idx: number
}

// 원본의 bind:value 한 칸. 경로는 트리거 안에서의 자리이다(예 ['comment'], ['conditions', 0, 'value']).
function fieldRef(args: Args, path: (string | number)[]): ActRef {
    return { name: TRIGGER_V1_DATA_ACTION.setField, args: { ...args, path } }
}

// select 안의 option 들. current 와 값이 같은 것이 골라진다.
async function options(entries: [string, string][], current: unknown, ctx: ViewContext): Promise<Html> {
    const parts: Html[] = []
    for (const [value, label] of entries) {
        parts.push(await OptionInput({ value, bound: value === current, children: html`${label}` }, ctx))
    }
    return html`${parts}`
}

export const TriggerV1Data: Component<TriggerV1DataProps> = async (props, ctx) => {
    const key = triggerV1DataItemKey(props.locator, props.idx)
    return ctx.region(regionId(TRIGGER_V1_DATA, key), [dep.local(TRIGGER_V1_DATA), dep.db], (c) => renderTriggerV1Data(props, c))
}

async function renderTriggerV1Data(props: TriggerV1DataProps, ctx: ViewContext): Promise<Html> {
    const language = ctx.language
    const args: Args = { locator: props.locator, idx: props.idx }
    const lowLevelAble = props.lowLevelAble ?? false
    const value = resolveTriggerV1Data(ctx.getDatabase(), props.locator, props.idx) ?? props.value
    const open = triggerV1DataLocalState(ctx.local, props.locator, props.idx).open.get()
    const areaInstance = (suffix: string) => `trigger-${triggerV1DataItemKey(props.locator, props.idx)}-${suffix}`

    // 머리 줄(원본 34-58행)
    const header = html`<div class="flex items-center transition-colors w-full "><button${classAttr('endflex valuer border-borderc ' + SCOPE)}${act({ name: TRIGGER_V1_DATA_ACTION.toggleOpen, args: { ...args, onOpen: refArg(props.onOpen), onClose: refArg(props.onClose) } })}><span>${value.comment.length === 0 ? 'Unnamed Trigger' : value.comment}</span></button><button${classAttr('valuer ' + SCOPE)}${act({ name: TRIGGER_V1_DATA_ACTION.remove, args: { ...args, onRemove: refArg(props.onRemove), onClose: refArg(props.onClose) } })}>${icon('XIcon')}</button></div>`

    let body: Html = EMPTY
    if (open) {
        const parts: Html[] = []
        // 이름(원본 61-62행)
        parts.push(html`<span class="text-textcolor mt-6">${language.name}</span>`)
        parts.push(await TextInput({ size: 'sm', value: value.comment, bind: fieldRef(args, ['comment']) }, ctx))
        // 종류(원본 63-69행)
        parts.push(html`<span class="text-textcolor mt-4">${language.type}</span>`)
        parts.push(await SelectInput({
            value: value.type,
            bind: fieldRef(args, ['type']),
            children: await options([
                ['start', language.triggerStart],
                ['output', language.triggerOutput],
                ['input', language.triggerInput],
                ['manual', language.triggerManual],
            ], value.type, ctx),
        }, ctx))
        // 조건(원본 71-167행)
        parts.push(html`<span class="text-textcolor mt-4">Conditions <button aria-labelledby="Add Conditions" class="float-right text-textcolor2 hover:text-green-500"${act({ name: TRIGGER_V1_DATA_ACTION.addCondition, args })}>${icon('PlusIcon', { size: 18 })}</button></span>`)
        parts.push(await conditionsBox(value, args, areaInstance, ctx))
        // 효과(원본 169-480행)
        parts.push(html`<span class="text-textcolor mt-4">Effects <button aria-labelledby="Add Effects" class="float-right text-textcolor2 hover:text-green-500"${act({ name: TRIGGER_V1_DATA_ACTION.addEffect, args })}>${icon('PlusIcon', { size: 18 })}</button></span>`)
        parts.push(await effectsBox(value, args, lowLevelAble, areaInstance, ctx))
        // 원본 svelte 는 마크업 줄바꿈을 한 칸 공백으로 남긴다(인라인 요소 사이). 이 칸은 flex 가 아니라 그 공백이 보인다.
        body = html`<div class="seperator p-2 ${SCOPE}">${parts.map((p) => html`${p} `)}</div>`
    }

    return html`<div class="w-full flex flex-col pt-2 mt-2 border-t border-t-selected first:pt-0 first:mt-0 first:border-0"${attr('data-risu-idx2', props.idx)}>${header}${body}</div>`
}

// 조건 칸(원본 83-167행)
async function conditionsBox(value: triggerscript, args: Args, areaInstance: (suffix: string) => string, ctx: ViewContext): Promise<Html> {
    const language = ctx.language
    const parts: Html[] = []
    if (value.conditions.length === 0) {
        parts.push(html`<span class="text-textcolor2 text-sm">${language.always}</span>`)
    }
    for (let i = 0; i < value.conditions.length; i++) {
        const cond = value.conditions[i]
        if (i > 0) {
            parts.push(html`<hr class="border-selected my-4">`)
        }
        parts.push(html`<span class="text-textcolor2 text-sm">${language.type} <button aria-labelledby="Add Conditions" class="float-right text-textcolor2 hover:text-green-500"${act({ name: TRIGGER_V1_DATA_ACTION.removeCondition, args: { ...args, conditionIndex: i } })}>${icon('XIcon', { size: 18 })}</button></span>`)
        parts.push(await SelectInput({
            value: cond.type,
            size: 'sm',
            onchange: { name: TRIGGER_V1_DATA_ACTION.setConditionType, args: { ...args, conditionIndex: i } },
            children: await options([
                ['value', language.ifValue],
                ['exists', language.triggerCondExists],
                ['var', language.triggerCondVar],
                ['chatindex', language.ifChatIndex],
            ], cond.type, ctx),
        }, ctx))
        if (cond.type === 'exists') {
            parts.push(await SelectInput({
                value: cond.type2,
                size: 'sm',
                bind: fieldRef(args, ['conditions', i, 'type2']),
                children: await options([
                    ['loose', language.triggerMatchLoose],
                    ['strict', language.triggerMatchStrict],
                    ['regex', language.triggerMatchRegex],
                ], cond.type2, ctx),
            }, ctx))
            parts.push(html`<span class="text-textcolor2 text-sm">${language.value}</span>`)
            parts.push(await TextAreaInput({ highlight: true, value: cond.value, bind: fieldRef(args, ['conditions', i, 'value']), instance: areaInstance(`cond-${i}-value`) }, ctx))
            parts.push(html`<span class="text-textcolor2 text-sm">${language.searchDepth}</span>`)
            parts.push(await NumberInput({ size: 'sm', value: cond.depth, bind: fieldRef(args, ['conditions', i, 'depth']) }, ctx))
        }
        if (cond.type === 'var' || cond.type === 'chatindex' || cond.type === 'value') {
            if (cond.type === 'var') {
                parts.push(html`<span class="text-textcolor2 text-sm">${language.varableName}</span>`)
                parts.push(await TextInput({ size: 'sm', value: cond.var, bind: fieldRef(args, ['conditions', i, 'var']) }, ctx))
            }
            if (cond.type === 'value') {
                parts.push(await TextAreaInput({ highlight: true, size: 'sm', value: cond.var, bind: fieldRef(args, ['conditions', i, 'var']), instance: areaInstance(`cond-${i}-var`) }, ctx))
            }
            parts.push(html`<span class="text-textcolor2 text-sm">${language.value}</span>`)
            parts.push(await SelectInput({
                value: cond.operator,
                size: 'sm',
                bind: fieldRef(args, ['conditions', i, 'operator']),
                children: await options([
                    ['true', language.truthy],
                    ['=', language.equal],
                    ['!=', language.notEqual],
                    ['>', language.greater],
                    ['<', language.less],
                    ['>=', language.greaterEqual],
                    ['<=', language.lessEqual],
                    ['null', language.isNull],
                ], cond.operator, ctx),
            }, ctx))
            if (cond.operator !== 'null' && cond.operator !== 'true') {
                parts.push(await TextAreaInput({ highlight: true, size: 'sm', value: cond.value, bind: fieldRef(args, ['conditions', i, 'value']), instance: areaInstance(`cond-${i}-value2`) }, ctx))
            }
        }
    }
    return html`<div class="flex flex-col px-2 py-4 border border-selected rounded-md">${parts}</div>`
}

// 효과 칸(원본 191-480행)
async function effectsBox(value: triggerscript, args: Args, lowLevelAble: boolean, areaInstance: (suffix: string) => string, ctx: ViewContext): Promise<Html> {
    const language = ctx.language
    const parts: Html[] = []
    if (value.effect.length === 0) {
        parts.push(html`<span class="text-textcolor2 text-sm">${language.noEffect}</span>`)
    }
    for (let i = 0; i < value.effect.length; i++) {
        const effect = value.effect[i]
        if (i > 0) {
            parts.push(html`<hr class="border-selected my-4">`)
        }
        parts.push(html`<span class="text-textcolor2 text-sm">${language.type} <button aria-labelledby="Add Conditions" class="float-right text-textcolor2 hover:text-green-500"${act({ name: TRIGGER_V1_DATA_ACTION.removeEffect, args: { ...args, effectIndex: i } })}>${icon('XIcon', { size: 18 })}</button></span>`)
        parts.push(await SelectInput({
            value: effect.type,
            size: 'sm',
            onchange: { name: TRIGGER_V1_DATA_ACTION.setEffectType, args: { ...args, effectIndex: i } },
            children: await options([
                ['setvar', language.triggerEffSetVar],
                ['impersonate', language.triggerEffImperson],
                ['command', language.triggerEffCommand],
                ['systemprompt', language.triggerEffSysPrompt],
                ['stop', language.triggerEffStop],
                ['runtrigger', language.triggerEffRunTrigger],
                ['runLLM', language.triggerEffRunLLM],
                ['checkSimilarity', language.triggerEffCheckSim],
                ['showAlert', language.triggerEffShowAlert],
                ['sendAIprompt', language.triggerEffectSendAI],
                ['extractRegex', language.extractRegex],
                ['runImgGen', language.runImgGen],
                ['cutchat', language.cutChat],
                ['modifychat', language.modifyChat],
                ['runAxLLM', language.triggerEffRunAxLLM],
            ], effect.type, ctx),
        }, ctx))
        // 이 트리거 종류에 맞지 않는 효과(원본 331-336행)
        if ((value.type !== 'start' && (effect.type === 'systemprompt' || effect.type === 'stop')) || (value.type !== 'output' && effect.type === 'sendAIprompt')) {
            parts.push(html`<span class="text-red-400 text-sm">${language.invaildTriggerEffect}</span>`)
        }
        // 낮은 수준 접근이 필요한 효과(원본 337-350행)
        if (!lowLevelAble && (effect.type === 'runLLM' || effect.type === 'checkSimilarity' || effect.type === 'showAlert' || effect.type === 'sendAIprompt' || effect.type === 'extractRegex' || effect.type === 'runImgGen' || effect.type === 'runAxLLM')) {
            parts.push(html`<span class="text-red-400 text-sm">${language.triggerLowLevelOnly}</span>`)
        }
        parts.push(await effectFields(effect, i, args, areaInstance, ctx))
    }
    return html`<div class="flex flex-col px-2 py-4 border border-selected rounded-md">${parts}</div>`
}

// 효과 종류마다의 칸(원본 352-478행)
async function effectFields(effect: triggerEffect, i: number, args: Args, areaInstance: (suffix: string) => string, ctx: ViewContext): Promise<Html> {
    const language = ctx.language
    const parts: Html[] = []
    const field = (name: string) => fieldRef(args, ['effect', i, name])
    const label = (text: string) => html`<span class="text-textcolor2 text-sm">${text}</span>`

    if (effect.type === 'systemprompt') {
        parts.push(label(language.location))
        parts.push(await SelectInput({
            value: effect.location,
            bind: field('location'),
            children: await options([
                ['start', language.promptstart],
                ['historyend', language.historyend],
                ['promptend', language.promptend],
            ], effect.location, ctx),
        }, ctx))
        parts.push(label(language.value))
        parts.push(await TextAreaInput({ highlight: true, value: effect.value, bind: field('value'), instance: areaInstance(`eff-${i}-value`) }, ctx))
    }
    if (effect.type === 'setvar') {
        parts.push(label(language.varableName))
        parts.push(await TextInput({ value: effect.var, bind: field('var') }, ctx))
        parts.push(label(language.operator))
        parts.push(await SelectInput({
            value: effect.operator,
            bind: field('operator'),
            children: await options([
                ['=', language.TriggerSetToVar],
                ['+=', language.TriggerAddToVar],
                ['-=', language.TriggerSubToVar],
                ['*=', language.TriggerMulToVar],
                ['/=', language.TriggerDivToVar],
            ], effect.operator, ctx),
        }, ctx))
        parts.push(label(language.value))
        parts.push(await TextAreaInput({ highlight: true, value: effect.value, bind: field('value'), instance: areaInstance(`eff-${i}-value`) }, ctx))
    }
    if (effect.type === 'runtrigger') {
        parts.push(label(language.name))
        parts.push(await TextInput({ size: 'sm', value: effect.value, bind: field('value') }, ctx))
    }
    if (effect.type === 'command') {
        parts.push(label(language.value))
        parts.push(await TextAreaInput({ highlight: true, value: effect.value, bind: field('value'), instance: areaInstance(`eff-${i}-value`) }, ctx))
    }
    if (effect.type === 'runLLM') {
        parts.push(html`<span class="text-textcolor2 text-sm">${language.prompt} ${await Help({ key: 'triggerLLMPrompt' }, ctx)}</span>`)
        parts.push(await TextAreaInput({ highlight: true, value: effect.value, bind: field('value'), instance: areaInstance(`eff-${i}-value`) }, ctx))
        parts.push(label(language.resultStoredVar))
        parts.push(await TextInput({ value: effect.inputVar, bind: field('inputVar') }, ctx))
    }
    if (effect.type === 'checkSimilarity') {
        parts.push(label(language.prompt))
        parts.push(await TextAreaInput({ highlight: true, value: effect.source, bind: field('source'), instance: areaInstance(`eff-${i}-source`) }, ctx))
        parts.push(label(language.value))
        parts.push(await TextAreaInput({ highlight: true, value: effect.value, bind: field('value'), instance: areaInstance(`eff-${i}-value`) }, ctx))
        parts.push(label(language.resultStoredVar))
        parts.push(await TextInput({ value: effect.inputVar, bind: field('inputVar') }, ctx))
    }
    if (effect.type === 'showAlert') {
        parts.push(label(language.type))
        parts.push(await SelectInput({
            value: effect.alertType,
            bind: field('alertType'),
            children: await options([
                ['normal', language.normal],
                ['error', language.error],
                ['input', language.input],
                ['select', language.select],
            ], effect.alertType, ctx),
        }, ctx))
        parts.push(label(language.value))
        parts.push(await TextAreaInput({ highlight: true, value: effect.value, bind: field('value'), instance: areaInstance(`eff-${i}-value`) }, ctx))
        parts.push(label(language.resultStoredVar))
        parts.push(await TextInput({ value: effect.inputVar, bind: field('inputVar') }, ctx))
    }
    if (effect.type === 'impersonate') {
        parts.push(label(language.role))
        parts.push(await SelectInput({
            value: effect.role,
            size: 'sm',
            bind: field('role'),
            children: await options([
                ['user', language.user],
                ['char', language.character],
            ], effect.role, ctx),
        }, ctx))
        parts.push(label(language.value))
        parts.push(await TextAreaInput({ highlight: true, value: effect.value, bind: field('value'), instance: areaInstance(`eff-${i}-value`) }, ctx))
    }
    if (effect.type === 'extractRegex') {
        parts.push(label(language.value))
        parts.push(await TextAreaInput({ highlight: true, value: effect.value, bind: field('value'), instance: areaInstance(`eff-${i}-value`) }, ctx))
        parts.push(label(language.regex))
        parts.push(await TextInput({ value: effect.regex, bind: field('regex') }, ctx))
        parts.push(label(language.flags))
        parts.push(await TextInput({ value: effect.flags, bind: field('flags') }, ctx))
        parts.push(label(language.resultFormat))
        parts.push(await TextInput({ value: effect.result, bind: field('result') }, ctx))
        parts.push(label(language.resultStoredVar))
        parts.push(await TextInput({ value: effect.inputVar, bind: field('inputVar') }, ctx))
    }
    if (effect.type === 'runImgGen') {
        parts.push(label(language.prompt))
        parts.push(await TextAreaInput({ highlight: true, value: effect.value, bind: field('value'), instance: areaInstance(`eff-${i}-value`) }, ctx))
        parts.push(label(language.negPrompt))
        parts.push(await TextAreaInput({ highlight: true, value: effect.negValue, bind: field('negValue'), instance: areaInstance(`eff-${i}-negValue`) }, ctx))
        parts.push(label(language.resultStoredVar))
        parts.push(await TextInput({ value: effect.inputVar, bind: field('inputVar') }, ctx))
    }
    if (effect.type === 'cutchat') {
        parts.push(label(language.start))
        parts.push(await TextInput({ value: effect.start, bind: field('start') }, ctx))
        parts.push(label(language.end))
        parts.push(await TextInput({ value: effect.end, bind: field('end') }, ctx))
    }
    if (effect.type === 'modifychat') {
        parts.push(label(language.index))
        parts.push(await TextInput({ value: effect.index, bind: field('index') }, ctx))
        parts.push(label(language.value))
        parts.push(await TextAreaInput({ highlight: true, value: effect.value, bind: field('value'), instance: areaInstance(`eff-${i}-value`) }, ctx))
    }
    if (effect.type === 'runAxLLM') {
        parts.push(html`<span class="text-textcolor2 text-sm">${language.prompt} ${await Help({ key: 'triggerLLMPrompt' }, ctx)}</span>`)
        parts.push(await TextAreaInput({ highlight: true, value: effect.value, bind: field('value'), instance: areaInstance(`eff-${i}-value`) }, ctx))
        parts.push(label(language.resultStoredVar))
        parts.push(await TextInput({ value: effect.inputVar, bind: field('inputVar') }, ctx))
    }
    return html`${parts}`
}
