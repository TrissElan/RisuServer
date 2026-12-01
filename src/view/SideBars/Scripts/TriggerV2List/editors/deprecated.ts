// TriggerV2List 편집 칸: Deprecated 분류(원본 reference/src/lib/SideBars/Scripts/TriggerV2List.svelte 3013-3064, 3213-3267행).
//
// v2If 는 v2IfAdvanced 와 편집 칸을 공유한다(원본 3013-3064). 그래서 renderIfEditor 를 따로 내보내
// Control 분류의 v2IfAdvanced 렌더러가 그대로 쓸 수 있게 한다.
// v2GetLorebookCount 는 편집 칸이 없다(noConfig, editMode 가 그린다). 이 파일의 EDITORS 에 넣지 않는다.
import { EMPTY, html } from '../../../../core'
import { editAddElse, editCheck, editCondition, editLabel, editSelect, editText, fieldsOf, valueVarEntries } from '../fields'
import type { EditorRenderer } from '../fields'

// 원본 3013-3064행: v2If·v2IfAdvanced 공용 편집 칸. addElse 는 edit.addElse(세션 지역 상태)에서 온다.
export const renderIfEditor: EditorRenderer = async (editTrigger, edit) => {
    const l = edit.ctx.language.triggerInputLabels
    const f = fieldsOf(editTrigger)
    const advanced = edit.type === 'v2IfAdvanced'
    const condition = f.condition
    const conditionOptions: [string, string][] = [
        ['=', l.conditionEqual],
        ['!=', l.conditionNotEqual],
        ['>', l.conditionGreater],
        ['<', l.conditionLess],
        ['>=', l.conditionGreaterEqual],
        ['<=', l.conditionLessEqual],
    ]
    if (advanced) {
        conditionOptions.push(
            ['≒', l.conditionSimilar],
            ['∋', l.conditionContains],
            ['∈', l.conditionIn],
            ['∌', l.conditionNotContains],
            ['∉', l.conditionNotIn],
            ['≡', l.conditionTruthy],
        )
    }
    const sourceLabel = advanced ? 'A' : l.varName
    const targetLabel = advanced ? 'B' : l.value
    const sourceTypeSelect = advanced ? await editSelect('sourceType', f.sourceType, valueVarEntries(l), edit) : EMPTY
    const targetPart = condition === '≡'
        ? await editSelect('target', f.target, [['true', l.boolTrue], ['false', l.boolFalse], ['null', l.boolNull]], edit)
        : html`${await editSelect('targetType', f.targetType, valueVarEntries(l), edit)}${await editText('target', f.target, edit)}`
    return html`${await editLabel(sourceLabel, edit)}${sourceTypeSelect}${await editText('source', f.source, edit)}${await editLabel(l.condition, edit, undefined, 'blockText')}${await editCondition(condition, conditionOptions, edit)}${await editLabel(targetLabel, edit)}${targetPart}${await editAddElse(edit.addElse, l.addElse, edit)}`
}

// 원본 3213-3225행
const v2ModifyLorebook: EditorRenderer = async (editTrigger, edit) => {
    const l = edit.ctx.language.triggerInputLabels
    const f = fieldsOf(editTrigger)
    return html`${await editLabel(l.target, edit)}${await editSelect('targetType', f.targetType, valueVarEntries(l), edit)}${await editText('target', f.target, edit)}${await editLabel(l.value, edit)}${await editSelect('valueType', f.valueType, valueVarEntries(l), edit)}${await editText('value', f.value, edit)}`
}

// 원본 3227-3235행
const v2GetLorebook: EditorRenderer = async (editTrigger, edit) => {
    const l = edit.ctx.language.triggerInputLabels
    const f = fieldsOf(editTrigger)
    return html`${await editLabel(l.target, edit)}${await editSelect('targetType', f.targetType, valueVarEntries(l), edit)}${await editText('target', f.target, edit)}${await editLabel(l.outputVar, edit)}${await editText('outputVar', f.outputVar, edit)}`
}

// 원본 3241-3249행
const v2GetLorebookEntry: EditorRenderer = async (editTrigger, edit) => {
    const l = edit.ctx.language.triggerInputLabels
    const f = fieldsOf(editTrigger)
    return html`${await editLabel(l.index, edit)}${await editSelect('indexType', f.indexType, valueVarEntries(l), edit)}${await editText('index', f.index, edit)}${await editLabel(l.outputVar, edit)}${await editText('outputVar', f.outputVar, edit)}`
}

// 원본 3251-3258행
const v2SetLorebookActivation: EditorRenderer = async (editTrigger, edit) => {
    const l = edit.ctx.language.triggerInputLabels
    const f = fieldsOf(editTrigger)
    return html`${await editLabel(l.index, edit)}${await editSelect('indexType', f.indexType, valueVarEntries(l), edit)}${await editText('index', f.index, edit)}${await editCheck('value', f.value, l.alwaysActive, edit)}`
}

// 원본 3259-3267행
const v2GetLorebookIndexViaName: EditorRenderer = async (editTrigger, edit) => {
    const l = edit.ctx.language.triggerInputLabels
    const f = fieldsOf(editTrigger)
    return html`${await editLabel(l.name, edit)}${await editSelect('nameType', f.nameType, valueVarEntries(l), edit)}${await editText('name', f.name, edit)}${await editLabel(l.outputVar, edit)}${await editText('outputVar', f.outputVar, edit)}`
}

export const DEPRECATED_EDITORS: Record<string, EditorRenderer> = {
    v2If: renderIfEditor,
    v2ModifyLorebook,
    v2GetLorebook,
    v2GetLorebookEntry,
    v2SetLorebookActivation,
    v2GetLorebookIndexViaName,
}

// 이 파일이 맡는 종류(교차 확인이 이 목록으로 시험을 만든다). v2GetLorebookCount 는 noConfig 라 없다.
export const DEPRECATED_TYPES: readonly string[] = Object.keys(DEPRECATED_EDITORS)
