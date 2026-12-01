// 원본: reference/src/lib/UI/GUI/TextAreaInput.svelte
//
// 옮긴 방식
// - $bindable 인 value 는 값(value)과 동작 참조(bind)로 받는다. 입력이 오면 bind 동작이 새 값(input)을 받아 부모의 변수를 고친다.
// - onInput, onchange 콜백은 동작 참조이다. 부모가 같은 이벤트 뒤에 할 일을 동작 하나로 준다.
// - 원본의 inpa(입력 횟수 세기, optimaizedInput 일 때 12번째 입력마다 값을 넘긴다)는 이 컴포넌트의 지역 상태이다. 입력 칸마다 달라야 하므로 instance 를 준다.
//   instance 는 서버만 쓰는 prop 이다(원본 prop 이 아님). 한 부모 안에서 입력 칸마다 다른 값을 준다.
// - 부수 효과의 행선지(원본 → 여기)
//   onMount(highlighter(...)), onDestroy(removeHighlight), $effect.pre(highlightChange)  → 브라우저 일: contenteditable 요소의 data-client-render="textarea-highlight"
//   autoComplete(), insertContent(), hideAutoComplete(), handleKeyDown 의 DOM 조작, insertTextAtSelection → 브라우저 일: data-client verb textarea-autocomplete, textarea-keydown, textarea-hide-autocomplete
//   자동완성 목록(autocompleteContents)과 선택 칸(selectingAutoComplete)은 브라우저 DOM 상태이다. 서버는 빈 목록을 그린다(원본의 첫 그리기와 같다).
//   목록 div 에는 data-morph-skip 을 달아, 영역이 다시 그려져도 브라우저가 채운 style·단추를 고치지 않는다.
//   textarea 의 단축키·길게 누르기로 여는 팝업 편집창과 그 값 되돌려받기 → 동작(src/app/session/textAreaInputActions.ts)
import { ACTION_ATTRS, act, acts, attr, classAttr, html } from '../../core'
import type { ActRef, Component, Html } from '../../core'

export const TEXTAREA_ACTION = {
    input: 'lib/UI/GUI/TextAreaInput.svelte#input',
    change: 'lib/UI/GUI/TextAreaInput.svelte#change',
    popupKey: 'lib/UI/GUI/TextAreaInput.svelte#popupKey',
    popupContext: 'lib/UI/GUI/TextAreaInput.svelte#popupContext',
    richInput: 'lib/UI/GUI/TextAreaInput.svelte#richInput',
    richKeydown: 'lib/UI/GUI/TextAreaInput.svelte#richKeydown',
    richChange: 'lib/UI/GUI/TextAreaInput.svelte#richChange',
} as const

export interface TextAreaInputProps {
    size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl' | 'default'
    autocomplete?: 'on' | 'off'
    placeholder?: string
    value?: string
    // 원본의 bind:value. 값이 정해질 때 이 동작이 새 값(input)을 받는다.
    bind?: ActRef
    id?: string
    padding?: boolean
    margin?: 'none' | 'top' | 'bottom' | 'both'
    // 원본의 onInput 콜백
    onInput?: ActRef
    fullwidth?: boolean
    height?: '20' | '24' | '28' | '32' | '36' | 'full' | 'default'
    className?: string
    optimaizedInput?: boolean
    highlight?: boolean
    // 원본의 onchange 콜백
    onchange?: ActRef
    popupLanguage?: string
    // 서버만 쓰는 값: 입력 칸마다 다른 식별자
    instance?: string
}

