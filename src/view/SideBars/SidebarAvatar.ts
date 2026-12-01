// 원본: reference/src/lib/SideBars/SidebarAvatar.svelte
//
// 사이드바의 캐릭터·폴더 아이콘. props 만으로 그려지고 스토어·지역 상태가 없다.
// 원본의 {#await src}·{#await backgroundimg} 는 서버가 기다렸다가 then 쪽을 그린다(규약: src/view/core/context.ts).
// 그래서 src·backgroundimg 는 이미 정해진 글(string)로 받는다(원본에서 Promise 를 넘기던 부모가 먼저 await 한다).
// onClick·oncontextmenu 는 부모가 준 콜백 prop 이다. 서버판은 부모의 동작 참조(ActRef)를 요소에 바로 단다(Button·BarIcon 과 같다).
// 원본의 use:tooltipRight={name}(41행)은 옮기지 않았다. 규약에 말풍선 수단이 없다(보고의 남은 것).
import { act, attr, classAttr, html, styleAttr } from '../core'
import type { ActRef, Component, Html } from '../core'

export interface SidebarAvatarProps {
    rounded: boolean
    src: string
    name: string
    size?: string
    onClick?: ActRef
    bordered?: boolean
    color?: string
    backgroundimg?: string
    children?: Html
    oncontextmenu?: ActRef
    chaId?: string
}

// 원본 51-58행의 색 분기. 그 밖의 값은 bg-darkbg/50.
const COLOR_CLASS: Record<string, string> = {
    red: 'bg-red-700/50',
    yellow: 'bg-yellow-700/50',
    green: 'bg-green-700/50',
    blue: 'bg-blue-700/50',
    indigo: 'bg-indigo-700/50',
    purple: 'bg-purple-700/50',
    pink: 'bg-pink-700/50',
}

export const SidebarAvatar: Component<SidebarAvatarProps> = async (props) => {
    const {
        rounded, src, size = '22', onClick, bordered = false, color = '', backgroundimg = '', children, oncontextmenu, chaId,
    } = props
    const colorClass = COLOR_CLASS[color] ?? 'bg-darkbg/50'
    const sizeStyle = { width: size + 'px', height: size + 'px', minWidth: size + 'px' }
    const roundDirectives = { 'rounded-md': !rounded, 'rounded-full': rounded }

    let inner: Html
    if (src) {
        if (src === 'slot') {
            // 원본 47-89행: 배경 그림이 있으면 그림을, 없으면 children 을 그린다.
            const resolvedBgImg = backgroundimg
            const bgStyle = resolvedBgImg
                ? { 'background-image': `url('${resolvedBgImg}')`, 'background-size': 'cover', 'background-position': 'center' }
                : {}
            inner = html`<div${classAttr('bg-skin-border sidebar-avatar rounded-md bg-top flex items-center justify-center ' + colorClass, roundDirectives)}${styleAttr(undefined, { ...sizeStyle, ...bgStyle })}>${!resolvedBgImg ? children : ''}</div>`
        } else {
            // 원본 90-109행
            inner = html`<img src="${src}"${classAttr('bg-skin-border sidebar-avatar rounded-md object-cover object-top', roundDirectives)}${styleAttr(undefined, sizeStyle)} alt="avatar">`
        }
    } else {
        // 원본 111-119행
        inner = html`<div${classAttr('bg-skin-border sidebar-avatar rounded-md bg-top', roundDirectives)}${styleAttr(undefined, sizeStyle)}></div>`
    }

    // 원본 36-45행. use:tooltipRight={name} 은 옮기지 않았다(위 머리 주석).
    return html`<span${classAttr('flex shrink-0 items-center justify-center avatar', { border: bordered, 'border-selected': bordered, 'rounded-md': bordered })}${oncontextmenu ? act({ ...oncontextmenu, event: 'contextmenu' }) : ''}${onClick ? act({ ...onClick, event: 'click' }) : ''} role="button" tabindex="0"${attr('data-char-id', chaId)}>${inner}</span>`
}
