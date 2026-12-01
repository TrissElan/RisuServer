import { describe, expect, it } from 'vitest'
import { ACCORDION_ACTION, accordionLocalState } from './AccordionActions'
import type { Database } from '../../../domain/database'
import type { hubType } from '../../realm/hubTypes'
import { multiLangDisplayState } from './GUI/MultiLangDisplayActions'
import { MAIN_MENU_ACTION, REALM_DETAIL_LANG_INSTANCE, mainMenuLocalState, registerMainMenuActions } from './MainMenuActions'
import { POPUP_BUTTON_ACTION, decodePopupContent, registerPopupButtonActions } from './PopupButtonActions'
import { POPUP_LIST_ACTION, registerPopupListActions } from './PopupListActions'
import { TITLE_ACTION, titleLocalState } from './TitleActions'
import { setupUiMainActions } from './uiMain.testkit'
import { registerUiMainActions } from './index'
import { createActionRegistry } from '../../session/actions'
import { createTestSession } from '../../session/session.testkit'

// 기대값은 원본 reference/src/lib/UI 의 해당 컴포넌트 핸들러를 읽어 구했다(각 동작 파일 머리의 대응표).
// 브라우저가 data-measure="#minigame-div" 로 보내는 입력(요소의 너비가 clientWidth)
function measured(clientWidth: number): unknown {
    const m = { clientWidth, clientHeight: 50, scrollWidth: clientWidth, scrollHeight: 50, scrollTop: 0, scrollLeft: 0, offsetWidth: clientWidth, offsetHeight: 50, offsetTop: 0, offsetLeft: 0, left: 0, top: 0, right: clientWidth, bottom: 50, width: clientWidth, height: 50 }
    return { value: null, measures: { '#minigame-div': m } }
}

describe('Accordion 동작', () => {
    it('toggle: 칸마다 따로 열고 닫는다(Accordion.svelte:31-33, 47-49)', async () => {
        const t = setupUiMainActions()
        const a = accordionLocalState(t.session.local, 'a').open
        const b = accordionLocalState(t.session.local, 'b').open
        expect([a.get(), b.get()]).toEqual([false, false])
        await t.run(ACCORDION_ACTION.toggle, { instance: 'a' })
        expect([a.get(), b.get()]).toEqual([true, false])
        await t.run(ACCORDION_ACTION.toggle, { instance: 'a' })
        expect(a.get()).toBe(false)
    })

    it('toggle: onOpen 은 펼쳐질 때만 부른다(서버만 쓰는 인자)', async () => {
        const t = setupUiMainActions({ register: (registry) => registerUiMainActions(registry, { logger: createTestSession().logger, getDatabase: () => ({}) as never, random: { random: () => 0.5 }, sleep: async () => {} }) })
        const args = { instance: 'a', onOpen: t.ref('bindOpened') }
        await t.run(ACCORDION_ACTION.toggle, args)
        expect(t.events).toEqual([{ name: 'bindOpened', input: null }])
        await t.run(ACCORDION_ACTION.toggle, args)
        expect(t.events).toHaveLength(1)
        await t.run(ACCORDION_ACTION.toggle, args)
        expect(t.events).toHaveLength(2)
    })

    it('인자와 입력이 틀리면 거절한다', async () => {
        const t = setupUiMainActions()
        expect((await t.run(ACCORDION_ACTION.toggle, { instance: 'a', onOpen: 3 })).status).toBe('rejected')
        expect((await t.run(ACCORDION_ACTION.toggle, null)).status).toBe('rejected')
        expect((await t.run(ACCORDION_ACTION.toggle, { instance: 3 })).status).toBe('rejected')
        expect((await t.run(ACCORDION_ACTION.toggle, { instance: 'a' }, 'x')).status).toBe('rejected')
    })
})

