// 동작 표시. 원본의 이벤트 핸들러(onclick, oninput, onkeydown ...) 자리에 다는 속성을 만든다.
// 브라우저 JS(client/)는 이 속성만 보고 일한다. 원본 핸들러 하나가 서버의 동작 하나이다(src/app/session 의 ActionRegistry 에 같은 이름으로 등록한다).
// 이 파일의 표가 요소 속성 규약의 유일한 기준이다. src/web 과 client/ 는 이 표를 따르고, 아래 ACTION_ATTRS·CLIENT_VERBS 같은 값을 client/ 의 값과 테스트가 대조한다.
//
// 원칙: 조건·필드·재기는 요소 속성으로 선언한다. 로직은 서버의 동작에 둔다. 브라우저가 직접 하는 일(verb)은 원본의 DOM 조작 한 덩어리를 그대로 옮긴 것만 둔다
//       (값을 계산하거나 상태를 들고 판단하지 않는다. 원본이 그 덩어리 안에서 들던 작은 기억만 예외로 verb 안에 둔다).
//
// 속성 표. <E> 는 이벤트 이름(CLIENT_EVENTS 에 있는 것: click, input, change, keydown, keyup, submit, drop, dragover, mouseenter, mouseleave, contextmenu, focusout, animationend ...).
// click 은 이름 뒤 접미사를 생략한다(data-act, data-args ...). 다른 이벤트는 -<E> 를 붙인다(data-act-input, data-args-input ...).
// 한 요소에 이벤트별로 여러 동작을 달 수 있다(원본에서 onclick 과 onmouseenter 를 함께 쓰는 요소).
//
//   속성                       값                              뜻
//   data-act[-E]               동작 이름                        이 이벤트가 오면 서버에 보낼 동작('<원본 경로>#<핸들러>'). 필수
//   data-args[-E]              JSON                            동작 인자(원본 핸들러 안에서 쓰던 클로저 값: 목록 번호, 항목 id 등). 없으면 null
//   data-val[-E]               self | text | checked | #<id>   입력값을 어디서 읽어 함께 보낼지(원본의 bind:value 나 e.currentTarget.value 자리)
//                                                               self=이 요소의 value, text=textContent(contenteditable 의 bind:textContent),
//                                                               checked=체크 여부(불리언), #<id>=id 가 <id> 인 요소의 value(원본의 document.querySelector('#id').value)
//   data-key[-E]               조건 목록(쉼표로 구분)           이 이벤트(주로 keydown)는 조건이 맞을 때만 보내고, 아래 prevent·stop·verb 도 맞을 때만 한다.
//                                                               조건 하나: 'Enter' 처럼 키 이름만 쓰면 modifier 는 따지지 않는다.
//                                                               'ctrl+Enter', 'shift+*' 처럼 modifier(ctrl, shift, alt, meta)를 앞에 쓰면 그 modifier 가 눌려 있어야 한다('*' 는 아무 키).
//                                                               '^ctrl+alt+x' 처럼 ^ 로 시작하면 modifier 가 정확히 그 조합이어야 한다. 키 이름은 대소문자를 가리지 않는다.
//                                                               속성이 없으면 모든 이벤트를 보낸다. 속성이 있고 값이 비어 있으면 아무것도 보내지 않는다.
//   data-self[-E]              (값 없음)                        이벤트의 대상(event.target)이 이 요소 자신일 때만(원본의 e.target === e.currentTarget).
//                                                               조건이 맞지 않으면 보내지도 않고 prevent·stop·verb 도 하지 않는다(data-key 와 같다).
//   data-buttons[-E]           비트(1~31 정수)                  포인터·마우스 이벤트의 e.buttons 와 겹치는 비트가 있을 때만(1=왼쪽, 2=오른쪽, 4=가운데). 같은 규칙으로 보내지도 않는다.
//                                                               buttons 가 없는 이벤트(키 이벤트 등)에서는 맞지 않는 것으로 본다.
//   data-dragtype[-E]          끌기 종류(글 하나)               끌기 이벤트는 e.dataTransfer.types 에 이 값이 있을 때만(원본의 e.dataTransfer?.types.includes(종류) ?? false). 같은 규칙으로 보내지도 않는다.
//                                                               dataTransfer 가 없는 이벤트에서는 맞지 않는 것으로 본다. data-fields 의 dragData 가 이 종류의 값을 읽는다.
//   data-prevent[-E]           (값 없음)                        보내기 전에 브라우저의 기본 동작을 막는다(원본의 e.preventDefault()).
//   data-stop[-E]              (값 없음)                        이벤트 전달을 막는다(원본의 e.stopPropagation()). 위 조건(key·self·buttons·dragtype)이 있으면 맞을 때만 한다.
//   data-fields[-E]            쉼표로 구분한 이벤트 필드 이름   이벤트에서 읽어 함께 보낼 값. EVENT_FIELDS 중에서 쓴다(아래 필드 표).
//                                                               있으면 서버로 가는 입력값은 { value: <data-val 로 읽은 값 또는 null>, fields: { 이름: 값 } } 로 감싼다.
//   data-measure[-E]           대상 목록(쉼표로 구분)           보낼 때 대상의 크기를 재서 입력값의 measures 에 싣는다. 대상: self(이 요소), #<id>(id 가 <id> 인 요소), window.
//                                                               요소는 clientWidth·clientHeight·scrollWidth·scrollHeight·scrollTop·scrollLeft·offsetWidth·offsetHeight·offsetTop·offsetLeft(ELEMENT_MEASURE_KEYS)와
//                                                               getBoundingClientRect 의 left·top·right·bottom·width·height 를 잰다. window 는 innerWidth·innerHeight·scrollX·scrollY(WINDOW_MEASURE_KEYS).
//                                                               없는 요소는 null. 입력값은 { value, fields?, measures: { 대상: {...} 또는 null } } 이 된다(src/app/actions/core/args.ts 의 parseMeasures 가 검사한다). 동작 이름이 있을 때만 쓴다.
//   data-observe[-E]           JSON                            이벤트 visible·hidden 에서만. 보이는지 지켜보는 방식(원본의 IntersectionObserver 옵션): { threshold?: 수 또는 수 배열, margin?: 글(rootMargin), ratio?: 수, repeat?: 불리언 }.
//                                                               ratio 가 있으면 '보임' 은 intersectionRatio > ratio, 없으면 isIntersecting 이다. 속성이 아예 없으면 { threshold: 0.5, ratio: 0.5 }(원본 UI/GUI/LazyPortal.svelte:22-31).
//                                                               visible 은 처음 보이게 됐을 때 한 번만 하고, repeat 가 참이거나 같은 요소에 hidden 이 달려 있으면 보이게 될 때마다 한다.
//                                                               hidden 은 보이던 요소가 보이지 않게 될 때마다 한다. 둘을 함께 달면 설정은 visible 쪽 속성을 쓴다.
//   data-delay[-E]             밀리초(0 이상 정수)              연달아 일어나는 이벤트를 모아 마지막 것만 보낸다. input 이벤트의 기본값은 150, 나머지는 0(DEFAULT_DELAY).
//   data-detach[-E]            (값 없음)                        응답을 기다리지 않는다(바뀐 영역은 서버 이벤트로 간다).
//   data-files[-E]             최대 개수(양의 정수)             이 이벤트에서 올릴 파일 수. 앞에서부터 그만큼만 올린다. 없으면 전부(원본이 파일 하나만 쓰는 자리는 1).
//   data-item                  식별자                           이벤트와 무관. 같은 부모 아래 순서가 바뀌거나 중간에 끼는 목록의 자식에 단다.
//                                                               브라우저가 영역을 고칠 때 이 값으로 자식을 짝지어 옮긴다(스크롤·초점·재생 중인 소리가 유지된다). 없으면 id, 그것도 없으면 위치 순서.
//                                                               같은 부모 아래에서 겹치지 않아야 한다. item(id) 가 만든다.
//   data-morph-skip            (값 없음)                        옛 요소와 새 요소에 모두 있으면 처음 만들어진 뒤 속성과 안쪽을 고치지 않는다. 같은 자리의 옛 요소에 없으면 새 요소로 바꿔 끼운다(아래 '브라우저가 스스로 지키는 것').
//   data-client[-E]            동작 말투(verb)                  브라우저에서만 되는 일(아래 표). 서버 동작과 별개로 이벤트 때 브라우저가 직접 한다. data-act 없이 단독으로도 쓴다.
//   data-client-arg[-E]        글                              data-client 의 인자
//
// 이벤트 필드(EVENT_FIELDS. data-fields 에 쓴다). 이벤트에 없는 값은 null 이다.
//   key(없으면 ''), ctrlKey, shiftKey, altKey, metaKey, clientX, clientY, pageX, pageY, button, buttons, offsetX, offsetY,
//   pointerId, pointerType, deltaX, deltaY, deltaMode(wheel), detail, repeat, isComposing, code,
//   touchX·touchY(첫 changedTouches 의 clientX·clientY. 터치 이벤트가 아니면 null),
//   dataTransferTypes(드래그 이벤트의 Array.from(e.dataTransfer.types). 없으면 []),
//   dragData(drop 이벤트에서 e.dataTransfer.getData(data-dragtype 의 값). data-dragtype 이 없거나 dataTransfer 가 없으면 null),
//   selectionStart·selectionEnd(이벤트 대상 입력칸의 것, 대상이 입력칸이 아니면 이 요소의 것. 입력칸이 아니면 null),
//   selectionText(window.getSelection().toString()).
//
// 이벤트 이름(CLIENT_EVENTS)은 일반 DOM 이벤트(DOM_EVENTS) 말고 아래 것이 더 있다.
//   - 끝에 capture 가 붙은 것(CAPTURE_EVENTS: clickcapture, submitcapture. 원본의 onclickcapture 자리): 같은 이벤트를 대상으로 내려가는 단계에서 처리한다.
//     바깥 요소부터 안쪽 순서이고, 여기서 data-stop 이 되면 안쪽과 올라가는 처리는 오지 않는다.
//   - 문서·창의 이벤트(DOCUMENT_EVENTS: docclick, docmousedown, dockeydown, docscroll, winresize, winblur ... 원본의 document.addEventListener, window.addEventListener, <svelte:window>·<svelte:document> 자리):
//     이 요소가 화면에 있는 동안, 문서 어디에서 그 이벤트가 일어나도 이 요소에 단 동작·verb 를 한다. 대상에서 조상으로 올라가는 처리(요소 위임)가 끝난 뒤에 한다.
//     올라가는 도중 data-stop 으로 멈춘 이벤트는 오지 않는다(원본의 stopPropagation 과 같다). 요소가 화면에서 사라지면 더 하지 않는다. data-key·data-self·data-buttons·prevent 가 같이 통한다.
//     요소마다 문서 순서대로 처리한다. 창 이벤트(winresize, winblur, winfocus)는 창 자신에게 온 것만 듣는다.
//   - 합성 이벤트(SYNTHETIC_EVENTS): 요소 자신에게만 맞춘다. 브라우저가 DOM 이벤트들을 모아 만든다.
//       render      영역이 그려졌을 때(처음 나타남과 영역 교체). data-client 만 쓸 수 있다.
//       longpress   원본 reference/src/ts/gui/longtouch.ts 의 길게 누르기 그대로: 요소 안에서 mousedown 이 일어난 뒤 500ms 동안 창의 mousemove 도, 요소 안의 mouseup 도 없으면 한 번.
//                   필드는 그 mousedown 이벤트에서 읽는다. 원본의 방식은 이것 하나뿐이라 구별 인자는 없다. 터치는 원본도 다루지 않는다(브라우저가 만드는 contextmenu 는 contextmenu 이벤트로 받는다).
//       visible     요소가 보이게 됐을 때(data-observe 참고). 원본 UI/GUI/LazyPortal.svelte 의 IntersectionObserver.
//       hidden      보이던 요소가 보이지 않게 됐을 때(data-observe 참고).
//       elresize    요소나 그 자식의 크기가 바뀌었을 때, 그리고 처음 지켜보기 시작할 때(원본 Others/WelcomeRisu.svelte:89-107 의 ResizeObserver 와 같다).
//       tap, doubletap   원본 Others/HypaV3Modal/utils.ts 의 handleDualAction 이 내는 둘. 터치 환경('ontouchend' in window)에서는 touchend 로 가려낸다: 300ms 안에 두 번째 touchend 가 없으면 tap(300ms 뒤),
//                        있으면 doubletap(두 번째 touchend 에서 바로, 그 touchend 의 기본 동작을 막는다). 그 밖의 환경에서는 click 에서 shift 가 눌려 있으면 doubletap, 아니면 tap(바로).
//   - 이 이벤트들의 속성 이름도 같은 규칙이다(data-act-docclick, data-client-visible ...).
//
// 밀리는 이벤트(COALESCED_EVENTS): 같은 요소·같은 이벤트의 앞 요청이 응답을 기다리는 동안 새로 온 것은 마지막 하나만 남겨 응답 뒤에 보낸다(자동. data-delay 와 함께 쓸 수 있다).
//   포인터·마우스·터치 움직임, 스크롤, 휠, 끌기 위, 창·요소 크기처럼 쏟아지는 이벤트용이다. 서버가 응답하는 시간만큼 건너뛴다.
//
//   data-client verb(CLIENT_VERBS). 인자는 data-client-arg 의 글. '대상' 이 있는 verb 의 대상은 self(이 요소, 기본), window(창), 그 밖의 글은 CSS 선택자(document.querySelector 의 첫 요소. '#<id>' 도 이것이다).
//   render 이벤트에서는 초점·선택·스크롤처럼 한 번만 하는 verb(focus, select-all, set-selection, scroll-into-view, scroll-to)는 요소가 처음 나타났을 때만 한다(영역을 다시 그릴 때마다 되풀이하지 않는다).
//     이름                    인자                                    하는 일                                                                                     원본 근거
//     open-url                주소                                    새 창으로 연다
//     copy-text               글                                      클립보드에 쓴다
//     drop-effect-files       -                                       dragover 에서 dropEffect 를 정한다. e.dataTransfer.types 에 'application/x-risu-sidebar-drag' 나 'application/x-risu-app-internal-drag' 가 있으면 'none',
//                                                                     'Files' 가 있으면 'copy', 아니면 'none'. preventDefault 는 data-prevent 가 한다                  App.svelte:51-60
//     drop-effect             none | copy | move | link               dragover 에서 e.dataTransfer.dropEffect = 인자(조건은 data-dragtype 등으로 건다)                    Setting/botpreset.svelte:126
//     drag-set-data           JSON { data: { 종류: 값 }, effectAllowed?, image?: 'self' }
//                                                                     dragstart 에서 e.dataTransfer.setData(종류, 값)을 차례로 하고 effectAllowed 를 정한다. image 가 'self' 이면 setDragImage(이 요소, 10, 10).    App.svelte:62-64, Setting/botpreset.svelte:54-60,160
//     pointer-capture         -                                       이 요소가 e.pointerId 의 포인터를 붙든다(setPointerCapture)
//     pointer-release         -                                       releasePointerCapture(e.pointerId)
//     autosize                -                                       글칸 높이 맞춤(TextAreaResizable 의 resize: height 를 '0px' 로 했다가 'calc(<scrollHeight>px + 1rem)'). render 에서는 그대로 하고,
//                                                                     input 에서는 원본의 handleInput 처럼 scrollHeight 가 지난번에 읽은 값과 다를 때만 한다           UI/GUI/TextAreaResizable.svelte:13-27
//     segmented-indicator     -                                       SegmentedControl 의 미끄러지는 표시: 요소(.segmented-control-container) 안의 '.segmented-btn-active' 단추를 재서
//                                                                     '.segmented-indicator' 의 style 을 'transform: translateX(<x>px); width: <w>px;' 로 정한다(활성 단추가 없으면 style 을 지운다).
//                                                                     처음 한 번은 'no-transition' 을 붙였다가 다음 프레임에 뗀다. render 와 winresize 에 단다             UI/GUI/SegmentedControl.svelte:25-62
//     scroll-into-view        JSON { target?, behavior?, block?, inline? }
//                                                                     대상.scrollIntoView({ behavior, block, inline }). 값은 DOM 의 것(behavior: instant|smooth|auto, block·inline: start|center|end|nearest)   ChatScreens/Chats.svelte:193 외
//     scroll-to               JSON { target?, top?, left?, by?, behavior? }
//                                                                     대상.scrollTo({ top, left, behavior }). by 가 참이면 scrollBy. top·left 는 수(픽셀), 'end'(scrollHeight·scrollWidth),
//                                                                     { client: 비율 }(clientHeight·clientWidth 의 비율. 예: { client: 0.7 }) 중 하나. 대상 window 도 된다. scrollTop = 수 도 이것이다   Others/IrisModal.svelte:218, WelcomeRisu.svelte:110
//     select-all              -                                       입력칸의 글 전부 고르기(select())                                                              Others/AlertComp.svelte:102
//     set-selection           JSON { start, end }                     입력칸의 선택 범위(setSelectionRange)                                                           Others/HypaV3Modal.svelte:497
//     blur                    -                                       이 요소에서 초점을 뺀다(blur())
//     click                   -                                       이 요소를 누른 것으로 한다(element.click())                                                    Setting/botpreset.svelte:210 외(e.currentTarget.click())
//     keep-alive-sound        -                                       조용한 소리를 재생해 세션을 붙든다
//     focus                   -                                       이 요소에 초점
//     window-close            -                                       window.close()
//     textarea-highlight, textarea-autocomplete, textarea-keydown, textarea-hide-autocomplete(UI/GUI/TextAreaInput 의 자동완성·강조 DOM 일)
//     — 정해진 목록은 client/ 가 구현한다. 새 verb 가 필요하면 만든 작업자가 보고에 적는다. 서버가 응답으로 시키는 일(클립보드 쓰기, 소리 재생 등)은 verb 가 아니라 src/web/protocol.ts 의 BrowserCommand 이다.
//
// 브라우저가 서버에 보내는 값: { name, args, input }. input 은 data-val 로 읽은 값(없으면 null). data-fields·data-measure 가 있으면 위처럼 감싼 값이 input 이다({ value, fields?, measures? }).
// 파일: <input type="file"> 의 data-act-change, 그리고 data-act-drop 이나 data-act-paste 가 있는 요소에서는 브라우저가 고른·끌어다 놓은·붙여 넣은 파일을 먼저 서버에 올린 뒤 동작을 보낸다
//   (파일이 없으면 파일 없이 보낸다). 그때 input 은 { value, fields?, measures?, files: 올린 파일 참조[] } 이다. 서버가 참조를 올린 파일로 바꿔 동작에 넘긴다(모양은 src/web/protocol.ts 의 UploadedFile).
// data-act 없이 data-prevent, data-stop, data-client 만 있는 요소도 된다(그 이벤트에 그 일만 한다).
// 입력 칸(bind:value 자리)은 data-act-input(또는 -change)과 data-val="self" 를 달아 값이 바뀔 때마다 동작을 보낸다.
//
// 서버가 영역을 다시 그릴 때 브라우저가 스스로 지키는 것(client/ 의 일)
//   - 글자를 치고 있는 입력칸(초점이 있는 input·textarea·select)의 값, 커서, 선택 범위는 서버가 보낸 HTML 로 고치지 않는다. 초점이 빠지면 다음 갱신부터 서버 값을 따른다.
//   - <details> 의 open 은 요소가 처음 만들어질 때만 서버 값을 따르고, 그 뒤에는 건드리지 않는다.
//   - 초점이 있는 contenteditable 요소(그 요소이거나 초점이 그 안에 있을 때)의 안쪽과 선택 범위는 고치지 않는다. 속성은 맞춘다. 초점이 빠지면 다음 갱신부터 서버 값을 따른다.
//   - data-morph-skip 이 옛 요소와 새 요소에 모두 있으면 처음 만들어진 뒤 속성과 안쪽을 고치지 않는다. 같은 자리의 옛 요소에 없으면 새 요소로 바꿔 끼운다(브라우저가 스스로 채우는 요소용: 자동완성 목록 등).
//   - 요소 위임 이벤트 가운데 touchstart·touchmove·wheel 은 preventDefault 를 쓸 수 있도록 passive 가 아닌 듣는이로 듣는다(원본 ChatScreens/ResizeBox.svelte:49 의 { passive: false }).
import type { ActionValue } from '../../app/session/actions'
import { Html } from './html'
import { escapeHtml } from './svelteAttrs'

