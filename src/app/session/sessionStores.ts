// 세션(브라우저) 하나가 들고 있는 화면 스토어 전부. 이름은 원본 그대로이다.
// 서버 전체에 하나인 것은 sharedStores.ts 에 있고, 세션의 stores 에도 같은 이름으로 들어 있다(같은 객체).
//
// 이름 | 원본 위치 | 타입 | 초기값 | 근거
// SizeStore | stores.svelte.ts:18-21,10-16 | {w,h} | ClientInfo 의 화면 크기 | 브라우저 창 크기. 브라우저마다 다르다.
// DynamicGUI | stores.svelte.ts:24,15 | boolean | 화면 너비 <= 1024 | 같은 이유
// sideBarClosing | stores.svelte.ts:25 | boolean | false | 열고 닫는 화면 상태(브라우저마다)
// sideBarStore | stores.svelte.ts:26 | boolean | 화면 너비 > 1024 | 같은 이유
// selectedCharID | stores.svelte.ts:27 | number | -1 | 브라우저마다 다른 캐릭터를 열 수 있다. (바뀌면 selIdState.selId 를 맞추고 HypaV3 항상 켜기를 적용한다: stores.svelte.ts:189-198)
// selIdState | stores.svelte.ts:65-67 | {selId} | -1 | selectedCharID 의 $state 사본(세션마다)
// CurrentTriggerIdStore | stores.svelte.ts:28 | string|null | null | 채팅을 보낸 세션의 트리거 표시
// CharEmotion | stores.svelte.ts:29 | {[k]:[string,string,number][]} | {} | 그 화면이 보여 주는 감정 상태
// ViewBoxsize | stores.svelte.ts:30 | {width,height} | 192, 192 | 화면 상태
// settingsOpen | stores.svelte.ts:31 | boolean | false | 열린 창(브라우저마다)
// botMakerMode | stores.svelte.ts:32 | boolean | false | 브라우저마다 켜고 끈다(시작 값은 manager 의 afterCreate 에서 정한다)
// moduleBackgroundEmbedding | stores.svelte.ts:33 | string | '' | 고른 캐릭터에 따라 달라진다
// openPresetList | stores.svelte.ts:34 | boolean | false | 열린 창
// openPersonaList | stores.svelte.ts:35 | boolean | false | 열린 창
// bookmarkListOpen | stores.svelte.ts:36 | boolean | false | 열린 창
// MobileGUI | stores.svelte.ts:37 | boolean | false | 브라우저가 휴대 기기인지(브라우저마다)
// MobileGUIStack | stores.svelte.ts:38 | number | 0 | 화면 상태
// MobileSideBar | stores.svelte.ts:39 | number | 0 | 화면 상태
// SettingsMenuIndex | stores.svelte.ts:40 | number | -1 | 화면 상태
// ReloadGUIPointer | stores.svelte.ts:41 | number | 0 | 그 화면을 다시 그리는 표시(올리면 ReloadChatPointer 를 {} 로 비우고 스크립트 캐시를 비운다: stores.svelte.ts:184-187)
// ReloadChatPointer | stores.svelte.ts:42 | Record<number,number> | {} | 같은 이유
// ScrollToMessageStore | stores.svelte.ts:43 | {value} ($state) | -1 | 그 화면의 스크롤 위치
// OpenRealmStore | stores.svelte.ts:44 | boolean | false | 열린 창
// RealmInitialOpenChar | stores.svelte.ts:45 | hubType|null | null | 열린 창에 넘기는 값
// ShowRealmFrameStore | stores.svelte.ts:46 | string | '' | 열린 창
// PlaygroundStore | stores.svelte.ts:47 | number | 0 | 열린 창
// HideIconStore | stores.svelte.ts:48 | boolean | false | 화면 상태
// CustomCSSStore | stores.svelte.ts:49 | string | '' | 화면 상태(원본은 값이 바뀌면 <style id="customcss"> 에 넣었다. 그 일은 view 가 이 값을 읽어 한다)
// SafeModeStore | stores.svelte.ts:51 | boolean | false | 단축키로 켜고 끄는 화면 상태
// MobileSearch | stores.svelte.ts:51 | string | '' | 화면 상태
// CharConfigSubMenu | stores.svelte.ts:52 | number | 0 | 화면 상태
// CustomGUISettingMenuStore | stores.svelte.ts:53 | boolean | false | 열린 창
// alertStore | stores.svelte.ts:54-57 | alertData | {type:'none', msg:'n'} | 알림·입력창이 그 브라우저에 뜬다
// hypaV3ModalOpen | stores.svelte.ts:58 | boolean | false | 열린 창
// hypaV3ProgressStore | stores.svelte.ts:59-64 | {open,miniMsg,msg,subMsg} | open false, 나머지 '' | 요약을 시작한 세션에 보인다
// LoadingStatusState | stores.svelte.ts:109-111 | - | - | 서버 전체(sharedStores.ts)
// QuickSettings | stores.svelte.ts:113-116 | {open,index} ($state) | false, 0 | 열린 창
// pluginAlertModalStore | stores.svelte.ts:118-121 | {open,errors} ($state) | false, [] | 플러그인을 가져오는 세션에 뜬다
// disableHighlight | stores.svelte.ts:123 | boolean | true | 화면 상태
// easyPanelStore | stores.svelte.ts:149-151 | {open} ($state) | false | 열린 창
// popupStore | stores.svelte.ts:152-157 | {children,mouseX,mouseY,openId} ($state) | null, 0, 0, 0 | 마우스 위치와 떠 있는 창(브라우저마다). children 은 원본이 svelte Snippet 이었다. 서버판은 무엇을 그릴지(PopupContent: 화면 쪽 표의 이름과 원시 값 인자)를 JSON 글로 돌려주는 함수이다(encodePopupContent·decodePopupContent, src/app/actions/UI/PopupButtonActions.ts). HTML 글이 아니다.
// popUpEditorStore | stores.svelte.ts:158-163 | {open,value,mode,language} ($state) | false, '', 'default', 'markdown' | 열린 창
// loadoutModalStore | stores.svelte.ts:165-167 | {open} ($state) | false | 열린 창
// onboardingModalStore | stores.svelte.ts:169-171 | {open} ($state) | false | 열린 창
// irisStore | stores.svelte.ts:173-175 | {open} ($state) | false | 열린 창
// customSideBarConfigDialogStore | stores.svelte.ts:177-179 | {open} ($state) | false | 열린 창
// alertGenerationInfoStore | alert.ts:24 | {genInfo,idx}|null | null | alertStore 의 requestdata 창이 읽는다(같은 세션)
// showRealmInfoStore | characterCards.ts:434 | hubType|null | null | 열린 창
// addingEmotion | characters.ts:160 | boolean | false | 감정 이미지를 만드는 일을 시작한 세션의 표시
// doingChat | process/index.svelte.ts:92 | boolean | false | 원본은 브라우저 하나에 하나였다. 서버판은 채팅을 보낸 세션의 것이다.
// chatProcessStage | process/index.svelte.ts:93 | number | 0 | 같은 이유
// abortChat | process/index.svelte.ts:94 | boolean | false | 같은 이유(그 세션의 중단 단추가 올린다)
// requestTokenParts | process/index.svelte.ts:95 | {[k]:requestTokenPart[]} (let) | {} | 마지막 요청의 토큰 내역. 채팅을 보낸 세션의 것
// previewFormated | process/index.svelte.ts:96 | OpenAIChat[] (let) | [] | 같은 이유(sendChat 이 쓰고 개발 도구가 읽는다)
// previewBody | process/index.svelte.ts:97 | string (let) | '' | 같은 이유
// langState | setting/languageSettingsData.svelte.ts:18 | {changed} ($state) | false | 설정 화면 상태
// chatFoldedState | globalApi.svelte.ts:2549-2557 | {data} ($state) | null | 그 화면에서 접은 채팅
// chatFoldedStateMessageIndex | globalApi.svelte.ts:2560-2562 | {index} ($state) | -1 | 같은 이유
//
// 옮기지 않은 것
// - DBState(stores.svelte.ts:105-107): 스토어가 아니다. DB 는 서버에 하나이고 인자(Store<Database|null>)로 받는다.
// - isLite 는 sharedStores.ts, AccountWarning·ConnectionOpenStore·ConnectionIsHost·RoomIdStore 는 AGENTS.md 의 제외 기능이다.
// - hotReloading: 서버 전체(sharedStores.ts).
// - stores.svelte.ts:70-82 CustomCSSStore.subscribe 의 DOM 쓰기: 브라우저 DOM 일이라 view 가 맡는다.
// - stores.svelte.ts:199-208 $effect 의 moduleUpdate(): DB 의 모듈 관련 값이 바뀐 뒤 부르는 일이다. 연결하는 쪽(app 의 DB 바꾸는 자리)이 맡는다.
//
// 기존 코드가 deps.stores 로 받는 이름과의 대조(grep: `stores:`, `Store<`)
// - 이 묶음에 같은 이름·같은 모양으로 있다: abortChat, addingEmotion, botMakerMode, CharEmotion, chatProcessStage, customProviderStore, doingChat,
//   loadedStore, MobileGUIStack, OpenRealmStore, previewBody, previewFormated, selectedCharID,
//   additionalSettingsMenu·additionalFloatingActionButtons·additionalHamburgerMenu·additionalChatMenu·chatPanelStore·bodyIntercepterStore(배열 그대로 받는 곳)
// - 모양이 다르다: LoadingStatusState(원본이 $state 객체였다. 받는 쪽 Store<string>)와 saving(받는 쪽 Store<boolean>).
//   연결하는 쪽이 fieldStore(stores.LoadingStatusState, 'text'), fieldStore(stores.saving, 'state') 로 감싸 넘긴다.
//   hotReloading(원본 $state 배열 stores.svelte.ts:182 을 Store<string[]> 로 감쌌다).
//   저장기에 '전체를 다시 쓰라'고 알리는 것(원본 requiresFullEncoderReload)은 스토어로 두지 않는다. 조립이 넘기는 함수 하나(requestFullEncoderReload)로 한다.
import type { Database } from '../../domain/database'
import type { OpenAIChat } from '../../domain/chat'
import type { ClientInfo } from '../../ports/clientInfo'
import type { alertData, AlertGenerationInfoStoreData } from '../../ports/userDialog'
import type { PluginSafetyErrors } from '../../engine/plugin/safety/codeSafety'
import type { hubType } from '../realm/hubTypes'
import { applyHypaV3AlwaysToggle } from '../../domain/alwaysToggleSupaMemory'
import { createSharedStores } from './sharedStores'
import type { SharedStores } from './sharedStores'
import { createReactive, createStore } from './store'
import type { ChangeNotifier, SessionStore } from './store'

