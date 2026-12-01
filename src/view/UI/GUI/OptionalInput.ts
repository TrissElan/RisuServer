// 원본: reference/src/lib/UI/GUI/OptionalInput.svelte
//
// 쓰는 방법: value 는 지금 값(null·undefined 면 '기본값 사용'), bind 는 원본의 bind:value(값이 바뀌면 이 동작이 새 값 — 글, 숫자, true/false, 또는 null — 을 입력으로 받는다).
// 글 칸과 숫자 칸은 부모의 bind 동작을 그대로 받아 직접 부른다. 체크 칸과 True·False 단추는 이 위젯의 동작이다(app/actions/UI/GUI/OptionalInputActions.ts).
import { OPTIONAL_INPUT_ACTION } from '../../../app/actions/UI/GUI/OptionalInputActions'
import { act, classAttr, html } from '../../core'
import type { ActRef, Component } from '../../core'
import { CheckInput } from './CheckInput'
import { NumberInput } from './NumberInput'
import { refArg } from '../../core/refArg'
import { TextInput } from './TextInput'

export interface OptionalInputProps {
    value?: string | number | boolean | null
    bind?: ActRef
    numberMode?: boolean
    boolMode?: boolean
    marginBottom?: boolean
}

export const OptionalInput: Component<OptionalInputProps> = async (props, ctx) => {
    const { value, bind, numberMode = false, boolMode = false, marginBottom = false } = props
    const isNull = value === null || value === undefined
    const check = await CheckInput({
        hiddenName: true,
        check: !isNull,
        onChange: { name: OPTIONAL_INPUT_ACTION.toggleNull, args: { bind: refArg(bind), numberMode, boolMode, isNull } },
    }, ctx)
    let field
    if (isNull) {
        field = await TextInput({ value: 'Using default', className: 'flex-1', disabled: true }, ctx)
    } else if (typeof value === 'string') {
        field = await TextInput({ value, className: 'flex-1', bind }, ctx)
    } else if (typeof value === 'number') {
        field = await NumberInput({ value, className: 'flex-1', bind }, ctx)
    } else if (typeof value === 'boolean') {
        const toggle = act({ name: OPTIONAL_INPUT_ACTION.valToggle, args: { bind: refArg(bind), value } })
        field = html`<button${classAttr('px-2 py-2 border border-darkborderc flex-1', { 'text-textcolor2': !value })}${toggle}>True</button><button${classAttr('px-2 py-2 border border-darkborderc flex-1', { 'text-textcolor2': value })}${toggle}>False</button>`
    } else {
        field = await TextInput({ value: 'Using default', className: 'flex-1', disabled: true }, ctx)
    }
    return html`<div${classAttr('flex items-center justify-center', { 'mb-4': marginBottom })}><div class="flex justify-center items-center border-darkborderc rounded-l-md rounded-t-md rounded-b-md border h-full">${check}</div>${field}</div>`
}
