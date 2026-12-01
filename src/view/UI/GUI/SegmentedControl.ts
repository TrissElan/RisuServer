// 원본: reference/src/lib/UI/GUI/SegmentedControl.svelte
//
// 쓰는 방법: value 는 지금 고른 값, options 는 { value, label } 목록, bind 는 원본의 bind:value(단추를 누르면 이 동작이 그 단추의 value 를 입력으로 받는다).
//
// 활성 단추 밑의 밝은 칸(원본 25-62행의 updateIndicator 와 70-74행의 style={indicatorStyle})은 브라우저가 한다: 컨테이너의 render 이벤트(그려질 때마다)에
//   data-client="segmented-indicator" 를 달아 활성 단추를 재서 칸의 style(transform, width)을 정한다. 처음 한 번은 no-transition 을 붙였다가 다음 프레임에 뗀다.
//   그래서 칸의 class 는 그린 직후의 모습(no-transition 없음)으로 쓴다. 원본은 값(activeIndex)이 바뀔 때만 다시 재지만 서버판은 영역이 다시 그려질 때마다 잰다(같은 결과이다).
//   원본은 창 크기가 바뀌어도 다시 재지 않으므로 winresize 는 달지 않는다.
import { SEGMENTED_CONTROL_ACTION } from '../../../app/actions/UI/GUI/SegmentedControlActions'
import { act, av, classAttr, each, html, item, scopeClass } from '../../core'
import type { ActRef, Component } from '../../core'
import { refArg } from '../../core/refArg'

const SCOPE = scopeClass('lib/UI/GUI/SegmentedControl.svelte')

export interface SegmentOption {
    value: string | number
    label: string
}

export interface SegmentedControlProps {
    value?: string | number
    options?: SegmentOption[]
    size?: 'sm' | 'md' | 'lg'
    className?: string
    bind?: ActRef
}

export const SegmentedControl: Component<SegmentedControlProps> = async (props) => {
    const { value, options = [], size = 'md', className = '', bind } = props
    return html`<div class="${av('segmented-control-container ' + className + ' ' + SCOPE)}"${act({ name: '', event: 'render', client: 'segmented-indicator' })}><div class="segmented-indicator ${SCOPE}"></div>${each(options, (opt) => html`<button${item(opt.value)} data-segment-btn="" type="button"${classAttr('segmented-btn ' + SCOPE, {
        'segmented-btn-active': opt.value === value,
        'text-xs': size === 'sm',
        'text-sm': size === 'md',
        'text-base': size === 'lg',
        'px-2': size === 'sm',
        'py-1': size === 'sm',
        'px-4': size === 'md',
        'py-2': size === 'md',
        'px-6': size === 'lg',
        'py-3': size === 'lg',
    })}${bind ? act({ name: SEGMENTED_CONTROL_ACTION.select, args: { bind: refArg(bind), value: opt.value } }) : ''}>${opt.label}</button>`)}</div>`
}
