// 원본: reference/src/lib/UI/GUI/CheckInput.svelte
//
// 쓰는 방법
// - check: 지금 체크 여부. 원본의 $bindable check 자리이다.
// - bind: 원본의 bind:check. 체크가 바뀌면 이 동작이 새 값(true/false)을 입력으로 받아 부모의 변수를 고친다.
// - onChange: 원본의 onChange(check) 콜백. 같은 입력(true/false)을 받는다. bind 와 함께 줄 수 있다(bind 가 먼저 불린다. 원본도 bind 로 값을 먼저 넣고 onChange 를 부른다).
// - children: 원본의 {@render children?.()}. 이미 그려진 Html.
// - 입력이 서버로 가는 방식: change 이벤트에 체크 여부(data-val="checked")를 실어 보낸다. 원본과 같은 이벤트이다.
// - 원본과의 차이: bind 도 onChange 도 주지 않은 체크 칸은 눌러도 서버에 아무것도 가지 않는다. 원본은 $bindable 을 부모가 묶지 않아도 칸 안에 눌린 상태를 기억했다.
import { CHECK_INPUT_ACTION } from '../../../app/actions/UI/GUI/CheckInputActions'
import { act, attr, av, classAttr, html } from '../../core'
import type { ActRef, Component, Html } from '../../core'
import { refArg } from '../../core/refArg'

export interface CheckInputProps {
    check?: boolean
    bind?: ActRef
    onChange?: ActRef
    margin?: boolean
    name?: string
    hiddenName?: boolean
    reverse?: boolean
    className?: string
    grayText?: boolean
    children?: Html
}

export const CheckInput: Component<CheckInputProps> = async (props) => {
    const { check, bind, onChange, margin = true, name = '', hiddenName = false, reverse = false, className = '', grayText = false, children } = props
    const aria = `${name} ${check ? 'abled' : 'disabled'}`
    const label = html`<span>${name} ${children}</span>`
    const change = bind || onChange
        ? act({ name: CHECK_INPUT_ACTION.change, event: 'change', value: 'checked', args: { bind: refArg(bind), onChange: refArg(onChange) } })
        : ''
    return html`<label${classAttr('flex items-center gap-2 cursor-pointer' + (className ? ' ' + className : '') + (grayText ? ' text-textcolor2' : ' text-textcolor'), { 'mr-2': margin })} aria-describedby="${av(aria)}" aria-labelledby="${av(aria)}">${reverse ? label : ''}<input class="hidden" type="checkbox"${attr('alt', name)}${attr('checked', check, true)}${change} aria-describedby="${av(aria)}" aria-labelledby="${av(aria)}"><span class="w-5 h-5 min-w-5 min-h-5 rounded-md border-2 border-darkborderc flex justify-center items-center ${check ? 'bg-darkborderc' : 'bg-darkbutton'} transition-colors duration-200" aria-hidden="true" aria-describedby="${av(aria)}" aria-labelledby="${av(aria)}">${check ? html`<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="white" class="w-3 h-3" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7"/></svg>` : ''}</span>${!hiddenName && !reverse ? label : ''}</label>`
}
