// 원본: reference/src/App.svelte (298줄 전체)
//
// 분기 순서(원본 126-258행): Legal → 만우절 → 로딩 → CustomGUISettingMenu → WelcomeRisu → Settings → 모바일 → (격자 | 사이드바 + ChatScreen).
// 그 뒤의 겹침 창(알림, RealmPopUp, RealmFrame, 사전 설정 목록 등)은 각각 자기 영역에서 그린다(바뀌는 이유가 달라 따로 다시 그린다).
//
// 영역: 'App.svelte'(뿌리, 스스로 다시 그려지지 않는다), 'App.svelte/body'(분기 사슬), 'App.svelte/<이름>'(겹침 창마다).
// 원본 ondragover·ondragstart·ondrop·onclick(세션 유지)은 브라우저 일을 하는 요소 표시(data-client)이다.
// 파일 가져오기 동작 'App.svelte#dropFile' 은 조립(UA4)에서 등록된다. 끌어다 놓은 파일은 data-act-drop 규칙으로 함께 간다(core/actionAttrs.ts 의 파일 규칙). 세션 유지 소리는 DB 의 keepSessionAlive 가 'sound' 일 때만 달린다(그릴 때의 값. 바뀐 값은 다음에 뿌리가 그려질 때 반영).
// 원본의 만우절 날짜(new Date().getMonth() === 3 && getDate() === 1)는 Clock 과 ClientInfo 의 시간대로 계산한다(appLocalState).
// 원본의 Legal 분기 조건(빌드 때 정해지는 값)은 ctx.config.legalConfigured 이다.
//
// 아직 옮겨지지 않은 자식은 아래 placeholder 가 notMoved(이름) 를 던진다. 그 컴포넌트가 옮겨지면 그 줄을 import 로 바꾼다(props 의 모양은 원본 호출 그대로 적어 두었다).
// 옮겨진 것(Legal, WelcomeRisu, Sidebar, ChatScreen, Settings, CustomGUISettingMenu, Botpreset, ListedPersona, PopupList, MobileHeader·Body·Footer)은 import 로 그린다. CustomSidebarConfig 는 아직 옮겨지지 않았다(설정 쪽의 단추만 옮겨져 있다).
import { APP_ACTION, appLocalState } from '../app/session/appActions'
import { act, acts, classAttr, dep, html, icon } from './core'
import type { ActRef, Component, Html, ViewContext } from './core'
import { AlertComp } from './Others/AlertComp'
import { BookmarkList } from './Others/BookmarkList'
import { CustomSidebarConfig } from './Others/CustomSidebarConfig'
import { GridCatalog } from './Others/GridCatalog'
import { HypaV3MemoryPage } from './Others/HypaV3MemoryPage'
import { PluginAlertModal } from './Others/PluginAlertModal'
import { PopupEditor } from './Others/PopupEditor'
import { EasyPanel } from './Others/ProTools/EasyPanel'
import { SavePopupIcon } from './Others/SavePopupIcon'
import { Legal } from './Others/Legal'
import { WelcomeRisu } from './Others/WelcomeRisu'
import { ChatScreen } from './ChatScreens/ChatScreen'
import { MobileBody } from './Mobile/MobileBody'
import { MobileFooter } from './Mobile/MobileFooter'
import { MobileHeader } from './Mobile/MobileHeader'
import { CustomGUISettingMenu } from './Setting/Pages/CustomGUISettingMenu'
import { Settings } from './Setting/Settings'
import { Botpreset } from './Setting/botpreset'
import { ListedPersona } from './Setting/listedPersona'
import { MainMenu } from './UI/MainMenu'
import { PopupList } from './UI/PopupList'
import { Sidebar } from './SideBars/Sidebar'

const APP = 'App.svelte'

const none = html``

