// 원본: reference/src/lib/UI/PopupButton.svelte
//
// 옮긴 방식(동작 src/app/actions/UI/PopupButtonActions.ts)
// - instance: 서버만 쓰는 prop. 원본의 buttonId(Math.random())를 대신하는, 단추마다 다른 0 이 아닌 수. 같은 화면의 단추끼리 겹치지 않게 부모가 준다.
// - content: 원본의 children(창에 들어갈 snippet)을 대신한다. HTML 글을 브라우저로 보내지 않고, 창에 '무엇을 그릴지'(이름과 원시 값 인자)만 단추에 싣는다.
//   창 내용은 PopupList 가 그릴 때마다 이 이름으로 POPUP_CONTENTS 에서 그리는 함수를 찾아 지금 상태로 그린다.
// - 마우스 위치(e.clientX, e.clientY)는 data-fields 로 보낸다.
// - args 는 브라우저가 보낸 값이다. 그리는 함수는 args 를 검사하고 글은 이스케이프해서만 쓴다.
// - 단추의 click 은 data-stop 으로 멈춘다. 원본은 창이 떠 있을 때 단추를 누르면 문서의 click(창 닫기)이 먼저 돌고 단추의 일이 sleep(0) 뒤에 도는데,
//   서버판은 단추의 요청이 먼저 가서 창 닫기(PopupList 의 docclick)가 뒤에 오면 방금 연 창을 닫는다. 멈추면 닫기가 오지 않고 toggle 이 같은 결과를 낸다.
//   원본과 다른 점: 이 click 은 다른 문서 click 듣는이(docclick)에도 닿지 않는다.
//
// 부모가 자기 내용을 등록하는 방법
//   1. 부모의 파일에 그리는 함수를 만들어 내보낸다: (args: PopupContent['args'], ctx: ViewContext) => Promise<Html>. 원본에서 <PopupButton> 안에 쓰던 마크업을 그린다.
//      원본의 {@render ...} 이 읽던 상태는 ctx 와 args(원시 값)에서 읽는다.
//   2. src/view/UI/PopupList.ts 의 POPUP_CONTENTS 에 이름과 { deps, render } 를 한 줄 더한다. deps 는 내용이 읽는 상태 이름(dep.*)이고, 이것이 바뀌면 창 내용만 다시 그린다.
//   3. 부모가 PopupButton({ content: { name, args }, instance }) 를 부른다. 이름은 2 의 이름과 같아야 한다.
//   4. 동작 쪽: registerPopupButtonActions(registry, { hasContent: hasPopupContent }) 로 연결한다(최상위 연결의 일).
// 원본에서 PopupButton 을 쓰는 곳은 Chat.svelte 의 2곳이다(606-608: 내용 minorIconButtonsBody(true), 612-615: 내용 majorIconButtonsBody(true) 와 minorIconButtonsBody(true)). 둘 다 아직 옮겨지지 않았다.
import { POPUP_BUTTON_ACTION } from '../../app/actions/UI/PopupButtonActions'
import type { PopupContent } from '../../app/actions/UI/PopupButtonActions'
import { act, html, icon } from '../core'
import type { Component } from '../core'

export interface PopupButtonProps {
    content: PopupContent
    instance: number
}

export const PopupButton: Component<PopupButtonProps> = async ({ content, instance }) => {
    return html`<button${act({ name: POPUP_BUTTON_ACTION.toggle, args: { id: instance, name: content.name, args: content.args }, fields: ['clientX', 'clientY'], stop: true })} class="hover:text-blue-500 transition-colors button-icon-menu">${icon('MenuIcon', { size: 20 })}</button>`
}