describe('PopupList 동작', () => {
    it('close: children 만 비우고 openId 는 그대로 둔다(PopupList.svelte:26-28)', async () => {
        const t = setupUiMainActions()
        const popup = t.session.stores.popupStore
        popup.children = () => '{"name":"menu","args":{}}'
        popup.openId = 5
        await t.run(POPUP_LIST_ACTION.close, null)
        expect([popup.children, popup.openId]).toEqual([null, 5])
    })

    it('인자가 있으면 거절한다', async () => {
        const t = setupUiMainActions()
        expect((await t.run(POPUP_LIST_ACTION.close, { a: 1 })).status).toBe('rejected')
    })
})

describe('PopupButton 동작', () => {
    const at = (x: number, y: number) => ({ value: null, fields: { clientX: x, clientY: y } })
    const setup = () => setupUiMainActions({
        register: (registry) => {
            registerPopupListActions(registry)
            registerPopupButtonActions(registry, { hasContent: (name) => name === 'menu' || name === 'other' })
        },
    })
    const menu = (id: number, name = 'menu', args: Record<string, unknown> = {}) => ({ id, name, args })

    it('toggle: 처음 누르면 마우스 위치, 창 내용(이름과 인자), openId 를 적고, 같은 단추를 다시 누르면 닫는다(PopupButton.svelte:15-27)', async () => {
        const t = setup()
        const popup = t.session.stores.popupStore
        await t.run(POPUP_BUTTON_ACTION.toggle, menu(7, 'menu', { n: 1, s: 'a', b: true, z: null }), at(30, 40))
        expect([popup.mouseX, popup.mouseY, popup.openId]).toEqual([30, 40, 7])
        expect(decodePopupContent(popup.children!())).toEqual({ name: 'menu', args: { n: 1, s: 'a', b: true, z: null } })
        await t.run(POPUP_BUTTON_ACTION.toggle, menu(7), at(1, 2))
        expect([popup.children, popup.openId, popup.mouseX, popup.mouseY]).toEqual([null, 0, 30, 40])
    })

    it('다른 단추를 누르면 그 단추의 창으로 바뀐다', async () => {
        const t = setup()
        const popup = t.session.stores.popupStore
        await t.run(POPUP_BUTTON_ACTION.toggle, menu(7), at(1, 1))
        await t.run(POPUP_BUTTON_ACTION.toggle, menu(8, 'other'), at(2, 2))
        expect([popup.openId, decodePopupContent(popup.children!()).name, popup.mouseX]).toEqual([8, 'other', 2])
    })

    it('창 바깥을 눌러 닫힌 뒤(children 만 null, openId 는 그대로)에는 같은 단추를 눌러도 먼저 openId 만 비운다(원본의 같은 순서)', async () => {
        const t = setup()
        const popup = t.session.stores.popupStore
        await t.run(POPUP_BUTTON_ACTION.toggle, menu(7), at(1, 1))
        await t.run(POPUP_LIST_ACTION.close, null)
        await t.run(POPUP_BUTTON_ACTION.toggle, menu(7), at(1, 1))
        expect([popup.children, popup.openId]).toEqual([null, 0])
    })

    it('인자와 입력이 틀리면 거절한다', async () => {
        const t = setup()
        expect((await t.run(POPUP_BUTTON_ACTION.toggle, menu(0), at(1, 1))).status).toBe('rejected')
        expect((await t.run(POPUP_BUTTON_ACTION.toggle, { id: 1, name: 3, args: {} }, at(1, 1))).status).toBe('rejected')
        expect((await t.run(POPUP_BUTTON_ACTION.toggle, { id: 1, name: 'menu' }, at(1, 1))).status).toBe('rejected')
        expect((await t.run(POPUP_BUTTON_ACTION.toggle, menu(1), null)).status).toBe('rejected')
        expect((await t.run(POPUP_BUTTON_ACTION.toggle, menu(1), { value: null, fields: { clientX: 'a', clientY: 1 } })).status).toBe('rejected')
    })

    it('브라우저가 HTML 글을 보내도 창에 들어가지 않는다: 옛 모양(html 글)과 인자 안의 글 아닌 값은 거절하고, 글 인자는 그대로 글로만 보관한다', async () => {
        const t = setup()
        const popup = t.session.stores.popupStore
        expect((await t.run(POPUP_BUTTON_ACTION.toggle, { id: 1, html: '<img src=x onerror=alert(1)>' }, at(1, 1))).status).toBe('rejected')
        expect(popup.children).toBeNull()
        expect((await t.run(POPUP_BUTTON_ACTION.toggle, menu(1, 'menu', { a: { b: 1 } }), at(1, 1))).status).toBe('rejected')
        expect((await t.run(POPUP_BUTTON_ACTION.toggle, menu(1, 'menu', { a: ['x'] }), at(1, 1))).status).toBe('rejected')
        expect((await t.run(POPUP_BUTTON_ACTION.toggle, menu(1, 'menu', { a: 'x'.repeat(1025) }), at(1, 1))).status).toBe('rejected')
        expect((await t.run(POPUP_BUTTON_ACTION.toggle, menu(1, 'menu', { 'a b': 1 }), at(1, 1))).status).toBe('rejected')
        expect((await t.run(POPUP_BUTTON_ACTION.toggle, menu(1, '<b>x</b>'), at(1, 1))).status).toBe('rejected')
        expect(popup.children).toBeNull()
        expect((await t.run(POPUP_BUTTON_ACTION.toggle, menu(1, 'menu', { text: '<b>x</b>' }), at(1, 1))).status).toBe('started')
        expect(decodePopupContent(popup.children!()).args).toEqual({ text: '<b>x</b>' })
    })

    it('등록되지 않은 이름은 거절한다. 아는 이름을 알려 주지 않으면 모두 거절한다', async () => {
        const t = setup()
        expect((await t.run(POPUP_BUTTON_ACTION.toggle, menu(1, 'unknown'), at(1, 1))).status).toBe('rejected')
        expect(t.session.stores.popupStore.children).toBeNull()
        const bare = setupUiMainActions({ register: (registry) => registerPopupButtonActions(registry) })
        expect((await bare.run(POPUP_BUTTON_ACTION.toggle, menu(1), at(1, 1))).status).toBe('rejected')
    })

    it('인자가 16개를 넘으면 거절한다', async () => {
        const t = setup()
        const many = Object.fromEntries(Array.from({ length: 17 }, (_, i) => [`k${i}`, i]))
        expect((await t.run(POPUP_BUTTON_ACTION.toggle, menu(1, 'menu', many), at(1, 1))).status).toBe('rejected')
    })
})