export type ActionValueSource = 'self' | 'text' | 'checked' | `#${string}`

export type EventField =
    | 'key' | 'ctrlKey' | 'shiftKey' | 'altKey' | 'metaKey' | 'clientX' | 'clientY' | 'pageX' | 'pageY' | 'button' | 'dataTransferTypes'
    | 'buttons' | 'pointerId' | 'pointerType' | 'deltaX' | 'deltaY' | 'deltaMode' | 'detail' | 'repeat' | 'isComposing' | 'code'
    | 'offsetX' | 'offsetY' | 'touchX' | 'touchY' | 'dragData' | 'selectionStart' | 'selectionEnd' | 'selectionText'

// 요소 속성 이름(접미사 없는 click 형). client/ 의 값과 테스트가 대조한다.
export const ACTION_ATTRS = {
    act: 'data-act',
    args: 'data-args',
    val: 'data-val',
    key: 'data-key',
    self: 'data-self',
    buttons: 'data-buttons',
    dragtype: 'data-dragtype',
    prevent: 'data-prevent',
    stop: 'data-stop',
    fields: 'data-fields',
    measure: 'data-measure',
    observe: 'data-observe',
    client: 'data-client',
    clientArg: 'data-client-arg',
    delay: 'data-delay',
    detach: 'data-detach',
    files: 'data-files',
    item: 'data-item',
    morphSkip: 'data-morph-skip',
} as const