// 제외된 부가 모달(AGENTS.md 제외하는 기능: IrisModal, OnboardingModal, LoadoutModal 등)과 허브 모달은 빈 HTML 로 둔다.
const RealmPopUp: Component = async () => none
const RealmFrame: Component = async () => none
const HypaV3Progress: Component = async () => none
const LoadoutModal: Component = async () => none
const OnboardingModal: Component = async () => none
const IrisModal: Component = async () => none
const GridChars = GridCatalog

// 원본 133-231행(만우절 화면)
async function aprilFoolsScreen(ctx: ViewContext): Promise<Html> {
    const s = appLocalState(ctx.local, ctx.clock, ctx.clientInfo)
    const inner = s.aprilFoolsPage.get() === 0
        ? html`<h1 class="text-3xl text-white font-bold mb-6">What can I help you?</h1><div class="resize-none relative w-full bg-[#303030] rounded-3xl h-[110px] mb-6 text-[#bbbbbb]" placeholder="Ask me"${act({ name: APP_ACTION.aprilFoolsEnter, event: 'keydown', keys: ['Enter'] })}><textarea class="absolute top-0 left-0 w-full placeholder-[#bbbbbb] rounded-3xl h-full p-4 bg-transparent resize-none" placeholder="Ask me"></textarea><div class="absolute bottom-2 left-4 flex gap-1.5"><button class="p-2 rounded-full border border-[#bbbbbb30]">${icon('PlusIcon', { size: 18, color: '#bbbbbb' })}</button><button class="p-2 rounded-full border border-[#bbbbbb30]">${icon('GlobeIcon', { size: 18, color: '#bbbbbb' })}</button></div><div class="absolute bottom-2 right-4 flex"><button class="p-2 rounded-full bg-[#bbbbbb]">${icon('ArrowUpIcon', { size: 18, color: '#00000080' })}</button></div></div><div class="flex gap-1.5"${act({ name: APP_ACTION.aprilFoolsNext })}><button class="rounded-full border border-[#bbbbbb15] px-4 py-2"><span class="text-[#bbbbbb]">🔍</span> Search</button><button class="rounded-full border border-[#bbbbbb15] px-4 py-2"><span class="text-[#bbbbbb]">🎮</span> Games</button><button class="rounded-full border border-[#bbbbbb15] px-4 py-2"><span class="text-[#bbbbbb]">🎨</span> Roleplay</button><button class="rounded-full border border-[#bbbbbb15] px-4 py-2">More</button></div>`
        : html`<h1 class="text-3xl text-white font-bold mb-6">We do not have search results.</h1><p class="text-[#bbbbbb] mb-6"><a class="text-blue-500 cursor-pointer"${act({ name: APP_ACTION.aprilFoolsExit })}>Go to Risuai</a></p>`
    return html`<div class="bg-[#212121] w-full h-screen min-h-screen text-black flex relative"><div class="w-full max-w-3xl mx-auto py-8 px-4 flex justify-center items-center"><div class="flex flex-col w-full items-center text-[#bbbbbb]">${inner}</div></div><span class="absolute top-4 left-4 font-bold text-[#bbbbbb] text-md md:text-lg">RisyGTP 9+ Mytho Ultra Free</span></div>`
}

