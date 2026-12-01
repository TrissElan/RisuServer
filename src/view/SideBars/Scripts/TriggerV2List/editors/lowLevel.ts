// TriggerV2List 편집 칸: Low Level 분류(원본 reference/src/lib/SideBars/Scripts/TriggerV2List.svelte 3092-3125, 3311-3327행).
// v2SendAIprompt 는 편집 칸이 없다(noConfig, index.ts 가 그린다).
import { html } from '../../../../core'
import { editCheck, editLabel, editSelect, editText, editTextArea, fieldsOf, valueVarEntries } from '../fields'
import type { EditorRenderer } from '../fields'

// 원본 3311-3327행
const v2ImgGen: EditorRenderer = async (editTrigger, edit) => {
    const l = edit.ctx.language.triggerInputLabels
    const e = fieldsOf(editTrigger)
    return html`${await editLabel(l.prompt, edit, undefined, 'plain')}${await editSelect('valueType', e.valueType, valueVarEntries(l), edit)}${await editTextArea('value', e.value, edit)}${await editLabel(l.negPrompt, edit, undefined, 'plain')}${await editSelect('negValueType', e.negValueType, valueVarEntries(l), edit)}${await editTextArea('negValue', e.negValue, edit)}${await editLabel(l.outputVar, edit, undefined, 'plain')}${await editText('outputVar', e.outputVar, edit)}`
}

// 원본 3111-3125행
const v2CheckSimilarity: EditorRenderer = async (editTrigger, edit) => {
    const l = edit.ctx.language.triggerInputLabels
    const e = fieldsOf(editTrigger)
    return html`${await editLabel(l.source, edit, undefined, 'plain')}${await editSelect('sourceType', e.sourceType, valueVarEntries(l), edit)}${await editText('source', e.source, edit)}${await editLabel(l.value, edit, undefined, 'plain')}${await editSelect('valueType', e.valueType, valueVarEntries(l), edit)}${await editText('value', e.value, edit)}${await editLabel(l.outputVar, edit)}${await editText('outputVar', e.outputVar, edit)}`
}

// 원본 3092-3109행
const v2RunLLM: EditorRenderer = async (editTrigger, edit) => {
    const l = edit.ctx.language.triggerInputLabels
    const e = fieldsOf(editTrigger)
    return html`${await editLabel(l.prompt, edit, undefined, 'plain')}${await editSelect('valueType', e.valueType, valueVarEntries(l), edit)}${await editTextArea('value', e.value, edit)}${await editLabel(l.model, edit, undefined, 'plain')}${await editSelect('model', e.model, [['model', l.modelMain], ['submodel', l.modelSub]], edit)}${await editCheck('streaming', e.streaming, edit.ctx.language.streaming, edit, '')}${await editLabel(l.outputVar, edit)}${await editText('outputVar', e.outputVar, edit)}`
}

export const LOW_LEVEL_EDITORS: Record<string, EditorRenderer> = {
    v2ImgGen,
    v2CheckSimilarity,
    v2RunLLM,
}

// 이 파일이 맡는 종류(교차 확인이 이 목록으로 시험을 만든다).
export const LOW_LEVEL_TYPES: readonly string[] = Object.keys(LOW_LEVEL_EDITORS)
