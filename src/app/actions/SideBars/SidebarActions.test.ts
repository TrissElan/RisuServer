import { describe, expect, it } from 'vitest'
import type { folder } from '../../../domain/character'
import type { Database } from '../../../domain/database'
import { languageFor } from '../../../shared/lang'
import { makeChar, makeDb, makeGroup } from '../../characters/characters.testkit'
import { createActionRegistry } from '../../session/actions'
import type { Session } from '../../session/session'
import { createTestSession, yieldTurn } from '../../session/session.testkit'
import { createRunner, registerParentActions } from '../core/parentActions.testkit'
import {
    RISU_SIDEBAR_DRAG_TYPE,
    SIDEBAR_ACTION,
    buildCharImages,
    createFolder,
    getFolderIndex,
    inserter,
    registerSidebarActions,
    sidebarLocalState,
} from './SidebarActions'
import type { SidebarActionDeps } from './SidebarActions'
import { CHAR_CONFIG_ACTION } from './CharConfig/basicInfoActions'

function makeFolder(over: Partial<folder> = {}): folder {
    return { name: 'F', data: [], color: '', id: 'f1', ...over }
}

function makeTestDb(over: Partial<Database> = {}): Database {
    return makeDb({ roundIcons: false, ...over })
}

function setup(db: Database = makeTestDb()) {
    const t = createTestSession({ db })
    const registry = createActionRegistry({ logger: t.logger })
    const calls: string[] = []
    const elementOpsCalls: { ops: unknown, options: unknown }[] = []
    const deps: SidebarActionDeps = {
        getDatabase: () => db,
        getLanguage: () => languageFor('en'),
        logger: t.logger,
        ids: { uuid: () => 'new-id' },
        changeChar: async (_session, index, reseter) => {
            calls.push(`changeChar:${index}`)
            reseter()
        },
        addCharacter: async (_session, reseter) => {
            calls.push('addCharacter')
            reseter()
        },
        pickFiles: async () => [],
        saveAsset: async () => 'assets/saved.png',
        getFileSrc: async (path) => `/file/${path}`,
        elementOps: async (session, ops, options) => {
            // 스크롤은 그 동작을 일으킨 세션의 브라우저 포트로 간다
            expect(session).toBe(t.session)
            elementOpsCalls.push({ ops, options })
            return true
        },
    }
    registerSidebarActions(registry, deps)
    const { events, ref } = registerParentActions(registry, ['openGrid'])
    const run = createRunner(registry, t.session)
    return { t, db, registry, calls, elementOpsCalls, events, ref, run }
}

// 알림창을 차례로 답한다. answers 는 alertSelect·alertInput 에 넣을 msg 이다.
async function runWithDialogs(pending: Promise<unknown>, session: Session, answers: string[]): Promise<void> {
    for (const msg of answers) {
        for (let i = 0; i < 100 && session.stores.alertStore.get().type === 'none'; i++) {
            await yieldTurn()
        }
        session.stores.alertStore.set({ type: 'none', msg })
        await yieldTurn()
    }
    await pending
}

describe('buildCharImages', () => {
    it('characterOrder 를 normal·folder 로 만든다(원본 83-130행)', () => {
        const db = makeTestDb({
            characters: [
                makeChar({ chaId: 'a', name: 'A', image: 'a.png' }),
                makeChar({ chaId: 'b', name: 'B', image: 'b.png' }),
                makeChar({ chaId: 'c', name: 'C' }),
            ],
            characterOrder: ['a', makeFolder({ id: 'f1', name: 'F', color: 'red', imgFile: 'f.png', data: ['b'] }), 'c'],
        })
        expect(buildCharImages(db)).toEqual([
            { type: 'normal', img: 'a.png', index: 0, name: 'A' },
            { type: 'folder', folder: [{ type: 'normal', img: 'b.png', index: 1, name: 'B' }], id: 'f1', name: 'F', color: 'red', img: 'f.png' },
            { type: 'normal', img: '', index: 2, name: 'C' },
        ])
    })

    it('없는 캐릭터 id 는 건너뛴다(원본과 같다)', () => {
        const db = makeTestDb({
            characters: [makeChar({ chaId: 'a', name: 'A' })],
            characterOrder: ['a', 'missing'],
        })
        expect(buildCharImages(db)).toEqual([{ type: 'normal', img: '', index: 0, name: 'A' }])
    })
})

describe('getFolderIndex', () => {
    it('폴더 id 의 자리를 찾고, 없으면 -1', () => {
        const db = makeTestDb({ characterOrder: ['a', makeFolder({ id: 'f1' }), 'c'] })
        expect(getFolderIndex(db, 'f1')).toBe(1)
        expect(getFolderIndex(db, 'nope')).toBe(-1)
    })
})