describe('MainMenu 동작', () => {
    it('openRealm 과 closeRealm 은 OpenRealmStore 를 켜고 끈다(MainMenu.svelte:57-59, 119)', async () => {
        const t = setupUiMainActions()
        await t.run(MAIN_MENU_ACTION.openRealm, null)
        expect(t.session.stores.OpenRealmStore.get()).toBe(true)
        await t.run(MAIN_MENU_ACTION.closeRealm, null)
        expect(t.session.stores.OpenRealmStore.get()).toBe(false)
    })

    // RisuRealm 목록 조회를 손으로 끝낼 수 있는 틀. 조회마다 { arg, resolve, reject } 가 calls 에 쌓인다.
    function setupRealm() {
        const calls: { arg: { search: string, page: number, nsfw: boolean, sort: string }, resolve: (cards: hubType[]) => void, reject: (error: Error) => void }[] = []
        const t = setupUiMainActions({
            register: (registry) => registerMainMenuActions(registry, {
                getDatabase: () => ({ characters: [] }) as unknown as Database,
                ids: { uuid: () => 'id' } as never,
                logger: { error: () => {}, warn: () => {}, info: () => {}, debug: () => {} } as never,
                importCharacterFiles: async () => {},
                selectCharacter: async () => {},
                fetchRealmList: (_session, arg) => new Promise<hubType[]>((resolve, reject) => { calls.push({ arg, resolve, reject }) }),
                downloadRealmCard: async () => {},
            }),
        })
        return { t, calls, st: mainMenuLocalState(t.session.local) }
    }
    const card = (id: string) => ({ id, name: id }) as unknown as hubType

    it('목록 조회가 겹치면 마지막 조회의 결과와 로딩 해제만 반영한다', async () => {
        const { t, calls, st } = setupRealm()
        const first = t.run(MAIN_MENU_ACTION.setRealmSort, null, 'trending')
        const second = t.run(MAIN_MENU_ACTION.setRealmSort, null, 'downloads')
        expect(calls.map((c) => c.arg.sort)).toEqual(['trending', 'downloads'])

        // 나중 조회가 먼저 끝난다
        calls[1].resolve([card('new')])
        await second
        expect(st.realmCards.get().map((c) => c.id)).toEqual(['new'])
        expect(st.realmLoading.get()).toBe(false)

        // 먼저 보낸 조회가 늦게 끝나도 목록·오류·로딩을 건드리지 않는다
        calls[0].resolve([card('old')])
        await first
        expect(st.realmCards.get().map((c) => c.id)).toEqual(['new'])
        expect(st.realmLoading.get()).toBe(false)

        // 늦게 실패한 옛 조회의 오류도 버린다. 새 조회가 아직 도는 동안 로딩은 켜져 있다
        const third = t.run(MAIN_MENU_ACTION.reloadRealm, null)
        const fourth = t.run(MAIN_MENU_ACTION.reloadRealm, null)
        calls[2].reject(new Error('old failure'))
        await third
        expect(st.realmError.get()).toBe('')
        expect(st.realmLoading.get()).toBe(true)
        calls[3].resolve([card('latest')])
        await fourth
        expect(st.realmCards.get().map((c) => c.id)).toEqual(['latest'])
        expect(st.realmLoading.get()).toBe(false)
    })

    it('reloadRealm 은 검색어·정렬·쪽을 그대로 두고 다시 받는다', async () => {
        const { t, calls, st } = setupRealm()
        st.realmSearch.set('cat')
        st.realmSort.set('recommended')
        st.realmPage.set(3)
        const run = t.run(MAIN_MENU_ACTION.reloadRealm, null)
        expect(calls[0].arg).toEqual({ search: 'cat', page: 3, nsfw: false, sort: 'recommended' })
        calls[0].resolve([])
        await run
        expect([st.realmSort.get(), st.realmPage.get()]).toEqual(['recommended', 3])
    })

    it('상세 창은 카드 id 만 적고, 닫기·목록 다시 받기·화면 떠나기에서 닫힌다', async () => {
        const { t, calls, st } = setupRealm()
        const lang = multiLangDisplayState(t.session.local, REALM_DETAIL_LANG_INSTANCE).selection
        await t.run(MAIN_MENU_ACTION.openRealmDetail, { id: 'a' })
        expect(st.realmOpenedCardId.get()).toBe('a')
        await t.run(MAIN_MENU_ACTION.closeRealmDetail, null)
        expect(st.realmOpenedCardId.get()).toBeNull()

        // 다른 카드를 열면 앞 카드에서 고른 설명 언어를 버린다
        await t.run(MAIN_MENU_ACTION.openRealmDetail, { id: 'a' })
        lang.set({ lang: 'ko', forDefault: 'en' })
        await t.run(MAIN_MENU_ACTION.openRealmDetail, { id: 'b' })
        expect(st.realmOpenedCardId.get()).toBe('b')
        expect(lang.get()).toBeNull()

        // 목록을 다시 받으면 닫힌다
        const run = t.run(MAIN_MENU_ACTION.realmPageNext, null)
        expect(st.realmOpenedCardId.get()).toBeNull()
        calls[0].resolve([])
        await run

        // 화면을 떠나면 닫힌다
        t.session.stores.OpenRealmStore.set(true)
        await t.run(MAIN_MENU_ACTION.openRealmDetail, { id: 'a' })
        await t.run(MAIN_MENU_ACTION.closeRealm, null)
        expect(st.realmOpenedCardId.get()).toBeNull()
        expect(t.session.stores.OpenRealmStore.get()).toBe(false)
    })
})

