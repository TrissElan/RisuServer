// TriggerV2List 편집 칸: String 분류(원본 reference/src/lib/SideBars/Scripts/TriggerV2List.svelte 3284-3386, 3425-3454, 3581-3597, 3831-3853, 3978-4010행).
import { html } from '../../../../core'
import { editLabel, editSelect, editText, fieldsOf, valueVarEntries } from '../fields'
import type { EditorRenderer } from '../fields'

// 원본 3831-3853행
const v2RegexTest: EditorRenderer = async (editTrigger, edit) => {
    const l = edit.ctx.language.triggerInputLabels
    const e = fieldsOf(editTrigger)
    return html`${await editLabel(l.source, edit, undefined, 'plain')}${await editSelect('valueType', e.valueType, valueVarEntries(l), edit)}${await editText('value', e.value, edit)}${await editLabel(l.regex, edit, undefined, 'plain')}${await editSelect('regexType', e.regexType, valueVarEntries(l), edit)}${await editText('regex', e.regex, edit)}${await editLabel(l.flags, edit, undefined, 'plain')}${await editSelect('flagsType', e.flagsType, valueVarEntries(l), edit)}${await editText('flags', e.flags, edit)}${await editLabel(l.outputVar, edit, 'v2RegexTest')}${await editText('outputVar', e.outputVar, edit)}`
}

// 원본 3425-3454행
const v2ExtractRegex: EditorRenderer = async (editTrigger, edit) => {
    const l = edit.ctx.language.triggerInputLabels
    const e = fieldsOf(editTrigger)
    return html`${await editLabel(l.source, edit, undefined, 'plain')}${await editSelect('valueType', e.valueType, valueVarEntries(l), edit)}${await editText('value', e.value, edit)}${await editLabel(l.regex, edit, undefined, 'plain')}${await editSelect('regexType', e.regexType, valueVarEntries(l), edit)}${await editText('regex', e.regex, edit)}${await editLabel(l.resultFormat, edit, undefined, 'plain')}${await editSelect('resultType', e.resultType, valueVarEntries(l), edit)}${await editText('result', e.result, edit)}${await editLabel(l.flags, edit, undefined, 'plain')}${await editSelect('flagsType', e.flagsType, valueVarEntries(l), edit)}${await editText('flags', e.flags, edit)}${await editLabel(l.outputVar, edit)}${await editText('outputVar', e.outputVar, edit)}`
}

// 원본 3284-3298행
const v2GetCharAt: EditorRenderer = async (editTrigger, edit) => {
    const l = edit.ctx.language.triggerInputLabels
    const e = fieldsOf(editTrigger)
    return html`${await editLabel(l.source, edit, undefined, 'plain')}${await editSelect('sourceType', e.sourceType, valueVarEntries(l), edit)}${await editText('source', e.source, edit)}${await editLabel(l.index, edit, undefined, 'plain')}${await editSelect('indexType', e.indexType, valueVarEntries(l), edit)}${await editText('index', e.index, edit)}${await editLabel(l.outputVar, edit)}${await editText('outputVar', e.outputVar, edit)}`
}

// 원본 3301-3309행
const v2GetCharCount: EditorRenderer = async (editTrigger, edit) => {
    const l = edit.ctx.language.triggerInputLabels
    const e = fieldsOf(editTrigger)
    return html`${await editLabel(l.source, edit, undefined, 'plain')}${await editSelect('sourceType', e.sourceType, valueVarEntries(l), edit)}${await editText('source', e.source, edit)}${await editLabel(l.outputVar, edit)}${await editText('outputVar', e.outputVar, edit)}`
}

// 원본 3329-3337행
const v2ToLowerCase: EditorRenderer = async (editTrigger, edit) => {
    const l = edit.ctx.language.triggerInputLabels
    const e = fieldsOf(editTrigger)
    return html`${await editLabel(l.source, edit, undefined, 'plain')}${await editSelect('sourceType', e.sourceType, valueVarEntries(l), edit)}${await editText('source', e.source, edit)}${await editLabel(l.outputVar, edit)}${await editText('outputVar', e.outputVar, edit)}`
}

// 원본 3339-3347행
const v2ToUpperCase: EditorRenderer = async (editTrigger, edit) => {
    const l = edit.ctx.language.triggerInputLabels
    const e = fieldsOf(editTrigger)
    return html`${await editLabel(l.source, edit, undefined, 'plain')}${await editSelect('sourceType', e.sourceType, valueVarEntries(l), edit)}${await editText('source', e.source, edit)}${await editLabel(l.outputVar, edit)}${await editText('outputVar', e.outputVar, edit)}`
}