// 원본 126-258행의 분기 사슬
async function bodyChain(ctx: ViewContext): Promise<Html> {
    const s = appLocalState(ctx.local, ctx.clock, ctx.clientInfo)
    const stores = ctx.stores
    const didFirstSetup = ctx.getDatabase()?.didFirstSetup

    if (!ctx.config.legalConfigured) {
        return Legal({}, ctx)
    }
    if (s.aprilFools.get()) {
        return aprilFoolsScreen(ctx)
    }
    if (!stores.loadedStore.get()) {
        return html`<div class="w-full h-full flex justify-center items-center text-textcolor text-xl bg-gray-900 flex-col"><div class="flex flex-row items-center"><svg class="animate-spin -ml-1 mr-3 h-5 w-5 text-textcolor" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24"><circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle><path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"></path></svg><span>Loading...</span></div><span class="text-sm mt-2 text-textcolor2">${stores.LoadingStatusState.text}</span></div>`
    }
    if (stores.CustomGUISettingMenuStore.get()) {
        return CustomGUISettingMenu({}, ctx)
    }
    if (!didFirstSetup) {
        return WelcomeRisu({}, ctx)
    }
    if (stores.settingsOpen.get()) {
        return Settings({}, ctx)
    }
    if (stores.MobileGUI.get()) {
        const header = await MobileHeader({}, ctx)
        const mobileBody = await MobileBody({}, ctx)
        const footer = await MobileFooter({}, ctx)
        return html`<div class="w-full h-full flex flex-col">${header}${mobileBody}${footer}</div>`
    }
    const openGrid: ActRef = { name: APP_ACTION.openGrid }
    if (s.gridOpen.get()) {
        return GridChars({ endGrid: { name: APP_ACTION.endGrid } }, ctx)
    }
    // AGENTS.md 바꾸는 기능 > 첫 화면(/), RisuRealm(/realm), HypaV3 메모리(/chat/<id>/memory):
    // 캐릭터를 고르지 않았거나 Realm 이 열렸으면 깔끔한 전체 화면(MainMenu)을, HypaV3 메모리 주소면 전용 페이지를 그린다.
    if (stores.OpenRealmStore.get() || stores.selectedCharID.get() < 0) {
        return MainMenu({}, ctx)
    }
    if (stores.hypaV3ModalOpen.get()) {
        return HypaV3MemoryPage({}, ctx)
    }
    const sideBarOpen = stores.sideBarStore.get()
    let side: Html
    if (!stores.DynamicGUI.get()) {
        side = await Sidebar({ openGrid, hidden: !sideBarOpen }, ctx)
    } else {
        const sidebar = await Sidebar({ openGrid, hidden: false }, ctx)
        side = html`<div${classAttr('top-0 w-full h-full left-0 z-30 flex flex-row items-center', { fixed: sideBarOpen, hidden: !sideBarOpen })}>${sidebar}</div>`
    }
    const chat = await ChatScreen({}, ctx)
    return html`${side}${chat}`
}

// 겹침 창(원본 260-296행, 순서 그대로). 조건이 거짓이면 아무것도 그리지 않는다. 영역마다 그리는 조건과 바뀌는 이유가 달라 따로 다시 그린다.
interface Overlay {
    name: string
    deps: string[]
    render: (ctx: ViewContext) => Promise<Html> | Html
}

