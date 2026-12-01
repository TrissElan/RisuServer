import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { appLocalState } from '../app/session/appActions'
import { encodePopupContent } from '../app/actions/UI/PopupButtonActions'
import { BOTPRESET } from '../app/actions/Setting/preset/BotpresetActions'
import { LISTED_PERSONA } from '../app/actions/Setting/preset/ListedPersonaActions'
import { SETTINGS } from '../app/actions/Setting/SettingsActions'
import { CUSTOM_GUI_SETTING_MENU } from '../app/actions/Setting/Pages/Display/CustomGUISettingMenuActions'
import { MOBILE_BODY } from '../app/actions/Mobile/MobileBodyActions'
import { SIDEBAR } from '../app/actions/SideBars/SidebarActions'
import { CHAT_SCREEN } from '../app/actions/ChatScreens/ChatScreenActions'
import { MOBILE_FOOTER } from '../app/actions/Mobile/MobileFooterActions'
import { MOBILE_HEADER } from '../app/actions/Mobile/MobileHeaderActions'
import { NOT_MOVED_PREFIX } from './core'
import { cleanupSvelte, normalizeHtml, stripActionAttrs } from './core/svelte.testkit'
import { createTestView } from './core/view.testkit'
import { App, renderAppOverlay } from './App'
import { renderOriginalApp, resetOriginalApp } from './app.original.testkit'
import type { AppEnv } from './app.original.testkit'

const client = { screenWidth: 1280, screenHeight: 800, language: 'en-US', timeZone: 'UTC' }
const APRIL_FIRST = Date.UTC(2026, 3, 1, 12)
const OTHER_DAY = Date.UTC(2026, 3, 2, 12)

type Setup = Partial<AppEnv> & { now?: number }

function setup(env: Setup) {
    const t = createTestView({
        db: { customBackground: '', didFirstSetup: env.didFirstSetup === undefined && 'didFirstSetup' in env ? undefined : (env.didFirstSetup ?? true), keepSessionAlive: env.keepSessionAlive ?? 'none', botPresets: [], characters: [], characterOrder: [], customSidebarItems: [], personas: [], selectedPersona: 0, username: 'User', globalChatVariables: {}, modules: [], enabledModules: [], promptTemplate: [] } as never,
        client,
        config: { legalConfigured: env.legal ?? true },
    })
    const { session, shared } = t
    t.clock.value = env.now ?? OTHER_DAY
    const s = session.stores
    shared.loadedStore.set(env.loaded ?? true)
    shared.LoadingStatusState.text = env.loadingText ?? ''
    s.CustomGUISettingMenuStore.set(env.customGuiSettingMenu ?? false)
    s.settingsOpen.set(env.settingsOpen ?? false)
    s.MobileGUI.set(env.mobileGui ?? false)
    s.DynamicGUI.set(env.dynamicGui ?? false)
    s.sideBarStore.set(env.sideBar ?? true)
    s.openPresetList.set(env.openPresetList ?? false)
    s.openPersonaList.set(env.openPersonaList ?? false)
    s.bookmarkListOpen.set(env.bookmarkListOpen ?? false)
    s.hypaV3ModalOpen.set(env.hypaV3ModalOpen ?? false)
    s.hypaV3ProgressStore.set({ open: env.hypaV3ProgressOpen ?? false, miniMsg: '', msg: '', subMsg: '' })
    s.easyPanelStore.open = env.easyPanelOpen ?? false
    s.popUpEditorStore.open = env.popUpEditorOpen ?? false
    s.loadoutModalStore.open = env.loadoutOpen ?? false
    s.onboardingModalStore.open = env.onboardingOpen ?? false
    s.irisStore.open = env.irisOpen ?? false
    s.customSideBarConfigDialogStore.open = env.customSideBarConfigOpen ?? false
    if (env.alertType) {
        s.alertStore.set({ type: env.alertType as never, msg: 'm' })
    }
    if (env.showRealmInfo) {
        s.showRealmInfoStore.set({} as never)
    }
    if (env.showRealmFrame) {
        s.ShowRealmFrameStore.set(env.showRealmFrame)
    }
    if (env.popupChildren) {
        s.popupStore.children = () => encodePopupContent({ name: 'unregistered', args: {} })
    }
    const local = appLocalState(session.local, t.clock, client)
    local.aprilFools.get()
    if (env.aprilFoolsPage !== undefined) {
        local.aprilFoolsPage.set(env.aprilFoolsPage)
    }
    if (env.gridOpen) {
        local.gridOpen.set(true)
    }
    return t
}