describe('inserter', () => {
    it('같은 자리면 아무것도 하지 않는다', () => {
        const db = makeTestDb({ characters: [makeChar({ chaId: 'a' })], characterOrder: ['a'] })
        expect(inserter(db, { index: 0 }, { index: 0 })).toBe(false)
        expect(db.characterOrder).toEqual(['a'])
    })

    it('캐릭터를 다른 캐릭터 뒤로 옮긴다', () => {
        const db = makeTestDb({
            characters: [makeChar({ chaId: 'a' }), makeChar({ chaId: 'b' }), makeChar({ chaId: 'c' })],
            characterOrder: ['a', 'b', 'c'],
        })
        expect(inserter(db, { index: 0 }, { index: 3 })).toBe(true)
        expect(db.characterOrder).toEqual(['b', 'c', 'a'])
    })

    it('캐릭터를 폴더 안으로 옮긴다', () => {
        const db = makeTestDb({
            characters: [makeChar({ chaId: 'a' }), makeChar({ chaId: 'b' })],
            characterOrder: ['a', makeFolder({ id: 'f1', data: ['b'] })],
        })
        expect(inserter(db, { index: 0 }, { index: 1, folder: 'f1' })).toBe(true)
        expect(db.characterOrder).toEqual([makeFolder({ id: 'f1', data: ['b', 'a'] })])
    })

    it('폴더 안 캐릭터를 밖으로 옮긴다', () => {
        const db = makeTestDb({
            characters: [makeChar({ chaId: 'a' }), makeChar({ chaId: 'b' }), makeChar({ chaId: 'c' })],
            characterOrder: [makeFolder({ id: 'f1', data: ['a', 'b'] }), 'c'],
        })
        expect(inserter(db, { index: 0, folder: 'f1' }, { index: 1 })).toBe(true)
        expect(db.characterOrder).toEqual([makeFolder({ id: 'f1', data: ['b'] }), 'a', 'c'])
    })

    it('폴더를 다른 자리로 옮긴다', () => {
        const db = makeTestDb({
            characters: [makeChar({ chaId: 'a' }), makeChar({ chaId: 'b' }), makeChar({ chaId: 'c' })],
            characterOrder: ['a', makeFolder({ id: 'f1', data: ['b'] }), 'c'],
        })
        expect(inserter(db, { index: 1 }, { index: 3 })).toBe(true)
        expect(db.characterOrder).toEqual(['a', 'c', makeFolder({ id: 'f1', data: ['b'] })])
    })

    it('폴더를 폴더 안으로 옮기지 않는다(원본 151-153행)', () => {
        const db = makeTestDb({
            characters: [makeChar({ chaId: 'a' }), makeChar({ chaId: 'b' })],
            characterOrder: [makeFolder({ id: 'f1', data: ['a'] }), makeFolder({ id: 'f2', data: ['b'] })],
        })
        expect(inserter(db, { index: 0 }, { index: 0, folder: 'f2' })).toBe(false)
    })
})

describe('createFolder', () => {
    it('캐릭터를 캐릭터 위에 놓으면 둘로 새 폴더를 만든다(원본 291-306행)', () => {
        const db = makeTestDb({
            characters: [makeChar({ chaId: 'a' }), makeChar({ chaId: 'b' }), makeChar({ chaId: 'c' })],
            characterOrder: ['a', 'b', 'c'],
        })
        expect(createFolder(db, { index: 0 }, { index: 1 }, 'new-id')).toBe(true)
        expect(db.characterOrder).toEqual([{ name: 'New Folder', data: ['a', 'b'], color: '', id: 'new-id' }, 'c'])
    })

    it('캐릭터를 폴더 위에 놓으면 그 폴더에 넣는다(원본 307-316행)', () => {
        const db = makeTestDb({
            characters: [makeChar({ chaId: 'a' }), makeChar({ chaId: 'b' })],
            characterOrder: ['a', makeFolder({ id: 'f1', data: ['b'] })],
        })
        expect(createFolder(db, { index: 0 }, { index: 1 }, 'new-id')).toBe(true)
        expect(db.characterOrder).toEqual([makeFolder({ id: 'f1', data: ['b', 'a'] })])
    })

    it('폴더를 캐릭터 위에 놓으면 아무것도 하지 않는다(원본 288-290행)', () => {
        const db = makeTestDb({
            characters: [makeChar({ chaId: 'a' }), makeChar({ chaId: 'b' })],
            characterOrder: ['a', makeFolder({ id: 'f1', data: ['b'] })],
        })
        expect(createFolder(db, { index: 1 }, { index: 0 }, 'new-id')).toBe(false)
    })

    it('폴더 안으로 놓으면 아무것도 하지 않는다(원본 283-285행)', () => {
        const db = makeTestDb({
            characters: [makeChar({ chaId: 'a' }), makeChar({ chaId: 'b' })],
            characterOrder: ['a', makeFolder({ id: 'f1', data: ['b'] })],
        })
        expect(createFolder(db, { index: 0 }, { index: 0, folder: 'f1' }, 'new-id')).toBe(false)
    })
})

