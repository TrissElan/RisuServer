// TriggerV2List 편집 칸: Data 분류(원본 reference/src/lib/SideBars/Scripts/TriggerV2List.svelte 3404-3424, 3854-3873행).
//
// Get* 는 outputVar 하나, Set* 는 valueType(value/var) + value(TextAreaInput highlight) 이다.
// 원본의 bind:value 자리는 fields.ts 의 editText/editSelect/editTextArea 가 setEditField 로 잇는다.
import { html } from '../../../../core'
import { editLabel, editSelect, editText, editTextArea, fieldsOf, valueVarEntries } from '../fields'
import type { EditorRenderer } from '../fields'

// 원본 3404-3407, 3415-3417, 3854-3856, 3864-3866행: outputVar 하나.
const getDesc: EditorRenderer = async (editTrigger, edit) => {
    const l = edit.ctx.language.triggerInputLabels
    const f = fieldsOf(editTrigger)
    return html`${await editLabel(l.outputVar, edit)}${await editText('outputVar', f.outputVar, edit)}`
}

// 원본 3408-3414, 3418-3424, 3857-3863, 3867-3873행: valueType(value/var) + value(TextAreaInput highlight).
const setDesc: EditorRenderer = async (editTrigger, edit) => {
    const l = edit.ctx.language.triggerInputLabels
    const f = fieldsOf(editTrigger)
    return html`${await editLabel(l.value, edit, undefined, 'plain')}${await editSelect('valueType', f.valueType, valueVarEntries(l), edit)}${await editTextArea('value', f.value, edit)}`
}

export const DATA_EDITORS: Record<string, EditorRenderer> = {
    v2GetCharacterDesc: getDesc,
    v2SetCharacterDesc: setDesc,
    v2GetPersonaDesc: getDesc,
    v2SetPersonaDesc: setDesc,
    v2GetReplaceGlobalNote: getDesc,
    v2SetReplaceGlobalNote: setDesc,
    v2GetAuthorNote: getDesc,
    v2SetAuthorNote: setDesc,
}

// 이 파일이 맡는 종류(교차 확인이 이 목록으로 시험을 만든다).
export const DATA_TYPES: readonly string[] = Object.keys(DATA_EDITORS)
