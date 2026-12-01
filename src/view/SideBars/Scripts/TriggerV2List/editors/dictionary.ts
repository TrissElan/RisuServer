// TriggerV2List 편집 칸: Dictionary 분류(원본 reference/src/lib/SideBars/Scripts/TriggerV2List.svelte 3874-3968행).
//
// 원본의 위젯 순서·이름표·조건을 그대로 옮긴다. bind:value 자리는 fields.ts 의 editText/editSelect 가 setEditField 로 잇는다.
import { html } from '../../../../core'
import { editLabel, editSelect, editText, fieldsOf, valueVarEntries } from '../fields'
import type { EditorRenderer } from '../fields'

// 원본 3874-3876, 3939-3941행
const varOnly: EditorRenderer = async (editTrigger, edit) => {
    const l = edit.ctx.language.triggerInputLabels
    const f = fieldsOf(editTrigger)
    return html`${await editLabel(l.var, edit)}${await editText('var', f.var, edit)}`
}

// 원본 3877-3891행
const v2GetDictVar: EditorRenderer = async (editTrigger, edit) => {
    const l = edit.ctx.language.triggerInputLabels
    const f = fieldsOf(editTrigger)
    return html`${await editLabel(l.var, edit)}${await editSelect('varType', f.varType, valueVarEntries(l), edit)}${await editText('var', f.var, edit)}${await editLabel(l.key, edit)}${await editSelect('keyType', f.keyType, valueVarEntries(l), edit)}${await editText('key', f.key, edit)}${await editLabel(l.outputVar, edit)}${await editText('outputVar', f.outputVar, edit)}`
}

// 원본 3892-3910행
const v2SetDictVar: EditorRenderer = async (editTrigger, edit) => {
    const l = edit.ctx.language.triggerInputLabels
    const f = fieldsOf(editTrigger)
    return html`${await editLabel(l.var, edit)}${await editSelect('varType', f.varType, valueVarEntries(l), edit)}${await editText('var', f.var, edit)}${await editLabel(l.key, edit)}${await editSelect('keyType', f.keyType, valueVarEntries(l), edit)}${await editText('key', f.key, edit)}${await editLabel(l.value, edit)}${await editSelect('valueType', f.valueType, valueVarEntries(l), edit)}${await editText('value', f.value, edit)}`
}

// 원본 3911-3923행
const v2DeleteDictKey: EditorRenderer = async (editTrigger, edit) => {
    const l = edit.ctx.language.triggerInputLabels
    const f = fieldsOf(editTrigger)
    return html`${await editLabel(l.var, edit)}${await editSelect('varType', f.varType, valueVarEntries(l), edit)}${await editText('var', f.var, edit)}${await editLabel(l.key, edit)}${await editSelect('keyType', f.keyType, valueVarEntries(l), edit)}${await editText('key', f.key, edit)}`
}

// 원본 3924-3938행
const v2HasDictKey: EditorRenderer = async (editTrigger, edit) => {
    const l = edit.ctx.language.triggerInputLabels
    const f = fieldsOf(editTrigger)
    return html`${await editLabel(l.var, edit)}${await editSelect('varType', f.varType, valueVarEntries(l), edit)}${await editText('var', f.var, edit)}${await editLabel(l.key, edit)}${await editSelect('keyType', f.keyType, valueVarEntries(l), edit)}${await editText('key', f.key, edit)}${await editLabel(l.outputVar, edit)}${await editText('outputVar', f.outputVar, edit)}`
}

// 원본 3942-3968행
const varOutput: EditorRenderer = async (editTrigger, edit) => {
    const l = edit.ctx.language.triggerInputLabels
    const f = fieldsOf(editTrigger)
    return html`${await editLabel(l.var, edit)}${await editSelect('varType', f.varType, valueVarEntries(l), edit)}${await editText('var', f.var, edit)}${await editLabel(l.outputVar, edit)}${await editText('outputVar', f.outputVar, edit)}`
}

export const DICTIONARY_EDITORS: Record<string, EditorRenderer> = {
    v2MakeDictVar: varOnly,
    v2GetDictVar,
    v2SetDictVar,
    v2DeleteDictKey,
    v2HasDictKey,
    v2ClearDict: varOnly,
    v2GetDictSize: varOutput,
    v2GetDictKeys: varOutput,
    v2GetDictValues: varOutput,
}

// 이 파일이 맡는 종류(교차 확인이 이 목록으로 시험을 만든다).
export const DICTIONARY_TYPES: readonly string[] = Object.keys(DICTIONARY_EDITORS)
