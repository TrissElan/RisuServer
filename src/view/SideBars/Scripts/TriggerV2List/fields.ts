// TriggerV2List 편집 칸의 공용 위젯. 원본 reference/src/lib/SideBars/Scripts/TriggerV2List.svelte 의
// TextInput/TextAreaInput/SelectInput/OptionInput/CheckInput/Help 를 editTrigger 의 필드에 묶는다.
//
// 원본은 bind:value={editTrigger.<field>} 로 지역 상태를 직접 고쳤다. 서버판은 그 자리를 동작으로 바꾼다:
//   setEditField   인자 { locator, type, field } — editTrigger[field] 를 입력값으로 고친다.
//   setIfCondition 인자 { locator, type } — condition 을 고치고, '≡' 이면 target='true', targetType='value' 로 맞춘다(원본 3025-3032행).
//   setAddElse     인자 { locator } — addElse 를 입력값(참/거짓)으로 고친다.
// 이 동작들은 Worker A 가 TriggerV2ListActions 에 등록한다. 화면은 이름과 인자만 단다.
import { TRIGGER_V2_LIST_ACTION as A } from '../../../../app/actions/SideBars/Scripts/TriggerV2ListActions'
import type { TriggerV2ListLocator } from '../../../../app/actions/SideBars/Scripts/TriggerV2List/state'
import type { triggerscript, triggerEffectV2 } from '../../../../domain/script'
import type { LanguageTable } from '../../../../shared/lang'
import { attr, html } from '../../../core'
import type { Html, ViewContext } from '../../../core'
import { Help } from '../../../Others/Help'
import { CheckInput } from '../../../UI/GUI/CheckInput'
import { OptionInput } from '../../../UI/GUI/OptionInput'
import { SelectInput } from '../../../UI/GUI/SelectInput'
import { TextAreaInput } from '../../../UI/GUI/TextAreaInput'
import { TextInput } from '../../../UI/GUI/TextInput'

// 편집 칸 하나를 그리는 데 함께 필요한 값(화면 컨텍스트, 이 목록의 DB 자리, 지금 편집 중인 이펙트 종류).
// type 은 setEditField·setIfCondition 동작이 편집 중인 이펙트 종류를 검사하는 데 쓴다(원본은 editTrigger.type 을 직접 읽었다).
export interface EditContext {
    ctx: ViewContext
    locator: TriggerV2ListLocator
    type: string
    // 원본의 지역 상태 addElse(편집 중인 v2If·v2IfAdvanced 의 else 블록 여부). CheckInput 이 읽는다.
    addElse: boolean
}

// 이펙트 종류 하나의 편집 칸을 그리는 함수. value 는 이 목록의 트리거 배열(v2RunTrigger 의 선택지에 쓴다).
export type EditorRenderer = (editTrigger: triggerEffectV2, edit: EditContext, value: readonly triggerscript[]) => Promise<Html>

// 편집 칸은 자기 종류의 필드만 읽는다. dispatch 가 종류로 함수를 고르므로 여기서는 필드 이름으로 읽는다.
export function fieldsOf(editTrigger: triggerEffectV2): Record<string, unknown> {
    return editTrigger as unknown as Record<string, unknown>
}

// 원본의 이름표 span. 원본은 자리마다 class 가 다르다:
//   'block'     <span class="block text-textcolor">   (대부분)
//   'plain'     <span>                                (v2ShowAlert·v2RunLLM·v2CutChat 등)
//   'blockText' <span class="block text text-textcolor"> (v2If 조건, v2Random)
// helpKey 가 있으면 뒤에 <Help/> 를 붙인다(원본 3625, 3852, 3970행).
export type LabelVariant = 'block' | 'plain' | 'blockText'