export const EVENT_FIELDS: readonly EventField[] = [
    'key', 'ctrlKey', 'shiftKey', 'altKey', 'metaKey', 'clientX', 'clientY', 'pageX', 'pageY', 'button', 'dataTransferTypes',
    'buttons', 'pointerId', 'pointerType', 'deltaX', 'deltaY', 'deltaMode', 'detail', 'repeat', 'isComposing', 'code',
    'offsetX', 'offsetY', 'touchX', 'touchY', 'dragData', 'selectionStart', 'selectionEnd', 'selectionText',
]

// data-measure 가 재는 값(client/actions.js 와 src/app/actions/core/args.ts 가 같은 이름을 쓴다)
export const ELEMENT_MEASURE_KEYS = [
    'clientWidth', 'clientHeight', 'scrollWidth', 'scrollHeight', 'scrollTop', 'scrollLeft',
    'offsetWidth', 'offsetHeight', 'offsetTop', 'offsetLeft', 'left', 'top', 'right', 'bottom', 'width', 'height',
] as const
export const WINDOW_MEASURE_KEYS = ['innerWidth', 'innerHeight', 'scrollX', 'scrollY'] as const

export const CLIENT_VERBS = [
    'open-url', 'copy-text', 'drop-effect-files', 'drop-effect', 'drag-set-data', 'pointer-capture', 'pointer-release',
    'autosize', 'segmented-indicator', 'scroll-into-view', 'scroll-to', 'select-all', 'set-selection', 'blur', 'click',
    'keep-alive-sound', 'focus', 'window-close',
    'textarea-highlight', 'textarea-autocomplete', 'textarea-keydown', 'textarea-hide-autocomplete',
] as const

