// 화면 교차 확인의 비교. 두 HTML 글을 DOM 으로 풀어 같은 모양으로 정리한 뒤 견주고, 다르면 어디가 다른지(경로와 양쪽 값)를 알려 준다.
// 같다고 보는 차이는 아래 규칙 한 곳에만 둔다. 이 밖의 차이(요소, class, 글, style, 속성 값)는 전부 차이다.
//
// 같다고 보는 차이(RULES):
//  1. 주석 노드는 모두 뺀다. svelte 가 넣는 빈 주석 표시(<!---->, hydration 표시)와 이 프로젝트의 영역 표시(<!--r:...-->)이다. 글에 영향이 없다.
//  2. 속성의 순서. 속성은 이름으로 정렬해 견준다.
//  3. 이 프로젝트만 다는 속성: src/view/core/actionAttrs.ts 의 ACTION_ATTRS(속성 표의 이름: data-act, data-args, data-val, data-key, data-prevent, data-stop, data-fields, data-client, data-client-arg,
//     data-delay, data-detach, data-item, data-morph-skip)와 그 이벤트별 접미사(-input 등, data-item·data-morph-skip 은 접미사 없이). 표에 없는 이름은 차이다.
//     원본의 이벤트 핸들러(onclick 등)는 DOM 속성이 아니라 그려진 HTML 에 나타나지 않는다.
//  4. svelte 가 <style> 범위용으로 붙이는 해시 class(svelte-xxxxxx)는 견준다(src/view/core/scopeClass.ts: 화면 함수가 원본과 같은 요소에 같은 이름을 단다). 다만 두 가지가 있다.
//     (a) 이름: 원본을 vite 로 컴파일하는 parity 환경은 filename 이 절대 경로라, 해시가 도구(tools/gen-component-css.mjs, 'reference/src/...' 경로로 해시를 정한다)와 같은지는 실행 위치에 달렸다
//         (svelte 는 절대 경로를 rootDir, 곧 svelte 를 불러온 때의 process.cwd() 기준으로 바꿔 해시를 만든다. 프로젝트 루트에서 돌리면 같고 다른 곳에서 돌리면 다르다). 같은 컴포넌트의 해시끼리 짝지어(scopeMap) 원본의 이름을 도구의 이름으로 바꿔 견준다.
//     (b) 아직 달지 않은 컴포넌트: 이쪽 HTML 어디에도 없는 해시는 원본 쪽에서 지우고 견준다(해시 하나씩. 같은 HTML 에 달린 컴포넌트와 안 단 컴포넌트가 섞여 있어도 된다).
//         지운 수는 ignored.original['scope-class-not-applied'] 로 센다(diffCanonical). 이쪽에 한 번이라도 나온 해시는 모든 요소에서 견준다.
//  5. 빈 class·style 속성은 속성이 없는 것과 같다. class 안의 연속한 공백은 한 칸으로 본다(화면에 영향이 없다).
//  6. 입력 요소(input, textarea, select, option)의 값·체크·선택은 속성이 아니라 DOM 의 현재 값으로 견준다. 원본은 브라우저에서 mount 하며 값을 속성이 아닌 프로퍼티로 넣고(svelte 클라이언트),
//     이 프로젝트는 HTML 속성으로 내보내 브라우저가 읽으면 같은 프로퍼티 값이 되기 때문이다. 단 <option> 의 선택은 글을 풀어 만든 쪽(이쪽)은 selected 속성으로, 살아 있는 쪽(원본)은 selected 프로퍼티로 읽는다
//     (happy-dom 이 풀어 만든 <select> 의 선택을 잘못 계산한다. 확인함). 고른 option 이 없는 단일 <select> 는 첫 option 이 골라진 것으로 센다(브라우저 규칙).
//  7. style 속성은 선언 단위로 쪼개 견준다(공백이 이어진 것은 한 칸으로, 끝의 세미콜론 무시). 원본은 브라우저의 style 프로퍼티로 넣어 CSS 가 공백을 줄여 되돌려 주고, 이쪽은 글 그대로 내보내기 때문이다. 선언의 순서와 값은 그대로 견준다.
//  8. 글의 공백(화면에 보이는 글만 견준다. svelte 는 서버와 브라우저에서 공백을 다르게 줄이고, 이 프로젝트는 마크업을 붙여 쓴다). 브라우저의 공백 처리(CSS Text 의 공백 접기)를 따른다.
//     공백 문자는 [ \t\n\r\f] 뿐이다. &nbsp;(U+00A0)는 글자이므로 줄이지도 지우지도 않는다.
//     연속한 공백은 한 칸이다. 인라인 요소의 경계를 넘어 이어진 공백도 한 칸이다(<b>a </b> b 의 두 공백).
//     줄 머리와 줄 끝의 공백은 사라진다. 줄은 블록 앞뒤, <br>, 블록 상자의 처음과 끝에서 끊긴다. 인라인 요소 사이의 공백은 남는다.
//     그래서 공백이 인라인 요소의 안쪽에 있는지 바깥에 있는지(<b>a </b>b 와 <b>a</b> b)는 차이로 남는다.
//     atomic(inline-block·inline-flex·inline-grid·inline-table 계열 class, 단추·입력·select·textarea·meter·progress, inline class 를 단 대체 요소)은 글자처럼 취급해 그 앞뒤의 공백을 끊어 주지 않는다.
//     줄 밖 요소(float·absolute·fixed 계열 class, sr-only)와 hidden 은 없는 것처럼 줄 흐름에 남기지 않는다(안쪽은 따로 처리한다).
//     공백만 있는 글은 플렉스·그리드 상자, 표 계열(table, thead, tbody, tfoot, tr, colgroup), select·optgroup, svg 안의 글이 아닌 요소 아래에서는 그려지지 않는다.
//     Tailwind preflight 가 display:block 으로 바꾸는 태그(img, svg, video, canvas, audio, iframe, embed, object)는 블록이다(client/styles.css 와 reference/src/styles.css 가 모두 tailwindcss 를 불러온다).
//     pre 태그와 whitespace-pre·pre-wrap·pre-line·break-spaces class 안의 글은 한 글자도 바꾸지 않는다(whitespace-normal·nowrap 이 있으면 다시 접는다). 보존 여부는 자식이 물려받는다.
//     textarea 는 자식 글이 아니라 현재 value 를 날것으로 견준다(규칙 6).
//  9. 원본의 style 속성은, svelte 가 el.style.cssText 에 넣은 글(viewOriginal.ts 가 기록한 것)이 있으면 그것으로 견준다. happy-dom 이 cssText 를 속성 묶음(background 에 background-size 가 딸린 것 등)으로 줄여
//     덜어 내므로(실제 브라우저는 그대로 둔다) DOM 이 되돌려 주는 글은 원본 마크업이 낸 값이 아니기 때문이다. 기록된 글은 이 프로젝트 글과 같은 규칙(7)으로 정리해 견준다.
// 규칙 안에서 어디서 무엇이 빠졌는지는 diffHtml 의 ignored 에 센 값으로 알 수 있다.

