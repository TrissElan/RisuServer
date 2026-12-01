// 원본: reference/src/lib/UI/PopupList.svelte
//
// 떠 있는 창. popupStore.children 이 있을 때만 그린다(App 의 겹침 창 영역이 조건을 본다. 여기서도 같은 조건으로 비운다).
// 창 위치는 원본이 window.innerWidth·innerHeight 를 읽는 자리를 ClientInfo 의 화면 크기로 계산한다.
//
// 창 내용: 원본의 children 은 snippet 이다. 서버판 popupStore.children 은 '무엇을 그릴지'(PopupContent: 이름과 원시 값 인자)를 돌려주는 함수이고(PopupButtonActions.ts 머리 주석),
// 이 컴포넌트가 그릴 때마다 그 이름으로 아래 POPUP_CONTENTS 에서 그리는 함수를 찾아 지금 상태로 그린다.
// 내용은 자기 영역(lib/UI/PopupList.svelte/content)에 그려, 내용이 읽는 상태(entry.deps)가 바뀌면 창 내용만 다시 그린다.
// 브라우저가 보낸 HTML 은 어디에도 들어가지 않는다. 등록되지 않은 이름은 동작에서 거절되고, 여기서 만나면 던진다.
//
// 표를 늘리는 방법은 src/view/UI/PopupButton.ts 머리 주석에 있다.
//
// 원본의 onMount(sleep(0) 뒤 document 의 click 리스너 추가)와 onDestroy(리스너 제거)는 창 요소의 docclick 이벤트로 한다:
// 창이 화면에 있는 동안 문서 어디의 click 이든 close 동작을 보내고, 창이 사라지면 더 보내지 않는다. 창이 그려지기 전의 click 은 오지 않는다(원본의 sleep(0)과 같은 효과).
// 창이 떠 있을 때 메뉴 단추(PopupButton)를 누르는 경우는 PopupButton.ts 머리 주석에 있다.
import { decodePopupContent } from '../../app/actions/UI/PopupButtonActions'
import type { PopupContent } from '../../app/actions/UI/PopupButtonActions'
import { POPUP_LIST_ACTION } from '../../app/actions/UI/PopupListActions'
import { CHAT, chatState } from '../../app/chat'
import { CHAT_BODY, chatBodyState } from '../../app/actions/ChatScreens/ChatBodyActions'
import { renderMajorIconButtons, renderMinorIconButtons } from '../ChatScreens/ChatParts/iconButtons'
import type { ChatProps, ChatState } from '../ChatScreens/ChatParts/types'
import { act, dep, EMPTY, html, regionId, styleAttr } from '../core'
import type { Component, Html, ViewContext } from '../core'

export interface PopupContentEntry {
    // 내용이 읽는 상태의 이름(dep.*). 바뀌면 창 내용만 다시 그린다.
    deps: readonly string[]
    render: (args: PopupContent['args'], ctx: ViewContext) => Promise<Html>
}

export type PopupContentTable = Readonly<Record<string, PopupContentEntry>>

// 원본 Chat.svelte 의 PopupButton 두 곳(606-615행)의 창 내용. 원본 창은 Chat 의 props 와 지역 상태를 클로저로 읽었다.
// 여기서는 창이 가진 메시지 번호(idx)로 같은 상태를 다시 구한다. 값은 Chat.ts 의 state 계산과 같다(댓글은 이 창에 오지 않는다).
const CHAT_MINOR_POPUP = 'lib/ChatScreens/Chat.svelte#minorIconButtons'
const CHAT_MAJOR_MINOR_POPUP = 'lib/ChatScreens/Chat.svelte#majorMinorIconButtons'