export async function editLabel(text: string, edit: EditContext, helpKey?: keyof LanguageTable['help'], variant: LabelVariant = 'block'): Promise<Html> {
    const cls = variant === 'plain' ? null : variant === 'blockText' ? 'block text text-textcolor' : 'block text-textcolor'
    if (helpKey === undefined) {
        return html`<span${attr('class', cls)}>${text}</span>`
    }
    const help = await Help({ key: helpKey }, edit.ctx)
    return html`<span${attr('class', cls)}>${text} ${help}</span>`
}

// 원본의 <TextInput bind:value={editTrigger.<field>} />
export async function editText(field: string, value: unknown, edit: EditContext): Promise<Html> {
    return TextInput({ value: value === undefined || value === null ? '' : String(value), bind: { name: A.setEditField, args: { locator: edit.locator, type: edit.type, field } } }, edit.ctx)
}

// 원본의 <TextAreaInput highlight bind:value={editTrigger.<field>} />. highlight 가 false 면 원본의 <TextAreaInput bind:value> (로어북 content).
export async function editTextArea(field: string, value: unknown, edit: EditContext, highlight = true): Promise<Html> {
    return TextAreaInput({ highlight, value: value === undefined || value === null ? '' : String(value), bind: { name: A.setEditField, args: { locator: edit.locator, type: edit.type, field } } }, edit.ctx)
}

// 원본의 <SelectInput bind:value={editTrigger.<field>}>...</SelectInput>
export async function editSelect(
    field: string,
    value: unknown,
    entries: readonly (readonly [string | number, string])[],
    edit: EditContext,
): Promise<Html> {
    const options: Html[] = []
    for (const [optionValue, label] of entries) {
        options.push(await OptionInput({ value: optionValue, bound: optionValue === value, children: html`${label}` }, edit.ctx))
    }
    return SelectInput({ value: value === undefined || value === null ? '' : (value as string | number), bind: { name: A.setEditField, args: { locator: edit.locator, type: edit.type, field } }, children: html`${options}` }, edit.ctx)
}

// 원본의 <SelectInput bind:value={editTrigger.condition} onchange={...}>...</SelectInput>.
// bind 와 onchange 가 같은 change 이벤트라 동작 하나(setIfCondition)가 둘을 함께 한다.
export async function editCondition(
    value: unknown,
    entries: readonly (readonly [string, string])[],
    edit: EditContext,
): Promise<Html> {
    const options: Html[] = []
    for (const [optionValue, label] of entries) {
        options.push(await OptionInput({ value: optionValue, bound: optionValue === value, children: html`${label}` }, edit.ctx))
    }
    return SelectInput({ value: value === undefined || value === null ? '' : String(value), bind: { name: A.setIfCondition, args: { locator: edit.locator, type: edit.type } }, children: html`${options}` }, edit.ctx)
}

// 원본의 <CheckInput bind:check={editTrigger.<field>} name={...} className="mt-4" />.
// className 은 원본이 className 을 주지 않는 자리(v2RunLLM streaming)에 '' 로 준다.
export async function editCheck(field: string, check: unknown, name: string, edit: EditContext, className = 'mt-4'): Promise<Html> {
    return CheckInput({ check: check === true, bind: { name: A.setEditField, args: { locator: edit.locator, type: edit.type, field } }, name, className }, edit.ctx)
}

// 원본의 <CheckInput bind:check={addElse} name={...} className="mt-4" />
export async function editAddElse(check: boolean, name: string, edit: EditContext): Promise<Html> {
    return CheckInput({ check, bind: { name: A.setAddElse, args: { locator: edit.locator } }, name, className: 'mt-4' }, edit.ctx)
}

// 원본의 <Help key={...} />
export async function editHelp(key: keyof LanguageTable['help'], edit: EditContext): Promise<Html> {
    return Help({ key }, edit.ctx)
}

// 원본의 value/var 선택지(SelectInput). 이름표는 언어 표의 triggerInputLabels.value/var.
export function valueVarEntries(l: LanguageTable['triggerInputLabels']): [string, string][] {
    return [['value', l.value], ['var', l.var]]
}