import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { ACTION_ATTRS } from '../../src/view/core/actionAttrs'
// @ts-expect-error 도구는 .mjs 이고 타입 선언이 없다.
import * as scopeTool from '../../tools/gen-component-css.mjs'

export interface HtmlDiff {
    // 요소 경로. 예: body > div[0] > button[1]
    path: string
    kind: 'tag' | 'text' | 'attribute' | 'children' | 'property'
    // 원본 쪽 값과 이 프로젝트 쪽 값(없으면 '(없음)')
    original: string
    mine: string
}

interface CElement {
    type: 'element'
    tag: string
    attrs: Map<string, string>
    // 입력 요소의 현재 값(규칙 6)
    props: Map<string, string>
    children: CNode[]
}
interface CText {
    type: 'text'
    text: string
}
type CNode = CElement | CText

// 이 프로젝트만 다는 속성(규칙 3)
// viewOriginal.ts 가 happy-dom 의 style.cssText 에 넣어진 글을 요소에 적어 두는 자리(규칙 9)
export const RAW_STYLE = Symbol.for('parity.view.rawStyle')

// 이름 목록은 src/view/core/actionAttrs.ts 의 ACTION_ATTRS(속성 표의 이름)에서 가져온다. 표에 없는 이름(data-foo 등)은 차이다.
// 이벤트별로 다는 것(act, args, val, key, prevent, stop, fields, delay, detach, client, client-arg)은 이벤트 접미사(-input 등)가 붙은 것도 걸러지고,
// 이벤트와 무관한 것(item, morph-skip)은 접미사가 없는 이름만 걸러진다.
const NO_EVENT_ATTRS = new Set([ACTION_ATTRS.item, ACTION_ATTRS.morphSkip])
const attrNames = (names: string[]) => names.map((n) => n.slice('data-'.length)).join('|')
const PROJECT_ONLY_ATTR = new RegExp(
    `^(?:data-(?:${attrNames(Object.values(ACTION_ATTRS).filter((n) => !NO_EVENT_ATTRS.has(n as never)))})(?:-[a-z]+)?|${[...NO_EVENT_ATTRS].join('|')})$`,
)

