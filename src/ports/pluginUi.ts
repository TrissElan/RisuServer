// 플러그인이 연결된 브라우저의 화면(DOM)을 만지는 곳(구현 없음).
// 원본 reference/src/ts/plugins/apiV3/v3.svelte.ts:71-522 (SafeElement, SafeDocument, SafeMutationObserver),
// 939-1085 의 showContainer·hideContainer·getRootDocument, reference/src/ts/plugins/apiV3/developMode.ts 가 브라우저에서 직접 하던 일이다.
//
// 이 포트는 요소를 가리키는 참조 id(PluginUiRef)로만 말한다. 요소 자체는 브라우저에 있고, 서버는 참조 id 만 들고 있다.
// 허용 목록 검사(태그 허용 목록, x- 속성 제한, 허용된 이벤트 종류, DOMPurify 로 거르기)는 이 포트 앞(src/engine/plugin)에서 끝낸다.
// 그래서 이 포트로 나오는 값은 이미 걸러진 값이다. 구현은 받은 값을 그대로 DOM 에 적용한다.
//
// 연결된 브라우저가 없으면 구현은 모든 메서드에서 예외를 던진다. API 는 그 예외를 플러그인에 그대로 전달한다.
// 브라우저가 죽어도 플러그인 처리(AI 요청, 등록, 저장)는 이 포트를 거치지 않으므로 계속된다.

// 브라우저의 노드 하나를 가리키는 참조 id. 구현이 정한 불투명한 글자다.
export type PluginUiRef = string

// 원본: DOMRect 중 읽는 값(getBoundingClientRect, getClientRects 의 반환). 원본은 DOMRect, DOMRectList 를 그대로 돌려주었다.
export interface PluginUiRect {
    x: number
    y: number
    width: number
    height: number
    top: number
    right: number
    bottom: number
    left: number
}

// 이벤트를 붙이는 대상. 원본: SafeElement 의 #eventTarget (일반 요소는 그 요소, SafeDocument 는 document)
export type PluginUiEventTarget =
    | { kind: 'element', ref: PluginUiRef }
    | { kind: 'document' }

// 원본: addEventListener 의 options (boolean 은 capture 로 바뀐 뒤의 값)
export interface PluginUiListenerOptions {
    capture?: boolean
    once?: boolean
    passive?: boolean
}

// 브라우저가 알려 주는 이벤트의 원재료. 원본 trimEvent 가 instanceof 로 가르던 것을 구현이 kind 로 알려 준다.
// 어떤 값을 플러그인에 넘길지는 engine 이 정한다(원본 trimEvent 와 같다).
export interface PluginUiEventData {
    // 'mouse' 는 MouseEvent(PointerEvent 포함), 'keyboard' 는 KeyboardEvent, 나머지는 'other'
    kind: 'mouse' | 'keyboard' | 'other'
    type: string
    clientX?: number
    clientY?: number
    button?: number
    buttons?: number
    key?: string
    code?: string
    repeat?: boolean
    altKey?: boolean
    ctrlKey?: boolean
    shiftKey?: boolean
    metaKey?: boolean
}

// 원본: MutationObserverInit
export interface PluginUiMutationObserverInit {
    childList?: boolean
    attributes?: boolean
    characterData?: boolean
    subtree?: boolean
    attributeOldValue?: boolean
    characterDataOldValue?: boolean
    attributeFilter?: string[]
}

// 원본: SafeMutationObserver 생성자의 mutations.map (addedNodes, removedNodes 는 HTMLElement 만 남긴다)
export interface PluginUiMutationRecord {
    type: string
    target: PluginUiRef
    addedNodes: PluginUiRef[]
    removedNodes: PluginUiRef[]
}

// 핫 리로드에서 사용자가 고른 파일. 원본: developMode.ts 의 FileSystemFileHandle
export interface PluginUiPickedFile {
    // 이 파일을 다시 읽을 때 쓰는 참조 id
    id: string
}

// 원본: developMode.ts:35-41 (fileHandle.getFile() 의 이름, 수정 시각, 내용)
export interface PluginUiFileSnapshot {
    name: string
    lastModified: number
    text: string
}

export interface PluginUi {
    // ---------------------------------------------------------------- 플러그인 컨테이너(원본: 플러그인마다 만든 iframe)

    // 원본: v3.svelte.ts:1048-1075 (showContainer). type 이 'fullscreen' 이면 화면 전체를 덮는 배치(position fixed, top 0, left 0, 100%, border none, zIndex 1000)로
    // body 에 붙이고, 다른 type 이면 display 만 block 으로 한다.
    showContainer(pluginName: string, type: string): Promise<void>
    // 원본: v3.svelte.ts:1076-1078 (display none)
    hideContainer(pluginName: string): Promise<void>
    // 원본: reference/src/ts/plugins/apiV3/factory.ts:959-964 (terminate 안의 iframe.remove()). 플러그인을 내릴 때 컨테이너를 없앤다. 컨테이너가 없으면 아무 일도 하지 않는다.
    removeContainer(pluginName: string): Promise<void>

    // ---------------------------------------------------------------- 문서 (원본 SafeDocument)

    // 원본: new SafeDocument(document) 가 감싸는 document.documentElement
    documentElement(): Promise<PluginUiRef>
    // 원본: v3.svelte.ts:398 (document.createElement(tagName)). 허용 목록 검사는 이미 끝났다.
    createElement(tagName: string): Promise<PluginUiRef>
    // 원본: v3.svelte.ts:511 (document.querySelector). 없으면 null
    documentQuerySelector(selector: string): Promise<PluginUiRef | null>

    // ---------------------------------------------------------------- 요소 (원본 SafeElement)

