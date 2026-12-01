// 번역이 HTML 을 읽고 쓰는 자리. 원본은 브라우저의 DOMParser, XMLSerializer 를 쓴다(reference/src/ts/translator/translator.ts:202, 311, 490-491).
// 서버에는 브라우저 DOM 이 없으므로 jsdom 의 같은 클래스를 쓴다.
import { JSDOM } from 'jsdom'

// 번역 영역이 받는 모양(src/engine/translate/types.ts 의 HtmlDocumentCodec 과 같다). adapters 는 engine 을 가져다 쓸 수 없어 모양만 맞춘다.
export interface HtmlCodec {
    parse(html: string): any
    serialize(doc: any): string
}

export function createJsdomHtmlCodec(): HtmlCodec {
    let window: any = null
    const win = () => (window ??= new JSDOM('<!DOCTYPE html><html><head></head><body></body></html>').window)
    return {
        // 문자열이 아닌 값은 DOMParser 처럼 문자열로 바꿔 읽는다
        parse: (html) => new (win().DOMParser)().parseFromString(`${html}`, 'text/html'),
        serialize: (doc) => new (win().XMLSerializer)().serializeToString(doc),
    }
}