// 원본: reference/src/ts/stores.svelte.ts:29
export type CharEmotionState = { [key: string]: [string, string, number][] }

// popupStore.children: PopupContent({ name, args })를 JSON 으로 쓴 글을 돌려주는 함수. HTML 글을 돌려주지 않는다(PopupButtonActions.ts 의 encodePopupContent·decodePopupContent).
export type PopupChildren = () => string

// 원본: reference/src/ts/process/index.svelte.ts:88-91
export interface requestTokenPart {
    name: string
    tokens: number
}

export interface SessionOwnStores {
    SizeStore: SessionStore<{ w: number, h: number }>
    DynamicGUI: SessionStore<boolean>
    sideBarClosing: SessionStore<boolean>
    sideBarStore: SessionStore<boolean>
    selectedCharID: SessionStore<number>
    selIdState: { selId: number }
    CurrentTriggerIdStore: SessionStore<string | null>
    CharEmotion: SessionStore<CharEmotionState>
    ViewBoxsize: SessionStore<{ width: number, height: number }>
    settingsOpen: SessionStore<boolean>
    botMakerMode: SessionStore<boolean>
    moduleBackgroundEmbedding: SessionStore<string>
    openPresetList: SessionStore<boolean>
    openPersonaList: SessionStore<boolean>
    bookmarkListOpen: SessionStore<boolean>
    MobileGUI: SessionStore<boolean>
    MobileGUIStack: SessionStore<number>
    MobileSideBar: SessionStore<number>
    SettingsMenuIndex: SessionStore<number>
    ReloadGUIPointer: SessionStore<number>
    ReloadChatPointer: SessionStore<Record<number, number>>
    ScrollToMessageStore: { value: number }
    OpenRealmStore: SessionStore<boolean>
    RealmInitialOpenChar: SessionStore<null | hubType>
    ShowRealmFrameStore: SessionStore<string>
    PlaygroundStore: SessionStore<number>
    HideIconStore: SessionStore<boolean>
    CustomCSSStore: SessionStore<string>
    SafeModeStore: SessionStore<boolean>
    MobileSearch: SessionStore<string>
    CharConfigSubMenu: SessionStore<number>
    CustomGUISettingMenuStore: SessionStore<boolean>
    alertStore: SessionStore<alertData>
    hypaV3ModalOpen: SessionStore<boolean>
    hypaV3ProgressStore: SessionStore<{ open: boolean, miniMsg: string, msg: string, subMsg: string }>
    QuickSettings: { open: boolean, index: number }
    pluginAlertModalStore: { open: boolean, errors: PluginSafetyErrors[] }
    disableHighlight: SessionStore<boolean>
    easyPanelStore: { open: boolean }
    // children() 은 PopupContent(이름과 인자)를 JSON 으로 쓴 글을 돌려준다. 그리는 일은 PopupList 가 그때그때 한다.
    popupStore: { children: null | PopupChildren, mouseX: number, mouseY: number, openId: number }
    popUpEditorStore: { open: boolean, value: string, mode: 'default', language: string }
    loadoutModalStore: { open: boolean }
    onboardingModalStore: { open: boolean }
    irisStore: { open: boolean }
    customSideBarConfigDialogStore: { open: boolean }
    alertGenerationInfoStore: SessionStore<AlertGenerationInfoStoreData | null>
    showRealmInfoStore: SessionStore<null | hubType>
    addingEmotion: SessionStore<boolean>
    doingChat: SessionStore<boolean>
    chatProcessStage: SessionStore<number>
    abortChat: SessionStore<boolean>
    requestTokenParts: SessionStore<{ [key: string]: requestTokenPart[] }>
    previewFormated: SessionStore<OpenAIChat[]>
    previewBody: SessionStore<string>
    langState: { changed: boolean }
    chatFoldedState: { data: null | { targetCharacterId: string, targetChatId: string, targetMessageId: string } }
    chatFoldedStateMessageIndex: { index: number }
}