describe('사이드바 동작', () => {
    it('toggleMenu: menuMode 를 0↔1 로 뒤집는다(원본 482-484행)', async () => {
        const { t, run } = setup()
        const state = sidebarLocalState(t.session.local)
        expect(state.menuMode.get()).toBe(0)
        await run(SIDEBAR_ACTION.toggleMenu, null)
        expect(state.menuMode.get()).toBe(1)
        await run(SIDEBAR_ACTION.toggleMenu, null)
        expect(state.menuMode.get()).toBe(0)
    })

    it('toggleFolder: openFolders 에 넣고 뺀다(원본 664-675행)', async () => {
        const { t, run } = setup()
        const state = sidebarLocalState(t.session.local)
        await run(SIDEBAR_ACTION.toggleFolder, { id: 'f1' })
        expect(state.openFolders).toEqual(['f1'])
        await run(SIDEBAR_ACTION.toggleFolder, { id: 'f1' })
        expect(state.openFolders).toEqual([])
    })

    it('home: reseter 뒤 홈으로 돌아간다(원본 414-419행)', async () => {
        const { t, run } = setup()
        const state = sidebarLocalState(t.session.local)
        state.menuMode.set(1)
        t.session.stores.settingsOpen.set(true)
        t.session.stores.selectedCharID.set(3)
        t.session.stores.PlaygroundStore.set(1)
        t.session.stores.OpenRealmStore.set(true)
        await run(SIDEBAR_ACTION.home, null)
        expect(state.menuMode.get()).toBe(0)
        expect(t.session.stores.settingsOpen.get()).toBe(false)
        expect(t.session.stores.selectedCharID.get()).toBe(-1)
        expect(t.session.stores.PlaygroundStore.get()).toBe(0)
        expect(t.session.stores.OpenRealmStore.get()).toBe(false)
    })

    it('toggleSettings: 설정 창을 열고 닫는다(원본 427-435행)', async () => {
        const { t, run } = setup()
        await run(SIDEBAR_ACTION.toggleSettings, null)
        expect(t.session.stores.settingsOpen.get()).toBe(true)
        await run(SIDEBAR_ACTION.toggleSettings, null)
        expect(t.session.stores.settingsOpen.get()).toBe(false)
    })

    it('openGrid: reseter 뒤 부모의 openGrid 를 부른다(원본 445-449행)', async () => {
        const { t, run, events, ref } = setup()
        const state = sidebarLocalState(t.session.local)
        state.menuMode.set(1)
        await run(SIDEBAR_ACTION.openGrid, { openGrid: ref('openGrid') })
        expect(state.menuMode.get()).toBe(0)
        expect(events).toEqual([{ name: 'openGrid', input: null }])
    })

    it('playground: 플레이그라운드로 간다(원본 460-464행)', async () => {
        const { t, run } = setup()
        t.session.stores.selectedCharID.set(2)
        await run(SIDEBAR_ACTION.playground, null)
        expect(t.session.stores.selectedCharID.get()).toBe(-1)
        expect(t.session.stores.PlaygroundStore.get()).toBe(1)
    })

    it('togglePlayground: 이미 켜져 있으면 끈다(원본 510-518행)', async () => {
        const { t, run } = setup()
        t.session.stores.selectedCharID.set(-1)
        t.session.stores.PlaygroundStore.set(1)
        await run(SIDEBAR_ACTION.togglePlayground, null)
        expect(t.session.stores.PlaygroundStore.get()).toBe(0)
        await run(SIDEBAR_ACTION.togglePlayground, null)
        expect(t.session.stores.PlaygroundStore.get()).toBe(1)
    })

    it('changeChar: 연결된 changeChar 를 reseter 와 함께 부른다(원본 579-590행)', async () => {
        const { t, run, calls } = setup()
        const state = sidebarLocalState(t.session.local)
        state.menuMode.set(1)
        await run(SIDEBAR_ACTION.changeChar, { index: 2 })
        expect(calls).toEqual(['changeChar:2'])
        expect(state.menuMode.get()).toBe(0)
    })

    it('addCharacter: 연결된 addCharacter 를 reseter 와 함께 부른다(원본 813-815행)', async () => {
        const { t, run, calls } = setup()
        const state = sidebarLocalState(t.session.local)
        state.menuMode.set(1)
        await run(SIDEBAR_ACTION.addCharacter, null)
        expect(calls).toEqual(['addCharacter'])
        expect(state.menuMode.get()).toBe(0)
    })

    it('pluginMenu: reseter 뒤 플러그인 콜백을 부른다(원본 523-526행)', async () => {
        const { t, run } = setup()
        const state = sidebarLocalState(t.session.local)
        state.menuMode.set(1)
        let called = 0
        t.session.stores.additionalHamburgerMenu.push({ name: 'm', icon: '', iconType: 'none', callback: () => { called += 1 }, id: 'm1' })
        await run(SIDEBAR_ACTION.pluginMenu, { index: 0, id: 'm1' })
        expect(called).toBe(1)
        expect(state.menuMode.get()).toBe(0)
    })

    it('pluginMenu: 목록이 바뀐(어긋난) 메뉴는 무시한다', async () => {
        const { t, run } = setup()
        let called = 0
        t.session.stores.additionalHamburgerMenu.push({ name: 'm', icon: '', iconType: 'none', callback: () => { called += 1 }, id: 'm1' })
        await run(SIDEBAR_ACTION.pluginMenu, { index: 0, id: 'other' })
        expect(called).toBe(0)
    })

    it('closeSidebar: sideBarClosing 을 켠다(원본 920-925행)', async () => {
        const { t, run } = setup()
        await run(SIDEBAR_ACTION.closeSidebar, null)
        expect(t.session.stores.sideBarClosing.get()).toBe(true)
    })

    it('animationEnd: 닫는 애니메이션이 끝나면 닫힘 표시를 풀고 숨긴다(원본 911-916행)', async () => {
        const { t, run } = setup()
        t.session.stores.sideBarClosing.set(true)
        t.session.stores.sideBarStore.set(true)
        await run(SIDEBAR_ACTION.animationEnd, null)
        expect(t.session.stores.sideBarClosing.get()).toBe(false)
        expect(t.session.stores.sideBarStore.get()).toBe(false)
    })

    it('showChat·showCharacter·showDevTool: 탭을 바꾼다(원본 955-968행)', async () => {
        const { t, run } = setup()
        const state = sidebarLocalState(t.session.local)
        await run(SIDEBAR_ACTION.showCharacter, null)
        expect(state.devTool.get()).toBe(false)
        expect(t.session.stores.botMakerMode.get()).toBe(true)
        await run(SIDEBAR_ACTION.showDevTool, null)
        expect(state.devTool.get()).toBe(true)
        await run(SIDEBAR_ACTION.showChat, null)
        expect(state.devTool.get()).toBe(false)
        expect(t.session.stores.botMakerMode.get()).toBe(false)
    })

    it('sync: charImages 와 IconRounded 를 DB 에서 맞춘다(원본 83-130행)', async () => {
        const db = makeTestDb({
            characters: [makeChar({ chaId: 'a', name: 'A' })],
            characterOrder: ['a'],
            roundIcons: true,
        })
        const { t, run } = setup(db)
        const state = sidebarLocalState(t.session.local)
        await run(SIDEBAR_ACTION.sync, null)
        expect(state.charImages).toEqual([{ type: 'normal', img: '', index: 0, name: 'A' }])
        expect(state.IconRounded.get()).toBe(true)
    })

    it('scrollToActiveCharacter: 고른 캐릭터가 든 폴더를 편다(원본 224-259행)', async () => {
        const db = makeTestDb({
            characters: [makeChar({ chaId: 'a' }), makeChar({ chaId: 'b' })],
            characterOrder: [makeFolder({ id: 'f1', data: ['b'] })],
        })
        const { t, run } = setup(db)
        t.session.stores.selectedCharID.set(1)
        const state = sidebarLocalState(t.session.local)
        await run(SIDEBAR_ACTION.scrollToActiveCharacter, null)
        expect(state.openFolders).toEqual(['f1'])
    })

    it('scrollToActiveCharacter: elementOps 로 그 캐릭터를 스크롤한다(원본 250-258행)', async () => {
        const db = makeTestDb({
            characters: [makeChar({ chaId: 'a' })],
            characterOrder: ['a'],
        })
        const { t, run, elementOpsCalls } = setup(db)
        t.session.stores.selectedCharID.set(0)
        await run(SIDEBAR_ACTION.scrollToActiveCharacter, null)
        expect(elementOpsCalls).toEqual([{
            ops: [{ target: { selector: '[data-char-id="a"]' }, op: 'scrollIntoView', behavior: 'smooth', block: 'start' }],
            options: { waitMs: 100 },
        }])
    })

    it('open: 닫힘 표시를 풀고 charImages 를 맞춘다(원본 81, 83-130행)', async () => {
        const db = makeTestDb({
            characters: [makeChar({ chaId: 'a', name: 'A' })],
            characterOrder: ['a'],
            roundIcons: true,
        })
        const { t, run } = setup(db)
        t.session.stores.sideBarClosing.set(true)
        const state = sidebarLocalState(t.session.local)
        await run(SIDEBAR_ACTION.open, null)
        expect(t.session.stores.sideBarClosing.get()).toBe(false)
        expect(state.charImages).toEqual([{ type: 'normal', img: '', index: 0, name: 'A' }])
        expect(state.IconRounded.get()).toBe(true)
    })

    it('open: 캐릭터 탭이 켜져 있고 CharConfig 가 보이면 그 open 을 부른다', async () => {
        const db = makeTestDb({ characters: [makeChar({ chaId: 'a' })], characterOrder: ['a'] })
        const { t, run, registry } = setup(db)
        let opened = 0
        registry.register({ name: CHAR_CONFIG_ACTION.open, run: () => { opened += 1 } })
        t.session.stores.selectedCharID.set(0)
        t.session.stores.botMakerMode.set(true)
        await run(SIDEBAR_ACTION.open, null)
        expect(opened).toBe(1)
    })

    it('showCharacter: CharConfig 가 보이면 그 open 을 부른다(원본 CharConfig 의 $effect.pre)', async () => {
        const db = makeTestDb({ characters: [makeChar({ chaId: 'a' })], characterOrder: ['a'] })
        const { t, run, registry } = setup(db)
        let opened = 0
        registry.register({ name: CHAR_CONFIG_ACTION.open, run: () => { opened += 1 } })
        t.session.stores.selectedCharID.set(0)
        await run(SIDEBAR_ACTION.showCharacter, null)
        expect(opened).toBe(1)
        expect(t.session.stores.botMakerMode.get()).toBe(true)
    })
})

