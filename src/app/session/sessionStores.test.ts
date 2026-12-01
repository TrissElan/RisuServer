import { describe, expect, it } from 'vitest'
import { createSessionStores } from './sessionStores'
import { createSharedStores } from './sharedStores'
import { createFakeDb, desktopClient } from './session.testkit'

// 기대값은 reference/src/ts/stores.svelte.ts 와 각 파일의 선언에서 읽은 초기값이다.
describe('createSessionStores 초기값', () => {
    const s = createSessionStores(desktopClient)

    it('브라우저 값에서 정해지는 것은 ClientInfo 에서 온다', () => {
        expect(s.SizeStore.get()).toEqual({ w: 1280, h: 800 })
        expect(s.DynamicGUI.get()).toBe(false)
        expect(s.sideBarStore.get()).toBe(true)
        const small = createSessionStores({ ...desktopClient, screenWidth: 1024, screenHeight: 600 })
        expect(small.DynamicGUI.get()).toBe(true)
        expect(small.sideBarStore.get()).toBe(false)
    })

    it('stores.svelte.ts 의 writable 초기값', () => {
        expect(s.loadedStore.get()).toBe(false)
        expect(s.sideBarClosing.get()).toBe(false)
        expect(s.selectedCharID.get()).toBe(-1)
        expect(s.CurrentTriggerIdStore.get()).toBeNull()
        expect(s.CharEmotion.get()).toEqual({})
        expect(s.ViewBoxsize.get()).toEqual({ width: 192, height: 192 })
        expect(s.settingsOpen.get()).toBe(false)
        expect(s.botMakerMode.get()).toBe(false)
        expect(s.moduleBackgroundEmbedding.get()).toBe('')
        expect(s.openPresetList.get()).toBe(false)
        expect(s.openPersonaList.get()).toBe(false)
        expect(s.bookmarkListOpen.get()).toBe(false)
        expect(s.MobileGUI.get()).toBe(false)
        expect(s.MobileGUIStack.get()).toBe(0)
        expect(s.MobileSideBar.get()).toBe(0)
        expect(s.SettingsMenuIndex.get()).toBe(-1)
        expect(s.ReloadGUIPointer.get()).toBe(0)
        expect(s.ReloadChatPointer.get()).toEqual({})
        expect(s.OpenRealmStore.get()).toBe(false)
        expect(s.RealmInitialOpenChar.get()).toBeNull()
        expect(s.ShowRealmFrameStore.get()).toBe('')
        expect(s.PlaygroundStore.get()).toBe(0)
        expect(s.HideIconStore.get()).toBe(false)
        expect(s.CustomCSSStore.get()).toBe('')
        expect(s.SafeModeStore.get()).toBe(false)
        expect(s.MobileSearch.get()).toBe('')
        expect(s.CharConfigSubMenu.get()).toBe(0)
        expect(s.CustomGUISettingMenuStore.get()).toBe(false)
        expect(s.alertStore.get()).toEqual({ type: 'none', msg: 'n' })
        expect(s.hypaV3ModalOpen.get()).toBe(false)
        expect(s.hypaV3ProgressStore.get()).toEqual({ open: false, miniMsg: '', msg: '', subMsg: '' })
        expect(s.disableHighlight.get()).toBe(true)
    })

    it('stores.svelte.ts 의 $state 초기값', () => {
        expect(s.ScrollToMessageStore).toEqual({ value: -1 })
        expect(s.selIdState).toEqual({ selId: -1 })
        expect(s.LoadingStatusState).toEqual({ text: '' })
        expect(s.QuickSettings).toEqual({ open: false, index: 0 })
        expect(s.pluginAlertModalStore).toEqual({ open: false, errors: [] })
        expect(s.additionalSettingsMenu).toEqual([])
        expect(s.additionalFloatingActionButtons).toEqual([])
        expect(s.additionalHamburgerMenu).toEqual([])
        expect(s.additionalChatMenu).toEqual([])
        expect(s.chatPanelStore).toEqual([])
        expect(s.bodyIntercepterStore).toEqual([])
        expect(s.easyPanelStore).toEqual({ open: false })
        expect(s.popupStore).toEqual({ children: null, mouseX: 0, mouseY: 0, openId: 0 })
        expect(s.popUpEditorStore).toEqual({ open: false, value: '', mode: 'default', language: 'markdown' })
        expect(s.loadoutModalStore).toEqual({ open: false })
        expect(s.onboardingModalStore).toEqual({ open: false })
        expect(s.irisStore).toEqual({ open: false })
        expect(s.customSideBarConfigDialogStore).toEqual({ open: false })
        expect(s.hotReloading.get()).toEqual([])
    })

    it('다른 파일에 흩어진 화면 상태의 초기값', () => {
        expect(s.alertGenerationInfoStore.get()).toBeNull()
        expect(s.showRealmInfoStore.get()).toBeNull()
        expect(s.addingEmotion.get()).toBe(false)
        expect(s.doingChat.get()).toBe(false)
        expect(s.chatProcessStage.get()).toBe(0)
        expect(s.abortChat.get()).toBe(false)
        expect(s.requestTokenParts.get()).toEqual({})
        expect(s.previewFormated.get()).toEqual([])
        expect(s.previewBody.get()).toBe('')
        expect(s.saving).toEqual({ state: false })
        expect('requiresFullEncoderReload' in s).toBe(false)
        expect(s.langState).toEqual({ changed: false })
        expect(s.chatFoldedState).toEqual({ data: null })
        expect(s.chatFoldedStateMessageIndex).toEqual({ index: -1 })
        expect(s.ColorSchemeTypeStore.get()).toBe('dark')
        expect(s.textAreaSize.get()).toBe(0)
        expect(s.sideBarSize.get()).toBe(0)
        expect(s.textAreaTextSize.get()).toBe(0)
        expect(s.customProviderStore.get()).toEqual([])
        expect(s.isLite.get()).toBe(false)
    })
})

