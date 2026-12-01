import type { HtmlDomNode } from '../../ports/htmlDom'

// DOMPurify 설정 중 쓰는 것(읽기 전용 배열도 받도록 readonly 로 둔다). 원본: reference/src/ts/parser/parser.svelte.ts:783-793, 950-953
export type HtmlSanitizeConfig = {
    ADD_TAGS?: readonly string[]
    ADD_ATTR?: readonly string[]
    FORBID_TAGS?: readonly string[]
    FORBID_ATTR?: readonly string[]
    ALLOWED_TAGS?: readonly string[]
    ALLOWED_ATTR?: readonly string[]
}

// 원본: reference/src/ts/parser/parser.svelte.ts:1875-1900 (번역기가 부른다: reference/src/ts/translator/translator.ts:404,414)
export type ApplyMarkdownToNode = (node: HtmlDomNode) => void

// 원본: DOMPurify 기본 인스턴스의 sanitize. parser.svelte.ts:46-123 의 훅이 같은 인스턴스에 붙어 있어 플러그인 v3 의 sanitize 에도 적용된다(reference/src/ts/plugins/apiV3/v3.svelte.ts:245,249,1245,1247)
export type SanitizeHtml = (html: string, config?: HtmlSanitizeConfig) => string

// 원본: reference/src/ts/parser/parser.svelte.ts:947-954 (reference/src/ts/characters.ts:204 가 부른다)
export type ParseMarkdownSafe = (data: string, arg?: { forbidTags?: readonly string[] }) => string

// 원본: reference/src/ts/parser/parser.svelte.ts:809-856
export type TrimMarkdown = (data: string) => string
