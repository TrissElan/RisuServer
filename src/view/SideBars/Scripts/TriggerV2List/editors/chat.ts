// TriggerV2List 편집 칸: Chat 분류(원본 reference/src/lib/SideBars/Scripts/TriggerV2List.svelte 3126-3211, 3598-3606, 3702-3725행).
import { html } from '../../../../core'
import { editLabel, editSelect, editText, editTextArea, fieldsOf, valueVarEntries } from '../fields'
import type { EditorRenderer } from '../fields'

// 원본 3126-3138행
const v2CutChat: EditorRenderer = async (editTrigger, edit) => {
    const l = edit.ctx.language.triggerInputLabels
    const e = fieldsOf(editTrigger)
    return html`${await editLabel(l.start, edit, undefined, 'plain')}${await editSelect('startType', e.startType, valueVarEntries(l), edit)}${await editText('start', e.start, edit)}${await editLabel(l.end, edit, undefined, 'plain')}${await editSelect('endType', e.endType, valueVarEntries(l), edit)}${await editText('end', e.end, edit)}`
}

// 원본 3175-3187행
const v2ModifyChat: EditorRenderer = async (editTrigger, edit) => {
    const l = edit.ctx.language.triggerInputLabels
    const e = fieldsOf(editTrigger)
    return html`${await editLabel(l.index, edit, undefined, 'plain')}${await editSelect('indexType', e.indexType, valueVarEntries(l), edit)}${await editText('index', e.index, edit)}${await editLabel(l.value, edit, undefined, 'plain')}${await editSelect('valueType', e.valueType, valueVarEntries(l), edit)}${await editTextArea('value', e.value, edit)}`
}

// 원본 3162-3173행
const v2Impersonate: EditorRenderer = async (editTrigger, edit) => {
    const l = edit.ctx.language.triggerInputLabels
    const e = fieldsOf(editTrigger)
    return html`${await editLabel(l.role, edit, undefined, 'plain')}${await editSelect('role', e.role, [['user', l.roleUser], ['char', l.roleChar]], edit)}${await editLabel(l.value, edit, undefined, 'plain')}${await editSelect('valueType', e.valueType, valueVarEntries(l), edit)}${await editTextArea('value', e.value, edit)}`
}

// 원본 3195-3197행
const v2GetLastMessage: EditorRenderer = async (editTrigger, edit) => {
    const l = edit.ctx.language.triggerInputLabels
    const e = fieldsOf(editTrigger)
    return html`${await editLabel(l.outputVar, edit)}${await editText('outputVar', e.outputVar, edit)}`
}

// 원본 3598-3600행
const v2GetLastUserMessage: EditorRenderer = async (editTrigger, edit) => {
    const l = edit.ctx.language.triggerInputLabels
    const e = fieldsOf(editTrigger)
    return html`${await editLabel(l.outputVar, edit)}${await editText('outputVar', e.outputVar, edit)}`
}

// 원본 3601-3603행
const v2GetLastCharMessage: EditorRenderer = async (editTrigger, edit) => {
    const l = edit.ctx.language.triggerInputLabels
    const e = fieldsOf(editTrigger)
    return html`${await editLabel(l.outputVar, edit)}${await editText('outputVar', e.outputVar, edit)}`
}

// 원본 3199-3207행
const v2GetMessageAtIndex: EditorRenderer = async (editTrigger, edit) => {
    const l = edit.ctx.language.triggerInputLabels
    const e = fieldsOf(editTrigger)
    return html`${await editLabel(l.index, edit)}${await editSelect('indexType', e.indexType, valueVarEntries(l), edit)}${await editText('index', e.index, edit)}${await editLabel(l.outputVar, edit)}${await editText('outputVar', e.outputVar, edit)}`
}

// 원본 3209-3211행
const v2GetMessageCount: EditorRenderer = async (editTrigger, edit) => {
    const l = edit.ctx.language.triggerInputLabels
    const e = fieldsOf(editTrigger)
    return html`${await editLabel(l.outputVar, edit)}${await editText('outputVar', e.outputVar, edit)}`
}

// 원본 3604-3606행
const v2GetFirstMessage: EditorRenderer = async (editTrigger, edit) => {
    const l = edit.ctx.language.triggerInputLabels
    const e = fieldsOf(editTrigger)
    return html`${await editLabel(l.outputVar, edit)}${await editText('outputVar', e.outputVar, edit)}`
}

// 원본 3702-3725행: 이름표는 triggerInputLabels 가 아니라 language.value/condition/depth 를 쓴다.
const v2QuickSearchChat: EditorRenderer = async (editTrigger, edit) => {
    const lang = edit.ctx.language
    const l = lang.triggerInputLabels
    const e = fieldsOf(editTrigger)
    return html`${await editLabel(lang.value, edit)}${await editSelect('valueType', e.valueType, [['value', lang.value], ['var', lang.var]], edit)}${await editText('value', e.value, edit)}${await editLabel(lang.condition, edit)}${await editSelect('condition', e.condition, [['loose', 'loose'], ['strict', 'strict'], ['regex', 'regex']], edit)}${await editLabel(lang.depth, edit)}${await editSelect('depthType', e.depthType, valueVarEntries(l), edit)}${await editText('depth', e.depth, edit)}${await editLabel(l.outputVar, edit)}${await editText('outputVar', e.outputVar, edit)}`
}

export const CHAT_EDITORS: Record<string, EditorRenderer> = {
    v2CutChat,
    v2ModifyChat,
    v2Impersonate,
    v2GetLastMessage,
    v2GetLastUserMessage,
    v2GetLastCharMessage,
    v2GetMessageAtIndex,
    v2GetMessageCount,
    v2GetFirstMessage,
    v2QuickSearchChat,
}

// 이 파일이 맡는 종류(교차 확인이 이 목록으로 시험을 만든다).
export const CHAT_TYPES: readonly string[] = Object.keys(CHAT_EDITORS)
