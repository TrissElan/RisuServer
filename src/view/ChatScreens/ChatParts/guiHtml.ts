// 원본: reference/src/lib/ChatScreens/Chat.svelte 의 RenderGUIHtml (295-306), renderGuiHtmlPart (1036-1171), renderChilds (1172-1179),
//       customHTML 테마 분기 (1239-1240)
//
// 옮긴 방식
// - 원본은 guiHTML 을 risuChatParser 로 훑고 DOMParser 로 읽은 뒤 body 요소를 요소 종류마다 원본 마크업으로 다시 그린다.
//   여기서는 HTML 읽기(DOMParser)를 서비스(parseHtmlBody)로 받고, 요소 종류마다의 분기는 원본과 같은 태그·class·style·글로 만든다.
// - 원본의 {@render textBox()}·senderIcon()·iconButtons()·genInfo() 는 같은 폴더의 렌더 함수를 부른다(기본 인자도 같다).
// - 읽기나 CBS 처리가 던지면 원본처럼 빈 div 하나로 바꾼다(RenderGUIHtml 의 catch 가 placeholder 를 돌려준다).
// - 서비스가 연결되지 않은 것은 빈 칸이 아니라 오류로 던진다(requireRisuChatParser, requireParseHtmlBody).
import type { HtmlDomElement, HtmlDomNode } from '../../../ports/htmlDom'
import { esc, Html, raw } from '../../core'
import type { ViewContext } from '../../core'
import { requireParseHtmlBody, requireRisuChatParser } from '../DefaultChat/services'
import { renderGenInfo } from './genInfo'
import { renderIconButtons } from './iconButtons'
import { renderSenderIcon } from './senderIcon'
import { renderTextBox } from './textBox'
import type { ChatProps, ChatState } from './types'

const ELEMENT_NODE = 1
const TEXT_NODE = 3

// 원본: Chat.svelte:1041-1176 에서 `<태그 class style>{자식}</태그>` 꼴로 그리는 태그 (원본 else 분기는 div 로 그린다)
const CHILDREN_TAGS = new Set([
    'SPAN', 'DIV', 'P', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'UL', 'OL', 'LI', 'TABLE', 'TR', 'TD', 'TH',
    'CODE', 'PRE', 'BLOCKQUOTE', 'EM', 'STRONG', 'U', 'DEL', 'BUTTON',
])

// 원본: Chat.svelte:1038-1042 (IMG), 1051-1052 (A 의 href 는 https 로 시작할 때만 남는다)
function attrOf(el: HtmlDomElement, name: string): string {
    return el.getAttribute(name) ?? ''
}

async function renderChildren(node: HtmlDomNode, props: ChatProps, ctx: ViewContext, state: ChatState): Promise<string> {
    // 원본: Chat.svelte:1172-1179 (renderChilds). 글 노드는 글 그대로, 요소는 renderGuiHtmlPart.
    let out = ''
    const kids = node.childNodes
    for (let i = 0; i < kids.length; i++) {
        const child = kids[i]
        if (child.nodeType === TEXT_NODE) {
            out += esc(child.textContent ?? '')
        }
        else if (child.nodeType === ELEMENT_NODE) {
            out += (await renderPart(child as HtmlDomElement, props, ctx, state)).html
        }
    }
    return out
}

// 원본: Chat.svelte:1036-1171 (renderGuiHtmlPart)
async function renderPart(dom: HtmlDomElement, props: ChatProps, ctx: ViewContext, state: ChatState): Promise<Html> {
    // 원본은 dom.tagName 으로 견준다. HTML 요소의 tagName 은 대문자이고 svg 안의 요소는 소문자라서,
    // 대소문자를 바꾸면 svg 안의 a·style 이 A·STYLE 분기로 간다(원본은 else 의 div 로 그린다). 그래서 바꾸지 않고 그대로 견준다.
    const tag = dom.nodeName
    const cls = attrOf(dom, 'class')
    const style = attrOf(dom, 'style')
    const open = (name: string) => `<${name} class="${esc(cls)}" style="${esc(style)}">`
    const wrap = async (name: string) => new Html(`${open(name)}${await renderChildren(dom, props, ctx, state)}</${name}>`)

    if (tag === 'IMG') {
        return new Html(`<img class="${esc(cls)}" alt="" style="${esc(style)}">`)
    }
    if (tag === 'A') {
        const href = dom.getAttribute('href')
        const safeHref = (href && href.startsWith('https')) ? href : ''
        return new Html(`<a target="_blank" rel="noreferrer" href="${esc(safeHref)}" class="${esc(cls)}" style="${esc(style)}">${await renderChildren(dom, props, ctx, state)}</a>`)
    }
    if (tag === 'HR' || tag === 'BR') {
        return new Html(`<${tag.toLowerCase()} class="${esc(cls)}" style="${esc(style)}">`)
    }
    if (tag === 'STYLE') {
        // 원본: <svelte:element this={'style'}>{dom.innerHTML}</svelte:element>. CSS 글은 이스케이프하지 않는다.
        return new Html(`<style>${raw(dom.innerHTML).html}</style>`)
    }
    if (tag === 'RISUTEXTBOX') {
        return renderTextBox(props, ctx, state)
    }
    if (tag === 'RISUICON') {
        return renderSenderIcon(props, ctx, { blankMessage: state.blankMessage }, {})
    }
    if (tag === 'RISUBUTTONS') {
        return renderIconButtons(props, ctx, state)
    }
    if (tag === 'RISUGENINFO') {
        return renderGenInfo(props, ctx, state)
    }
    if (CHILDREN_TAGS.has(tag)) {
        return wrap(tag.toLowerCase())
    }
    // 원본 else 분기(알 수 없는 태그, BODY 포함)는 div 로 그린다.
    return wrap('div')
}

// 원본 getCbsCondition (Chat.svelte:203-217) 과 같은 조건. 메시지를 찾지 못하면 chatRole 은 없다.
function guiCbsConditions(props: ChatProps, ctx: ViewContext, idx: number) {
    const db = ctx.getDatabase()
    const selected = db?.characters?.[ctx.stores.selectedCharID.get()]
    const role = selected?.chats?.[selected.chatPage]?.message?.[idx]?.role
    return { firstmsg: props.firstMessage ?? false, chatRole: role ?? undefined }
}

// 원본: Chat.svelte:1239-1240 ({@render renderGuiHtmlPart(RenderGUIHtml(DBState.db.guiHTML))})
export async function renderGuiHtml(props: ChatProps, ctx: ViewContext, state: ChatState): Promise<Html> {
    const parseBody = requireParseHtmlBody(ctx)
    const risuChatParser = requireRisuChatParser(ctx)
    const db = ctx.getDatabase()!
    const idx = props.idx ?? -1
    let body: HtmlDomElement
    try {
        // 원본 296-297: risuChatParser(html ?? '', {cbsConditions}) 를 DOMParser 로 읽는다.
        body = parseBody(risuChatParser(db.guiHTML ?? '', { cbsConditions: guiCbsConditions(props, ctx, idx) }))
    }
    catch {
        // 원본 300-304: 실패하면 빈 div 를 돌려준다.
        return new Html('<div class="" style=""></div>')
    }
    // 원본: 본문 body 는 BODY 태그라 else 분기(div)로 그린다.
    return renderPart(body, props, ctx, state)
}