// data-delay 가 없을 때의 기본 지연(밀리초)
export const DEFAULT_DELAY = { input: 150, other: 0 } as const

// 브라우저가 문서에서 잡아(위임) 요소로 올려 보내는 DOM 이벤트
export const DOM_EVENTS = [
    'click', 'dblclick', 'contextmenu', 'mousedown', 'mouseup', 'mouseover', 'mouseout', 'mouseenter', 'mouseleave', 'mousemove',
    'pointerdown', 'pointerup', 'pointermove', 'pointercancel', 'pointerenter', 'pointerleave', 'input', 'change', 'submit',
    'keydown', 'keyup', 'keypress', 'focus', 'blur', 'focusin', 'focusout',
    'dragstart', 'dragend', 'dragenter', 'dragover', 'dragleave', 'drop', 'paste', 'cut', 'copy',
    'touchstart', 'touchend', 'touchmove', 'touchcancel', 'scroll', 'wheel', 'animationstart', 'animationend', 'transitionend',
] as const

// 대상으로 내려가는 단계에서 처리하는 이벤트 이름 -> DOM 이벤트(원본의 onclickcapture, onsubmitcapture)
export const CAPTURE_EVENTS = { clickcapture: 'click', submitcapture: 'submit' } as const

// 문서·창의 이벤트 이름 -> DOM 이벤트. 앞말 doc 은 문서에서, win 은 창에서 듣는다.
export const DOCUMENT_EVENTS = {
    docclick: 'click',
    doccontextmenu: 'contextmenu',
    docmousedown: 'mousedown',
    docmouseup: 'mouseup',
    docmousemove: 'mousemove',
    dockeydown: 'keydown',
    dockeyup: 'keyup',
    docpointerdown: 'pointerdown',
    docpointermove: 'pointermove',
    docpointerup: 'pointerup',
    doctouchstart: 'touchstart',
    doctouchmove: 'touchmove',
    doctouchend: 'touchend',
    docscroll: 'scroll',
    docselectionchange: 'selectionchange',
    docdragend: 'dragend',
    docdrop: 'drop',
    docvisibilitychange: 'visibilitychange',
    winresize: 'resize',
    winblur: 'blur',
    winfocus: 'focus',
} as const

