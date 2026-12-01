// 원본: reference/src/lib/UI/GUI/TextInput.svelte
import { act, attr, classAttr, html, scopeClass } from '../../core'
import type { ActRef, Component } from '../../core'

const SCOPE = scopeClass('lib/UI/GUI/TextInput.svelte')

export interface TextInputProps {
    size?: 'sm' | 'md' | 'lg' | 'xl'
    autocomplete?: 'on' | 'off'
    placeholder?: string
    // 현재 값. 원본의 bind:value 자리이다(아래 bind).
    value?: string
    id?: string
    padding?: boolean
    marginBottom?: boolean
    marginTop?: boolean
    // 원본의 bind:value. 값이 바뀔 때마다(input 이벤트) 이 동작이 새 값(input)을 받아 부모의 변수를 고친다.
    bind?: ActRef
    oninput?: ActRef
    onchange?: ActRef
    fullwidth?: boolean
    fullh?: boolean
    className?: string
    disabled?: boolean
    hideText?: boolean
    list?: string
}

export const TextInput: Component<TextInputProps> = async (props) => {
    const {
        size = 'md', autocomplete = 'off', placeholder = '', value, id, padding = true, marginBottom = false, marginTop = false,
        bind, oninput, onchange, fullwidth = false, fullh = false, className = '', disabled = false, hideText = false, list,
    } = props
    const base = 'border border-darkborderc peer focus:border-borderc rounded-md shadow-xs text-textcolor bg-transparent focus:ring-borderc focus:ring-2 focus:outline-hidden transition-colors duration-200' + ((className) ? (' ' + className) : '') + ' ' + SCOPE
    const directives = {
        'text-sm': size === 'sm',
        'text-md': size === 'md',
        'text-lg': size === 'lg',
        'text-xl': size === 'xl',
        'px-4': size === 'md' && padding,
        'py-2': size === 'md' && padding,
        'px-2': size === 'sm' && padding,
        'py-1': size === 'sm' && padding,
        'px-6': size === 'lg' || size === 'xl' && padding,
        'py-3': size === 'lg' || size === 'xl' && padding,
        'mb-4': marginBottom,
        'mt-4': marginTop,
        'w-full': fullwidth,
        'h-full': fullh,
        'text-textcolor2': disabled,
    }
    // 원본에서 bind:value 가 input 이벤트로 먼저 값을 넣고 oninput 이 이어서 돈다. 같은 이벤트에 동작은 하나이므로 둘 중 하나만 받는다.
    if (bind && oninput) {
        throw new Error('TextInput: bind 와 oninput 을 함께 줄 수 없다')
    }
    const inputSpec = bind ?? oninput
    const events = html`${inputSpec ? act({ ...inputSpec, event: 'input', value: 'self' }) : ''}${onchange ? act({ ...onchange, event: 'change', value: 'self' }) : ''}`
    if (hideText) {
        return html`<input${classAttr(base, directives)} autocomplete="new-password"${attr('placeholder', placeholder)}${attr('id', id)} type="password"${attr('value', value)}${attr('disabled', disabled, true)}${attr('list', list)}${events}>`
    }
    return html`<input${classAttr(base, directives)}${attr('list', list)}${attr('autocomplete', autocomplete)}${attr('placeholder', placeholder)}${attr('id', id)} type="text"${attr('value', value)}${attr('disabled', disabled, true)}${events}>`
}