const VOID_SKIP = new Set(['script'])

export interface CanonicalizeOptions {
    // 이 요소의 경로 아래에서 비교를 건너뛰고 싶을 때(원본에는 있고 화면에 영향이 없는 것). 쓰면 이유를 호출하는 쪽이 적는다.
    skip?: (el: Element) => boolean
    // 살아 있는 DOM(원본을 mount 한 것)이면 true. 글을 풀어 만든 DOM 이면 false. canonicalize()/canonicalizeElement() 가 정한다.
    live?: boolean
}

function splitStyle(value: string): string {
    return value
        .split(';')
        .map((d) => d.trim())
        .filter((d) => d !== '')
        .map((d) => {
            const i = d.indexOf(':')
            return (i < 0 ? d : `${d.slice(0, i).trim()}: ${d.slice(i + 1).trim()}`).replace(/\s+/g, ' ')
        })
        .join('; ')
}

const SCOPE_TOKEN = /^svelte-[a-z0-9]+$/

// 규칙 4(a): parity 환경이 컴파일한 원본의 범위 class → 도구가 만든 표의 이름. 컴포넌트마다 같은 소스를 두 filename(절대 경로, 'reference/src/...' 경로)으로 컴파일해 짝짓는다.
let scopeMapCache: Map<string, string> | null = null
export function scopeMap(): Map<string, string> {
    if (scopeMapCache) {
        return scopeMapCache
    }
    const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
    const built = scopeTool.buildComponentCss(root) as { files: { file: string, scope: string | null }[] }
    const map = new Map<string, string>()
    for (const f of built.files) {
        if (f.scope === null) {
            continue
        }
        const abs = path.join(root, f.file)
        const css = scopeTool.compileStyle(readFileSync(abs, 'utf8'), abs.split(path.sep).join('/')) as string
        map.set(scopeTool.scopeClassOf(css, f.file) as string, f.scope)
    }
    scopeMapCache = map
    return map
}

function canonicalClass(value: string): string {
    const map = scopeMap()
    return value
        .split(/\s+/)
        .filter((c) => c !== '')
        .map((c) => (SCOPE_TOKEN.test(c) ? (map.get(c) ?? c) : c))
        .join(' ')
}

