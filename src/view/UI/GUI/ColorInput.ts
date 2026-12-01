// 원본: reference/src/lib/UI/GUI/ColorInput.svelte
//
// 쓰는 방법
// - value: 지금 색. 원본의 $bindable value 자리이다.
// - nullable: 원본은 ColorPicker 에 그대로 넘긴다. 브라우저 기본 색 고르기는 "색 없음"을 나타내지 못하므로, 참이면 <input> 뒤에 비우는 단추(X 아이콘)를 둔다. 단추를 누르면 clear 동작이 bind 와 oninput 에 null 을 준다.
// - nullColor: 값이 null 일 때 칸에 보일 색('#rrggbb' 모양만 받는다. 없거나 모양이 틀리면 '#000000'). 부르는 쪽이 정한다(예: 원본 colorscheme.ts 의 FontColorQuote1 ?? '#8BE9FD').
//   값이 undefined 이면 원본의 $bindable 기본값 '#000000' 과 같게 nullColor 를 쓰지 않는다.
// - bind: 원본의 bind:value. 색이 바뀌면 이 동작이 새 색 글을 입력으로 받아 부모의 변수를 고친다.
// - oninput: 원본의 oninput 콜백. bind 를 부른 뒤 같은 이벤트에서 입력 없이 불린다.
// - 원본과의 차이(AGENTS.md 원본과 다르게 가는 것 > 바꾸는 기능 > 색 고르기 칸): ColorPicker 자리에 브라우저 기본 색 고르기 <input type="color"> 를 그린다.
//   - 칸에는 지금 값과 같은 색의 '#rrggbb' 를 보인다(세 자리·네 자리·여덟 자리 hex 를 바꾼다). null 은 nullColor, 그 밖에 바꿀 수 없는 값(undefined, 빈 값, 색 이름 등)은 '#000000' 이다.
//   - 비우는 단추에는 글과 title 을 달지 않는다. 언어 표(src/shared/lang/en.ts)의 'remove'(Remove, 목록에서 지우기), 'reset'(Reset, 데이터·프롬프트 되돌리기), 'none'(None, 고르는 칸의 이름)은 '이 칸을 비운다' 와 뜻이 꼭 맞지 않아 X 아이콘만 둔다.
//   - 값이 이미 null 일 때 원본 라이브러리가 어떻게 보이는지 알 수 없어 단추를 disabled 로 둔다.
//   - 값에 투명도(네 자리 hex 의 끝 한 자리, 여덟 자리 hex 의 끝 두 자리)가 붙어 있으면 그 두 자리를 동작 인자 alpha 로 실어 보내, 색을 바꿀 때 부모에게 가는 값에 그대로 붙인다.
//   - 값이 바뀌는 때는 input 이벤트이다. 원본 ColorPicker 도 색을 끄는 동안 계속 onInput 을 부르고 bind 를 고친다(라이브러리가 설치돼 있지 않아 직접 읽지 못했다. 알고 있는 동작이다).
import { COLOR_INPUT_ACTION } from '../../../app/actions/UI/GUI/ColorInputActions'
import { act, html, icon, scopeClass } from '../../core'
import type { ActRef, Component, Html } from '../../core'
import { refArg } from '../../core/refArg'

const SCOPE = scopeClass('lib/UI/GUI/ColorInput.svelte')

export interface ColorInputProps {
    value?: string | null
    nullable?: boolean
    // 값이 null 일 때 칸에 보일 색('#rrggbb')
    nullColor?: string
    // 원본의 oninput 콜백
    oninput?: ActRef
    // 원본의 bind:value
    bind?: ActRef
}

const HEX6 = /^#[0-9a-fA-F]{6}$/
const HEX = /^#([0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/

// 지금 값을 '#rrggbb' 와 투명도 두 자리(없으면 null)로 가른다.
function splitColor(value: string | null | undefined): { rgb: string, alpha: string | null } {
    if (typeof value !== 'string' || !HEX.test(value)) {
        return { rgb: '#000000', alpha: null }
    }
    let hex = value.slice(1).toLowerCase()
    if (hex.length <= 4) {
        hex = [...hex].map((ch) => ch + ch).join('')
    }
    return { rgb: '#' + hex.slice(0, 6), alpha: hex.length === 8 ? hex.slice(6) : null }
}

export const ColorInput: Component<ColorInputProps> = async (props) => {
    const { value, nullable, nullColor, oninput, bind } = props
    const { rgb, alpha } = value === null
        ? { rgb: typeof nullColor === 'string' && HEX6.test(nullColor) ? nullColor.toLowerCase() : '#000000', alpha: null }
        : splitColor(value)
    const events = bind || oninput
        ? act({ name: COLOR_INPUT_ACTION.input, event: 'input', value: 'self', args: { bind: refArg(bind), oninput: refArg(oninput), alpha } })
        : ''
    let clearButton: Html | '' = ''
    if (nullable) {
        const clearEvents = bind || oninput
            ? act({ name: COLOR_INPUT_ACTION.clear, args: { bind: refArg(bind), oninput: refArg(oninput) } })
            : ''
        clearButton = html`<button type="button"${value === null ? ' disabled' : ''}${clearEvents}>${icon('X', { size: 16 })}</button>`
    }
    return html`<div class="cl rounded-full bg-white ${SCOPE}"><input type="color" value="${rgb}"${events}>${clearButton}</div>`
}
