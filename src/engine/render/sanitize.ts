import createDOMPurify from 'dompurify'
import type { HtmlDomElement, HtmlDomWindow } from '../../ports/htmlDom'
import type { HtmlSanitizeConfig } from '../contracts/render'
import type { RenderSettings } from './types'

// 훅 안에서 쓰는 노드의 최소 모양(DOM 라이브러리가 없어 구조 타입으로 둔다)
interface HookNode {
    readonly nodeName: string
    readonly parentNode: { removeChild(node: HookNode): unknown } | null
    getAttribute(name: string): string | null
    setAttribute(name: string, value: string): void
}

// 원본: reference/src/ts/parser/parser.svelte.ts:783-786 (바꾸지 않는 상수)
export const TRIM_PURIFY_CONFIG = {
    ADD_TAGS: ["iframe", "style", "risu-style", "x-em", 'annotation', 'semantics', 'mrow', 'mi', 'mo', 'mn', 'msup', 'msub', 'mfrac', 'msqrt'],
    ADD_ATTR: ["allow", "allowfullscreen", "frameborder", "scrolling", "risu-btn", "risu-ctrl", 'risu-form', 'risu-trigger', 'risu-mark', 'risu-id', 'x-hl-lang', 'x-hl-text'],
} as const satisfies HtmlSanitizeConfig

// 원본: reference/src/ts/parser/parser.svelte.ts:788-793 (온보딩 HTML 은 변수 묶는 속성 두 개가 더 붙는다)
export const ONBOARDING_PURIFY_CONFIG = {
    ...TRIM_PURIFY_CONFIG,
    ADD_ATTR: [...TRIM_PURIFY_CONFIG.ADD_ATTR, 'risu-change-var-name', 'risu-change-var-value'],
} as const satisfies HtmlSanitizeConfig

// 원본: reference/src/ts/parser/parser.svelte.ts:952
export const SAFE_PURIFY_FORBID_ATTR = ['style', 'href', 'class'] as const

export interface HtmlSanitizer {
    // 원본: DOMPurify.sanitize (parser.svelte.ts:820, 950). hideAllImages 는 호출마다 받는다(원본의 DBState.db?.hideAllImages).
    sanitize(settings: Pick<RenderSettings, 'hideAllImages'>, html: string, config?: HtmlSanitizeConfig): string
    // 원본: DOMPurify.sanitize(data, {...config, RETURN_DOM: true}) (parser.svelte.ts:830-833)
    sanitizeToBody(settings: Pick<RenderSettings, 'hideAllImages'>, html: string, config: HtmlSanitizeConfig): HtmlDomElement | null
}

// 훅 가운데 노드의 속성 목록을 보는 부분(지울 속성을 찾는다)
interface StripNode {
    readonly attributes: ArrayLike<{ readonly name: string }>
    removeAttribute(name: string): void
}