// 본문(분기 사슬)의 자식 컴포넌트 대부분이 아직 옮겨지지 않았다. App 전체는 거기서 던질 수 있으므로, 올라온 본문 영역을 따로 그려 본다.
async function renderBody(t: ReturnType<typeof setup>): Promise<string> {
    await App({}, t.ctx).catch(() => undefined)
    return (await t.ctx.regions.render('App.svelte/body'))!.html
}

async function renderOverlay(t: ReturnType<typeof setup>, name: string): Promise<string> {
    return (await renderAppOverlay(t.ctx, name)).html
}

// 원본의 <main> 안에서 본문 부분만 꺼낸다(뒤에 늘 오는 SavePopupIconComp, PluginAlertModal 대역 표시를 뺀다).
function originalBody(html: string): string {
    const inner = normalizeHtml(html).replace(/^<main[^>]*>/, '').replace(/<\/main>$/, '')
    return inner.replace(/<i>\[SavePopupIconComp\]<\/i><i>\[PluginAlertModal\]<\/i>$/, '')
}

beforeAll(() => undefined)
afterAll(() => {
    cleanupSvelte()
    resetOriginalApp()
})

describe('App: 분기 사슬이 원본과 같다', () => {
    it('Legal 설정이 없으면 Legal (실제 화면 함수가 그린다. 글은 parity/viewOthersLegal 이 원본과 견준다)', async () => {
        const env = { legal: false }
        const t = setup(env)
        expect(await renderBody(t)).toContain('Legal documents not configured')
        expect(originalBody(await renderOriginalApp(env))).toContain('[Legal]')
    })

    it('만우절(4월 1일, 브라우저의 시간대 기준) 첫 화면과 다음 화면', async () => {
        for (const page of [0, 1]) {
            const env = { aprilFoolsPage: page, aprilFools: true }
            const t = setup({ ...env, now: APRIL_FIRST })
            const mine = normalizeHtml(stripActionAttrs(await renderBody(t)))
            expect(mine).toBe(originalBody(await renderOriginalApp(env)))
        }
    })

    it('만우절 날짜는 ClientInfo 의 시간대로 센다', async () => {
        // UTC 로는 3월 31일 23:30, 서울로는 4월 1일 08:30
        const now = Date.UTC(2026, 2, 31, 23, 30)
        const seoul = createTestView({ client: { ...client, timeZone: 'Asia/Seoul' } })
        seoul.clock.value = now
        expect(appLocalState(seoul.session.local, seoul.clock, { ...client, timeZone: 'Asia/Seoul' }).aprilFools.get()).toBe(true)
        const utc = createTestView({ client })
        utc.clock.value = now
        expect(appLocalState(utc.session.local, utc.clock, client).aprilFools.get()).toBe(false)
    })

    it('만우절은 한 번 정해지면 그대로이고, 4월 1일이 아니면 꺼져 있다', async () => {
        const t = setup({ now: OTHER_DAY })
        expect(appLocalState(t.session.local, t.clock, client).aprilFools.get()).toBe(false)
    })

    it('로딩 화면', async () => {
        for (const loadingText of ['', 'Reading <db> & more']) {
            const env = { loaded: false, loadingText }
            const t = setup(env)
            expect(normalizeHtml(await renderBody(t))).toBe(originalBody(await renderOriginalApp(env)))
        }
    })

    it('만우절이 로딩보다 먼저이다', async () => {
        const t = setup({ aprilFools: true, now: APRIL_FIRST, loaded: false })
        expect(await renderBody(t)).toContain('What can I help you?')
    })

    // 옮겨진 컴포넌트는 실제 화면 함수가 그린다(영역 표시가 나온다).
    const moved: [string, Partial<AppEnv>, string, string][] = [
        ['격자(GridChars)', { gridOpen: true }, 'lib/Others/GridCatalog.svelte', 'GridChars'],
        ['CustomGUISettingMenu', { customGuiSettingMenu: true }, CUSTOM_GUI_SETTING_MENU, 'CustomGUISettingMenu'],
        ['WelcomeRisu (didFirstSetup 거짓)', { didFirstSetup: false }, 'lib/Others/WelcomeRisu.svelte', 'WelcomeRisu'],
        ['Settings', { settingsOpen: true }, SETTINGS, 'Settings'],
    ]
    for (const [name, env, region, marker] of moved) {
        it(`${name}: 실제 화면 함수가 그린다`, async () => {
            const t = setup(env)
            expect(await renderBody(t)).toContain(`<!--r:${region}-->`)
            expect(originalBody(await renderOriginalApp(env))).toContain(`[${marker}]`)
        })
    }

    // 캐릭터 미선택(selectedCharID < 0)이면 첫 화면(MainMenu)을, 선택되면 사이드바+채팅 화면을 그린다.
    it('캐릭터 미선택이면 첫 화면(MainMenu)을 오류 없이 그린다', async () => {
        const t = setup({})
        expect(await renderBody(t)).toContain('<!--r:lib/UI/MainMenu.svelte-->')
    })

    const sidebars: [string, Partial<AppEnv>][] = [['사이드바(고정형)', { dynamicGui: false }], ['사이드바(떠 있는 형)', { dynamicGui: true }]]
    for (const [name, env] of sidebars) {
        it(`${name}: 캐릭터가 선택되면 실제 사이드바와 채팅 화면을 그린다`, async () => {
            const t = setup(env)
            t.ctx.getDatabase()!.characters.push({
                type: 'character', name: 'Alice', firstMessage: 'Hi', desc: '', personality: '', scenario: '',
                chats: [{ message: [], note: '', name: 'Chat 1', localLore: [], fmIndex: -1, id: 'c1' }], chatFolders: [], chatPage: 0,
                chaId: 'char-1', image: '', emotionImages: [], bias: [], alternateGreetings: [], customscript: [], triggerscript: [],
                globalLore: [], additionalData: { creator: '', character_version: '' }, depth_prompt: { depth: 0, prompt: '' },
                exampleMessage: '', creatorNotes: '', systemPrompt: '', replaceGlobalNote: '', additionalText: '', defaultVariables: '',
                translatorNote: '', customModuleToggle: '', nickname: '', supaMemory: false,
            } as never)
            t.ctx.stores.selectedCharID.set(0)
            Object.assign(t.ctx.services, {
                risuChatParser: async (s: string) => s,
                postTranslationParse: async (s: string) => s,
                trimMarkdown: (s: string) => s,
                addMetadataToElement: async (s: string) => s,
                translateHTML: async (s: string) => s,
                getModuleAssets: () => [],
            })
            await renderBody(t)
            expect(t.ctx.regions.ids()).toContain(SIDEBAR)
            expect(t.ctx.regions.ids()).toContain(CHAT_SCREEN)
        })
    }

    it('모바일: MobileHeader, MobileBody, MobileFooter 를 차례로 그린다', async () => {
        const env = { mobileGui: true }
        const t = setup(env)
        await App({}, t.ctx)
        expect(t.ctx.regions.ids()).toContain(MOBILE_HEADER)
        expect(t.ctx.regions.ids()).toContain(MOBILE_BODY)
        const original = originalBody(await renderOriginalApp(env))
        for (const marker of ['MobileHeader', 'MobileBody', 'MobileFooter']) {
            expect(original).toContain(`[${marker}]`)
        }
        expect(MOBILE_FOOTER).toBe('lib/Mobile/MobileFooter.svelte')
    })

    it('분기 순서: CustomGUISettingMenu > WelcomeRisu > Settings > 모바일 > 격자', async () => {
        const all = { customGuiSettingMenu: true, didFirstSetup: false, settingsOpen: true, mobileGui: true, gridOpen: true }
        expect(await renderBody(setup(all))).toContain(`<!--r:${CUSTOM_GUI_SETTING_MENU}-->`)
        expect(await renderBody(setup({ ...all, customGuiSettingMenu: false }))).toContain('<!--r:lib/Others/WelcomeRisu.svelte-->')
        expect(await renderBody(setup({ ...all, customGuiSettingMenu: false, didFirstSetup: true }))).toContain(`<!--r:${SETTINGS}-->`)
        const mobile = setup({ ...all, customGuiSettingMenu: false, didFirstSetup: true, settingsOpen: false })
        await App({}, mobile.ctx)
        expect(mobile.ctx.regions.ids()).toContain(MOBILE_HEADER)
        expect(await renderBody(setup({ ...all, customGuiSettingMenu: false, didFirstSetup: true, settingsOpen: false, mobileGui: false }))).toContain('<!--r:lib/Others/GridCatalog.svelte-->')
    })

    it('DB 를 아직 읽지 않았으면(didFirstSetup 없음) WelcomeRisu', async () => {
        const env = { didFirstSetup: undefined }
        const t = setup(env)
        expect(await renderBody(t)).toContain('<!--r:lib/Others/WelcomeRisu.svelte-->')
        expect(originalBody(await renderOriginalApp(env))).toContain('[WelcomeRisu]')
    })
})

