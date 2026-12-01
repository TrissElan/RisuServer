import type markdownit from 'markdown-it'
import type { HtmlDomElement, HtmlDomNode } from '../../ports/htmlDom'
import { renderMarkdown } from './markdown'
import type { RenderContext } from './types'

// 원본: reference/src/ts/parser/parser.svelte.ts:1875-1900
export function applyMarkdownToNode(ctx: Pick<RenderContext, 'settings' | 'logger'>, md: markdownit, node: HtmlDomNode): void {
    // Node.TEXT_NODE 는 값 3 이다(서버에는 전역 Node 가 없다)
    if (node.nodeType === 3) {
        const text = node.textContent;
        if (text) {
            let markdown = renderMarkdown(ctx, md, text);
            if (markdown !== text) {
                const span = node.ownerDocument!.createElement('span');
                span.innerHTML = markdown;

                // inherit inline style from the parent node
                const parentStyle = (node.parentNode as HtmlDomElement | null)?.style;
                if(parentStyle){
                    for(let i=0;i<parentStyle.length;i++){
                        span.style.setProperty(parentStyle[i], parentStyle.getPropertyValue(parentStyle[i]))
                    }
                }
                node.replaceWith(span);
                return
            }
        }
    } else {
        // 원본처럼 살아 있는 NodeList 를 차례로 돈다
        for (const child of node.childNodes) {
            applyMarkdownToNode(ctx, md, child);
        }
    }
}
