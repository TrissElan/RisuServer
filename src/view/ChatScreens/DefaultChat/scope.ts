// 원본 DefaultChatScreen·ChatScreen·Suggestion 의 컴파일 결과는 자기 마크업의 네이티브 요소에 범위 class 를 단다.
// 자식 컴포넌트가 만든 HTML 에는 부모의 class 가 번지면 안 되므로, 이 태그는 현재 파일의 리터럴 태그에만 class 를 더한다.
import { html, Html } from '../../core'
import type { Part } from '../../core'

function advanceTagState(text: string, inside: boolean): boolean {
    for (const char of text) {
        if (char === '<') inside = true
        else if (char === '>') inside = false
    }
    return inside
}

export function createScopedHtml(scope: string) {
    return (strings: TemplateStringsArray, ...values: Part[]): Html => {
        const restored: string[] = []
        const mask = (part: Part): Part => {
            if (part instanceof Html) {
                const id = restored.length
                restored.push(part.html)
                return new Html(`<!--c1-scope-slot-${id}-->`)
            }
            if (Array.isArray(part)) return part.map(mask)
            return part
        }
        let inside = false
        const masked = values.map((value, i) => {
            inside = advanceTagState(strings[i], inside)
            // 태그 안의 Html(class·style·동작 속성)은 비교 전에 보여야 한다. 태그 밖 자식은 나중에 원래대로 되돌린다.
            const result = inside ? value : mask(value)
            inside = advanceTagState(strings[i + 1], inside)
            return result
        })
        let out = html(strings, ...masked).html
        out = out.replace(/<([A-Za-z][^\s/>]*)([^>]*)>/g, (whole, tag: string, attrs: string) => {
            if (attrs.includes(scope)) return whole
            const classPattern = /(\sclass\s*=\s*)(["'])(.*?)\2/
            const found = classPattern.exec(attrs)
            if (found) {
                return whole.replace(classPattern, `${found[1]}${found[2]}${found[3]} ${scope}${found[2]}`)
            }
            const selfClose = /\s*\/$/.test(attrs)
            const body = selfClose ? attrs.replace(/\s*\/$/, '') : attrs
            return `<${tag}${body} class="${scope}"${selfClose ? '/' : ''}>`
        })
        out = out.replace(/<!--c1-scope-slot-(\d+)-->/g, (_whole, id: string) => restored[Number(id)])
        return new Html(out)
    }
}