export type SessionStores = SessionOwnStores & SharedStores

export interface SessionStoresOptions {
    notify?: ChangeNotifier
    // 서버 전체의 스토어. 주지 않으면 이 세션만의 것을 새로 만든다(시험용).
    shared?: SharedStores
    // 지금 DB. selectedCharID 가 바뀔 때 HypaV3 "항상 켜기"를 적용하는 데 쓴다. 없으면 적용하지 않는다.
    getDatabase?: () => Database | null | undefined
    // 원본 resetScriptCache(). ReloadGUIPointer 가 바뀔 때 부른다. 없으면 부르지 않는다.
    resetScriptCache?: () => void
    // HypaV3 "항상 켜기"가 캐릭터의 supaMemory 를 바꿨을 때 부른다(저장 대상 표시용).
    onSupaMemoryToggled?: (charIndex: number) => void
}

// 원본: reference/src/ts/stores.svelte.ts:18-209 (브라우저 값은 ClientInfo 에서 구한다)
export function createSessionStores(clientInfo: ClientInfo, options: SessionStoresOptions = {}): SessionStores {
    const notify = options.notify ?? (() => {})
    const shared = options.shared ?? createSharedStores(notify)
    const n = (name: string): ChangeNotifier => () => notify(name)
    const store = <T>(name: string, initial: T) => createStore<T>(initial, n(name), name)
    const state = <T extends object>(name: string, initial: T) => createReactive<T>(initial, n(name), name)

    const own: SessionOwnStores = {
        // 원본 stores.svelte.ts:103 updateSize() 가 모듈이 불릴 때 바로 창 크기를 넣는다
        SizeStore: store('SizeStore', { w: clientInfo.screenWidth, h: clientInfo.screenHeight }),
        DynamicGUI: store('DynamicGUI', clientInfo.screenWidth <= 1024),
        sideBarClosing: store('sideBarClosing', false),
        sideBarStore: store('sideBarStore', clientInfo.screenWidth > 1024),
        selectedCharID: store('selectedCharID', -1),
        selIdState: state('selIdState', { selId: -1 }),
        CurrentTriggerIdStore: store<string | null>('CurrentTriggerIdStore', null),
        CharEmotion: store<CharEmotionState>('CharEmotion', {}),
        ViewBoxsize: store('ViewBoxsize', { width: 12 * 16, height: 12 * 16 }),
        settingsOpen: store('settingsOpen', false),
        botMakerMode: store('botMakerMode', false),
        moduleBackgroundEmbedding: store('moduleBackgroundEmbedding', ''),
        openPresetList: store('openPresetList', false),
        openPersonaList: store('openPersonaList', false),
        bookmarkListOpen: store('bookmarkListOpen', false),
        MobileGUI: store('MobileGUI', false),
        MobileGUIStack: store('MobileGUIStack', 0),
        MobileSideBar: store('MobileSideBar', 0),
        SettingsMenuIndex: store('SettingsMenuIndex', -1),
        ReloadGUIPointer: store('ReloadGUIPointer', 0),
        ReloadChatPointer: store<Record<number, number>>('ReloadChatPointer', {}),
        ScrollToMessageStore: state('ScrollToMessageStore', { value: -1 }),
        OpenRealmStore: store('OpenRealmStore', false),
        RealmInitialOpenChar: store<null | hubType>('RealmInitialOpenChar', null),
        ShowRealmFrameStore: store('ShowRealmFrameStore', ''),
        PlaygroundStore: store('PlaygroundStore', 0),
        HideIconStore: store('HideIconStore', false),
        CustomCSSStore: store('CustomCSSStore', ''),
        SafeModeStore: store('SafeModeStore', false),
        MobileSearch: store('MobileSearch', ''),
        CharConfigSubMenu: store('CharConfigSubMenu', 0),
        CustomGUISettingMenuStore: store('CustomGUISettingMenuStore', false),
        alertStore: store<alertData>('alertStore', { type: 'none', msg: 'n' }),
        hypaV3ModalOpen: store('hypaV3ModalOpen', false),
        hypaV3ProgressStore: store('hypaV3ProgressStore', { open: false, miniMsg: '', msg: '', subMsg: '' }),
        QuickSettings: state('QuickSettings', { open: false, index: 0 }),
        pluginAlertModalStore: state('pluginAlertModalStore', { open: false, errors: [] as PluginSafetyErrors[] }),
        disableHighlight: store('disableHighlight', true),
        easyPanelStore: state('easyPanelStore', { open: false }),
        popupStore: state('popupStore', { children: null as null | PopupChildren, mouseX: 0, mouseY: 0, openId: 0 }),
        popUpEditorStore: state('popUpEditorStore', { open: false, value: '', mode: 'default' as 'default', language: 'markdown' as string }),
        loadoutModalStore: state('loadoutModalStore', { open: false }),
        onboardingModalStore: state('onboardingModalStore', { open: false }),
        irisStore: state('irisStore', { open: false }),
        customSideBarConfigDialogStore: state('customSideBarConfigDialogStore', { open: false }),
        alertGenerationInfoStore: store<AlertGenerationInfoStoreData | null>('alertGenerationInfoStore', null),
        showRealmInfoStore: store<null | hubType>('showRealmInfoStore', null),
        addingEmotion: store('addingEmotion', false),
        doingChat: store('doingChat', false),
        chatProcessStage: store('chatProcessStage', 0),
        abortChat: store('abortChat', false),
        requestTokenParts: store<{ [key: string]: requestTokenPart[] }>('requestTokenParts', {}),
        previewFormated: store<OpenAIChat[]>('previewFormated', []),
        previewBody: store('previewBody', ''),
        langState: state('langState', { changed: false }),
        chatFoldedState: state('chatFoldedState', { data: null as null | { targetCharacterId: string, targetChatId: string, targetMessageId: string } }),
        chatFoldedStateMessageIndex: state('chatFoldedStateMessageIndex', { index: -1 }),
    }

    // 원본: reference/src/ts/stores.svelte.ts:184-187 (ReloadGUIPointer.subscribe)
    own.ReloadGUIPointer.onChange(() => {
        own.ReloadChatPointer.set({})
        options.resetScriptCache?.()
    })

    // 원본: reference/src/ts/stores.svelte.ts:189-198 (selectedCharID.subscribe)
    own.selectedCharID.onChange((v) => {
        own.selIdState.selId = v
        if (options.getDatabase && applyHypaV3AlwaysToggle(options.getDatabase(), own.selIdState.selId)) {
            options.onSupaMemoryToggled?.(own.selIdState.selId)
        }
    })

    return { ...own, ...shared }
}

