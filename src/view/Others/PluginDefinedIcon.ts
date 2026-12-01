// 원본: reference/src/lib/Others/PluginDefinedIcon.svelte (전체)
//
// 플러그인이 등록한 메뉴의 아이콘. 원본은 html 아이콘을 DOMPurify 로 정화하고, img 아이콘의 주소가 http:·https:·data:·blob: 인지 검사한다.
// 서버에는 화면 쪽 DOMPurify 가 없으므로(ViewServices 에 없다) 이 화면은 정화 함수를 서비스로 받는다.
// 기존 ViewServices 를 부분 형변환으로 읽는다(ChatBody.ts 의 chatBodyServices 와 같은 방식. core/context.ts 는 고치지 않는다).
// 정화 함수는 연결하는 쪽이 원본과 같은 DOMPurify 로 넘긴다(parity 는 원본 DOMPurify 를 넣는다).
import type { SanitizeHtml } from '../../engine/contracts/render'
import { attr, classAttr, EMPTY, html, raw } from '../core'
import type { Component, Html, ViewContext, ViewServices } from '../core'

// 원본 PluginDefinedIcon 이 쓰는 것 가운데 기존 ViewServices 에 아직 없는 것.
export interface PluginDefinedIconServiceExtension {
    // 원본: DOMPurify.sanitize (reference/src/lib/Others/PluginDefinedIcon.svelte:18-21)
    sanitize: SanitizeHtml
}

const REQUIRED: (keyof PluginDefinedIconServiceExtension)[] = ['sanitize']

// 기존 ViewServices 를 PluginDefinedIcon 이 쓰는 서비스로 읽는다. 없으면 이름을 밝혀 던진다.
export function pluginDefinedIconServices(ctx: ViewContext): ViewServices & PluginDefinedIconServiceExtension {
    const services = ctx.services as ViewServices & Partial<PluginDefinedIconServiceExtension>
    const missing = REQUIRED.filter((name) => services[name] === undefined)
    if (missing.length > 0) {
        throw new Error(`PluginDefinedIcon 서비스가 연결되지 않았다: ${missing.join(', ')}`)
    }
    return services as ViewServices & PluginDefinedIconServiceExtension
}

export interface PluginDefinedIconProps {
    ico: {
        iconType: 'html' | 'img' | 'none'
        icon: string
    }
    className?: string
}

// 원본: reference/src/lib/Others/PluginDefinedIcon.svelte:24-38 (isSafeSchema)
const ALLOWED_PROTOCOLS = ['http:', 'https:', 'data:', 'blob:']

function isSafeSchema(url: string): string {
    try {
        const parsedUrl = new URL(url)
        if (ALLOWED_PROTOCOLS.includes(parsedUrl.protocol)) {
            return url
        }
        return ''
    } catch {
        return ''
    }
}

// 원본: reference/src/lib/Others/PluginDefinedIcon.svelte:42-50 (템플릿)
export const PluginDefinedIcon: Component<PluginDefinedIconProps> = async (props, ctx) => {
    const { ico, className } = props
    let content: Html = EMPTY
    if (ico.iconType === 'html') {
        const services = pluginDefinedIconServices(ctx)
        // 원본 16-22행 (iconPurify)
        const sanitized = services.sanitize(ico.icon, {
            FORBID_TAGS: ['script', 'style', 'iframe', 'object', 'embed'],
            FORBID_ATTR: ['onerror', 'onclick', 'onload', 'onmouseover', 'style', 'class'],
        })
        content = html`${raw(sanitized)}`
    } else if (ico.iconType === 'img') {
        content = html`<img${attr('src', isSafeSchema(ico.icon))} alt="icon">`
    }
    return html`<div${classAttr(className ? className : 'w-5 h-5')}>${content}</div>`
}
