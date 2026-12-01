// customHTML 테마(원본 Chat.svelte 의 RenderGUIHtml 과 renderGuiHtmlPart)의 단위 시험.
// 기대값은 원본 svelte 마크업(1036-1171행)에서 구한다. HTML 읽기는 테스트에서 jsdom 으로 하고, 서비스로 넘긴다.
import { JSDOM } from 'jsdom'
import { describe, expect, it } from 'vitest'
import type { HtmlDomElement } from '../../../ports/htmlDom'
import { createTestView } from '../../core/view.testkit'
import type { ChatScreenServiceExtension } from '../DefaultChat/services'
import type { ChatProps, ChatState } from './types'
import { renderGuiHtml } from './guiHtml'

function state(): ChatState {
    return {
        statusMessage: '',
        translated: false,
        translating: false,
        editMode: false,
        editTranslationMode: false,
        translationViewControlsDisabled: false,
        originalEditControlDisabled: false,
        translationEditControlDisabled: false,
        isBookmarked: false,
        blankMessage: false,
        isOptimizedStreamingMessage: false,
        renderRawStreaming: false,
        msgDisplay: '',
    }
}

function setup(guiHTML: string) {
    const t = createTestView({ db: { theme: 'customHTML', guiHTML } as never })
    const slots = t.ctx.services as typeof t.ctx.services & Partial<ChatScreenServiceExtension>
    slots.risuChatParser = (text) => text
    slots.parseHtmlBody = (text) => {
        // 원본 DOMParser 와 같은 text/html 읽기. 맨 앞의 style·script 는 head 로 간다.
        const dom = new JSDOM(text) as unknown as { window: { document: { body: unknown } } }
        return dom.window.document.body as HtmlDomElement
    }
    t.session.stores.selectedCharID.set(0)
    return t
}

const props: ChatProps = { isLastMemory: false, idx: 0, totalLength: 1 }

describe('renderGuiHtml: 원본 renderGuiHtmlPart 의 요소 분기 (Chat.svelte 1036-1171)', () => {
    it('요소 종류마다 원본 마크업으로 그리고, 바깥은 body 의 div 로 감싼다', async () => {
        const t = setup('<div class="box" style="color:red"><img class="pic" src="x"><a href="https://a.b">link</a><a href="javascript:x">bad</a><span>hi &amp; <b>bold</b></span><hr></div>')
        const out = (await renderGuiHtml(props, t.ctx, state())).html
        expect(out).toBe(
            '<div class="" style="">'
            + '<div class="box" style="color:red">'
            + '<img class="pic" alt="" style="">'
            + '<a target="_blank" rel="noreferrer" href="https://a.b" class="" style="">link</a>'
            + '<a target="_blank" rel="noreferrer" href="" class="" style="">bad</a>'
            + '<span class="" style="">hi &amp; <div class="" style="">bold</div></span>'
            + '<hr class="" style="">'
            + '</div></div>',
        )
    })

    it('svg 안의 a·style 은 원본처럼 else 의 div 로 그린다(tagName 이 소문자라 A·STYLE 분기로 가지 않는다, Chat.svelte:1036-1171)', async () => {
        const t = setup('<div><svg><a href="https://a.b">x</a><style>.q{}</style></svg></div>')
        const out = (await renderGuiHtml(props, t.ctx, state())).html
        expect(out).toBe(
            '<div class="" style="">'
            + '<div class="" style="">'
            + '<div class="" style="">'
            + '<div class="" style="">x</div>'
            + '<div class="" style="">.q{}</div>'
            + '</div>'
            + '</div>'
            + '</div>',
        )
    })

    it('글은 이스케이프한다: 악성 태그 글이 그대로 살아 나오지 않는다', async () => {
        const t = setup('<p>&lt;script&gt;alert(1)&lt;/script&gt;</p>')
        const out = (await renderGuiHtml(props, t.ctx, state())).html
        expect(out).toContain('&lt;script&gt;alert(1)&lt;/script&gt;')
        expect(out).not.toContain('<script>')
    })

    it('STYLE 의 CSS 글은 그대로 둔다(원본 svelte:element 의 innerHTML)', async () => {
        // 맨 앞의 style 은 DOMParser 가 head 로 보내므로 body 안에 둔다.
        const t = setup('<div><style>.a > .b { color: red }</style>x</div>')
        const out = (await renderGuiHtml(props, t.ctx, state())).html
        expect(out).toContain('<style>.a > .b { color: red }</style>')
    })

    it('읽기가 던지면 원본처럼 빈 div 하나를 돌려준다 (RenderGUIHtml 의 catch)', async () => {
        const t = setup('<p>x</p>')
        const slots = t.ctx.services as typeof t.ctx.services & Partial<ChatScreenServiceExtension>
        slots.parseHtmlBody = () => { throw new Error('broken') }
        expect((await renderGuiHtml(props, t.ctx, state())).html).toBe('<div class="" style=""></div>')
    })

    it('읽기 방법이 연결되지 않았으면 빈 칸 대신 오류로 던진다', async () => {
        const t = setup('<p>x</p>')
        const slots = t.ctx.services as typeof t.ctx.services & Partial<ChatScreenServiceExtension>
        slots.parseHtmlBody = undefined
        await expect(renderGuiHtml(props, t.ctx, state())).rejects.toThrow('parseHtmlBody')
    })
})
