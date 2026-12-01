// TriggerV2List 편집 칸: Array 분류(원본 reference/src/lib/SideBars/Scripts/TriggerV2List.svelte 3388-3580행).
//
// 원본의 위젯 순서·이름표·조건을 그대로 옮긴다. bind:value 자리는 fields.ts 의 editText/editSelect 가 setEditField 로 잇는다.
import { html } from '../../../../core'
import { editLabel, editSelect, editText, fieldsOf, valueVarEntries } from '../fields'
import type { EditorRenderer } from '../fields'

// 원본 3455-3457행
const v2MakeArrayVar: EditorRenderer = async (editTrigger, edit) => {
    const l = edit.ctx.language.triggerInputLabels
    const f = fieldsOf(editTrigger)
    return html`${await editLabel(l.var, edit)}${await editText('var', f.var, edit)}`
}

// 원본 3459-3463행
const v2GetArrayVarLength: EditorRenderer = async (editTrigger, edit) => {
    const l = edit.ctx.language.triggerInputLabels
    const f = fieldsOf(editTrigger)
    return html`${await editLabel(l.var, edit)}${await editText('var', f.var, edit)}${await editLabel(l.outputVar, edit)}${await editText('outputVar', f.outputVar, edit)}`
}

// 원본 3465-3475행
const v2GetArrayVar: EditorRenderer = async (editTrigger, edit) => {
    const l = edit.ctx.language.triggerInputLabels
    const f = fieldsOf(editTrigger)
    return html`${await editLabel(l.var, edit)}${await editText('var', f.var, edit)}${await editLabel(l.index, edit)}${await editSelect('indexType', f.indexType, valueVarEntries(l), edit)}${await editText('index', f.index, edit)}${await editLabel(l.outputVar, edit)}${await editText('outputVar', f.outputVar, edit)}`
}

// 원본 3477-3491행
const v2SetArrayVar: EditorRenderer = async (editTrigger, edit) => {
    const l = edit.ctx.language.triggerInputLabels
    const f = fieldsOf(editTrigger)
    return html`${await editLabel(l.var, edit)}${await editText('var', f.var, edit)}${await editLabel(l.index, edit)}${await editSelect('indexType', f.indexType, valueVarEntries(l), edit)}${await editText('index', f.index, edit)}${await editLabel(l.value, edit)}${await editSelect('valueType', f.valueType, valueVarEntries(l), edit)}${await editText('value', f.value, edit)}`
}

// 원본 3493-3501행
const v2PushArrayVar: EditorRenderer = async (editTrigger, edit) => {
    const l = edit.ctx.language.triggerInputLabels
    const f = fieldsOf(editTrigger)
    return html`${await editLabel(l.var, edit)}${await editText('var', f.var, edit)}${await editLabel(l.value, edit)}${await editSelect('valueType', f.valueType, valueVarEntries(l), edit)}${await editText('value', f.value, edit)}`
}

// 원본 3503-3507행
const v2PopArrayVar: EditorRenderer = async (editTrigger, edit) => {
    const l = edit.ctx.language.triggerInputLabels
    const f = fieldsOf(editTrigger)
    return html`${await editLabel(l.var, edit)}${await editText('var', f.var, edit)}${await editLabel(l.outputVar, edit)}${await editText('outputVar', f.outputVar, edit)}`
}

// 원본 3509-3513행
const v2ShiftArrayVar: EditorRenderer = async (editTrigger, edit) => {
    const l = edit.ctx.language.triggerInputLabels
    const f = fieldsOf(editTrigger)
    return html`${await editLabel(l.var, edit)}${await editText('var', f.var, edit)}${await editLabel(l.outputVar, edit)}${await editText('outputVar', f.outputVar, edit)}`
}

// 원본 3515-3523행
const v2UnshiftArrayVar: EditorRenderer = async (editTrigger, edit) => {
    const l = edit.ctx.language.triggerInputLabels
    const f = fieldsOf(editTrigger)
    return html`${await editLabel(l.var, edit)}${await editText('var', f.var, edit)}${await editLabel(l.value, edit)}${await editSelect('valueType', f.valueType, valueVarEntries(l), edit)}${await editText('value', f.value, edit)}`
}

