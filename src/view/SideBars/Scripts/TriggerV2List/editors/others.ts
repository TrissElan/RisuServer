// TriggerV2List 편집 칸: Others 분류(원본 reference/src/lib/SideBars/Scripts/TriggerV2List.svelte 3148-3160, 3268-3283, 3644-3650, 3726-3735, 3828-3830행).
//
// v2UpdateGUI·v2StopPromptSending 은 편집 칸이 없다(noConfig, editMode 가 그린다). 이 파일의 EDITORS 에 넣지 않는다.
// 원본의 위젯 순서·이름표·class 를 그대로 옮긴다. bind:value 자리는 fields.ts 의 editText/editSelect/editTextArea 가 setEditField 로 잇는다.
import { html } from '../../../../core'
import { editLabel, editSelect, editText, editTextArea, fieldsOf, valueVarEntries } from '../fields'
import type { EditorRenderer } from '../fields'

// 원본 3268-3283행. 이름표 class 가 'block text text-textcolor' 이다(다른 곳의 'block text-textcolor' 와 다르다).
const v2Random: EditorRenderer = async (editTrigger, edit) => {
    const l = edit.ctx.language.triggerInputLabels
    const f = fieldsOf(editTrigger)
    return html`${await editLabel(l.min, edit, undefined, 'blockText')}${await editSelect('minType', f.minType, valueVarEntries(l), edit)}${await editText('min', f.min, edit)}${await editLabel(l.max, edit, undefined, 'blockText')}${await editSelect('maxType', f.maxType, valueVarEntries(l), edit)}${await editText('max', f.max, edit)}${await editLabel(l.outputVar, edit, undefined, 'blockText')}${await editText('outputVar', f.outputVar, edit)}`
}

// 원본 3148-3160행. 이름표가 class 없는 <span> 이다.
const v2SystemPrompt: EditorRenderer = async (editTrigger, edit) => {
    const l = edit.ctx.language.triggerInputLabels
    const f = fieldsOf(editTrigger)
    return html`${await editLabel(l.location, edit, undefined, 'plain')}${await editSelect('location', f.location, [['start', l.sysStart], ['historyend', l.sysHistoryEnd], ['promptend', l.sysPromptEnd]], edit)}${await editLabel(l.value, edit, undefined, 'plain')}${await editSelect('valueType', f.valueType, valueVarEntries(l), edit)}${await editTextArea('value', f.value, edit)}`
}

// 원본 3828-3830행
const v2UpdateChatAt: EditorRenderer = async (editTrigger, edit) => {
    const l = edit.ctx.language.triggerInputLabels
    const f = fieldsOf(editTrigger)
    return html`${await editLabel(l.index, edit)}${await editText('index', f.index, edit)}`
}

// 원본 3644-3650행
const v2Wait: EditorRenderer = async (editTrigger, edit) => {
    const l = edit.ctx.language.triggerInputLabels
    const f = fieldsOf(editTrigger)
    return html`${await editLabel(l.value, edit)}${await editSelect('valueType', f.valueType, valueVarEntries(l), edit)}${await editText('value', f.value, edit)}`
}

// 원본 3726-3735행
const v2Tokenize: EditorRenderer = async (editTrigger, edit) => {
    const l = edit.ctx.language.triggerInputLabels
    const f = fieldsOf(editTrigger)
    return html`${await editLabel(l.value, edit)}${await editSelect('valueType', f.valueType, valueVarEntries(l), edit)}${await editText('value', f.value, edit)}${await editLabel(l.outputVar, edit)}${await editText('outputVar', f.outputVar, edit)}`
}

export const OTHERS_EDITORS: Record<string, EditorRenderer> = {
    v2Random,
    v2SystemPrompt,
    v2UpdateChatAt,
    v2Wait,
    v2Tokenize,
}

// 이 파일이 맡는 종류(교차 확인이 이 목록으로 시험을 만든다). v2UpdateGUI·v2StopPromptSending 은 noConfig 라 없다.
export const OTHERS_TYPES: readonly string[] = Object.keys(OTHERS_EDITORS)
