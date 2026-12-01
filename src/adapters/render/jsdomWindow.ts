import { JSDOM } from 'jsdom'
import type { HtmlDomWindow } from '../../ports/htmlDom'

// 원본은 브라우저의 window 를 쓴다: reference/src/ts/parser/parser.svelte.ts:1, 46, 76, 117
// jsdom 을 가져오는 곳은 이 파일 하나뿐이다.
export function createJsdomWindow(): HtmlDomWindow {
    return new JSDOM('<!DOCTYPE html><html><head></head><body></body></html>').window as unknown as HtmlDomWindow
}