describe('Title 동작', () => {
    it('santaClick: 위치는 난수 * 300, 누른 횟수가 오르고 다섯 번째에 위치가 0 이 된다(Title.svelte:89-95)', async () => {
        const t = setupUiMainActions({ random: () => 0.5 })
        const s = titleLocalState(t.session.local)
        for (let i = 1; i <= 4; i++) {
            await t.run(TITLE_ACTION.santaClick, null)
            expect([s.clicks.get(), s.iconAnimation.get()]).toEqual([i, 150])
        }
        await t.run(TITLE_ACTION.santaClick, null)
        expect([s.clicks.get(), s.iconAnimation.get()]).toEqual([5, 0])
        // 다섯 번째 뒤에는 정확히 5 가 아니므로 위치가 다시 난수로 정해진다
        await t.run(TITLE_ACTION.santaClick, null)
        expect([s.clicks.get(), s.iconAnimation.get()]).toEqual([6, 150])
    })

    it('miniGameClick: #minigame-div 를 재어 오지 않으면 거절하고 상태를 바꾸지 않는다', async () => {
        const t = setupUiMainActions()
        expect((await t.run(TITLE_ACTION.miniGameClick, null, null)).status).toBe('rejected')
        expect((await t.run(TITLE_ACTION.miniGameClick, null, { value: null, measures: {} })).status).toBe('rejected')
        expect((await t.run(TITLE_ACTION.miniGameClick, null, { value: null, measures: { '#minigame-div': null } })).status).toBe('rejected')
        const s = titleLocalState(t.session.local)
        expect([s.time.get(), s.score.get(), s.miniGameStart.get(), s.iconAnimation.get()]).toEqual([20, 0, false, 0])
    })

    it('miniGameClick: 시작하면 time 20, score 1 로 시작하고 700ms 마다 1 씩 줄어 0 이 되면 끝난다(Title.svelte:137-161)', async () => {
        const ticks: (() => void)[] = []
        const sleeps: number[] = []
        const t = setupUiMainActions({ sleep: (ms) => { sleeps.push(ms); return new Promise<void>((resolve) => { ticks.push(resolve) }) } })
        const s = titleLocalState(t.session.local)
        const first = t.run(TITLE_ACTION.miniGameClick, null, measured(270))
        await new Promise<void>((resolve) => setImmediate(resolve))
        expect([s.time.get(), s.score.get(), s.miniGameStart.get(), s.iconAnimation.get()]).toEqual([20, 1, true, 100])
        // 시작한 뒤 누르면 점수가 오르고 위치만 다시 정해진다
        await t.run(TITLE_ACTION.miniGameClick, null, measured(70))
        expect([s.score.get(), s.iconAnimation.get()]).toEqual([2, 0])
        for (let i = 0; i < 19; i++) {
            ticks.shift()?.()
            await new Promise<void>((resolve) => setImmediate(resolve))
        }
        expect([s.time.get(), s.miniGameStart.get()]).toEqual([1, true])
        ticks.shift()?.()
        await first
        expect([s.time.get(), s.miniGameStart.get()]).toEqual([0, false])
        expect(new Set(sleeps)).toEqual(new Set([700]))
        // 끝난 뒤(time 0)에 누르면 time 20, 위치 0 으로 돌아가고 시작하지 않는다
        await t.run(TITLE_ACTION.miniGameClick, null, measured(270))
        expect([s.time.get(), s.iconAnimation.get(), s.miniGameStart.get(), s.score.get()]).toEqual([20, 0, false, 2])
    })

    it('miniGameClick: 입력이 틀리면 거절한다', async () => {
        const t = setupUiMainActions()
        expect((await t.run(TITLE_ACTION.miniGameClick, null, { clientWidth: 'a' })).status).toBe('rejected')
        expect((await t.run(TITLE_ACTION.santaClick, { a: 1 })).status).toBe('rejected')
    })
})

