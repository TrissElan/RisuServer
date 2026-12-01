// 서버의 HTML DOM 의 최소 모양. tsconfig 에 DOM 라이브러리가 없으므로 쓰는 멤버만 구조 타입으로 정의한다. 구현은 두지 않는다.
// 원본은 브라우저의 DOM 을 직접 쓴다(reference/src/ts/parser/parser.svelte.ts:46-123, 809-856, 1875-1900).

// 원본: reference/src/ts/parser/parser.svelte.ts:1883-1889 (CSSStyleDeclaration 중 쓰는 것)
export interface HtmlDomStyle {
    readonly length: number
    readonly [index: number]: string
    getPropertyValue(name: string): string
    setProperty(name: string, value: string): void
}

// 원본: reference/src/ts/parser/parser.svelte.ts:1875-1900 (Node 중 쓰는 것)
export interface HtmlDomNode {
    readonly nodeType: number
    readonly nodeName: string
    textContent: string | null
    readonly childNodes: ArrayLike<HtmlDomNode> & Iterable<HtmlDomNode>
    readonly parentNode: HtmlDomNode | null
    readonly ownerDocument: HtmlDomDocument | null
    replaceWith(...nodes: HtmlDomNode[]): void
}

// 원본: reference/src/ts/parser/parser.svelte.ts:809-856 (Element 중 쓰는 것)
export interface HtmlDomElement extends HtmlDomNode {
    innerHTML: string
    readonly outerHTML: string
    readonly style: HtmlDomStyle
    getAttribute(name: string): string | null
    setAttribute(name: string, value: string): void
    hasAttribute(name: string): boolean
    querySelector(sel: string): HtmlDomElement | null
    querySelectorAll(sel: string): ArrayLike<HtmlDomElement> & Iterable<HtmlDomElement>
    cloneNode(deep?: boolean): HtmlDomElement
    remove(): void
}

// 원본: reference/src/ts/parser/parser.svelte.ts:844-847, 1881 (Document 중 쓰는 것)
export interface HtmlDomDocument {
    createElement(tag: string): HtmlDomElement
    createTextNode(text: string): HtmlDomNode
}

// DOMPurify 에 넘기는 창 객체. 원본은 브라우저의 window 를 쓴다(reference/src/ts/parser/parser.svelte.ts:1).
export interface HtmlDomWindow {
    readonly document: HtmlDomDocument
}
