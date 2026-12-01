import type { HtmlDomElement } from '../../ports/htmlDom'
import type { HtmlSanitizeConfig } from '../contracts/render'
import type { HtmlSanitizer } from './sanitize'
import { TRIM_PURIFY_CONFIG } from './sanitize'
import { decodeStyleContent } from './style'
import type { RenderContext } from './types'

// 원본: reference/src/ts/parser/parser.svelte.ts:809-856
export function trimMarkdown(
    sanitizer: HtmlSanitizer,
    ctx: Pick<RenderContext, 'settings' | 'parseCbs'>,
    data: string,
    purifyConfig: HtmlSanitizeConfig = TRIM_PURIFY_CONFIG
): string {

    if(!data){
        return ''
    }

    // <risu-style> 이 없으면 풀 것이 없으므로 문자열 결과가 그대로 최종이다.
    // risu-style 은 ADD_TAGS 에 있어 카드, 모델 출력, 사용자 스크립트가 직접 쓸 수 있으니 태그 자체를 믿지 않고 파싱된 트리에서의 위치만 믿는다.
    if(!data.includes('<risu-style')){
        return sanitizer.sanitize(ctx.settings, data, purifyConfig)
    }

    // 푼 CSS 를 <style> 글로 다시 sanitize 에 넣으면 CSS 에 '<' 가 든 style 이 지워진다(DOMPurify 의 SAFE_FOR_XML).
    // 그래서 이미 거친 sanitize 결과의 DOM 을 꺼내 그 자리에서 바꿔 넣고, CSS 는 HTML 파서로 다시 들어가지 않게 한다.
    // RETURN_DOM 은 sanitize 된 <body> 를 준다. 빈 입력만 null 인데 위에서 이미 걸렀다.
    const root = sanitizer.sanitizeToBody(ctx.settings, data, purifyConfig)
    if(!root){
        return ''
    }

    // 진짜 <risu-style> 요소만 푼다. 속성 값 안에 남은 것은 요소가 아니라 글자이므로 그대로 두고, <style> 이 속성 문맥으로 되살아나지 않게 한다.
    for(const el of Array.from(root.querySelectorAll('risu-style')) as HtmlDomElement[]){
        const decoded = decodeStyleContent(ctx, el.textContent ?? '')
        if(decoded.css === undefined){
            el.replaceWith(root.ownerDocument!.createTextNode(decoded.fallback ?? ''))
            continue
        }
        const style = root.ownerDocument!.createElement('style')
        // <style> 은 RAWTEXT 라서 '</style' 만이 블록을 일찍 끝낼 수 있다. 끝나면 나머지 CSS 가 마크업으로 새므로 막는다('\/' 도 CSS 에서는 '/').
        style.textContent = decoded.css.replaceAll(/<\/(?=style)/gi, '<\\/')
        el.replaceWith(style)
    }

    return root.innerHTML
}