// 문서 이벤트 가운데 창 자신에게 온 것만 듣는 것
export const WINDOW_EVENTS = ['winresize', 'winblur', 'winfocus'] as const

// 브라우저가 DOM 이벤트들을 모아 만드는 이벤트(요소 자신에게만 맞춘다)
export const SYNTHETIC_EVENTS = ['render', 'longpress', 'visible', 'hidden', 'elresize', 'tap', 'doubletap'] as const

// 브라우저가 듣는 이벤트 이름 전부. act() 는 이 밖의 이벤트를 던진다.
export const CLIENT_EVENTS = [
    ...DOM_EVENTS,
    ...(Object.keys(CAPTURE_EVENTS) as Array<keyof typeof CAPTURE_EVENTS>),
    ...(Object.keys(DOCUMENT_EVENTS) as Array<keyof typeof DOCUMENT_EVENTS>),
    ...SYNTHETIC_EVENTS,
] as const

// 위 이벤트 가운데 버블링하지 않아 요소 자신에게만 맞추는 것
export const NON_BUBBLING_EVENTS = ['mouseenter', 'mouseleave', 'pointerenter', 'pointerleave', 'focus', 'blur', 'scroll', 'render', 'longpress', 'visible', 'hidden', 'elresize', 'tap', 'doubletap'] as const