describe('registerUiMainActions', () => {
    it('동작 이름 전부를 한 번씩 등록한다(두 번 부르면 중복 오류)', () => {
        const t = createTestSession()
        const registry = createActionRegistry({ logger: t.logger })
        const deps = { logger: t.logger, getDatabase: () => t.db, random: { random: () => 0 }, sleep: async () => {} }
        registerUiMainActions(registry, deps)
        expect(registry.names().sort()).toEqual([
            'lib/UI/Accordion.svelte#toggle',
            'lib/UI/MainMenu.svelte#closeRealm',
            'lib/UI/MainMenu.svelte#closeRealmDetail',
            'lib/UI/MainMenu.svelte#createCharacter',
            'lib/UI/MainMenu.svelte#downloadRealmCard',
            'lib/UI/MainMenu.svelte#importCharacter',
            'lib/UI/MainMenu.svelte#loadRealm',
            'lib/UI/MainMenu.svelte#openRealm',
            'lib/UI/MainMenu.svelte#openRealmDetail',
            'lib/UI/MainMenu.svelte#realmPageNext',
            'lib/UI/MainMenu.svelte#realmPagePrev',
            'lib/UI/MainMenu.svelte#reloadRealm',
            'lib/UI/MainMenu.svelte#searchRealm',
            'lib/UI/MainMenu.svelte#setHomeSearch',
            'lib/UI/MainMenu.svelte#setHomeSort',
            'lib/UI/MainMenu.svelte#setRealmNsfw',
            'lib/UI/MainMenu.svelte#setRealmSearch',
            'lib/UI/MainMenu.svelte#setRealmSort',
            'lib/UI/PopupButton.svelte#toggle',
            'lib/UI/PopupList.svelte#close',
            'lib/UI/PromptDataItem.svelte#chatPromptChange',
            'lib/UI/PromptDataItem.svelte#disableInnerFormat',
            'lib/UI/PromptDataItem.svelte#dragEnd',
            'lib/UI/PromptDataItem.svelte#dragOver',
            'lib/UI/PromptDataItem.svelte#dragStart',
            'lib/UI/PromptDataItem.svelte#drop',
            'lib/UI/PromptDataItem.svelte#enableInnerFormat',
            'lib/UI/PromptDataItem.svelte#setChatAsOriginalOnSystem',
            'lib/UI/PromptDataItem.svelte#setDefaultText',
            'lib/UI/PromptDataItem.svelte#setDepth',
            'lib/UI/PromptDataItem.svelte#setInnerFormat',
            'lib/UI/PromptDataItem.svelte#setName',
            'lib/UI/PromptDataItem.svelte#setRangeEnd',
            'lib/UI/PromptDataItem.svelte#setRangeStart',
            'lib/UI/PromptDataItem.svelte#setRole',
            'lib/UI/PromptDataItem.svelte#setRole2',
            'lib/UI/PromptDataItem.svelte#setText',
            'lib/UI/PromptDataItem.svelte#setType',
            'lib/UI/PromptDataItem.svelte#setType2',
            'lib/UI/PromptDataItem.svelte#setUntilChatEnd',
            'lib/UI/PromptDataItem.svelte#toggleOpen',
            'lib/UI/Title.svelte#miniGameClick',
            'lib/UI/Title.svelte#santaClick',
        ])
        expect(() => registerUiMainActions(registry, deps)).toThrow('이미 등록된 동작이다')
    })
})
