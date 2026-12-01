// 서버 전체에 하나인 화면 스토어. 모든 세션이 같은 것을 가리킨다.
// 서버에 하나인 이유는 값의 주인이 DB 나 플러그인(서버에 하나)이기 때문이다. 브라우저가 없어도 값이 유지된다.
//
// 이름 | 원본 위치 | 타입 | 초기값 | 하나인 근거
// loadedStore | stores.svelte.ts:23 | boolean | false | 서버가 DB 를 읽어 끝내는 일은 한 번이다. 새 세션이 열릴 때 이미 끝났으면 참이다.
// LoadingStatusState | stores.svelte.ts:109-111 | {text} | '' | 서버가 DB 를 읽는 동안의 진행 글. 읽는 일이 서버에 하나다.
// saving | globalApi.svelte.ts:282-284 | {state} | false | 저장하는 일이 서버에 하나다(DB 가 하나).
// ColorSchemeTypeStore | gui/colorscheme.ts:233 | 'dark'|'light' | 'dark' | 색 구성은 DB 설정이고 DB 가 하나다.
// textAreaSize | gui/guisize.ts:4 | number | 0 | DB 설정(textAreaSize)에서 온다.
// sideBarSize | gui/guisize.ts:5 | number | 0 | DB 설정(sideBarSize)에서 온다.
// textAreaTextSize | gui/guisize.ts:6 | number | 0 | DB 설정(textAreaTextSize)에서 온다.
// isLite | lite.ts:6 | boolean | false | 빌드 때 정해지는 값(VITE_RISU_LITE). 서버판은 가볍게 만든 판이 아니다.
// customProviderStore | plugins/plugins.svelte.ts:15 | string[] | [] | 플러그인이 서버에 하나씩 떠 있고, 등록도 서버에 하나다.
// additionalSettingsMenu | stores.svelte.ts:140 | MenuDef[] | [] | 플러그인 등록(서버에 하나)
// additionalFloatingActionButtons | stores.svelte.ts:141 | MenuDef[] | [] | 플러그인 등록
// additionalHamburgerMenu | stores.svelte.ts:142 | MenuDef[] | [] | 플러그인 등록
// additionalChatMenu | stores.svelte.ts:143 | MenuDef[] | [] | 플러그인 등록
// chatPanelStore | stores.svelte.ts:144 | ChatPanelDef[] | [] | 플러그인 등록
// bodyIntercepterStore | stores.svelte.ts:145-148 | {id, callback}[] | [] | 플러그인 등록. 요청을 보내는 쪽(서버)이 읽는다.
// hotReloading | stores.svelte.ts:182 | string[] | [] | 핫 리로드 중인 플러그인 이름. 플러그인이 서버에 하나다.
//
// 옮기지 않은 것: requiresFullEncoderReload(globalApi.svelte.ts:291-293). 저장기에 알리는 것은 조립이 넘기는 함수 하나(requestFullEncoderReload)이다(AGENTS.md 연결할 때 지킬 것).
// 옮기지 않은 것: AccountWarning(storage/accountStorage.ts:13), ConnectionOpenStore·ConnectionIsHost·RoomIdStore(sync/multiuser.ts:56-58)
//   → Risu 계정 동기화와 다중 사용자 방은 AGENTS.md 의 제외 기능이다.
import type { ChatPanelDef, MenuDef } from '../../domain/pluginUi'
import type { BodyInterceptor } from '../../ports/http'
import { createReactive, createStore } from './store'
import type { ChangeNotifier, SessionStore } from './store'

export interface SharedStores {
    // 원본: reference/src/ts/stores.svelte.ts:23
    loadedStore: SessionStore<boolean>
    // 원본: reference/src/ts/stores.svelte.ts:109-111 ($state 객체)
    LoadingStatusState: { text: string }
    // 원본: reference/src/ts/globalApi.svelte.ts:282-284 ($state 객체)
    saving: { state: boolean }
    // 원본: reference/src/ts/gui/colorscheme.ts:233
    ColorSchemeTypeStore: SessionStore<'dark' | 'light'>
    // 원본: reference/src/ts/gui/guisize.ts:4-6
    textAreaSize: SessionStore<number>
    sideBarSize: SessionStore<number>
    textAreaTextSize: SessionStore<number>
    // 원본: reference/src/ts/lite.ts:6
    isLite: SessionStore<boolean>
    // 원본: reference/src/ts/plugins/plugins.svelte.ts:15
    customProviderStore: SessionStore<string[]>
    // 원본: reference/src/ts/stores.svelte.ts:140-148 ($state 배열. push·splice 로 제자리에서 고친다)
    additionalSettingsMenu: MenuDef[]
    additionalFloatingActionButtons: MenuDef[]
    additionalHamburgerMenu: MenuDef[]
    additionalChatMenu: MenuDef[]
    chatPanelStore: ChatPanelDef[]
    bodyIntercepterStore: BodyInterceptor[]
    // 원본: reference/src/ts/stores.svelte.ts:182 ($state 배열)
    hotReloading: SessionStore<string[]>
}

export function createSharedStores(notify: ChangeNotifier): SharedStores {
    const n = (name: string): ChangeNotifier => () => notify(`shared:${name}`)
    return {
        loadedStore: createStore(false, n('loadedStore')),
        LoadingStatusState: createReactive({ text: '' }, n('LoadingStatusState')),
        saving: createReactive({ state: false }, n('saving')),
        ColorSchemeTypeStore: createStore<'dark' | 'light'>('dark', n('ColorSchemeTypeStore')),
        textAreaSize: createStore(0, n('textAreaSize')),
        sideBarSize: createStore(0, n('sideBarSize')),
        textAreaTextSize: createStore(0, n('textAreaTextSize')),
        isLite: createStore(false, n('isLite')),
        customProviderStore: createStore<string[]>([], n('customProviderStore')),
        additionalSettingsMenu: createReactive<MenuDef[]>([], n('additionalSettingsMenu')),
        additionalFloatingActionButtons: createReactive<MenuDef[]>([], n('additionalFloatingActionButtons')),
        additionalHamburgerMenu: createReactive<MenuDef[]>([], n('additionalHamburgerMenu')),
        additionalChatMenu: createReactive<MenuDef[]>([], n('additionalChatMenu')),
        chatPanelStore: createReactive<ChatPanelDef[]>([], n('chatPanelStore')),
        bodyIntercepterStore: createReactive<BodyInterceptor[]>([], n('bodyIntercepterStore')),
        hotReloading: createStore<string[]>([], n('hotReloading')),
    }
}