// 요청이 응답을 기다리는 동안 새로 온 것은 마지막 하나만 남기는 이벤트
export const COALESCED_EVENTS = [
    'pointermove', 'mousemove', 'touchmove', 'scroll', 'wheel', 'dragover',
    'docpointermove', 'docmousemove', 'doctouchmove', 'docscroll', 'winresize', 'elresize',
] as const

// data-observe 의 값(visible·hidden 에서). 원본의 IntersectionObserver 옵션.
// interface 가 아니라 type 인 이유: ActRef 를 동작 인자(ActionValue)로 넘기는 자리가 있어 인덱스 시그니처와 맞아야 한다.
export type ObserveOptions = {
    threshold?: number | number[]
    // rootMargin
    margin?: string
    // 있으면 '보임' 은 intersectionRatio > ratio, 없으면 isIntersecting
    ratio?: number
    // 참이면 보이게 될 때마다
    repeat?: boolean
}

// 원본의 이벤트 핸들러 하나.
export interface Act {
    // 동작 이름('<원본 경로>#<핸들러>')
    name: string
    // 이벤트 이름. 기본 click
    event?: string
    args?: ActionValue
    value?: ActionValueSource
    // 키 조건 목록(위 표). 빈 배열이면 아무것도 보내지 않는다.
    keys?: string[]
    // 이벤트의 대상이 이 요소 자신일 때만(원본의 e.target === e.currentTarget)
    self?: boolean
    // 포인터·마우스 이벤트의 e.buttons 와 겹치는 비트(1~31)가 있을 때만
    buttons?: number
    // 끌기 이벤트의 e.dataTransfer.types 에 이 값이 있을 때만. 필드 dragData 가 이 종류의 값을 읽는다.
    dragtype?: string
    prevent?: boolean
    stop?: boolean
    fields?: EventField[]
    // 보낼 때 재서 입력값의 measures 에 싣는 대상 목록: 'self', '#<id>', 'window'. 동작 이름이 있을 때만 쓴다.
    measure?: string[]
    // visible·hidden 이벤트에서 보이는지 지켜보는 방식
    observe?: ObserveOptions
    // 연달아 일어나는 이벤트를 모아 마지막 것만 보내는 지연(밀리초, 0 이상 정수). 동작 이름이 있을 때만 쓴다.
    delay?: number
    // 응답을 기다리지 않는다. 동작 이름이 있을 때만 쓴다.
    detach?: boolean
    // 이 이벤트에서 올릴 파일 수(양의 정수, 앞에서부터). 없으면 전부. 동작 이름이 있을 때만 쓴다.
    files?: number
    // 브라우저에서만 되는 일
    client?: string
    clientArg?: string
}

