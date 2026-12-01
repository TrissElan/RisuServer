// HTML 만들기 도우미. 원본 svelte 마크업을 태그드 템플릿으로 옮길 때 쓴다.
//
// 쓰는 법(원본 svelte → 여기)
//   <div class="a b" class:x={cond}>{text}</div>         → html`<div${classAttr('a b', { x: cond })}>${text}</div>`
//   <div class="a {v}">                                   → html`<div class="${av('a ' + v)}">`
//   <input value={v} disabled={d}>                        → html`<input${attr('value', v)}${attr('disabled', d, true)}>`
//   {@html s}                                             → html`${raw(s)}`
//   {#if c}...{:else}...{/if}                             → ${c ? html`...` : html`...`}
//   {#each list as x, i}...{/each}                        → ${each(list, (x, i) => html`...`)}
//   {@render children?.()}                                → ${props.children}   (children 은 이미 그려진 Html)
//   style="top: {y}px" style:width={w}                    → html`<div${styleAttr(`top: ${y}px`, { width: w })}>`
//
// 규칙
// - 템플릿에 끼우는 값: Html 은 그대로, 문자열·숫자는 글·속성 자리 모두 & < > " ' 를 이스케이프, null·undefined·false 는 빈 글, true 는 "true".
//   배열은 안의 항목을 차례로 붙인다(Html 의 목록). 배열 자체를 글로 찍어야 하면 String() 해서 넣는다.
// - 속성 자리(따옴표 안)에 값을 끼울 때 av() 로 감싸도 된다(같은 이스케이프를 한 Html 이라 두 번 이스케이프되지 않는다). 속성 전체는 attr()/classAttr()/styleAttr() 가 만든다.
//   따옴표 없는 속성 값 자리는 쓰지 않는다(공백을 막지 못한다).
// - 이스케이프하지 않는 자리(원본의 {@html ...})만 raw() 를 쓴다. raw 에 들어가는 글은 믿을 수 있는 것(이미 정화된 본문 등)뿐이다.
//   단 사용자 글에 영역 표시 모양 주석(<!--r:..-->)이 있으면 화면이 깨지므로 raw() 가 그 주석만 바꾼다(region.ts 의 neutralizeRegionMarkers).
// - 원본 svelte 는 마크업의 공백을 줄여 내보낸다. 읽기 쉽게 줄을 나눠 써도 되고, 원본과 같은지 비교할 때는 ./compare 의 normalizeHtml 이 공백과 hydration 주석을 정리한다.
import { neutralizeRegionMarkers } from './region'
import { attrString, clsx, escapeAll, toClass, toStyle } from './svelteAttrs'

// 이스케이프가 끝난 HTML 조각.
export class Html {
    constructor(readonly html: string) {}
    toString(): string {
        return this.html
    }
}

export type Part = Html | string | number | boolean | bigint | null | undefined | Part[]

// 원본: svelte 의 {@html ...}. 이스케이프하지 않는다. 단 영역 표시 모양의 주석만 무해하게 바꾼다(neutralizeRegionMarkers).
export function raw(value: string): Html {
    return new Html(neutralizeRegionMarkers(value))
}

export const EMPTY: Html = new Html('')

function partToString(part: Part): string {
    if (part instanceof Html) {
        return part.html
    }
    if (part === null || part === undefined || part === false) {
        return ''
    }
    if (Array.isArray(part)) {
        let out = ''
        for (const p of part) {
            out += partToString(p)
        }
        return out
    }
    return escapeAll(part)
}

// 이스케이프(& < > " '). 글·속성 자리 모두 쓴다.
export function esc(value: unknown): string {
    return escapeAll(value)
}

// 태그드 템플릿.
export function html(strings: TemplateStringsArray, ...values: Part[]): Html {
    let out = strings[0]
    for (let i = 0; i < values.length; i++) {
        out += partToString(values[i]) + strings[i + 1]
    }
    return new Html(out)
}

// 속성 값 자리(따옴표 안) 이스케이프(& < > " '). 결과는 이미 이스케이프됐으므로 Html 이다.
export function av(value: unknown): Html {
    return new Html(escapeAll(value))
}

// 속성 하나. svelte 와 같다: 값이 null·undefined 면 없다. 불리언 속성(disabled 등)은 isBoolean 을 참으로 준다.
export function attr(name: string, value: unknown, isBoolean = false): Html {
    return new Html(attrString(name, value, isBoolean))
}

// class 속성. value 는 문자열이거나 배열·객체(clsx), directives 는 class:이름={조건} 자리이다.
// 원본 순서: 문자열 class 가 먼저, 지시문은 쓴 순서(객체 키 순서)대로 뒤에 붙는다. 결과가 비면 속성이 없다.
export function classAttr(value?: unknown, directives?: Record<string, unknown>): Html {
    const v = clsx(value)
    return new Html(attrString('class', toClass(v, null, directives)))
}

// style 속성. value 는 style="..." 의 글, styles 는 style:이름={값} 자리이다.
export function styleAttr(value?: unknown, styles?: Record<string, unknown>): Html {
    // svelte 의 attr_style 처럼 결과가 빈 글이면 속성을 내지 않는다
    const result = toStyle(value, styles)
    return new Html(result ? attrString('style', result) : '')
}

// 원본: {#each list as item, i}
export function each<T>(list: Iterable<T> | null | undefined, render: (item: T, index: number) => Part): Html {
    let out = ''
    let i = 0
    for (const item of list ?? []) {
        out += partToString(render(item, i++))
    }
    return new Html(out)
}

// 원본: {#if cond}...{/if}
export function when(cond: unknown, render: () => Part): Html {
    return cond ? new Html(partToString(render())) : EMPTY
}

// 여러 조각을 이어 붙인다.
export function join(parts: Part[]): Html {
    return new Html(partToString(parts))
}