// 규칙 8: 블록으로 그려지는 태그(브라우저 기본 스타일의 display 가 block, list-item, table 계열인 것과 화면에 그려지지 않는 것). select 는 브라우저 기본이 inline-block 이라 뺐다.
const BLOCK_TAGS = new Set([
    'address', 'article', 'aside', 'blockquote', 'body', 'caption', 'col', 'colgroup', 'dd', 'details', 'dialog', 'div', 'dl', 'dt', 'fieldset', 'figcaption', 'figure', 'footer', 'form',
    'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'header', 'hgroup', 'hr', 'html', 'li', 'main', 'nav', 'ol', 'optgroup', 'option', 'p', 'pre', 'section', 'summary', 'table', 'tbody', 'td', 'tfoot', 'th', 'thead', 'tr', 'ul',
    'head', 'title', 'meta', 'link', 'style', 'script', 'template',
])
// 요소 자신의 class 낱말이 정확히 이것이면 블록(md:flex 처럼 접두사가 붙은 것은 따지지 않는다)
const BLOCK_CLASSES = new Set(['block', 'flex', 'grid', 'table', 'flow-root', 'list-item'])
// 글자처럼 줄 안에 놓이는 상자(inline-block 계열) class 낱말
const ATOMIC_CLASSES = new Set(['inline-block', 'inline-flex', 'inline-grid', 'inline-table'])
// 줄 밖에 놓이는 요소의 class 낱말(CSS 2.1 9.7: float 와 절대 위치는 줄 흐름에서 빠진다. sr-only 는 absolute 이고 hidden 은 display:none 이다).
// 근거: 원본 AlertComp 의 제목 줄은 <span>…</span> <button class="float-right"> 인데 float 앞의 공백은 줄 끝이 되어 보이지 않는다.
const OUT_OF_FLOW_CLASSES = new Set(['float-left', 'float-right', 'float-start', 'float-end', 'absolute', 'fixed', 'sr-only', 'hidden'])
// 부모의 class 낱말에 이것이 있으면 그 안의 공백만 있는 글은 그려지지 않는다(플렉스·그리드 아이템)
const WHITESPACE_IGNORING_CLASSES = new Set(['flex', 'inline-flex', 'grid', 'inline-grid'])
// 부모가 이 태그이면 그 안의 공백만 있는 글은 그려지지 않는다
const WHITESPACE_IGNORING_TAGS = new Set(['table', 'thead', 'tbody', 'tfoot', 'tr', 'colgroup', 'select', 'optgroup'])
// svg 안에서 글을 그리는 요소(이 안의 공백은 보인다)
const SVG_TEXT_TAGS = new Set(['text', 'tspan', 'textpath'])
// 대체 요소(inline class 를 달아도 글자처럼 한 덩어리)
const REPLACED_TAGS = new Set(['img', 'svg', 'video', 'canvas', 'audio', 'iframe', 'embed', 'object', 'input', 'select', 'textarea', 'button', 'meter', 'progress'])
// Tailwind preflight 가 display:block 으로 바꾸는 태그(node_modules/tailwindcss/preflight.css:215-223)
const PREFLIGHT_BLOCK_TAGS = new Set(['img', 'svg', 'video', 'canvas', 'audio', 'iframe', 'embed', 'object'])
// 브라우저 기본이 inline-block 인 태그
const ATOMIC_TAGS = new Set(['button', 'input', 'select', 'textarea', 'meter', 'progress'])
// 공백을 그대로 두는 class 와 다시 접는 class
const PRESERVE_CLASSES = new Set(['whitespace-pre', 'whitespace-pre-wrap', 'whitespace-pre-line', 'whitespace-break-spaces'])
const COLLAPSE_CLASSES = new Set(['whitespace-normal', 'whitespace-nowrap'])

function classTokens(el: CElement): string[] {
    return (el.attrs.get('class') ?? '').split(' ').filter((c) => c !== '')
}

type Display = 'inline' | 'block' | 'atomic' | 'break' | 'transparent'

// 요소가 부모의 줄 안에서 어떻게 놓이는가. inSvg 는 이 요소가 svg 안(svg 자신은 제외)에 있는가.
function displayOf(el: CElement, inSvg: boolean): Display {
    if (inSvg) {
        return el.tag === 'tspan' || el.tag === 'textpath' ? 'inline' : 'block'
    }
    const tokens = classTokens(el)
    if (tokens.some((c) => OUT_OF_FLOW_CLASSES.has(c))) {
        return 'transparent'
    }
    if (el.tag === 'br') {
        return 'break'
    }
    if (tokens.some((c) => ATOMIC_CLASSES.has(c))) {
        return 'atomic'
    }
    if (tokens.includes('inline')) {
        return REPLACED_TAGS.has(el.tag) ? 'atomic' : 'inline'
    }
    if (tokens.some((c) => BLOCK_CLASSES.has(c)) || BLOCK_TAGS.has(el.tag) || PREFLIGHT_BLOCK_TAGS.has(el.tag)) {
        return 'block'
    }
    return ATOMIC_TAGS.has(el.tag) ? 'atomic' : 'inline'
}