describe('세션과 서버 전체 스토어', () => {
    it('서버 전체 스토어는 세션이 달라도 같은 객체이고, 세션 스토어는 세션마다 다르다', () => {
        const shared = createSharedStores(() => {})
        const a = createSessionStores(desktopClient, { shared })
        const b = createSessionStores(desktopClient, { shared })
        expect(a.additionalSettingsMenu).toBe(b.additionalSettingsMenu)
        expect(a.loadedStore).toBe(b.loadedStore)
        expect(a.hotReloading).toBe(b.hotReloading)
        expect(a.doingChat).not.toBe(b.doingChat)
        a.selectedCharID.set(3)
        expect(b.selectedCharID.get()).toBe(-1)
    })

    it('바뀌면 이름과 함께 알린다', () => {
        const seen: string[] = []
        const s = createSessionStores(desktopClient, { notify: (n) => seen.push(n) })
        s.settingsOpen.set(true)
        s.popupStore.mouseX = 4
        s.additionalChatMenu.push({ name: 'n', icon: '', iconType: 'none', callback: null, id: 'i' })
        s.hotReloading.set(['p'])
        expect(seen).toContain('settingsOpen')
        expect(seen).toContain('popupStore')
        expect(seen).toContain('shared:additionalChatMenu')
        expect(seen).toContain('shared:hotReloading')
    })
})

describe('원본의 구독', () => {
    it('ReloadGUIPointer 가 바뀌면 ReloadChatPointer 를 비우고 스크립트 캐시를 비운다', () => {
        let resets = 0
        const s = createSessionStores(desktopClient, { resetScriptCache: () => { resets++ } })
        s.ReloadChatPointer.set({ 1: 2 })
        s.ReloadGUIPointer.set(s.ReloadGUIPointer.get() + 1)
        expect(s.ReloadChatPointer.get()).toEqual({})
        expect(resets).toBe(1)
    })

    it('selectedCharID 가 바뀌면 selIdState.selId 가 따라간다', () => {
        const s = createSessionStores(desktopClient)
        s.selectedCharID.set(2)
        expect(s.selIdState.selId).toBe(2)
    })

    it('HypaV3 항상 켜기가 켜진 프리셋이면 고른 캐릭터의 supaMemory 를 켠다', () => {
        const db = createFakeDb({
            characters: [{ supaMemory: false }, { supaMemory: false }] as any,
            hypaV3: true,
            hypaV3PresetId: 0,
            hypaV3Presets: [{ settings: { alwaysToggleOn: true } }] as any,
        })
        const toggled: number[] = []
        const s = createSessionStores(desktopClient, { getDatabase: () => db, onSupaMemoryToggled: (i) => toggled.push(i) })
        s.selectedCharID.set(1)
        expect((db.characters[1] as any).supaMemory).toBe(true)
        expect((db.characters[0] as any).supaMemory).toBe(false)
        expect(toggled).toEqual([1])
    })

    it('항상 켜기가 꺼져 있거나 캐릭터가 없으면 바꾸지 않는다', () => {
        const db = createFakeDb({
            characters: [{ supaMemory: false }] as any,
            hypaV3: true,
            hypaV3PresetId: 0,
            hypaV3Presets: [{ settings: { alwaysToggleOn: false } }] as any,
        })
        const s = createSessionStores(desktopClient, { getDatabase: () => db })
        s.selectedCharID.set(0)
        expect((db.characters[0] as any).supaMemory).toBe(false)
        s.selectedCharID.set(5)
        expect(s.selIdState.selId).toBe(5)
    })
})
