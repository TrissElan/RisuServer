// 번역이 바깥에서 받는 값과 함수의 타입.
import type { OpenAIChat } from '../../domain/chat'
import type { Database } from '../../domain/database'
import type { character, groupChat } from '../../domain/character'
import type { customscript } from '../../domain/script'
import type { simpleCharacterArgument } from '../../domain/simpleCharacter'
import type { BlobStore } from '../../ports/blobStore'
import type { ClientInfo } from '../../ports/clientInfo'
import type { Clock } from '../../ports/clock'
import type { HtmlDomDocument, HtmlDomElement, HtmlDomNode } from '../../ports/htmlDom'
import type { HttpClient } from '../../ports/http'
import type { Logger } from '../../ports/logger'
import type { UserDialog } from '../../ports/userDialog'
import type { RisuChatParser } from '../contracts/cbs'
import type { RequestChatData } from '../contracts/llmRequest'
import type { ApplyMarkdownToNode } from '../contracts/render'

// 원본: reference/src/ts/translator/translator.ts:62-67 (runTranslator 가 만드는 arg)
export interface TranslateArg {
    from: string
    to: string
    host: string
    translatorNote?: string
}

// 원본: reference/src/ts/translator/translator.ts:507 (translateLLM 의 두 번째 인자)
export interface TranslateLLMArg {
    to: string
    from: string
    regenerate?: boolean
    translatorNote?: string
}

// 원본: 번역이 다루는 Element (appendChild 는 원본 reference/src/ts/translator/translator.ts:459, 462)
export interface TranslateHtmlElement extends HtmlDomElement {
    appendChild(child: HtmlDomNode): HtmlDomNode
}

// 원본: new DOMParser().parseFromString(html, 'text/html') 의 결과(Document 중 쓰는 것)
export interface TranslateHtmlDocument extends HtmlDomDocument {
    readonly body: TranslateHtmlElement
    createElement(tag: string): TranslateHtmlElement
    querySelector(sel: string): HtmlDomElement | null
}

// 원본: DOMParser.parseFromString 과 XMLSerializer.serializeToString (reference/src/ts/translator/translator.ts:202, 311, 490-491)
// 구현은 브라우저 DOM 을 대신하는 쪽(jsdom 등)이 한다.
export interface HtmlDocumentCodec {
    // 문자열이 아닌 값이 들어오면 DOMParser 처럼 문자열로 바꿔 읽는다.
    parse(html: string): TranslateHtmlDocument
    // XMLSerializer 와 같은 글로 내보낸다(최상위 html 에 xmlns 가 붙는다).
    serialize(doc: TranslateHtmlDocument): string
}

// 원본: reference/src/ts/process/scripts.ts:99 (processScriptFull). 번역은 editdisplay 만 부른다.
export type ProcessScriptFull = (
    char: character | groupChat | simpleCharacterArgument,
    data: string,
    mode: 'editdisplay',
    chatID?: number,
) => Promise<{ data: string }>

// 원본이 전역에서 읽던 것(설정, 지금 선택된 캐릭터, 채팅 진행 여부)과 바깥 세계.
export interface TranslatorDeps {
    // 원본: getDatabase(). 부를 때마다 지금 설정을 돌려준다(원본도 호출마다 읽는다).
    getDatabase(): Database
    // 원본: db.characters[get(selectedCharID)]. 없으면 undefined
    getSelectedCharacter(): character | groupChat | undefined
    // 원본: get(doingChat)
    isDoingChat(): boolean
    clock: Clock
    // 원본: sleep (reference/src/ts/util.ts:40)
    sleep(ms: number): Promise<void>
    // 원본의 toLocaleUpperCase() 가 따르는 브라우저 언어
    clientInfo: ClientInfo
    // 원본: navigator.userAgent (구글 번역 모바일 페이지 요청에 보낸다)
    getUserAgent(): string
    http: HttpClient
    dialog: UserDialog
    logger: Logger
    // LLM 번역 캐시를 담는 곳. 원본은 localforage 의 "LLMTranslateCache" 저장소였다.
    blobStore: BlobStore
    requestChatData: RequestChatData
    // 원본: risuChatParser. 지금 선택된 캐릭터·채팅이 이미 묶여 있는 것을 넘긴다(edittrans 정규식의 cbs 플래그가 쓴다).
    parseCbs: RisuChatParser
    // 원본: parseChatML (reference/src/ts/parser/chatML.ts:3-59). prompt 폴더의 것이므로 연결하는 쪽이 CBS 해석기를 묶어 넘긴다.
    parseChatML(data: string): OpenAIChat[] | null
    // 원본: getModuleRegexScripts (reference/src/ts/process/modules.ts:481)
    getModuleRegexScripts(): customscript[] | null | undefined
    processScriptFull: ProcessScriptFull
    applyMarkdownToNode: ApplyMarkdownToNode
    htmlCodec: HtmlDocumentCodec
    // 원본: new Audio(sendSound).play() (reference/src/ts/translator/translator.ts:294-295). 소리는 사용자 브라우저에서 난다.
    // 실패는 무시한다(원본 .catch(() => {})).
    playTranslateEndSound(): void | Promise<void>
}