function preserveOf(el: CElement, parentPre: boolean): boolean {
    const tokens = classTokens(el)
    if (el.tag === 'pre' || tokens.some((c) => PRESERVE_CLASSES.has(c))) {
        return true
    }
    if (tokens.some((c) => COLLAPSE_CLASSES.has(c))) {
        return false
    }
    return parentPre
}

type LineItem = { kind: 'text', node: CText, pre: boolean } | { kind: 'break' } | { kind: 'atom' }

const isWhitespaceOnly = (text: string) => /^[ \t\n\r\f]*$/.test(text)

// 한 줄 묶음의 공백을 화면 규칙대로 줄인다. 글 노드의 text 를 보이는 글로 바꾼다(빈 글이 되면 나중에 트리에서 뺀다).
function runLine(items: LineItem[]): void {
    let atLineStart = true
    let prevSpace = false
    let pending: CText | null = null
    const endLine = () => {
        if (pending) {
            pending.text = pending.text.slice(0, -1)
        }
        atLineStart = true
        prevSpace = false
        pending = null
    }
    for (const item of items) {
        if (item.kind === 'break') {
            endLine()
        } else if (item.kind === 'atom') {
            atLineStart = false
            prevSpace = false
            pending = null
        } else if (item.pre) {
            if (item.node.text !== '') {
                atLineStart = false
                prevSpace = false
                pending = null
            }
        } else {
            let text = item.node.text.replace(/[ \t\n\r\f]+/g, ' ')
            if ((atLineStart || prevSpace) && text.startsWith(' ')) {
                text = text.slice(1)
            }
            item.node.text = text
            if (text !== '') {
                atLineStart = false
                prevSpace = text.endsWith(' ')
                pending = prevSpace ? item.node : null
            }
        }
    }
    endLine()
}

function flatten(children: CNode[], pre: boolean, inSvg: boolean, items: LineItem[]): void {
    for (const child of children) {
        if (child.type === 'text') {
            items.push({ kind: 'text', node: child, pre })
            continue
        }
        const display = displayOf(child, inSvg)
        const childPre = preserveOf(child, pre)
        const here = inSvg || child.tag === 'svg'
        if (display === 'inline') {
            flatten(child.children, childPre, here, items)
        } else if (display === 'break') {
            items.push({ kind: 'break' })
        } else if (display === 'block') {
            items.push({ kind: 'break' })
            processBox(child, pre, inSvg)
            items.push({ kind: 'break' })
        } else if (display === 'atomic') {
            items.push({ kind: 'atom' })
            processBox(child, pre, inSvg)
        } else {
            processBox(child, pre, inSvg)
        }
    }
}

// 상자 하나의 안쪽을 처리한다. parentPre 는 부모에게서 물려받는 공백 보존 여부, inSvg 는 이 요소가 svg 안(svg 자신은 제외)에 있는가.
function processBox(el: CElement, parentPre: boolean, inSvg: boolean): void {
    const pre = preserveOf(el, parentPre)
    const here = inSvg || el.tag === 'svg'
    const ignores = WHITESPACE_IGNORING_TAGS.has(el.tag) || classTokens(el).some((c) => WHITESPACE_IGNORING_CLASSES.has(c)) || (here && !SVG_TEXT_TAGS.has(el.tag))
    if (!ignores) {
        const items: LineItem[] = []
        flatten(el.children, pre, here, items)
        runLine(items)
        return
    }
    for (const child of el.children) {
        if (child.type === 'element') {
            processBox(child, pre, here)
        } else if (isWhitespaceOnly(child.text)) {
            child.text = ''
        } else {
            runLine([{ kind: 'text', node: child, pre }])
        }
    }
}

