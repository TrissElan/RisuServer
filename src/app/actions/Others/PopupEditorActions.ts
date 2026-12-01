// 크게 고치는 창(팝업 편집기, 원본 reference/src/lib/Others/PopupEditor.svelte 전체 125줄)의 이벤트 핸들러에 해당하는 동작과, 이 창이 들고 있는 지역 상태.
//
// 원본 핸들러 → 동작
//   배경 div onclick (popUpEditorStore.open = false. 52행)                                   → close
//   X 단추 onclick (popUpEditorStore.open = false. 84-86행)                                  → close
//   안쪽 상자 div onclick (e.stopPropagation. 56행)                                          → 동작 없음(화면이 data-stop 으로 옮긴다)
//   언어 select bind:value (languageMode. 67-75행. CBS 는 disabled 라 고를 수 없다)          → setLanguage (입력: 글, 'markdown' 만 받는다)
//   미리 보기 단추 onclick (previewing = !previewing. 79행)                                  → togglePreview
//   CBS 토글 단추 onclick (showToggles = !showToggles. 97-99행)                              → toggleToggles
//   MonacoEditor bind:value (popUpEditorStore.value. 119행)                                  → setValue (입력: 글)
//
// DB 는 고치지 않는다(touchesDatabase: false). popUpEditorStore 와 이 창의 지역 상태만 바꾼다.
//
// 잇는 방법 (조립과 화면이 이 파일을 쓰는 방법. 조립은 src/app/compose 가 맡는다)
// - 등록: registerPopupEditorActions(registry) 를 한 번 부른다. 의존은 없다. 동작은 세션의 stores 와 local 만 쓴다.
//   (원본 모양의 deps 인자는 두지 않았다: 쓰는 서비스가 없다.)
// - 창을 여는 쪽은 이미 있다: src/app/session/textAreaInputActions.ts 의 openPopupEditor 가 popUpEditorStore 를 채우고
//   open 이 false 가 될 때까지 기다린 뒤 값을 되돌려받는다(원본 TextAreaInput.svelte:76-86, 94-102 와 같다).
// - 화면: src/view/Others/PopupEditor.ts 의 PopupEditor 를 App 이 `PopupEditor({ risuChatParser, monacoEditor }, c)` 로 부른다.
//   risuChatParser 는 세션의 선택된 캐릭터·채팅에 묶인 CBS 처리(원본 risuChatParser, 인자 없이 부른 것과 같다)를 넘긴다.
//   그것은 compose 의 AppViewServices.risuChatParser 이다(ViewServices 에는 아직 없어 prop 으로 받는다).
//   monacoEditor 는 MonacoEditor 를 옮긴 화면 함수가 생기면 넘긴다. 없으면 PopupEditor 가 notMoved('MonacoEditor') 를 던진다.
//   monacoEditor 는 (value, language, theme, bindValue) 를 받는다. bindValue 는 { name: POPUP_EDITOR_ACTION.setValue } 를 쓴다.
import type { ActionRegistry } from '../../session/actions'
import { ActionInputError } from '../../session/actions'
import type { LocalStateAccess } from '../../session/localState'
import type { SessionStores } from '../../session/sessionStores'
import { parseNone, parseText } from '../core/args'

export const POPUP_EDITOR = 'lib/Others/PopupEditor.svelte'

export const POPUP_EDITOR_ACTION = {
    close: `${POPUP_EDITOR}#close`,
    setLanguage: `${POPUP_EDITOR}#setLanguage`,
    togglePreview: `${POPUP_EDITOR}#togglePreview`,
    toggleToggles: `${POPUP_EDITOR}#toggleToggles`,
    setValue: `${POPUP_EDITOR}#setValue`,
} as const

// 원본: reference/src/lib/Others/PopupEditor.svelte:11-14 의 $state 세 개. 컴포넌트 하나에 하나이다.
// languageMode 의 처음 값은 원본대로 팝업을 여는 쪽이 정한 popUpEditorStore.language(없으면 markdown)이다.
// 화면과 동작이 같은 키를 쓰도록 이 함수 하나로 얻는다.
export function popupEditorLocalState(local: LocalStateAccess, stores: SessionStores) {
    return {
        languageMode: local.store(POPUP_EDITOR, 'languageMode', () => stores.popUpEditorStore.language || 'markdown'),
        previewing: local.store(POPUP_EDITOR, 'previewing', () => false),
        showToggles: local.store(POPUP_EDITOR, 'showToggles', () => false),
    }
}

// 원본 69-75행: CBS 는 disabled 라 사용자가 고를 수 없다. 그 밖의 값은 서버가 거절한다.
function parseLanguage(raw: unknown): 'markdown' {
    const text = parseText(raw)
    if (text !== 'markdown') {
        throw new ActionInputError('고를 수 있는 언어는 markdown 뿐이다')
    }
    return 'markdown'
}

// 원본: reference/src/lib/Others/PopupEditor.svelte:18-125 (이벤트 핸들러 전부)
export function registerPopupEditorActions(registry: ActionRegistry): void {
    const A = POPUP_EDITOR_ACTION

    // 원본 52행과 84-86행. 배경과 X 단추 모두 팝업을 닫는다. 열어 둔 쪽은 닫힌 것을 보고 값을 되돌려받는다.
    registry.register<null, null>({
        name: A.close,
        parseArgs: parseNone,
        parseInput: parseNone,
        touchesDatabase: false,
        run({ session }) {
            session.stores.popUpEditorStore.open = false
        },
    })

    // 원본 67-75행. 고른 언어는 이 창의 지역 상태(languageMode)만 바꾼다.
    registry.register<null, string>({
        name: A.setLanguage,
        parseArgs: parseNone,
        parseInput: parseLanguage,
        touchesDatabase: false,
        run({ session, input }) {
            popupEditorLocalState(session.local, session.stores).languageMode.set(input)
        },
    })

    // 원본 79행. 미리 보기를 켜고 끈다.
    registry.register<null, null>({
        name: A.togglePreview,
        parseArgs: parseNone,
        parseInput: parseNone,
        touchesDatabase: false,
        run({ session }) {
            const state = popupEditorLocalState(session.local, session.stores).previewing
            state.set(!state.get())
        },
    })

    // 원본 97-99행. CBS 토글 칸을 켜고 끈다.
    registry.register<null, null>({
        name: A.toggleToggles,
        parseArgs: parseNone,
        parseInput: parseNone,
        touchesDatabase: false,
        run({ session }) {
            const state = popupEditorLocalState(session.local, session.stores).showToggles
            state.set(!state.get())
        },
    })

    // 원본 119행의 MonacoEditor bind:value. 고치는 칸에서 바뀐 글을 팝업의 값(popUpEditorStore.value)에 쓴다.
    registry.register<null, string>({
        name: A.setValue,
        parseArgs: parseNone,
        parseInput: parseText,
        touchesDatabase: false,
        run({ session, input }) {
            session.stores.popUpEditorStore.value = input
        },
    })
}