describe('CharConfig open 조건(원본 Sidebar 929-980, CharConfig 81-183행)', () => {
    // changeChar/addCharacter 가 실제로 고른 캐릭터를 바꾸는 시험 대역. 원본 changeChar/addCharacter 의 끝과 같다.
    function setupCharConfig(db: Database = makeTestDb({
        characters: [makeChar({ chaId: 'a' }), makeChar({ chaId: 'b' })],
        characterOrder: ['a', 'b'],
    })) {
        const t = createTestSession({ db })
        const registry = createActionRegistry({ logger: t.logger })
        let opened = 0
        const deps: SidebarActionDeps = {
            getDatabase: () => db,
            getLanguage: () => languageFor('en'),
            logger: t.logger,
            ids: { uuid: () => 'new-id' },
            changeChar: async (session, index, reseter) => {
                reseter()
                session.stores.selectedCharID.set(index)
            },
            addCharacter: async (session, reseter) => {
                reseter()
                db.characters.push(makeChar({ chaId: 'new' }))
                session.stores.selectedCharID.set(db.characters.length - 1)
            },
            pickFiles: async () => [],
            saveAsset: async () => 'assets/saved.png',
            getFileSrc: async (path) => `/file/${path}`,
            elementOps: async () => true,
        }
        registerSidebarActions(registry, deps)
        registry.register({ name: CHAR_CONFIG_ACTION.open, run: () => { opened += 1 } })
        const run = createRunner(registry, t.session)
        return { t, db, registry, run, opened: () => opened }
    }

    it('캐릭터에서 다른 캐릭터로 바뀌면 open 을 부른다', async () => {
        const s = setupCharConfig()
        s.t.session.stores.selectedCharID.set(0)
        s.t.session.stores.botMakerMode.set(true)
        await s.run(SIDEBAR_ACTION.changeChar, { index: 1 })
        expect(s.opened()).toBe(1)
    })

    it('캐릭터에서 그룹으로 바뀌면 open 을 부른다', async () => {
        const db = makeTestDb({ characters: [makeChar({ chaId: 'a' }), makeGroup({ chaId: 'g' })], characterOrder: ['a', 'g'] })
        const s = setupCharConfig(db)
        s.t.session.stores.selectedCharID.set(0)
        s.t.session.stores.botMakerMode.set(true)
        await s.run(SIDEBAR_ACTION.changeChar, { index: 1 })
        expect(s.opened()).toBe(1)
    })

    it('캐릭터에서 private 캐릭터로 바뀌면 open 을 부른다', async () => {
        const db = makeTestDb({ characters: [makeChar({ chaId: 'a' }), makeChar({ chaId: 'p', license: 'private' })], characterOrder: ['a', 'p'] })
        const s = setupCharConfig(db)
        s.t.session.stores.selectedCharID.set(0)
        s.t.session.stores.botMakerMode.set(true)
        await s.run(SIDEBAR_ACTION.changeChar, { index: 1 })
        expect(s.opened()).toBe(1)
    })

    it('캐릭터를 더해 그 캐릭터가 골라지면 open 을 부른다', async () => {
        const s = setupCharConfig()
        s.t.session.stores.selectedCharID.set(0)
        s.t.session.stores.botMakerMode.set(true)
        await s.run(SIDEBAR_ACTION.addCharacter, null)
        expect(s.opened()).toBe(1)
    })

    it('같은 캐릭터를 다시 고르면 open 을 부르지 않는다', async () => {
        const s = setupCharConfig()
        s.t.session.stores.selectedCharID.set(0)
        s.t.session.stores.botMakerMode.set(true)
        await s.run(SIDEBAR_ACTION.changeChar, { index: 0 })
        expect(s.opened()).toBe(0)
    })

    it('QuickSettings 가 열려 있으면 open 을 부르지 않는다', async () => {
        const s = setupCharConfig()
        s.t.session.stores.selectedCharID.set(0)
        s.t.session.stores.botMakerMode.set(true)
        s.t.session.stores.QuickSettings.open = true
        await s.run(SIDEBAR_ACTION.open, null)
        expect(s.opened()).toBe(0)
    })

    it('개발 도구가 열려 있으면 open 을 부르지 않는다', async () => {
        const s = setupCharConfig()
        s.t.session.stores.selectedCharID.set(0)
        s.t.session.stores.botMakerMode.set(true)
        sidebarLocalState(s.t.session.local).devTool.set(true)
        await s.run(SIDEBAR_ACTION.open, null)
        expect(s.opened()).toBe(0)
    })

    it('설정 창이 열려 있으면 open 을 부르지 않는다', async () => {
        const s = setupCharConfig()
        s.t.session.stores.selectedCharID.set(0)
        s.t.session.stores.botMakerMode.set(true)
        s.t.session.stores.settingsOpen.set(true)
        await s.run(SIDEBAR_ACTION.open, null)
        expect(s.opened()).toBe(0)
    })

    it('캐릭터를 고르지 않았으면(환영) open 을 부르지 않는다', async () => {
        const s = setupCharConfig()
        s.t.session.stores.selectedCharID.set(-1)
        s.t.session.stores.botMakerMode.set(true)
        await s.run(SIDEBAR_ACTION.open, null)
        expect(s.opened()).toBe(0)
    })

    it('플레이그라운드 캐릭터면 open 을 부르지 않는다', async () => {
        const db = makeTestDb({ characters: [makeChar({ chaId: '§playground' })], characterOrder: ['a'] })
        const s = setupCharConfig(db)
        s.t.session.stores.selectedCharID.set(0)
        s.t.session.stores.botMakerMode.set(true)
        await s.run(SIDEBAR_ACTION.open, null)
        expect(s.opened()).toBe(0)
    })

    it('showCharacter: QuickSettings 가 열려 있으면 open 을 부르지 않는다', async () => {
        const s = setupCharConfig()
        s.t.session.stores.selectedCharID.set(0)
        s.t.session.stores.QuickSettings.open = true
        await s.run(SIDEBAR_ACTION.showCharacter, null)
        expect(s.opened()).toBe(0)
    })
})