function pruneEmptyText(el: CElement): void {
    el.children = el.children.filter((c) => c.type === 'element' || c.text !== '')
    for (const c of el.children) {
        if (c.type === 'element') {
            pruneEmptyText(c)
        }
    }
}

// 규칙 8: 날것의 트리를 화면에 보이는 글로 바꾼다. 뿌리(host div)는 블록 상자이고 공백 보존이 아니다.
function applyVisibleWhitespace(root: CElement): void {
    processBox(root, false, false)
    pruneEmptyText(root)
}

function canonicalElement(el: Element, options: CanonicalizeOptions, counter: { ignored: Record<string, number> }, inSvg = false): CElement {
    // 중첩 요소(risu-el, src/view/core/clientElements.ts)는 data-tag 의 태그 요소로 본다(브라우저 JS 가 그 태그로 바꾸는 것과 같다).
    const nestedTag = el.tagName.toLowerCase() === 'risu-el' ? el.getAttribute('data-tag') : null
    const tag = nestedTag && /^[a-z][a-z0-9-]*$/.test(nestedTag) && nestedTag !== 'risu-el' ? nestedTag : el.tagName.toLowerCase()
    const isNestedHolder = tag !== el.tagName.toLowerCase()
    // svg 요소 자신과 그 아래 모두
    const svgHere = inSvg || tag === 'svg'
    const attrs = new Map<string, string>()
    const props = new Map<string, string>()
    const formValue = tag === 'input' || tag === 'textarea' || tag === 'select' || tag === 'option'
    for (const a of Array.from(el.attributes)) {
        const name = a.name.toLowerCase()
        if (isNestedHolder && name === 'data-tag') {
            continue
        }
        if (PROJECT_ONLY_ATTR.test(name)) {
            counter.ignored['project-only-attr'] = (counter.ignored['project-only-attr'] ?? 0) + 1
            continue
        }
        if (formValue && (name === 'value' || name === 'checked' || name === 'selected')) {
            continue
        }
        let value = a.value
        if (name === 'class') {
            value = canonicalClass(value)
            if (value === '') {
                continue
            }
        } else if (name === 'style') {
            const raw = (el as unknown as Record<symbol, unknown>)[RAW_STYLE]
            value = splitStyle(typeof raw === 'string' ? raw : value)
            if (value === '') {
                continue
            }
        }
        attrs.set(name, value)
    }
    if (formValue) {
        const anyEl = el as unknown as { value?: unknown, checked?: unknown, selected?: unknown, type?: string }
        if (tag === 'input') {
            const type = (anyEl.type ?? 'text').toLowerCase()
            if (type === 'checkbox' || type === 'radio') {
                props.set('checked', String(!!anyEl.checked))
            }
            if (type !== 'checkbox' && type !== 'radio' && type !== 'file') {
                props.set('value', String(anyEl.value ?? ''))
            }
        } else if (tag === 'textarea') {
            props.set('value', String(anyEl.value ?? ''))
        } else if (tag === 'option') {
            // happy-dom 은 글을 풀어 만든 <select> 의 선택을 잘못 계산한다(selected 속성이 있어도 value·selected 프로퍼티가 어긋난다). 풀어 만든 쪽은 속성으로, 살아 있는 쪽은 프로퍼티로 읽는다.
            props.set('selected', String(options.live ? !!anyEl.selected : el.hasAttribute('selected')))
            props.set('value', String(anyEl.value ?? ''))
        }
    }

    const children: CNode[] = []
    if (tag !== 'textarea' && !VOID_SKIP.has(tag)) {
        for (const child of Array.from(el.childNodes)) {
            if (child.nodeType === 8) {
                continue
            }
            if (child.nodeType === 3) {
                const raw = child.textContent ?? ''
                const last = children[children.length - 1]
                if (last && last.type === 'text') {
                    last.text += raw
                } else {
                    children.push({ type: 'text', text: raw })
                }
                continue
            }
            if (child.nodeType === 1) {
                if (options.skip?.(child as Element)) {
                    continue
                }
                children.push(canonicalElement(child as Element, options, counter, svgHere))
            }
        }
    }
    // 단일 <select> 는 고른 option 이 없으면 첫 option 이 골라진 것으로 본다(브라우저의 규칙). 양쪽 모두 이렇게 정리한다.
    if (tag === 'select') {
        const opts = children.filter((n): n is CElement => n.type === 'element' && n.tag === 'option')
        if (opts.length > 0 && !opts.some((o) => o.props.get('selected') === 'true')) {
            opts[0].props.set('selected', 'true')
        }
    }
    return { type: 'element', tag, attrs, props, children }
}

