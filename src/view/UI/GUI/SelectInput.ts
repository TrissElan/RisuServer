// 원본: reference/src/lib/UI/GUI/SelectInput.svelte
import { act, classAttr, html } from '../../core'
import type { ActRef, Component, Html } from '../../core'

export interface SelectInputProps {
    value: string | number
    className?: string
    size?: 'sm' | 'md' | 'lg' | 'xl'
    children?: Html
    // 원본의 bind:value 자리. 값이 바뀌면 이 동작이 새 값(input)을 받아 부모의 변수를 고친다.
    bind?: ActRef
    // 원본의 onchange 콜백
    onchange?: ActRef
}

export const SelectInput: Component<SelectInputProps> = async ({ className = '', size = 'md', children, bind, onchange }) => {
    const base = 'risu-select border border-darkborderc focus:border-borderc rounded-md shadow-xs text-textcolor bg-transparent focus:ring-borderc focus:ring-2 focus:outline-hidden transition-colors duration-200' + ((className) ? (' ' + className) : '')
    // bind 와 onchange 는 같은 change 이벤트라 한 요소에 동작을 둘 달 수 없다. 둘 다 필요하면 부모가 동작 하나 안에서 둘을 처리한다.
    if (bind && onchange) {
        throw new Error('SelectInput: bind 와 onchange 를 함께 줄 수 없다')
    }
    const target = bind ?? onchange
    const spec = target ? { ...target, event: 'change', value: 'self' as const } : null
    return html`<select${classAttr(base, {
        'text-sm': size === 'sm',
        'text-md': size === 'md',
        'text-lg': size === 'lg',
        'text-xl': size === 'xl',
        'px-4': size === 'md',
        'py-2': size === 'md',
        'px-2': size === 'sm',
        'py-1': size === 'sm',
        'px-6': size === 'lg',
        'py-3': size === 'lg',
    })}${spec ? act(spec) : ''}>${children}</select>`
}