const OVERLAYS: Overlay[] = [
    { name: 'alert', deps: [dep.session('alertStore')], render: (c) => c.stores.alertStore.get().type !== 'none' ? AlertComp({}, c) : none },
    { name: 'showRealmInfoStore', deps: [dep.session('showRealmInfoStore')], render: (c) => c.stores.showRealmInfoStore.get() ? RealmPopUp({}, c) : none },
    { name: 'ShowRealmFrameStore', deps: [dep.session('ShowRealmFrameStore')], render: (c) => c.stores.ShowRealmFrameStore.get() ? RealmFrame({}, c) : none },
    { name: 'openPresetList', deps: [dep.session('openPresetList')], render: (c) => c.stores.openPresetList.get() ? Botpreset({ close: { name: APP_ACTION.closePresetList } }, c) : none },
    { name: 'openPersonaList', deps: [dep.session('openPersonaList')], render: (c) => c.stores.openPersonaList.get() ? ListedPersona({ close: { name: APP_ACTION.closePersonaList } }, c) : none },
    { name: 'bookmarkListOpen', deps: [dep.session('bookmarkListOpen')], render: (c) => c.stores.bookmarkListOpen.get() ? BookmarkList({}, c) : none },
    { name: 'hypaV3ModalOpen', deps: [dep.session('hypaV3ModalOpen')], render: () => none },
    { name: 'SavePopupIcon', deps: [dep.dbField('showSavingIcon'), dep.shared('saving')], render: (c) => SavePopupIcon({}, c) },
    { name: 'hypaV3ProgressStore', deps: [dep.session('hypaV3ProgressStore')], render: (c) => c.stores.hypaV3ProgressStore.get().open ? HypaV3Progress({}, c) : none },
    { name: 'PluginAlertModal', deps: [dep.session('pluginAlertModalStore')], render: (c) => PluginAlertModal({}, c) },
    { name: 'popupStore', deps: [dep.session('popupStore')], render: (c) => c.stores.popupStore.children ? PopupList({}, c) : none },
    { name: 'easyPanelStore', deps: [dep.session('easyPanelStore')], render: (c) => c.stores.easyPanelStore.open ? EasyPanel({}, c) : none },
    { name: 'popUpEditorStore', deps: [dep.session('popUpEditorStore')], render: (c) => c.stores.popUpEditorStore.open ? PopupEditor({ risuChatParser: (c.services as { risuChatParser?: (s: string) => string }).risuChatParser }, c) : none },
    { name: 'loadoutModalStore', deps: [dep.session('loadoutModalStore')], render: (c) => c.stores.loadoutModalStore.open ? LoadoutModal({}, c) : none },
    { name: 'onboardingModalStore', deps: [dep.session('onboardingModalStore')], render: (c) => c.stores.onboardingModalStore.open ? OnboardingModal({}, c) : none },
    { name: 'irisStore', deps: [dep.session('irisStore')], render: (c) => c.stores.irisStore.open ? IrisModal({}, c) : none },
    { name: 'customSideBarConfigDialogStore', deps: [dep.session('customSideBarConfigDialogStore')], render: (c) => c.stores.customSideBarConfigDialogStore.open ? CustomSidebarConfig({}, c) : none },
]

// 겹침 창 하나를 자기 영역에 그린다(App 이 순서대로 부르고, 시험이 하나만 그릴 때도 쓴다).
export function renderAppOverlay(ctx: ViewContext, name: string): Promise<Html> {
    const overlay = OVERLAYS.find((o) => o.name === name)
    if (!overlay) {
        throw new Error(`모르는 겹침 창: ${name}`)
    }
    return ctx.region(`${APP}/${overlay.name}`, overlay.deps, async (c) => overlay.render(c))
}

export const App: Component = async (_props, ctx) => {
    const keepAliveSound = ctx.getDatabase()?.keepSessionAlive === 'sound'

    // 원본 107-112행
    const mainEvents = acts(
        { name: '', event: 'dragover', prevent: true, client: 'drop-effect-files' },
        { name: '', event: 'dragstart', client: 'drag-set-data', clientArg: JSON.stringify({ data: { 'application/x-risu-app-internal-drag': 'true' } }) },
        { name: APP_ACTION.dropFile, event: 'drop', prevent: true, fields: ['dataTransferTypes'], files: 1 },
        keepAliveSound && { name: '', event: 'click', client: 'keep-alive-sound' },
    )

    return ctx.region(APP, [], async (c) => {
        const bodyHtml = await c.region(`${APP}/body`, [
            dep.local(APP),
            dep.shared('loadedStore'),
            dep.shared('LoadingStatusState'),
            dep.session('CustomGUISettingMenuStore'),
            dep.session('settingsOpen'),
            dep.session('selectedCharID'),
            dep.session('OpenRealmStore'),
            dep.session('hypaV3ModalOpen'),
            dep.session('MobileGUI'),
            dep.session('DynamicGUI'),
            dep.session('sideBarStore'),
            dep.dbField('didFirstSetup'),
        ], bodyChain)

        const overlays: Html[] = []
        for (const overlay of OVERLAYS) {
            overlays.push(await renderAppOverlay(c, overlay.name))
        }

        return html`<main class="flex bg-bg w-full h-full max-w-100vw text-textcolor"${mainEvents}>${bodyHtml}${overlays}</main>`
    })
}