export interface Canonical {
    root: CElement
    ignored: Record<string, number>
}

// HTML 글을 비교용 모양으로 바꾼다. 글은 <div> 안에 풀리므로 최상위 노드가 여럿이어도 된다.
export function canonicalize(htmlText: string, options: CanonicalizeOptions = {}): Canonical {
    const host = document.createElement('div')
    host.innerHTML = htmlText
    return canonicalizeElement(host, { ...options, live: false })
}

function buildCanonical(host: Element, options: CanonicalizeOptions): Canonical {
    const counter = { ignored: {} as Record<string, number> }
    const root = canonicalElement(host, options, counter)
    applyVisibleWhitespace(root)
    return { root, ignored: counter.ignored }
}

// 이미 DOM 에 있는 요소(원본을 mount 한 자리)를 비교용 모양으로 바꾼다.
export function canonicalizeElement(host: Element, options: CanonicalizeOptions = {}): Canonical {
    return buildCanonical(host, { live: true, ...options })
}

function describe(node: CNode | undefined): string {
    if (!node) {
        return '(없음)'
    }
    if (node.type === 'text') {
        return JSON.stringify(node.text)
    }
    return `<${node.tag}>`
}

function diffNode(a: CNode | undefined, b: CNode | undefined, path: string, out: HtmlDiff[]): void {
    if (a === undefined || b === undefined || a.type !== b.type) {
        out.push({ path, kind: 'children', original: describe(a), mine: describe(b) })
        return
    }
    if (a.type === 'text' && b.type === 'text') {
        if (a.text !== b.text) {
            out.push({ path, kind: 'text', original: JSON.stringify(a.text), mine: JSON.stringify(b.text) })
        }
        return
    }
    const ea = a as CElement
    const eb = b as CElement
    if (ea.tag !== eb.tag) {
        out.push({ path, kind: 'tag', original: ea.tag, mine: eb.tag })
        return
    }
    const names = [...new Set([...ea.attrs.keys(), ...eb.attrs.keys()])].sort()
    for (const name of names) {
        const va = ea.attrs.get(name)
        const vb = eb.attrs.get(name)
        if (va !== vb) {
            out.push({ path: `${path}@${name}`, kind: 'attribute', original: va === undefined ? '(없음)' : JSON.stringify(va), mine: vb === undefined ? '(없음)' : JSON.stringify(vb) })
        }
    }
    const propNames = [...new Set([...ea.props.keys(), ...eb.props.keys()])].sort()
    for (const name of propNames) {
        const va = ea.props.get(name)
        const vb = eb.props.get(name)
        if (va !== vb) {
            out.push({ path: `${path}.${name}`, kind: 'property', original: va === undefined ? '(없음)' : JSON.stringify(va), mine: vb === undefined ? '(없음)' : JSON.stringify(vb) })
        }
    }
    const count = Math.max(ea.children.length, eb.children.length)
    const tagCount = new Map<string, number>()
    for (let i = 0; i < count; i++) {
        const ca = ea.children[i]
        const cb = eb.children[i]
        const ref = ca ?? cb
        let label: string
        if (ref.type === 'element') {
            const n = tagCount.get(ref.tag) ?? 0
            tagCount.set(ref.tag, n + 1)
            label = `${ref.tag}[${i}]`
        } else {
            label = `#text[${i}]`
        }
        diffNode(ca, cb, `${path} > ${label}`, out)
    }
}