describe('끌어 놓기 동작', () => {
    const types = [RISU_SIDEBAR_DRAG_TYPE]

    it('dragStart·clearDrag: currentDrag 를 기억하고 지운다(원본 329-341행)', async () => {
        const { t, run } = setup()
        const state = sidebarLocalState(t.session.local)
        await run(SIDEBAR_ACTION.dragStart, { index: 2 })
        expect(state.currentDrag.get()).toEqual({ index: 2 })
        await run(SIDEBAR_ACTION.clearDrag, null)
        expect(state.currentDrag.get()).toBeNull()
    })

    it('drop: 끌던 캐릭터를 다른 캐릭터 위에 놓으면 폴더를 만든다(원본 373-387행)', async () => {
        const db = makeTestDb({
            characters: [makeChar({ chaId: 'a' }), makeChar({ chaId: 'b' })],
            characterOrder: ['a', 'b'],
        })
        const { t, run } = setup(db)
        await run(SIDEBAR_ACTION.dragStart, { index: 0 })
        await run(SIDEBAR_ACTION.drop, { index: 1 }, { value: null, fields: { dataTransferTypes: types } })
        expect(db.characterOrder).toEqual([{ name: 'New Folder', data: ['a', 'b'], color: '', id: 'new-id' }])
        expect(sidebarLocalState(t.session.local).currentDrag.get()).toBeNull()
    })

    it('drop: 끌기 종류가 다르면 아무것도 하지 않는다', async () => {
        const db = makeTestDb({
            characters: [makeChar({ chaId: 'a' }), makeChar({ chaId: 'b' })],
            characterOrder: ['a', 'b'],
        })
        const { run } = setup(db)
        await run(SIDEBAR_ACTION.dragStart, { index: 0 })
        await run(SIDEBAR_ACTION.drop, { index: 1 }, { value: null, fields: { dataTransferTypes: ['text/plain'] } })
        expect(db.characterOrder).toEqual(['a', 'b'])
    })

    it('dropTop: 맨 위로 옮긴다(원본 551-562행)', async () => {
        const db = makeTestDb({
            characters: [makeChar({ chaId: 'a' }), makeChar({ chaId: 'b' }), makeChar({ chaId: 'c' })],
            characterOrder: ['a', 'b', 'c'],
        })
        const { run } = setup(db)
        await run(SIDEBAR_ACTION.dragStart, { index: 2 })
        await run(SIDEBAR_ACTION.dropTop, null, { value: null, fields: { dataTransferTypes: types } })
        expect(db.characterOrder).toEqual(['c', 'a', 'b'])
    })

    it('dropAfter: 항목 아래로 옮긴다(원본 798-809행)', async () => {
        const db = makeTestDb({
            characters: [makeChar({ chaId: 'a' }), makeChar({ chaId: 'b' }), makeChar({ chaId: 'c' })],
            characterOrder: ['a', 'b', 'c'],
        })
        const { run } = setup(db)
        await run(SIDEBAR_ACTION.dragStart, { index: 0 })
        await run(SIDEBAR_ACTION.dropAfter, { index: 2 }, { value: null, fields: { dataTransferTypes: types } })
        expect(db.characterOrder).toEqual(['b', 'c', 'a'])
    })

    it('dropFolderTop: 폴더 안 맨 위로 옮긴다(원본 712-725행)', async () => {
        const db = makeTestDb({
            characters: [makeChar({ chaId: 'a' }), makeChar({ chaId: 'b' })],
            characterOrder: ['a', makeFolder({ id: 'f1', data: ['b'] })],
        })
        const { run } = setup(db)
        await run(SIDEBAR_ACTION.dragStart, { index: 0 })
        await run(SIDEBAR_ACTION.dropFolderTop, { folder: 'f1' }, { value: null, fields: { dataTransferTypes: types } })
        expect(db.characterOrder).toEqual([makeFolder({ id: 'f1', data: ['a', 'b'] })])
    })

    it('dropFolderAfter: 폴더 안 항목 아래로 옮긴다(원본 772-785행)', async () => {
        const db = makeTestDb({
            characters: [makeChar({ chaId: 'a' }), makeChar({ chaId: 'b' }), makeChar({ chaId: 'c' })],
            characterOrder: [makeFolder({ id: 'f1', data: ['a', 'b'] }), 'c'],
        })
        const { run } = setup(db)
        await run(SIDEBAR_ACTION.dragStart, { index: 1 })
        await run(SIDEBAR_ACTION.dropFolderAfter, { index: 0, folder: 'f1' }, { value: null, fields: { dataTransferTypes: types } })
        expect(db.characterOrder).toEqual([makeFolder({ id: 'f1', data: ['a', 'c', 'b'] })])
    })
})

