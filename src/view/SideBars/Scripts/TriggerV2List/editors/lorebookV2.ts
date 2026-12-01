// TriggerV2List 편집 칸: Lorebook V2 분류(원본 reference/src/lib/SideBars/Scripts/TriggerV2List.svelte 3237-3239, 3736-3827행).
import { html } from '../../../../core'
import { editCheck, editLabel, editSelect, editText, editTextArea, fieldsOf, valueVarEntries } from '../fields'
import type { EditorRenderer } from '../fields'

// 원본 3736-3738행
const v2GetAllLorebooks: EditorRenderer = async (editTrigger, edit) => {
    const l = edit.ctx.language.triggerInputLabels
    const e = fieldsOf(editTrigger)
    return html`${await editLabel(l.outputVar, edit)}${await editText('outputVar', e.outputVar, edit)}`
}

// 원본 3739-3747행
const v2GetLorebookByName: EditorRenderer = async (editTrigger, edit) => {
    const l = edit.ctx.language.triggerInputLabels
    const e = fieldsOf(editTrigger)
    return html`${await editLabel(l.name, edit)}${await editSelect('nameType', e.nameType, valueVarEntries(l), edit)}${await editText('name', e.name, edit)}${await editLabel(l.outputVar, edit)}${await editText('outputVar', e.outputVar, edit)}`
}

// 원본 3748-3756행
const v2GetLorebookByIndex: EditorRenderer = async (editTrigger, edit) => {
    const l = edit.ctx.language.triggerInputLabels
    const e = fieldsOf(editTrigger)
    return html`${await editLabel(l.index, edit)}${await editSelect('indexType', e.indexType, valueVarEntries(l), edit)}${await editText('index', e.index, edit)}${await editLabel(l.outputVar, edit)}${await editText('outputVar', e.outputVar, edit)}`
}

// 원본 3757-3781행
const v2CreateLorebook: EditorRenderer = async (editTrigger, edit) => {
    const l = edit.ctx.language.triggerInputLabels
    const e = fieldsOf(editTrigger)
    return html`${await editLabel(l.name, edit)}${await editSelect('nameType', e.nameType, valueVarEntries(l), edit)}${await editText('name', e.name, edit)}${await editLabel(l.activationKeys, edit)}${await editSelect('keyType', e.keyType, valueVarEntries(l), edit)}${await editText('key', e.key, edit)}${await editLabel(l.prompt, edit)}${await editSelect('contentType', e.contentType, valueVarEntries(l), edit)}${await editTextArea('content', e.content, edit, false)}${await editLabel(l.insertOrder, edit)}${await editSelect('insertOrderType', e.insertOrderType, valueVarEntries(l), edit)}${await editText('insertOrder', e.insertOrder, edit)}`
}

// 원본 3782-3812행
const v2ModifyLorebookByIndex: EditorRenderer = async (editTrigger, edit) => {
    const l = edit.ctx.language.triggerInputLabels
    const e = fieldsOf(editTrigger)
    return html`${await editLabel(l.index, edit)}${await editSelect('indexType', e.indexType, valueVarEntries(l), edit)}${await editText('index', e.index, edit)}${await editLabel(l.name, edit)}${await editSelect('nameType', e.nameType, valueVarEntries(l), edit)}${await editText('name', e.name, edit)}${await editLabel(l.activationKeys, edit)}${await editSelect('keyType', e.keyType, valueVarEntries(l), edit)}${await editText('key', e.key, edit)}${await editLabel(l.prompt, edit)}${await editSelect('contentType', e.contentType, valueVarEntries(l), edit)}${await editTextArea('content', e.content, edit, false)}${await editLabel(l.insertOrder, edit)}${await editSelect('insertOrderType', e.insertOrderType, valueVarEntries(l), edit)}${await editText('insertOrder', e.insertOrder, edit)}`
}

// 원본 3813-3819행
const v2DeleteLorebookByIndex: EditorRenderer = async (editTrigger, edit) => {
    const l = edit.ctx.language.triggerInputLabels
    const e = fieldsOf(editTrigger)
    return html`${await editLabel(l.index, edit)}${await editSelect('indexType', e.indexType, valueVarEntries(l), edit)}${await editText('index', e.index, edit)}`
}

// 원본 3237-3239행
const v2GetLorebookCountNew: EditorRenderer = async (editTrigger, edit) => {
    const l = edit.ctx.language.triggerInputLabels
    const e = fieldsOf(editTrigger)
    return html`${await editLabel(l.outputVar, edit)}${await editText('outputVar', e.outputVar, edit)}`
}

// 원본 3820-3827행
const v2SetLorebookAlwaysActive: EditorRenderer = async (editTrigger, edit) => {
    const l = edit.ctx.language.triggerInputLabels
    const e = fieldsOf(editTrigger)
    return html`${await editLabel(l.index, edit)}${await editSelect('indexType', e.indexType, valueVarEntries(l), edit)}${await editText('index', e.index, edit)}${await editCheck('value', e.value, l.alwaysActive, edit)}`
}

export const LOREBOOK_V2_EDITORS: Record<string, EditorRenderer> = {
    v2GetAllLorebooks,
    v2GetLorebookByName,
    v2GetLorebookByIndex,
    v2CreateLorebook,
    v2ModifyLorebookByIndex,
    v2DeleteLorebookByIndex,
    v2GetLorebookCountNew,
    v2SetLorebookAlwaysActive,
}

// 이 파일이 맡는 종류(교차 확인이 이 목록으로 시험을 만든다).
export const LOREBOOK_V2_TYPES: readonly string[] = Object.keys(LOREBOOK_V2_EDITORS)