// 안쪽까지 평범한 값으로 복사한다(스토어 도구가 돌려주는 프록시를 벗긴다). 함수와 평범하지 않은 객체는 그대로 둔다.
function plainCopy(value: unknown): unknown {
    if (Array.isArray(value)) {
        return value.map(plainCopy)
    }
    if (value !== null && typeof value === 'object') {
        const proto = Object.getPrototypeOf(value)
        if (proto === Object.prototype || proto === null) {
            return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, plainCopy(v)]))
        }
    }
    return value
}

// 세션이 들고 있는 화면 스토어(서버 전체 스토어는 빼고)를 createSessionStores 가 처음 만들 때의 값으로 되돌린다. 같은 스토어 객체를 그대로 두고 값만 바꾼다.
// 원본: 페이지를 다시 띄우면 reference/src/ts/stores.svelte.ts:18-209 의 스토어가 처음 값으로 새로 만들어진다.
// 값이 바뀐 스토어는 평소처럼 세션에 바뀜이 알려지고, 그 스토어를 보던 쪽의 onChange 도 불린다(예: alertStore 가 'none' 이 되면 답을 기다리던 창이 풀린다).
export function resetSessionStores(live: SessionStores, clientInfo: ClientInfo, shared: SharedStores): void {
    // 처음 값만 읽는 새 묶음. 바뀜을 알리지 않고 DB 도 건드리지 않는다.
    const fresh = createSessionStores(clientInfo, { shared }) as unknown as Record<string, any>
    const target = live as unknown as Record<string, any>
    for (const key of Object.keys(fresh)) {
        if (key in shared) {
            continue
        }
        const to = target[key]
        const from = fresh[key]
        if (typeof to?.onChange === 'function') {
            to.set(from.get())
            continue
        }
        // $state 객체: 없어진 필드는 지우고 나머지는 처음 값으로 덮는다
        for (const field of Object.keys(to)) {
            if (!(field in from)) {
                delete to[field]
            }
        }
        for (const field of Object.keys(from)) {
            to[field] = plainCopy(from[field])
        }
    }
}