// 원본 Chat.svelte 의 state 계산(Chat.ts 의 같은 자리)
function chatPopupState(ctx: ViewContext, idx: number): ChatState {
    const db = ctx.getDatabase()!
    const st = chatState(ctx.local, idx)
    const editMode = st.editMode.get()
    const editTranslationMode = st.editTranslationMode.get()
    const loadingTranslationEdit = st.loadingTranslationEdit.get()
    const char = db.characters[ctx.stores.selectedCharID.get()]
    const chat = char?.chats?.[char.chatPage]
    const message = chat?.message[idx]
    const text = message?.data ?? ''
    const isBookmarked = chat?.bookmarks?.includes(message?.chatId as string) ?? false
    return {
        statusMessage: st.statusMessage.get(),
        translated: st.translated.get(),
        translating: chatBodyState(ctx.local, idx).translating.get(),
        editMode,
        editTranslationMode,
        translationViewControlsDisabled: editMode || editTranslationMode || loadingTranslationEdit,
        originalEditControlDisabled: editTranslationMode || loadingTranslationEdit,
        translationEditControlDisabled: editMode || loadingTranslationEdit,
        isBookmarked,
        // 원본 Chat.svelte:268 (댓글이 아니면 빈 메시지 표시는 메시지 번호 -1 의 글에만 있다)
        blankMessage: (text === '{{none}}' || text === '{{blank}}' || text === '') && idx === -1,
        isOptimizedStreamingMessage: false,
        renderRawStreaming: false,
        msgDisplay: text,
    }
}

function chatPopupTarget(args: PopupContent['args']): { props: ChatProps, idx: number } {
    const idx = typeof args.idx === 'number' ? args.idx : -1
    return { props: { idx, isLastMemory: false }, idx }
}

// 두 창이 읽는 상태: DB 와 선택된 캐릭터, 메시지 상태(Chat), 번역 상태(ChatBody)
const CHAT_POPUP_DEPS = [dep.db, dep.session('selectedCharID'), dep.local(CHAT), dep.local(CHAT_BODY)]

// 창 내용을 그리는 함수의 표. 원본에서 PopupButton 을 쓰는 Chat.svelte 두 곳의 내용을 여기에 등록한다.
export const POPUP_CONTENTS: PopupContentTable = {
    [CHAT_MINOR_POPUP]: {
        deps: CHAT_POPUP_DEPS,
        // 원본 Chat.svelte:606-608 (minorIconButtonsBody(true))
        render: async (args, ctx) => {
            const { props, idx } = chatPopupTarget(args)
            return renderMinorIconButtons(props, ctx, chatPopupState(ctx, idx), true)
        },
    },
    [CHAT_MAJOR_MINOR_POPUP]: {
        deps: CHAT_POPUP_DEPS,
        // 원본 Chat.svelte:612-615 (majorIconButtonsBody(true) 와 minorIconButtonsBody(true))
        render: async (args, ctx) => {
            const { props, idx } = chatPopupTarget(args)
            const state = chatPopupState(ctx, idx)
            return html`${renderMajorIconButtons(props, ctx, state, true)}${renderMinorIconButtons(props, ctx, state, true)}`
        },
    },
}

export function hasPopupContent(name: string, table: PopupContentTable = POPUP_CONTENTS): boolean {
    return Object.prototype.hasOwnProperty.call(table, name)
}

export interface PopupListProps {
    // 시험이 표를 바꿔 넣을 때 쓴다. 없으면 POPUP_CONTENTS.
    contents?: PopupContentTable
}

export const PopupList: Component<PopupListProps> = async (props, ctx) => {
    const popup = ctx.stores.popupStore
    const children = popup.children
    if (!children) {
        return EMPTY
    }
    const table = props.contents ?? POPUP_CONTENTS
    const content = decodePopupContent(children())
    if (!hasPopupContent(content.name, table)) {
        throw new Error(`등록되지 않은 창 내용이다: ${content.name}`)
    }
    const entry = table[content.name]
    // 원본 6-24행
    const windowWidth = ctx.clientInfo.screenWidth
    const windowHeight = ctx.clientInfo.screenHeight
    let styleString = ''
    if (popup.mouseX < windowWidth / 2) {
        styleString += `left: ${popup.mouseX}px;`
    } else {
        styleString += `right: ${windowWidth - popup.mouseX}px;`
    }
    if (popup.mouseY < windowHeight / 2) {
        styleString += `top: ${popup.mouseY}px;`
    } else {
        styleString += `bottom: ${windowHeight - popup.mouseY}px;`
    }
    const inner = await ctx.region(regionId('lib/UI/PopupList.svelte', 'content'), entry.deps, (c) => entry.render(content.args, c))
    return html`<div class="bg-darkbg border-darkborderc border rounded-md p-4 gap-2 flex flex-col fixed z-50 items-start"${styleAttr(styleString)}${act({ name: POPUP_LIST_ACTION.close, event: 'docclick' })}>${inner}</div>`
}
