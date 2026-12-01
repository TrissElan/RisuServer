// 원본: reference/src/lib/UI/GUI/NumberInput.svelte
//
// 쓰는 방법
// - value: 지금 값. 원본의 $bindable value 자리이다.
// - bind: 원본의 bind:value. 입력할 때마다(input 이벤트) 이 동작이 새 값(숫자, 칸이 비면 null)을 입력으로 받아 부모의 변수를 고친다.
// - onChange: 원본의 onChange(event) 콜백. change 이벤트에 이 동작이 입력 칸의 글(원본의 e.currentTarget.value)을 입력으로 받는다.
//   원본은 input 이벤트로 bind 가 먼저 값을 넣은 뒤 change 때 onChange 를 부른다. 서버판도 두 이벤트가 따로 간다.
// - 입력값이 서버로 가는 방식: input 은 data-delay 기본 150ms 로 모아 마지막 것만 보낸다. 입력 중에 서버 값으로 칸을 덮어쓰지 않는다(client/ 가 초점 있는 칸의 값을 지킨다).
import { NUMBER_INPUT_ACTION } from '../../../app/actions/UI/GUI/NumberInputActions'
import { acts, attr, classAttr, html, scopeClass } from '../../core'
import type { ActRef, Component } from '../../core'
import { refArg } from '../../core/refArg'

const SCOPE = scopeClass('lib/UI/GUI/NumberInput.svelte')

export interface NumberInputProps {
    min?: number
    max?: number
    size?: 'sm' | 'md' | 'lg'
    value?: number | null
    id?: string
    padding?: boolean
    marginBottom?: boolean
    fullwidth?: boolean
    fullh?: boolean
    bind?: ActRef
    onChange?: ActRef
    className?: string
    disabled?: boolean
    placeholder?: string
}

export const NumberInput: Component<NumberInputProps> = async (props) => {
    const {
        min, max, size = 'sm', value, id, padding = true, marginBottom = false, fullwidth = false, fullh = false, bind, onChange,
        className = '', disabled = false, placeholder,
    } = props
    const events = acts(
        bind && { name: NUMBER_INPUT_ACTION.input, event: 'input', value: 'self', args: { bind: refArg(bind) } },
        onChange && { name: NUMBER_INPUT_ACTION.change, event: 'change', value: 'self', args: { onChange: refArg(onChange) } },
    )
    return html`<input${classAttr('border border-darkborderc focus:border-borderc rounded-md shadow-xs bg-transparent numinput focus:ring-borderc focus:ring-2 focus:outline-hidden transition-colors duration-200' + ((className) ? (' ' + className) : '') + ' ' + SCOPE, {
        'text-sm': size === 'sm',
        'text-md': size === 'md',
        'text-lg': size === 'lg',
        'text-textcolor': !disabled,
        'text-textcolor2': disabled,
        'px-4': size === 'md' && padding,
        'py-2': size === 'md' && padding,
        'px-2': size === 'sm' && padding,
        'py-1': size === 'sm' && padding,
        'px-6': size === 'lg' && padding,
        'py-3': size === 'lg' && padding,
        'mb-4': marginBottom,
        'w-full': fullwidth,
        'h-full': fullh,
    })} type="number"${attr('min', min)}${attr('max', max)}${attr('id', id)}${attr('disabled', disabled, true)}${attr('value', value)}${attr('placeholder', placeholder)}${events}>`
}