    // 원본: element.getAttribute(name) (SafeElement 의 x- 검사는 이미 끝났다. freezed 검사와 style 속성 읽기에도 쓴다)
    getAttribute(ref: PluginUiRef, name: string): Promise<string | null>
    // 원본: element.setAttribute(name, value)
    setAttribute(ref: PluginUiRef, name: string, value: string): Promise<void>

    appendChild(parent: PluginUiRef, child: PluginUiRef): Promise<void>
    removeChild(parent: PluginUiRef, child: PluginUiRef): Promise<void>
    replaceChild(parent: PluginUiRef, newChild: PluginUiRef, oldChild: PluginUiRef): Promise<void>
    replaceWith(ref: PluginUiRef, newElement: PluginUiRef): Promise<void>
    // 원본: element.cloneNode(deep). 새 노드의 참조 id 를 돌려준다.
    cloneNode(ref: PluginUiRef, deep: boolean): Promise<PluginUiRef>
    prepend(ref: PluginUiRef, child: PluginUiRef): Promise<void>
    remove(ref: PluginUiRef): Promise<void>

    innerText(ref: PluginUiRef): Promise<string>
    textContent(ref: PluginUiRef): Promise<string | null>
    setTextContent(ref: PluginUiRef, value: string): Promise<void>
    setInnerText(ref: PluginUiRef, value: string): Promise<void>

    // 원본: (element.style as any)[property] = value
    setStyle(ref: PluginUiRef, property: string, value: string): Promise<void>
    // 원본: (element.style as any)[property]
    getStyle(ref: PluginUiRef, property: string): Promise<string>

    addClass(ref: PluginUiRef, className: string): Promise<void>
    removeClass(ref: PluginUiRef, className: string): Promise<void>
    setClassName(ref: PluginUiRef, className: string): Promise<void>
    getClassName(ref: PluginUiRef): Promise<string>
    hasClass(ref: PluginUiRef, className: string): Promise<boolean>

    focus(ref: PluginUiRef): Promise<void>

    // 원본: childNodes 중 HTMLElement 인 것만
    getChildren(ref: PluginUiRef): Promise<PluginUiRef[]>
    // 원본: parentElement. 없으면 null
    getParent(ref: PluginUiRef): Promise<PluginUiRef | null>

    getInnerHTML(ref: PluginUiRef): Promise<string>
    getOuterHTML(ref: PluginUiRef): Promise<string>
    // 걸러진 HTML 을 그대로 넣는다(engine 이 DOMPurify 로 먼저 거른다)
    setInnerHTML(ref: PluginUiRef, sanitizedHtml: string): Promise<void>
    setOuterHTML(ref: PluginUiRef, sanitizedHtml: string): Promise<void>

    clientHeight(ref: PluginUiRef): Promise<number>
    clientWidth(ref: PluginUiRef): Promise<number>
    clientTop(ref: PluginUiRef): Promise<number>
    clientLeft(ref: PluginUiRef): Promise<number>
    nodeName(ref: PluginUiRef): Promise<string>
    nodeType(ref: PluginUiRef): Promise<number>

    // 원본: querySelectorAll 중 HTMLElement 인 것만
    querySelectorAll(ref: PluginUiRef, selector: string): Promise<PluginUiRef[]>
    // 원본: querySelector 결과가 HTMLElement 일 때만, 아니면 null
    querySelector(ref: PluginUiRef, selector: string): Promise<PluginUiRef | null>

    getClientRects(ref: PluginUiRef): Promise<PluginUiRect[]>
    getBoundingClientRect(ref: PluginUiRef): Promise<PluginUiRect>
    // 원본: element.scrollIntoView(options)
    scrollIntoView(ref: PluginUiRef, options?: boolean | { behavior?: string, block?: string, inline?: string }): Promise<void>
    matches(ref: PluginUiRef, selector: string): Promise<boolean>

    // ---------------------------------------------------------------- 이벤트

    // 원본: tracked.eventTarget.addEventListener(type, listener, options). 돌려주는 값은 이 등록을 가리키는 id 이다.
    // 브라우저에서 이벤트가 나면 handler 가 불린다. 연결이 끊기면 등록은 사라진다.
    addEventListener(
        target: PluginUiEventTarget,
        type: string,
        options: PluginUiListenerOptions,
        handler: (event: PluginUiEventData) => void,
    ): Promise<string>
    // 원본: tracked.eventTarget.removeEventListener(type, listener, options)
    removeEventListener(listenerId: string): Promise<void>

    // ---------------------------------------------------------------- 관찰자

    // 원본: MutationObserver.observe(rawElement, options). observerId 는 부르는 쪽이 정한다(관찰자 하나가 요소 여러 개를 볼 수 있다).
    // 처음 부를 때 브라우저 쪽 관찰자를 만들고 onMutations 를 붙인다.
    observeMutations(
        observerId: string,
        ref: PluginUiRef,
        options: PluginUiMutationObserverInit,
        onMutations: (records: PluginUiMutationRecord[]) => void,
    ): Promise<void>
    // 원본: MutationObserver.disconnect(). 관찰한 적이 없는 id 면 아무 일도 하지 않는다.
    disconnectMutationObserver(observerId: string): Promise<void>

    // ---------------------------------------------------------------- 핫 리로드(원본: developMode.ts 의 브라우저 파일 선택)

    // 원본: developMode.ts:10 ('showOpenFilePicker' in window)
    isFilePickerSupported(): Promise<boolean>
    // 원본: developMode.ts:17-27 (.js, .ts 만 고르게 한다). 사용자가 고르지 않으면 null
    pickPluginFile(): Promise<PluginUiPickedFile | null>
    // 원본: developMode.ts:35-41 (fileHandle.getFile(), file.text())
    readPickedFile(file: PluginUiPickedFile): Promise<PluginUiFileSnapshot>
}