describe('folderMenu', () => {
    it('이름을 바꾼다(원본 607-618행)', async () => {
        const db = makeTestDb({ characterOrder: [makeFolder({ id: 'f1', name: 'Old' })] })
        const { t, run } = setup(db)
        await runWithDialogs(run(SIDEBAR_ACTION.folderMenu, { index: 0 }), t.session, ['0', 'New'])
        expect((db.characterOrder[0] as folder).name).toBe('New')
    })

    it('색을 바꾼다(원본 619-629행)', async () => {
        const db = makeTestDb({ characterOrder: [makeFolder({ id: 'f1' })] })
        const { t, run } = setup(db)
        await runWithDialogs(run(SIDEBAR_ACTION.folderMenu, { index: 0 }), t.session, ['1', '2'])
        expect((db.characterOrder[0] as folder).color).toBe('blue')
    })

    it('그림을 기본값으로 되돌린다(원본 638-642행)', async () => {
        const db = makeTestDb({ characterOrder: [makeFolder({ id: 'f1', imgFile: 'old.png', img: '/old.png' })] })
        const { t, run } = setup(db)
        await runWithDialogs(run(SIDEBAR_ACTION.folderMenu, { index: 0 }), t.session, ['2', '0'])
        const folder = db.characterOrder[0] as folder
        // 원본 Sidebar.svelte:638-642 는 imgFile = null 을 넣는다
        expect(folder.imgFile).toBeNull()
        expect(folder.img).toBe('')
    })

    it('그림 파일을 골라 저장한다(원본 644-660행)', async () => {
        const db = makeTestDb({ characterOrder: [makeFolder({ id: 'f1' })] })
        const t = createTestSession({ db })
        const registry = createActionRegistry({ logger: t.logger })
        const deps: SidebarActionDeps = {
            getDatabase: () => db,
            getLanguage: () => languageFor('en'),
            logger: t.logger,
            ids: { uuid: () => 'new-id' },
            changeChar: async () => {},
            addCharacter: async () => {},
            pickFiles: async () => [{ name: 'x.png', data: new Uint8Array([1]) }],
            saveAsset: async () => 'assets/x.png',
            getFileSrc: async (path) => `/file/${path}`,
            elementOps: async () => true,
        }
        registerSidebarActions(registry, deps)
        const run = createRunner(registry, t.session)
        await runWithDialogs(run(SIDEBAR_ACTION.folderMenu, { index: 0 }), t.session, ['2', '1'])
        const folder = db.characterOrder[0] as folder
        expect(folder.imgFile).toBe('assets/x.png')
        expect(folder.img).toBe('/file/assets/x.png')
    })
})