const NAME_PATTERN = /^[A-Za-z0-9_./$-]+#[A-Za-z0-9_$]+$/
const EVENT_PATTERN = /^[a-z]+$/
const MEASURE_TARGET_PATTERN = /^(self|window|#[^\s,]+)$/
const DRAG_TYPE_PATTERN = /^[^\s,]+$/

function suffix(event: string): string {
    return event === 'click' ? '' : '-' + event
}

function one(name: string, value: string | null): string {
    return value === null ? ` ${name}` : ` ${name}="${escapeHtml(value, true)}"`
}

function checkObserve(observe: ObserveOptions): void {
    const { threshold, margin, ratio, repeat } = observe
    const thresholds = threshold === undefined ? [] : Array.isArray(threshold) ? threshold : [threshold]
    for (const t of thresholds) {
        if (typeof t !== 'number' || !Number.isFinite(t) || t < 0 || t > 1) {
            throw new Error(`observe.threshold 는 0 이상 1 이하의 수여야 한다: ${String(t)}`)
        }
    }
    if (margin !== undefined && (typeof margin !== 'string' || !/^(-?[0-9.]+(px|%)\s*){1,4}$/.test(margin))) {
        throw new Error(`observe.margin 모양이 틀렸다: ${String(margin)}`)
    }
    if (ratio !== undefined && (typeof ratio !== 'number' || !Number.isFinite(ratio) || ratio < 0 || ratio > 1)) {
        throw new Error(`observe.ratio 는 0 이상 1 이하의 수여야 한다: ${String(ratio)}`)
    }
    if (repeat !== undefined && typeof repeat !== 'boolean') {
        throw new Error('observe.repeat 는 불리언이어야 한다')
    }
}

// 동작 하나를 속성 글로 만든다. 템플릿에서 ${act({...})} 로 요소 태그 안에 끼운다.
// 원본: 이벤트 핸들러 속성(onclick 등) 자리. 규약은 위 표.
export function act(spec: Act): Html {
    const event = spec.event ?? 'click'
    if (!EVENT_PATTERN.test(event)) {
        throw new Error(`이벤트 이름 모양이 틀렸다: ${event}`)
    }
    if (!(CLIENT_EVENTS as readonly string[]).includes(event)) {
        throw new Error(`브라우저가 듣지 않는 이벤트이다: ${event}`)
    }
    if (spec.client !== undefined && !(CLIENT_VERBS as readonly string[]).includes(spec.client)) {
        throw new Error(`모르는 data-client verb 이다: ${spec.client}`)
    }
    const s = suffix(event)
    let out = ''
    if (spec.name !== undefined && spec.name !== '') {
        if (!NAME_PATTERN.test(spec.name)) {
            throw new Error(`동작 이름 모양이 틀렸다: ${spec.name}`)
        }
        out += one('data-act' + s, spec.name)
        if (spec.args !== undefined) {
            out += one('data-args' + s, JSON.stringify(spec.args))
        }
        if (spec.value !== undefined) {
            out += one('data-val' + s, spec.value)
        }
        if (spec.fields !== undefined && spec.fields.length > 0) {
            for (const field of spec.fields) {
                if (!EVENT_FIELDS.includes(field)) {
                    throw new Error(`모르는 이벤트 필드이다: ${String(field)}`)
                }
            }
            out += one('data-fields' + s, spec.fields.join(','))
        }
        if (spec.measure !== undefined && spec.measure.length > 0) {
            for (const target of spec.measure) {
                if (!MEASURE_TARGET_PATTERN.test(target)) {
                    throw new Error(`재기 대상 모양이 틀렸다: ${target}`)
                }
            }
            out += one('data-measure' + s, spec.measure.join(','))
        }
        if (spec.delay !== undefined) {
            if (!Number.isInteger(spec.delay) || spec.delay < 0) {
                throw new Error(`delay 는 0 이상의 정수여야 한다: ${spec.delay}`)
            }
            out += one('data-delay' + s, String(spec.delay))
        }
        if (spec.detach) {
            out += one('data-detach' + s, null)
        }
        if (spec.files !== undefined) {
            if (!Number.isInteger(spec.files) || spec.files < 1) {
                throw new Error(`files 는 1 이상의 정수여야 한다: ${spec.files}`)
            }
            out += one('data-files' + s, String(spec.files))
        }
    }
    if (spec.keys !== undefined) {
        out += one('data-key' + s, spec.keys.join(','))
    }
    if (spec.self) {
        out += one('data-self' + s, null)
    }
    if (spec.buttons !== undefined) {
        if (!Number.isInteger(spec.buttons) || spec.buttons < 1 || spec.buttons > 31) {
            throw new Error(`buttons 는 1 이상 31 이하의 정수여야 한다: ${spec.buttons}`)
        }
        out += one('data-buttons' + s, String(spec.buttons))
    }
    if (spec.dragtype !== undefined) {
        if (!DRAG_TYPE_PATTERN.test(spec.dragtype)) {
            throw new Error(`dragtype 모양이 틀렸다: ${spec.dragtype}`)
        }
        out += one('data-dragtype' + s, spec.dragtype)
    }
    if (spec.observe !== undefined) {
        if (event !== 'visible' && event !== 'hidden') {
            throw new Error(`observe 는 visible·hidden 이벤트에서만 쓴다: ${event}`)
        }
        checkObserve(spec.observe)
        out += one('data-observe' + s, JSON.stringify(spec.observe))
    }
    if (spec.prevent) {
        out += one('data-prevent' + s, null)
    }
    if (spec.stop) {
        out += one('data-stop' + s, null)
    }
    if (spec.client !== undefined) {
        out += one('data-client' + s, spec.client)
        if (spec.clientArg !== undefined) {
            out += one('data-client-arg' + s, spec.clientArg)
        }
    }
    return new Html(out)
}

// 한 요소에 이벤트별로 여러 동작을 단다. 같은 이벤트를 두 번 쓰면 던진다.
export function acts(...specs: (Act | null | undefined | false)[]): Html {
    const seen = new Set<string>()
    let out = ''
    for (const spec of specs) {
        if (!spec) {
            continue
        }
        const event = spec.event ?? 'click'
        if (seen.has(event)) {
            throw new Error(`한 요소에 같은 이벤트(${event})의 동작을 두 번 달 수 없다`)
        }
        seen.add(event)
        out += act(spec).html
    }
    return new Html(out)
}

// 목록 자식의 식별자 속성(data-item). 같은 부모 아래에서 겹치지 않아야 한다.
export function item(id: string | number): Html {
    return new Html(one('data-item', String(id)))
}

// 동작 참조. 원본에서 자식 컴포넌트에 넘기던 콜백(onclick={() => {...}}, close={() => {...}})은 이 값으로 넘긴다.
// 받는 컴포넌트는 act({ ...ref, event }) 로 자기 요소에 단다.
export type ActRef = Omit<Act, 'event'>