// 원본: reference/src/ts/parser/parser.svelte.ts:46-123 (DOMPurify 기본 인스턴스와 훅 3개. 인스턴스는 받은 창으로 만든다)
// stripAttrs: 정화 결과에서 지울 속성 이름 목록(대소문자 무시). 사용자 글이 화면 규약의 속성(data-act 등)을 가지지 못하게 한다.
// 목록이 비어 있으면 원본과 똑같이 동작한다. 지우는 것은 훅이 붙인 속성까지 포함하도록 노드 처리가 끝난 뒤에 한다.
export function createHtmlSanitizer(win: HtmlDomWindow, stripAttrs: readonly string[] = []): HtmlSanitizer {
    // createDOMPurify 의 인자 타입이 DOM 라이브러리 없이는 맞지 않아 이 한 곳에서만 변환한다.
    const purify = createDOMPurify(win as unknown as Parameters<typeof createDOMPurify>[0])
    const strippedNames = new Set(stripAttrs.map((name) => name.toLowerCase()))
    if (strippedNames.size > 0) {
        // 원본에는 없는 처리(화면 규약 속성 지우기). DOMPurify 가 노드 하나의 속성을 다 처리한 뒤에 부른다.
        purify.addHook('afterSanitizeAttributes', ((node: StripNode) => {
            for (const attr of Array.from(node.attributes)) {
                if (strippedNames.has(attr.name.toLowerCase())) {
                    node.removeAttribute(attr.name)
                }
            }
        }) as never)
    }

    // sanitize 는 동기이므로 호출 동안만 설정을 넣고 끝나면 되돌린다.
    let hideAllImages: boolean | undefined = undefined

    // 원본: reference/src/ts/parser/parser.svelte.ts:46-74
    purify.addHook("uponSanitizeElement", ((node: HookNode, data: { tagName: string }) => {
        if (data.tagName === "iframe") {
            const src = node.getAttribute("src") || "";
            if (!src.startsWith("https://www.youtube.com/embed/")) {
                return node.parentNode!.removeChild(node);
            }
        }
        if(data.tagName === 'img'){
            // Hide external images when hideAllImages is enabled
            if(hideAllImages){
                const src = node.getAttribute("src") || "";
                // Replace with placeholder if it's an external/loaded image
                if(src && !src.startsWith('data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP')){
                    node.setAttribute("src", "/none.webp");
                    node.setAttribute("alt", "?");
                }
                return;
            }

            const loading = node.getAttribute("loading")
            if(!loading){
                node.setAttribute("loading","lazy")
            }
            const decoding = node.getAttribute("decoding")
            if(!decoding){
                node.setAttribute("decoding", "async")
            }
        }
    }) as never);

    // 원본: reference/src/ts/parser/parser.svelte.ts:76-115
    purify.addHook("uponSanitizeAttribute", ((node: HookNode, data: { attrName: string; attrValue: string }) => {
        switch(data.attrName){
            case 'style':{
                // Remove background-image URLs when hideAllImages is enabled
                if(hideAllImages && data.attrValue){
                    // Remove background-image property from inline styles
                    data.attrValue = data.attrValue.replace(/background(-image)?:\s*url\([^)]*\);?/gi, '')
                    // Also remove background property if it contains url()
                    data.attrValue = data.attrValue.replace(/background:\s*[^;]*url\([^)]*\)[^;]*;?/gi, '')
                }
                break
            }
            case 'class':{
                if(data.attrValue){
                    data.attrValue = data.attrValue.split(' ').map((v) => {
                        if(v.startsWith('hljs')){
                            return v
                        }
                        if(v.startsWith('x-risu-')){
                            return v
                        }
                        return "x-risu-" + v
                    }).join(' ')
                }
                break
            }
            case 'href':{
                if(data.attrValue.startsWith('http://') || data.attrValue.startsWith('https://')){
                    node.setAttribute('target', '_blank')
                    break
                }
                data.attrValue = ''
                break
            }
            case 'rel':{
                data.attrValue = 'noopener noreferrer'
                break
            }
        }
    }) as never)

    // 원본: reference/src/ts/parser/parser.svelte.ts:117-123
    purify.addHook('uponSanitizeAttribute', ((node: HookNode, data: { attrName: string; attrValue: string; forceKeepAttr?: boolean }) => {
        if (['IMG', 'SOURCE', 'VIDEO', 'AUDIO', 'STYLE'].includes(node.nodeName) && data.attrName === 'src') {
            if (data.attrValue.startsWith('blob:') || data.attrValue.startsWith('asset:')) {
                data.forceKeepAttr = true;
            }
        }
    }) as never);

    function withSettings<T>(settings: Pick<RenderSettings, 'hideAllImages'>, run: () => T): T {
        const before = hideAllImages
        hideAllImages = settings?.hideAllImages
        try {
            return run()
        } finally {
            hideAllImages = before
        }
    }

    // purify.sanitize 의 설정 타입도 DOM 타입에 묶여 있어 한 곳에서 변환한다.
    const raw = purify.sanitize as unknown as (dirty: string, cfg?: unknown) => unknown

    return {
        sanitize(settings, html, config) {
            return withSettings(settings, () => raw.call(purify, html, config) as string)
        },
        sanitizeToBody(settings, html, config) {
            return withSettings(settings, () => raw.call(purify, html, { ...config, RETURN_DOM: true }) as HtmlDomElement | null)
        },
    }
}
