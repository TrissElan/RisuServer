// TriggerV2List 편집 칸: Special 분류(원본 reference/src/lib/SideBars/Scripts/TriggerV2List.svelte 3634-3701행).
//
// 원본의 분기 순서와 위젯 순서·이름표·class 를 그대로 옮긴다. 값은 editTrigger 의 필드에 묶인다(fields.ts).
import { html } from '../../../../core'
import { editLabel, editSelect, editText, fieldsOf, valueVarEntries } from '../fields'
import type { EditorRenderer } from '../fields'

// 원본 3634-3636행
const v2GetDisplayState: EditorRenderer = async (editTrigger, edit) => {
    const l = edit.ctx.language.triggerInputLabels
    const e = fieldsOf(editTrigger)
    return html`${await editLabel(l.outputVar, edit)}${await editText('outputVar', e.outputVar, edit)}`
}

// 원본 3637-3643행
const v2SetDisplayState: EditorRenderer = async (editTrigger, edit) => {
    const l = edit.ctx.language.triggerInputLabels
    const e = fieldsOf(editTrigger)
    return html`${await editLabel(l.value, edit)}${await editSelect('valueType', e.valueType, valueVarEntries(l), edit)}${await editText('value', e.value, edit)}`
}

// 원본 3651-3660행
const v2GetRequestState: EditorRenderer = async (editTrigger, edit) => {
    const l = edit.ctx.language.triggerInputLabels
    const e = fieldsOf(editTrigger)
    return html`${await editLabel(l.index, edit)}${await editSelect('indexType', e.indexType, valueVarEntries(l), edit)}${await editText('index', e.index, edit)}${await editLabel(l.outputVar, edit)}${await editText('outputVar', e.outputVar, edit)}`
}

// 원본 3671-3684행
const v2SetRequestState: EditorRenderer = async (editTrigger, edit) => {
    const l = edit.ctx.language.triggerInputLabels
    const e = fieldsOf(editTrigger)
    return html`${await editLabel(l.index, edit)}${await editSelect('indexType', e.indexType, valueVarEntries(l), edit)}${await editText('index', e.index, edit)}${await editLabel(l.value, edit)}${await editSelect('valueType', e.valueType, valueVarEntries(l), edit)}${await editText('value', e.value, edit)}`
}

// 원본 3661-3670행
const v2GetRequestStateRole: EditorRenderer = async (editTrigger, edit) => {
    const l = edit.ctx.language.triggerInputLabels
    const e = fieldsOf(editTrigger)
    return html`${await editLabel(l.index, edit)}${await editSelect('indexType', e.indexType, valueVarEntries(l), edit)}${await editText('index', e.index, edit)}${await editLabel(l.outputVar, edit)}${await editText('outputVar', e.outputVar, edit)}`
}

// 원본 3685-3698행
const v2SetRequestStateRole: EditorRenderer = async (editTrigger, edit) => {
    const l = edit.ctx.language.triggerInputLabels
    const e = fieldsOf(editTrigger)
    return html`${await editLabel(l.index, edit)}${await editSelect('indexType', e.indexType, valueVarEntries(l), edit)}${await editText('index', e.index, edit)}${await editLabel(l.value, edit)}${await editSelect('valueType', e.valueType, valueVarEntries(l), edit)}${await editText('value', e.value, edit)}`
}

// 원본 3699-3701행
const v2GetRequestStateLength: EditorRenderer = async (editTrigger, edit) => {
    const l = edit.ctx.language.triggerInputLabels
    const e = fieldsOf(editTrigger)
    return html`${await editLabel(l.outputVar, edit)}${await editText('outputVar', e.outputVar, edit)}`
}

export const SPECIAL_EDITORS: Record<string, EditorRenderer> = {
    v2GetDisplayState,
    v2SetDisplayState,
    v2GetRequestState,
    v2SetRequestState,
    v2GetRequestStateRole,
    v2SetRequestStateRole,
    v2GetRequestStateLength,
}

// 이 파일이 맡는 종류(교차 확인이 이 목록으로 시험을 만든다).
export const SPECIAL_TYPES: readonly string[] = Object.keys(SPECIAL_EDITORS)
