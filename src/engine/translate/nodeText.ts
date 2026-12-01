// HTML 노드의 글을 마크다운 기호가 든 한 덩어리 글로 바꾼다.
import type { HtmlDomNode } from '../../ports/htmlDom'

const TEXT_NODE = 3
const ELEMENT_NODE = 1

// 원본: reference/src/ts/util.ts:595-627 (getNodetextToSentence)
export function getNodetextToSentence(node: HtmlDomNode): string {
    let result = ''
    for (const child of node.childNodes) {
        if (child.nodeType === TEXT_NODE) {
            result += child.textContent
        } else if (child.nodeType === ELEMENT_NODE) {
            if (child.nodeName === 'BR') {
                result += '\n'
                continue
            }

            // If a child has a style it's not for a markdown formatting
            const childStyle = (child as unknown as { style?: { cssText?: string } })?.style
            if (childStyle?.cssText !== '') {
                result += getNodetextToSentence(child)
                continue
            }

            // convert HTML elements to markdown format
            if (child.nodeName === 'DEL') {
                result += '~' + getNodetextToSentence(child) + '~'
            } else if (child.nodeName === 'STRONG' || child.nodeName === 'B') {
                result += '**' + getNodetextToSentence(child) + '**'
            } else if (child.nodeName === 'EM' || child.nodeName === 'I') {
                result += '*' + getNodetextToSentence(child) + '*'
            }
            else {
                result += getNodetextToSentence(child)
            }
        }
    }
    return result
}