// 원본 3525-3539행
const v2SpliceArrayVar: EditorRenderer = async (editTrigger, edit) => {
    const l = edit.ctx.language.triggerInputLabels
    const f = fieldsOf(editTrigger)
    return html`${await editLabel(l.var, edit)}${await editText('var', f.var, edit)}${await editLabel(l.start, edit)}${await editSelect('startType', f.startType, valueVarEntries(l), edit)}${await editText('start', f.start, edit)}${await editLabel(l.value, edit)}${await editSelect('itemType', f.itemType, valueVarEntries(l), edit)}${await editText('item', f.item, edit)}`
}

// 원본 3540-3556행
const v2SliceArrayVar: EditorRenderer = async (editTrigger, edit) => {
    const l = edit.ctx.language.triggerInputLabels
    const f = fieldsOf(editTrigger)
    return html`${await editLabel(l.var, edit)}${await editText('var', f.var, edit)}${await editLabel(l.start, edit)}${await editSelect('startType', f.startType, valueVarEntries(l), edit)}${await editText('start', f.start, edit)}${await editLabel(l.end, edit)}${await editSelect('endType', f.endType, valueVarEntries(l), edit)}${await editText('end', f.end, edit)}${await editLabel(l.outputVar, edit)}${await editText('outputVar', f.outputVar, edit)}`
}

// 원본 3557-3570행
const v2GetIndexOfValueInArrayVar: EditorRenderer = async (editTrigger, edit) => {
    const l = edit.ctx.language.triggerInputLabels
    const f = fieldsOf(editTrigger)
    return html`${await editLabel(l.var, edit)}${await editText('var', f.var, edit)}${await editLabel(l.value, edit)}${await editSelect('valueType', f.valueType, valueVarEntries(l), edit)}${await editText('value', f.value, edit)}${await editLabel(l.outputVar, edit)}${await editText('outputVar', f.outputVar, edit)}`
}

// 원본 3571-3580행
const v2RemoveIndexFromArrayVar: EditorRenderer = async (editTrigger, edit) => {
    const l = edit.ctx.language.triggerInputLabels
    const f = fieldsOf(editTrigger)
    return html`${await editLabel(l.var, edit)}${await editText('var', f.var, edit)}${await editLabel(l.index, edit)}${await editSelect('indexType', f.indexType, valueVarEntries(l), edit)}${await editText('index', f.index, edit)}`
}

// 원본 3388-3402행
const v2JoinArrayVar: EditorRenderer = async (editTrigger, edit) => {
    const l = edit.ctx.language.triggerInputLabels
    const f = fieldsOf(editTrigger)
    return html`${await editLabel(l.var, edit)}${await editSelect('varType', f.varType, valueVarEntries(l), edit)}${await editText('var', f.var, edit)}${await editLabel(l.delimiter, edit, undefined, 'plain')}${await editSelect('delimiterType', f.delimiterType, valueVarEntries(l), edit)}${await editText('delimiter', f.delimiter, edit)}${await editLabel(l.outputVar, edit)}${await editText('outputVar', f.outputVar, edit)}`
}

export const ARRAY_EDITORS: Record<string, EditorRenderer> = {
    v2MakeArrayVar,
    v2GetArrayVarLength,
    v2GetArrayVar,
    v2SetArrayVar,
    v2PushArrayVar,
    v2PopArrayVar,
    v2ShiftArrayVar,
    v2UnshiftArrayVar,
    v2SpliceArrayVar,
    v2SliceArrayVar,
    v2GetIndexOfValueInArrayVar,
    v2RemoveIndexFromArrayVar,
    v2JoinArrayVar,
}

// 이 파일이 맡는 종류(교차 확인이 이 목록으로 시험을 만든다).
export const ARRAY_TYPES: readonly string[] = Object.keys(ARRAY_EDITORS)