describe('인자 검사', () => {
    it('모양이 틀린 인자는 거절한다', () => {
        const { t, registry } = setup()
        expect(registry.start(t.session, SIDEBAR_ACTION.toggleFolder, { id: 3 }, null)).toEqual({ status: 'rejected', reason: 'invalid_args' })
        expect(registry.start(t.session, SIDEBAR_ACTION.changeChar, { index: -1 }, null)).toEqual({ status: 'rejected', reason: 'invalid_args' })
        expect(registry.start(t.session, SIDEBAR_ACTION.dragStart, { index: 'a' }, null)).toEqual({ status: 'rejected', reason: 'invalid_args' })
        expect(registry.start(t.session, SIDEBAR_ACTION.drop, { index: 0 }, null)).toEqual({ status: 'rejected', reason: 'invalid_input' })
    })
})

describe('touchesDatabase', () => {
    it('화면 상태만 바꾸는 동작은 false 로 밝힌다', () => {
        const { t, registry } = setup()
        const viewOnly: [string, unknown][] = [
            [SIDEBAR_ACTION.home, null],
            [SIDEBAR_ACTION.toggleSettings, null],
            [SIDEBAR_ACTION.openGrid, { openGrid: null }],
            [SIDEBAR_ACTION.playground, null],
            [SIDEBAR_ACTION.togglePlayground, null],
            [SIDEBAR_ACTION.toggleMenu, null],
            [SIDEBAR_ACTION.toggleFolder, { id: 'f1' }],
            [SIDEBAR_ACTION.dragStart, { index: 0 }],
            [SIDEBAR_ACTION.clearDrag, null],
            [SIDEBAR_ACTION.closeSidebar, null],
            [SIDEBAR_ACTION.animationEnd, null],
            [SIDEBAR_ACTION.showChat, null],
            [SIDEBAR_ACTION.showDevTool, null],
            [SIDEBAR_ACTION.sync, null],
            [SIDEBAR_ACTION.scrollToActiveCharacter, null],
        ]
        for (const [name, args] of viewOnly) {
            const result = registry.start(t.session, name, args, null)
            expect(result.status, name).toBe('started')
            if (result.status === 'started') {
                expect(result.touchesDatabase, name).toBe(false)
            }
        }
    })

    it('CharConfig open 을 부를 수 있는 동작은 DB 를 고친다고 밝힌다', () => {
        const { t, registry } = setup()
        for (const name of [SIDEBAR_ACTION.showCharacter, SIDEBAR_ACTION.open]) {
            const result = registry.start(t.session, name, null, null)
            expect(result.status, name).toBe('started')
            if (result.status === 'started') {
                expect(result.touchesDatabase, name).toBe(true)
            }
        }
    })
})