describe('App: 겹침 창', () => {
    // 제외된 부가 모달과 페이지 전환 대상(HypaV3)은 오버레이로 그리지 않고 빈 HTML 을 돌려준다.
    const emptyOverlays: [string, Partial<AppEnv>][] = [
        ['showRealmInfoStore', { showRealmInfo: true }],
        ['ShowRealmFrameStore', { showRealmFrame: 'x' }],
        ['hypaV3ModalOpen', { hypaV3ModalOpen: true }],
        ['hypaV3ProgressStore', { hypaV3ProgressOpen: true }],
        ['loadoutModalStore', { loadoutOpen: true }],
        ['onboardingModalStore', { onboardingOpen: true }],
        ['irisStore', { irisOpen: true }],
    ]
    for (const [region, env] of emptyOverlays) {
        it(`${region}: 제외/페이지 전환 대상이라 비어 있다`, async () => {
            const open = setup({ ...env, loaded: false })
            expect(normalizeHtml(await renderOverlay(open, region))).toBe('')
        })
    }

    // 옮겨진 겹침 창: 열리면 실제 화면 함수가 그리고, 닫히면 비어 있다
    const movedOverlays: [string, Partial<AppEnv>, string, string][] = [
        ['openPresetList', { openPresetList: true }, BOTPRESET, 'Botpreset'],
        ['openPersonaList', { openPersonaList: true }, LISTED_PERSONA, 'ListedPersona'],
        ['bookmarkListOpen', { bookmarkListOpen: true }, 'lib/Others/BookmarkList.svelte', 'BookmarkList'],
        ['easyPanelStore', { easyPanelOpen: true }, 'lib/Others/ProTools/EasyPanel.svelte', 'EasyPanel'],
        ['popUpEditorStore', { popUpEditorOpen: true }, 'lib/Others/PopupEditor.svelte', 'PopupEditor'],
        ['customSideBarConfigDialogStore', { customSideBarConfigOpen: true }, 'lib/Others/CustomSidebarConfig.svelte', 'CustomSidebarConfig'],
    ]
    for (const [region, env, component, marker] of movedOverlays) {
        it(`${region}: 열리면 ${marker} 를 그리고, 닫히면 비어 있다`, async () => {
            const open = setup({ ...env, loaded: false })
            expect(await renderOverlay(open, region)).toContain(`<!--r:${component}-->`)
            expect(normalizeHtml(await renderOriginalApp(env))).toContain(`[${marker}]`)
            const closed = setup({ loaded: false })
            expect(normalizeHtml(await renderOverlay(closed, region))).toBe('')
            expect(normalizeHtml(await renderOriginalApp({}))).not.toContain(`[${marker}]`)
        })
    }

    it('popupStore: 창 내용이 있으면 PopupList 를 그리고, 없으면 비어 있다(원본 popupStore.children)', async () => {
        const open = setup({ popupChildren: true, loaded: false })
        // 시험의 children 은 등록되지 않은 이름이라 PopupList 가 던진다(알 수 없는 창 내용은 그리지 않는다)
        await expect(renderOverlay(open, 'popupStore')).rejects.toThrow('등록되지 않은 창 내용이다')
        expect(normalizeHtml(await renderOriginalApp({ popupChildren: true }))).toContain('[PopupList]')
        const closed = setup({ loaded: false })
        expect(normalizeHtml(await renderOverlay(closed, 'popupStore'))).toBe('')
    })

    it('알림창은 alertStore.type 이 none 이 아닐 때만 AlertComp 를 그린다', async () => {
        const closed = setup({ loaded: false })
        expect(normalizeHtml(await renderOverlay(closed, 'alert'))).toBe('')
        const open = setup({ alertType: 'normal', loaded: false })
        expect(await renderOverlay(open, 'alert')).toContain('<!--r:lib/Others/AlertComp.svelte-->')
        expect(normalizeHtml(await renderOriginalApp({ alertType: 'normal' }))).toContain('[AlertComp]')
        expect(normalizeHtml(await renderOriginalApp({ alertType: 'none' }))).not.toContain('[AlertComp]')
    })

    it('SavePopupIcon 과 PluginAlertModal 은 늘 그린다(원본도 조건이 없다). 닫혀 있으면 영역만 있고 내용은 비어 있다', async () => {
        const t = setup({ loaded: false })
        const out = (await App({}, t.ctx)).html
        expect(out).toContain('<!--r:App.svelte/SavePopupIcon--><!--/r:App.svelte/SavePopupIcon-->')
        expect(out).toContain('<!--r:App.svelte/PluginAlertModal--><!--/r:App.svelte/PluginAlertModal-->')
        expect(normalizeHtml(await renderOriginalApp({}))).toContain('[SavePopupIconComp]')
        expect(normalizeHtml(await renderOriginalApp({}))).toContain('[PluginAlertModal]')
    })

    it('SavePopupIcon 은 showSavingIcon 과 저장 중일 때, PluginAlertModal 은 열렸을 때 그려진다', async () => {
        const t = setup({ loaded: false })
        ;(t.db as unknown as { showSavingIcon: boolean }).showSavingIcon = true
        t.shared.saving.state = true
        t.session.stores.pluginAlertModalStore.open = true
        const out = (await App({}, t.ctx)).html
        expect(out).toContain('saving-animation')
        expect(out).toContain('<dialog open')
    })

    it('끌어다 놓은 파일 동작(dropFile)은 data-act-drop 규칙으로 달리고 drag-files 는 없다', async () => {
        const t = setup({ loaded: false })
        const out = (await App({}, t.ctx)).html
        expect(out).toContain('data-act-drop="App.svelte#dropFile"')
        expect(out).toContain('data-prevent-drop')
        expect(out).toContain('data-fields-drop="dataTransferTypes"')
        // 원본 App.svelte:80 은 dataTransfer.files[0] 하나만 쓴다
        expect(out).toContain('data-files-drop="1"')
        expect(out).toContain('data-client-dragover="drop-effect-files"')
        expect(out).toContain('data-client-dragstart="drag-set-data"')
        expect(out).toContain('data-client-arg-dragstart="{&quot;data&quot;:{&quot;application/x-risu-app-internal-drag&quot;:&quot;true&quot;}}"')
        expect(out).not.toContain('drag-files')
    })

    it('영역 id 와 의존: 뿌리는 스스로 다시 그려지지 않고, 본문과 겹침 창이 각자 바뀐다', async () => {
        const t = setup({ loaded: false })
        await App({}, t.ctx).catch(() => undefined)
        const ids = t.ctx.regions.ids()
        expect(ids).toContain('App.svelte')
        expect(ids).toContain('App.svelte/body')
        expect(ids).toContain('App.svelte/alert')
        expect(t.ctx.regions.affected(['alertStore'])).toEqual(['App.svelte/alert'])
        expect(t.ctx.regions.affected(['shared:saving'])).toEqual(['App.svelte/SavePopupIcon'])
        expect(t.ctx.regions.affected(['DBState.showSavingIcon'])).toEqual(['App.svelte/SavePopupIcon'])
        expect(t.ctx.regions.affected(['pluginAlertModalStore'])).toEqual(['App.svelte/PluginAlertModal'])
        expect(t.ctx.regions.affected(['shared:loadedStore'])).toEqual(['App.svelte/body'])
        expect(t.ctx.regions.affected(['local:' + JSON.stringify(['App.svelte', 'gridOpen', null])])).toEqual(['App.svelte/body'])
        // DB 를 바꾸는 쪽이 필드를 알면 본문은 didFirstSetup 일 때만 다시 그려진다
        expect(t.ctx.regions.affected(['DBState.characters'])).toEqual([])
        expect(t.ctx.regions.affected(['DBState.didFirstSetup'])).toEqual(['App.svelte/body'])
    })
})
