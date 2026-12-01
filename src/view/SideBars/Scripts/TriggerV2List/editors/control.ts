// TriggerV2List 편집 칸: Control 분류(원본 reference/src/lib/SideBars/Scripts/TriggerV2List.svelte 2995-3194, 3969-4022행).
//
// v2If 와 v2IfAdvanced 는 원본에서 한 분기(3013-3064행)를 함께 쓴다. 그 분기는 deprecated.ts 의 renderIfEditor 가
// 맡고(v2If 는 Deprecated 분류), 이 파일은 v2IfAdvanced 를 그 함수로 잇는다(중복 구현을 두지 않는다).
import { html } from '../../../../core'
import { editLabel, editSelect, editText, editTextArea, fieldsOf, valueVarEntries } from '../fields'
import type { EditorRenderer } from '../fields'
import { renderIfEditor } from './deprecated'

// 원본 2995-3012행
const v2SetVar: EditorRenderer = async (editTrigger, edit) => {
    const l = edit.ctx.language.triggerInputLabels
    const e = fieldsOf(editTrigger)
    const operators: [string, string][] = [
        ['=', l.operatorSet], ['+=', l.operatorAdd], ['-=', l.operatorSubtract], ['*=', l.operatorMultiply], ['/=', l.operatorDivide], ['%=', l.operatorModulo],
    ]
    return html`${await editLabel(l.varName, edit)}${await editText('var', e.var, edit)}${await editLabel(l.operator, edit)}${await editSelect('operator', e.operator, operators, edit)}${await editLabel(l.value, edit)}${await editSelect('valueType', e.valueType, valueVarEntries(l), edit)}${await editTextArea('value', e.value, edit)}`
}

// 원본 4014-4022행
const v2DeclareLocalVar: EditorRenderer = async (editTrigger, edit) => {
    const l = edit.ctx.language.triggerInputLabels
    const e = fieldsOf(editTrigger)
    return html`${await editLabel(l.varName, edit)}${await editText('var', e.var, edit)}${await editLabel(l.value, edit)}${await editSelect('valueType', e.valueType, valueVarEntries(l), edit)}${await editText('value', e.value, edit)}`
}

// 원본 3969-3977행
const v2Calculate: EditorRenderer = async (editTrigger, edit) => {
    const l = edit.ctx.language.triggerInputLabels
    const e = fieldsOf(editTrigger)
    return html`${await editLabel(l.expression, edit, 'v2Calculate')}${await editSelect('expressionType', e.expressionType, valueVarEntries(l), edit)}${await editTextArea('expression', e.expression, edit)}${await editLabel(l.outputVar, edit)}${await editText('outputVar', e.outputVar, edit)}`
}

// 원본 3188-3194행
const v2LoopNTimes: EditorRenderer = async (editTrigger, edit) => {
    const l = edit.ctx.language.triggerInputLabels
    const e = fieldsOf(editTrigger)
    return html`${await editLabel(l.value, edit, undefined, 'plain')}${await editSelect('valueType', e.valueType, valueVarEntries(l), edit)}${await editText('value', e.value, edit)}`
}

// 원본 3140-3146행
const v2Command: EditorRenderer = async (editTrigger, edit) => {
    const l = edit.ctx.language.triggerInputLabels
    const e = fieldsOf(editTrigger)
    return html`${await editLabel(l.cmd, edit, undefined, 'plain')}${await editSelect('valueType', e.valueType, valueVarEntries(l), edit)}${await editText('value', e.value, edit)}`
}

// 원본 3076-3082행
const v2ConsoleLog: EditorRenderer = async (editTrigger, edit) => {
    const l = edit.ctx.language.triggerInputLabels
    const e = fieldsOf(editTrigger)
    return html`${await editLabel(l.value, edit)}${await editSelect('sourceType', e.sourceType, valueVarEntries(l), edit)}${await editText('source', e.source, edit)}`
}

// 원본 3065-3075행: 선택지는 이 목록의 트리거 이름들(첫 트리거는 머리라 뺀다).
const v2RunTrigger: EditorRenderer = async (editTrigger, edit, value) => {
    const l = edit.ctx.language.triggerInputLabels
    const e = fieldsOf(editTrigger)
    const entries: [string, string][] = value.slice(1).map((trigger) => [trigger.comment, trigger.comment || 'Unnamed Trigger'])
    return html`${await editLabel(l.trigger, edit)}${await editSelect('target', e.target, entries, edit)}`
}

// 원본 4011-4013행
const v2Comment: EditorRenderer = async (editTrigger, edit) => {
    const l = edit.ctx.language.triggerInputLabels
    const e = fieldsOf(editTrigger)
    return html`${await editLabel(l.value, edit)}${await editText('value', e.value, edit)}`
}

export const CONTROL_EDITORS: Record<string, EditorRenderer> = {
    v2SetVar,
    v2DeclareLocalVar,
    v2Calculate,
    // v2IfAdvanced 는 v2If 와 같은 분기(deprecated.ts 의 renderIfEditor)를 쓴다.
    v2IfAdvanced: renderIfEditor,
    v2LoopNTimes,
    v2Command,
    v2ConsoleLog,
    v2RunTrigger,
    v2Comment,
}

// 이 파일이 맡는 종류(교차 확인이 이 목록으로 시험을 만든다).
export const CONTROL_TYPES: readonly string[] = Object.keys(CONTROL_EDITORS)