export const TextAreaInput: Component<TextAreaInputProps> = async (props, ctx) => {
    const {
        size = 'default', autocomplete = 'off', placeholder = '', value, bind, id, padding = true, margin = 'none', onInput, fullwidth = false,
        height = 'default', className = '', optimaizedInput = true, highlight = false, onchange, popupLanguage = 'markdown', instance = id ?? 'default',
    } = props
    const textAreaSize = ctx.stores.textAreaSize.get()
    const textAreaTextSize = ctx.stores.textAreaTextSize.get()
    const db = ctx.getDatabase()

    const base = 'border border-darkborderc relative n-scroll focus-within:border-borderc rounded-md shadow-xs text-textcolor bg-transparent focus-within:ring-borderc focus-within:ring-2 focus-within:outline-hidden transition-colors duration-200 z-20 focus-within:z-40' + ((className) ? (' ' + className) : '')
    const rootClass = classAttr(base, {
        'text-sm': size === 'sm' || (size === 'default' && textAreaTextSize === 1),
        'text-md': size === 'md' || (size === 'default' && textAreaTextSize === 2),
        'text-lg': size === 'lg' || (size === 'default' && textAreaTextSize === 3),
        'text-xl': size === 'xl',
        'text-xs': size === 'xs' || (size === 'default' && textAreaTextSize === 0),
        'w-full': fullwidth,
        'h-20': height === '20' || (height === 'default' && textAreaSize === -5),
        'h-24': height === '24' || (height === 'default' && textAreaSize === -4),
        'h-28': height === '28' || (height === 'default' && textAreaSize === -3),
        'h-32': height === '32' || (height === 'default' && textAreaSize === -2),
        'h-36': height === '36' || (height === 'default' && textAreaSize === -1),
        'h-40': height === 'default' && textAreaSize === 0,
        'h-44': height === 'default' && textAreaSize === 1,
        'h-48': height === 'default' && textAreaSize === 2,
        'h-52': height === 'default' && textAreaSize === 3,
        'h-56': height === 'default' && textAreaSize === 4,
        'h-60': height === 'default' && textAreaSize === 5,
        'h-full': height === 'full',
        'min-h-20': height === '20' || (height === 'default' && textAreaSize === -5),
        'min-h-24': height === '24' || (height === 'default' && textAreaSize === -4),
        'min-h-28': height === '28' || (height === 'default' && textAreaSize === -3),
        'min-h-32': height === '32' || (height === 'default' && textAreaSize === -2),
        'min-h-36': height === '36' || (height === 'default' && textAreaSize === -1),
        'min-h-40': height === 'default' && textAreaSize === 0,
        'min-h-48': height === 'default' && textAreaSize === 1,
        'min-h-56': height === 'default' && textAreaSize === 2,
        'min-h-64': height === 'default' && textAreaSize === 3,
        'min-h-72': height === 'default' && textAreaSize === 4,
        'min-h-80': height === 'default' && textAreaSize === 5,
        'mb-4': margin === 'bottom',
        'mb-2': margin === 'both',
        'mt-4': margin === 'top',
        'mt-2': margin === 'both',
    })

    // 동작 인자에 실리는 공통 값(동작이 bind·onInput·onchange 를 부르고 inpa 를 세는 데 쓴다)
    const common = { instance, bind: bind ?? null, onInput: onInput ?? null, onchange: onchange ?? null, optimized: optimaizedInput, popupLanguage }

    let field: Html
    if (!highlight || ctx.stores.disableHighlight.get()) {
        // 팝업 편집창을 여는 단축키(원본 onkeydown): (ctrl||shift||alt) 이면서 hotkeyMatches(popupEditor 단축키)일 때만 서버로 보낸다.
        // hotkeyMatches 는 modifier 와 키가 정확히 같을 때만 참이므로 단축키를 '^ctrl+alt+x' 꼴 조건으로 적어 브라우저가 걸러 준다.
        const hk = db?.hotkeys?.find((h) => h.action === 'popupEditor')
        let keyCondition: string | null = null
        if (hk) {
            const mods = [hk.ctrl ? 'ctrl' : '', hk.shift ? 'shift' : '', hk.alt ? 'alt' : ''].filter((m) => m !== '')
            if (mods.length > 0) {
                keyCondition = '^' + mods.join('+') + '+' + hk.key
            }
        }
        const handlers = acts(
            { name: TEXTAREA_ACTION.input, event: 'input', value: 'self', args: common },
            { name: TEXTAREA_ACTION.change, event: 'change', value: 'self', args: common },
            keyCondition !== null && {
                name: TEXTAREA_ACTION.popupKey, event: 'keydown', value: 'self', args: common,
                keys: [keyCondition], prevent: true,
            },
            db?.longPressToPopupEditor ? { name: TEXTAREA_ACTION.popupContext, event: 'contextmenu', value: 'self', args: common, prevent: true } : null,
        )
        field = html`<textarea${classAttr('w-full h-full bg-transparent focus-within:outline-hidden resize-none absolute top-0 left-0 z-50 overflow-y-auto', { 'px-4': padding, 'py-2': padding })}${attr('autocomplete', autocomplete)}${attr('placeholder', placeholder)}${attr('id', id)}${handlers}>${value}</textarea>`
    } else {
        const handlers = acts(
            { name: TEXTAREA_ACTION.richKeydown, event: 'keydown', args: common, client: 'textarea-keydown' },
            { name: TEXTAREA_ACTION.richInput, event: 'input', value: 'text', args: common, client: 'textarea-autocomplete' },
            { name: TEXTAREA_ACTION.richChange, event: 'change', value: 'text', args: common },
            { name: '', event: 'render', client: 'textarea-highlight', clientArg: instance },
        )
        field = html`<div class="w-full h-full bg-transparent focus-within:outline-hidden resize-none absolute top-0 left-0 z-50 overflow-y-auto px-4 py-2 wrap-break-word whitespace-pre-wrap" contenteditable="true" role="textbox" tabindex="0" translate="no"${handlers}>${value ?? ''}</div>`
    }

    // 자동완성 목록은 브라우저가 채운다(위 머리 주석). 서버가 그리는 첫 모양은 빈 목록이다.
    const autoComplete = html`<div class="hidden absolute z-100 bg-bgcolor border border-darkborderc p-2 flex-col"${attr(ACTION_ATTRS.morphSkip, '', true)}></div>`
    return html`<div${rootClass}${act({ name: '', event: 'focusout', client: 'textarea-hide-autocomplete' })}>${field}${autoComplete}</div>`
}
