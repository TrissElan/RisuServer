// 원본: reference/src/lib/UI/GUI/SliderInput.svelte
//
// 쓰는 방법
// - value: 지금 값(-1000 이나 undefined 는 '끔'). bind: 원본의 bind:value. 값이 바뀌면 이 동작이 새 값(숫자)을 입력으로 받는다.
// - onchange: 원본의 onchange 콜백. 원본에서 이 콜백은 disableable 의 체크 칸을 눌렀을 때만 불린다(끌거나 키를 눌러 값이 바뀔 때는 불리지 않는다). 서버판도 같다.
// - 입력이 서버로 가는 방식: 슬라이더에 포커스가 있을 때 keydown(방향키, Home, End)만 data-key 로 걸러 보낸다(data-fields="key"). 같은 키가 눌릴 때 prevent 한다(원본 142행).
//
// 끌기(원본 37-55행): onpointerdown 과 onpointermove 가 changeValue 를 부른다. 두 이벤트에 pointer 동작을 달고, 이벤트의 clientX(data-fields)와
//   슬라이더 요소의 left·width(data-measure="self")를 함께 보낸다. 값 계산은 서버 동작이 원본 식 그대로 한다. 원본의 mouseDown 은 pointermove 의 data-buttons=1
//   (왼쪽 단추가 눌려 있을 때만)로 대신한다. pointerup·pointerleave 의 mouseDown = false 는 달지 않는다(눌린 단추가 없으면 움직임을 보내지 않는다).
// 서버판의 차이(원본과 다른 것 — 보고함)
// - 단추를 누른 채 요소 밖으로 나갔다가 다시 들어오면 원본은 pointerleave 로 끌기가 끝나 있지만 서버판은 이어진다.
// - 끌고 있는 동안의 값 글자(displayText)는 원본이 화면에서 바로 바꾸지만, 서버판은 값이 서버를 한 번 돌아와야 바뀐다(pointermove 마다 왕복한다. 앞 요청이 끝나기 전의 움직임은 마지막 하나만 보낸다).
// - 키를 누를 때의 계산은 그릴 때의 value 를 기준으로 한다. 키를 연달아 눌러 화면이 바뀌기 전에 다음 키가 오면 그 키도 같은 기준값에서 계산한다(원본은 매번 최신 value).
import { SLIDER_INPUT_ACTION } from '../../../app/actions/UI/GUI/SliderInputActions'
import { act, attr, classAttr, html, styleAttr, when } from '../../core'
import type { ActRef, Component } from '../../core'
import { CheckInput } from './CheckInput'
import { argsWithout, refArg } from '../../core/refArg'

export interface SliderInputProps {
    min?: number
    max?: number
    value?: number | null
    marginBottom?: boolean
    step?: number
    fixed?: number
    multiple?: number
    disableable?: boolean
    customText?: string
    bind?: ActRef
    onchange?: ActRef
}

// 원본 SliderInput.svelte:132-146 의 handleKeydown 이 다루는 키(그 밖의 키는 return 하므로 막지 않는다). 원본은 bind 가 없어도(value 가 지역 값이어도) 이 키에서 preventDefault 를 부른다.
const SLIDER_KEYS = ['ArrowLeft', 'ArrowDown', 'ArrowRight', 'ArrowUp', 'Home', 'End']

export const SliderInput: Component<SliderInputProps> = async (props, ctx) => {
    const { min, max, value, marginBottom = false, step = 1, fixed = 0, multiple = 1, disableable = false, customText, bind, onchange } = props
    const isDisabled = value === -1000 || value === undefined
    const sliderValue = (isDisabled ? min : value) as number
    const sliderPercent = (sliderValue - (min as number)) / ((max as number) - (min as number)) * 100
    const displayText = customText === undefined ? (isDisabled ? ctx.language.disabled : ((value as number) * multiple).toFixed(fixed)) : customText
    // 키 동작의 인자: 그릴 때의 값. 값이 없으면(undefined) 키가 빠진다.
    const rangeArgs = argsWithout({ bind: refArg(bind), min, max, step, value })
    const check = disableable
        ? await CheckInput({
            check: value !== -1000 && value !== undefined,
            margin: false,
            onChange: { name: SLIDER_INPUT_ACTION.toggle, args: argsWithout({ bind: refArg(bind), onchange: refArg(onchange), min }) },
        }, ctx)
        : null
    return html`<div${classAttr('w-full flex', { 'mb-4': marginBottom })}>${when(disableable, () => html`<div class="relative h-8 border-darkborderc border rounded-full cursor-pointer rounded-r-none border-r-0 flex justify-center items-center pl-2">${check}</div>`)}<div role="slider" tabindex="0"${attr('aria-valuemin', min)}${attr('aria-valuemax', max)}${attr('aria-valuenow', sliderValue)}${attr('aria-valuetext', displayText)}${classAttr('relative w-full h-8 border-darkborderc border rounded-full cursor-pointer', { 'rounded-l-none': disableable })}${styleAttr(undefined, {
        background: `linear-gradient(to right, var(--risu-theme-darkbutton) 0%, var(--risu-theme-darkbutton) ${sliderPercent}%, var(--risu-theme-darkbg) ${sliderPercent}%, var(--risu-theme-darkbg) 100%)`,
    })}${bind ? act({ name: SLIDER_INPUT_ACTION.pointer, event: 'pointerdown', args: rangeArgs, fields: ['clientX'], measure: ['self'] }) : ''}${bind ? act({ name: SLIDER_INPUT_ACTION.pointer, event: 'pointermove', args: rangeArgs, fields: ['clientX'], measure: ['self'], buttons: 1 }) : ''}${bind ? act({ name: SLIDER_INPUT_ACTION.key, event: 'keydown', args: rangeArgs, fields: ['key'], keys: SLIDER_KEYS, prevent: true }) : act({ name: '', event: 'keydown', keys: SLIDER_KEYS, prevent: true })}><span class="absolute top-0 left-4 h-8 rounded-full items-center justify-center flex text-textcolor text-sm">${displayText}</span></div></div>`
}