// 원본 3349-3369행
const v2SetCharAt: EditorRenderer = async (editTrigger, edit) => {
    const l = edit.ctx.language.triggerInputLabels
    const e = fieldsOf(editTrigger)
    return html`${await editLabel(l.source, edit, undefined, 'plain')}${await editSelect('sourceType', e.sourceType, valueVarEntries(l), edit)}${await editText('source', e.source, edit)}${await editLabel(l.index, edit, undefined, 'plain')}${await editSelect('indexType', e.indexType, valueVarEntries(l), edit)}${await editText('index', e.index, edit)}${await editLabel(l.value, edit, undefined, 'plain')}${await editSelect('valueType', e.valueType, valueVarEntries(l), edit)}${await editText('value', e.value, edit)}${await editLabel(l.outputVar, edit)}${await editText('outputVar', e.outputVar, edit)}`
}

// 원본 3371-3386행: delimiterType 만 regex 선택지가 더 있다.
const v2SplitString: EditorRenderer = async (editTrigger, edit) => {
    const l = edit.ctx.language.triggerInputLabels
    const e = fieldsOf(editTrigger)
    return html`${await editLabel(l.source, edit, undefined, 'plain')}${await editSelect('sourceType', e.sourceType, valueVarEntries(l), edit)}${await editText('source', e.source, edit)}${await editLabel(l.delimiter, edit, undefined, 'plain')}${await editSelect('delimiterType', e.delimiterType, [['value', l.value], ['var', l.var], ['regex', l.regex]], edit)}${await editText('delimiter', e.delimiter, edit)}${await editLabel(l.outputVar, edit)}${await editText('outputVar', e.outputVar, edit)}`
}

// 원본 3581-3597행
const v2ConcatString: EditorRenderer = async (editTrigger, edit) => {
    const l = edit.ctx.language.triggerInputLabels
    const e = fieldsOf(editTrigger)
    return html`${await editLabel('A', edit)}${await editSelect('source1Type', e.source1Type, valueVarEntries(l), edit)}${await editText('source1', e.source1, edit)}${await editLabel('B', edit)}${await editSelect('source2Type', e.source2Type, valueVarEntries(l), edit)}${await editText('source2', e.source2, edit)}${await editLabel(l.outputVar, edit)}${await editText('outputVar', e.outputVar, edit)}`
}

// 원본 3978-4010행
const v2ReplaceString: EditorRenderer = async (editTrigger, edit) => {
    const l = edit.ctx.language.triggerInputLabels
    const e = fieldsOf(editTrigger)
    return html`${await editLabel(l.source, edit, undefined, 'plain')}${await editSelect('sourceType', e.sourceType, valueVarEntries(l), edit)}${await editText('source', e.source, edit)}${await editLabel(l.regex, edit, undefined, 'plain')}${await editSelect('regexType', e.regexType, valueVarEntries(l), edit)}${await editText('regex', e.regex, edit)}${await editLabel(l.resultFormat, edit, undefined, 'plain')}${await editSelect('resultType', e.resultType, valueVarEntries(l), edit)}${await editText('result', e.result, edit)}${await editLabel(l.replacement, edit, undefined, 'plain')}${await editSelect('replacementType', e.replacementType, valueVarEntries(l), edit)}${await editText('replacement', e.replacement, edit)}${await editLabel(l.flags, edit, undefined, 'plain')}${await editSelect('flagsType', e.flagsType, valueVarEntries(l), edit)}${await editText('flags', e.flags, edit)}${await editLabel(l.outputVar, edit)}${await editText('outputVar', e.outputVar, edit)}`
}

export const STRING_EDITORS: Record<string, EditorRenderer> = {
    v2RegexTest,
    v2ExtractRegex,
    v2GetCharAt,
    v2GetCharCount,
    v2ToLowerCase,
    v2ToUpperCase,
    v2SetCharAt,
    v2SplitString,
    v2ConcatString,
    v2ReplaceString,
}

// 이 파일이 맡는 종류(교차 확인이 이 목록으로 시험을 만든다).
export const STRING_TYPES: readonly string[] = Object.keys(STRING_EDITORS)