export interface CompareResult {
    same: boolean
    diffs: HtmlDiff[]
    ignored: { original: Record<string, number>, mine: Record<string, number> }
}

// 규칙 4(b): 트리 안의 범위 class(해시 모양의 낱말)를 모은다.
function collectScopeTokens(node: CNode, out: Set<string>): void {
    if (node.type !== 'element') {
        return
    }
    for (const c of (node.attrs.get('class') ?? '').split(' ')) {
        if (SCOPE_TOKEN.test(c)) {
            out.add(c)
        }
    }
    for (const child of node.children) {
        collectScopeTokens(child, out)
    }
}

// 규칙 4(b): keep 에 없는 범위 class 를 뺀 새 트리(원본 트리는 건드리지 않는다). 뺀 낱말 수를 counter 에 더한다.
function withoutScopeTokens(node: CNode, keep: Set<string>, counter: { removed: number }): CNode {
    if (node.type !== 'element') {
        return node
    }
    const attrs = new Map(node.attrs)
    const cls = attrs.get('class')
    if (cls !== undefined) {
        const kept = cls.split(' ').filter((c) => {
            if (SCOPE_TOKEN.test(c) && !keep.has(c)) {
                counter.removed++
                return false
            }
            return true
        })
        if (kept.length === 0) {
            attrs.delete('class')
        } else {
            attrs.set('class', kept.join(' '))
        }
    }
    return { ...node, attrs, children: node.children.map((c) => withoutScopeTokens(c, keep, counter)) }
}

export function diffCanonical(original: Canonical, mine: Canonical): CompareResult {
    const diffs: HtmlDiff[] = []
    const mineScopes = new Set<string>()
    collectScopeTokens(mine.root, mineScopes)
    const counter = { removed: 0 }
    const originalRoot = withoutScopeTokens(original.root, mineScopes, counter) as CElement
    const originalIgnored = counter.removed > 0 ? { ...original.ignored, 'scope-class-not-applied': counter.removed } : original.ignored
    diffNode(originalRoot, mine.root, 'root', diffs)
    return { same: diffs.length === 0, diffs, ignored: { original: originalIgnored, mine: mine.ignored } }
}

// 두 HTML 글을 견준다. original 은 원본을 그린 것, mine 은 이 프로젝트가 만든 것.
export function diffHtml(original: string, mine: string, options: CanonicalizeOptions = {}): CompareResult {
    return diffCanonical(canonicalize(original, options), canonicalize(mine, options))
}

// 비교 결과를 읽기 쉬운 글로 만든다(차이가 없으면 빈 글).
export function formatDiffs(result: CompareResult, limit = 20): string {
    if (result.same) {
        return ''
    }
    const lines = result.diffs.slice(0, limit).map((d) => `${d.kind} ${d.path}\n  원본: ${d.original}\n  이쪽: ${d.mine}`)
    if (result.diffs.length > limit) {
        lines.push(`... 외 ${result.diffs.length - limit}개`)
    }
    return lines.join('\n')
}

// 원본을 mount 한 자리(살아 있는 DOM)와 이 프로젝트가 만든 HTML 글을 견준다. 입력 요소의 값(프로퍼티)은 살아 있는 DOM 에서만 읽을 수 있으므로 원본은 글로 바꾸지 않고 DOM 그대로 쓴다.
export function diffMounted(host: Element, mine: string, options: CanonicalizeOptions = {}): CompareResult {
    return diffCanonical(canonicalizeElement(host, options), canonicalize(mine, options))
}

// 최상위 노드가 하나일 때 그 요소를 뿌리로 삼은 비교용 모양(예: 이쪽이 만든 <main> 전체)
export function firstChild(c: Canonical): Canonical {
    const child = c.root.children[0]
    if (!child || child.type !== 'element') {
        throw new Error('첫 자식이 요소가 아니다')
    }
    return { root: child, ignored: c.ignored }
}
