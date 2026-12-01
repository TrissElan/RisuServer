// 원본: reference/src/lib/UI/GUI/OptionInput.svelte
// 원본은 <select bind:value> 안에 있을 때 svelte 가 value 가 같은 option 에 selected 를 붙여 준다(서버 렌더의 select_value).
// 서버판은 그 select 의 값을 아는 부모가 bound 로 알려 준다(svelte 가 붙이는 selected 는 속성 맨 끝에 온다).
// selected prop 은 원본의 <option selected={selected}> 자리이다(value 다음).
import { attr, html } from '../../core'
import type { Component, Html } from '../../core'

export interface OptionInputProps {
    value: string | number
    selected?: boolean
    // 부모 <select bind:value> 의 값이 이 option 의 value 와 같다
    bound?: boolean
    children?: Html
}

export const OptionInput: Component<OptionInputProps> = async ({ value, selected = false, bound = false, children }) => {
    return html`<option${attr('value', value)}${attr('selected', selected, true)} class="bg-darkbg appearance-none"${attr('selected', bound && !selected, true)}>${children}</option>`
}
