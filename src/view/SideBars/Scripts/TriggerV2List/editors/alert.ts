// TriggerV2List 편집 칸: Alert 분류(원본 reference/src/lib/SideBars/Scripts/TriggerV2List.svelte 3084-3090, 3607-3633행).
import { html } from '../../../../core'
import { editLabel, editSelect, editText, fieldsOf, valueVarEntries } from '../fields'
import type { EditorRenderer } from '../fields'

// 원본 3084-3090행
const v2ShowAlert: EditorRenderer = async (editTrigger, edit) => {
    const l = edit.ctx.language.triggerInputLabels
    const e = fieldsOf(editTrigger)
    return html`${await editLabel(l.alertContent, edit, undefined, 'plain')}${await editSelect('valueType', e.valueType, valueVarEntries(l), edit)}${await editText('value', e.value, edit)}`
}

// 원본 3607-3616행
const v2GetAlertInput: EditorRenderer = async (editTrigger, edit) => {
    const l = edit.ctx.language.triggerInputLabels
    const e = fieldsOf(editTrigger)
    return html`${await editLabel(l.alertContent, edit)}${await editSelect('displayType', e.displayType, valueVarEntries(l), edit)}${await editText('display', e.display, edit)}${await editLabel(l.outputVar, edit)}${await editText('outputVar', e.outputVar, edit)}`
}

// 원본 3617-3633행
const v2GetAlertSelect: EditorRenderer = async (editTrigger, edit) => {
    const l = edit.ctx.language.triggerInputLabels
    const e = fieldsOf(editTrigger)
    return html`${await editLabel(l.alertContent, edit)}${await editSelect('displayType', e.displayType, valueVarEntries(l), edit)}${await editText('display', e.display, edit)}${await editLabel(l.options, edit, 'v2GetAlertSelect')}${await editSelect('valueType', e.valueType, valueVarEntries(l), edit)}${await editText('value', e.value, edit)}${await editLabel(l.outputVar, edit)}${await editText('outputVar', e.outputVar, edit)}`
}

export const ALERT_EDITORS: Record<string, EditorRenderer> = {
    v2ShowAlert,
    v2GetAlertInput,
    v2GetAlertSelect,
}

// 이 파일이 맡는 종류(교차 확인이 이 목록으로 시험을 만든다).
export const ALERT_TYPES: readonly string[] = Object.keys(ALERT_EDITORS)
