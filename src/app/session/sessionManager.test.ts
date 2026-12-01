import { describe, expect, it } from 'vitest'
import { languageFor } from '../../shared/lang'
import { createSessionManager } from './sessionManager'
import { createActionRegistry } from './actions'
import { createClock, createFakeDb, createIds, createLogger, createMemoryBlobStore, desktopClient, flushMicrotasks, yieldTurn } from './session.testkit'

function make(idleMs = 1000) {
    const clock = createClock()
    const logger = createLogger()
    const db = createFakeDb()
    const manager = createSessionManager({
        clock,
        ids: createIds(),
        logger,
        blobStore: createMemoryBlobStore(),
        getDatabase: () => db,
        getLanguage: () => languageFor('en'),
        yieldTurn,
        idleMs,
        afterCreate: (s) => { s.stores.botMakerMode.set(true) },
    })
    return { manager, clock, logger }
}

describe('세션 관리자', () => {
    it('id 는 IdGenerator 로 만들고 id 로 찾는다', () => {
        const { manager } = make()
        const a = manager.create(desktopClient)
        const b = manager.create(desktopClient)
        expect(a.id).toBe('sid-1')
        expect(b.id).toBe('sid-2')
        expect(manager.get('sid-1')).toBe(a)
        expect(manager.get('nope')).toBeUndefined()
        expect(manager.list().length).toBe(2)
    })

    it('만든 직후 afterCreate 로 시작 값을 정한다', () => {
        const { manager } = make()
        expect(manager.create(desktopClient).stores.botMakerMode.get()).toBe(true)
    })

    it('오래 쓰이지 않은 세션을 치운다. get 은 쓰인 것으로 친다', () => {
        const { manager, clock } = make(1000)
        const a = manager.create(desktopClient)
        const b = manager.create(desktopClient)
        clock.value += 900
        manager.get(b.id)
        clock.value += 200
        expect(manager.sweep()).toEqual([a.id])
        expect(manager.get(a.id)).toBeUndefined()
        expect(manager.get(b.id)).toBe(b)
    })

    it('도는 동작이 있으면 치우지 않는다', () => {
        const { manager, clock } = make(1000)
        const a = manager.create(desktopClient)
        const end = a.beginAction()
        clock.value += 5000
        expect(manager.sweep()).toEqual([])
        end()
        // 끝난 시각부터 다시 센다
        expect(manager.sweep()).toEqual([])
        clock.value += 1001
        expect(manager.sweep()).toEqual([a.id])
    })

    it('답을 기다리는 창이 있으면 치우지 않는다', async () => {
        const { manager, clock } = make(1000)
        const a = manager.create(desktopClient)
        const p = a.dialog.alertConfirm('?')
        clock.value += 5000
        expect(manager.sweep()).toEqual([])
        a.stores.alertStore.set({ type: 'none', msg: 'yes' })
        expect(await p).toBe(true)
        expect(manager.sweep()).toEqual([a.id])
    })

    it('세션을 만들 때도 오래된 세션을 치운다', () => {
        const { manager, clock } = make(1000)
        const a = manager.create(desktopClient)
        clock.value += 2000
        manager.create(desktopClient)
        expect(manager.get(a.id)).toBeUndefined()
    })

    it('치워지면 구독자에게 closed 알림이 간다', async () => {
        const { manager, clock } = make(1000)
        const a = manager.create(desktopClient)
        await flushMicrotasks()
        const closed: boolean[] = []
        a.subscribe((c) => closed.push(c.closed))
        clock.value += 2000
        manager.sweep()
        expect(closed).toEqual([true])
    })

    it('close 는 세션을 바로 닫는다', () => {
        const { manager } = make()
        const a = manager.create(desktopClient)
        expect(manager.close(a.id)).toBe(true)
        expect(manager.close(a.id)).toBe(false)
    })
})

describe('세션 구독', () => {
    it('같은 처리 안의 바뀜은 한 번에 모아 알린다', async () => {
        const { manager } = make()
        const s = manager.create(desktopClient)
        await flushMicrotasks()
        const changes: { names: string[], version: number }[] = []
        s.subscribe((c) => changes.push({ names: c.names, version: c.version }))
        s.stores.settingsOpen.set(true)
        s.stores.sideBarStore.set(false)
        s.stores.popupStore.openId = 3
        expect(changes).toEqual([])
        await flushMicrotasks()
        expect(changes.length).toBe(1)
        expect(changes[0].names.sort()).toEqual(['popupStore', 'settingsOpen', 'sideBarStore'])
        expect(changes[0].version).toBe(s.version())
    })

    it('서버 전체 스토어가 바뀌면 모든 세션에 알린다', async () => {
        const { manager } = make()
        const a = manager.create(desktopClient)
        const b = manager.create(desktopClient)
        await flushMicrotasks()
        const seen: string[] = []
        a.subscribe((c) => seen.push(`a:${c.names.join(',')}`))
        b.subscribe((c) => seen.push(`b:${c.names.join(',')}`))
        manager.shared.additionalSettingsMenu.push({ name: 'n', icon: '', iconType: 'none', callback: null, id: 'x' })
        await flushMicrotasks()
        expect(seen.sort()).toEqual(['a:shared:additionalSettingsMenu', 'b:shared:additionalSettingsMenu'])
        // 두 세션이 같은 배열을 본다
        expect(a.stores.additionalSettingsMenu).toBe(b.stores.additionalSettingsMenu)
    })

    it('끊은 구독자는 더 받지 않는다', async () => {
        const { manager } = make()
        const s = manager.create(desktopClient)
        await flushMicrotasks()
        let n = 0
        const off = s.subscribe(() => { n++ })
        off()
        s.stores.settingsOpen.set(true)
        await flushMicrotasks()
        expect(n).toBe(0)
    })

    it('창 크기를 알리면 SizeStore 와 DynamicGUI 가 따라간다', () => {
        const { manager } = make()
        const s = manager.create(desktopClient)
        s.updateClientInfo({ ...desktopClient, screenWidth: 800, screenHeight: 600 })
        expect(s.stores.SizeStore.get()).toEqual({ w: 800, h: 600 })
        expect(s.stores.DynamicGUI.get()).toBe(true)
        // 원본 updateSize 는 sideBarStore 를 고치지 않는다
        expect(s.stores.sideBarStore.get()).toBe(true)
    })
})

describe('동작과 세션', () => {
    it('브라우저가 연결돼 있지 않아도(구독자가 없어도) 기다림이 유지되고 동작이 끝까지 돈다', async () => {
        const { manager, logger } = make()
        const registry = createActionRegistry({ logger })
        registry.register({
            name: 'process/index.svelte.ts#send',
            run: async ({ session }) => {
                const ok = await session.dialog.alertConfirm('계속?')
                session.stores.previewBody.set(ok ? 'sent' : 'cancel')
            },
        })
        const s = manager.create(desktopClient)
        const r = registry.start(s, 'process/index.svelte.ts#send', [], null)
        expect(r.status).toBe('started')
        await yieldTurn()
        expect(s.stores.alertStore.get()).toEqual({ type: 'ask', msg: '계속?' })
        // 나중에 브라우저가 돌아와 같은 알림을 읽고 답한다
        s.stores.alertStore.set({ type: 'none', msg: 'yes' })
        if (r.status === 'started') {
            await r.done
        }
        expect(s.stores.previewBody.get()).toBe('sent')
    })
})

describe('DB 바뀜 알림과 세션의 브라우저 주소', () => {
    it('manager.notifyDatabaseChanged 는 모든 세션에 DBState(.필드) 바뀜을 알린다', async () => {
        const { manager } = make()
        const a = manager.create(desktopClient)
        const b = manager.create(desktopClient)
        await flushMicrotasks()
        const seenA: string[] = []
        const seenB: string[] = []
        a.subscribe((c) => seenA.push(...c.names))
        b.subscribe((c) => seenB.push(...c.names))
        manager.notifyDatabaseChanged()
        manager.notifyDatabaseChanged('characters')
        await flushMicrotasks()
        expect(seenA).toEqual(['DBState', 'DBState.characters'])
        expect(seenB).toEqual(['DBState', 'DBState.characters'])
    })

    it('한 세션의 notifyDatabaseChanged 도 모든 세션에 간다', async () => {
        const { manager } = make()
        const a = manager.create(desktopClient)
        const b = manager.create(desktopClient)
        await flushMicrotasks()
        const seenB: string[] = []
        b.subscribe((c) => seenB.push(...c.names))
        a.notifyDatabaseChanged('didFirstSetup')
        await flushMicrotasks()
        expect(seenB).toEqual(['DBState.didFirstSetup'])
    })

    it('브라우저 주소는 처음에는 없고, setClientAddress 로 적는다', () => {
        const { manager } = make()
        const a = manager.create(desktopClient)
        expect(a.clientAddress()).toBeUndefined()
        a.setClientAddress('203.0.113.7')
        expect(a.clientAddress()).toBe('203.0.113.7')
    })
    describe('화면 되돌리기(resetScreens)', () => {
        it('모든 세션의 스토어가 처음 값으로, 지역 상태가 빈 채로 돌아가고 세션·구독·알림 번호는 그대로다', async () => {
            const { manager } = make()
            const a = manager.create(desktopClient)
            const b = manager.create({ ...desktopClient, screenWidth: 800, screenHeight: 600 })
            for (const s of [a, b]) {
                s.stores.settingsOpen.set(true)
                s.stores.selectedCharID.set(4)
                s.stores.MobileGUIStack.set(2)
                s.stores.ReloadChatPointer.set({ 1: 1 })
                s.stores.popupStore.mouseX = 7
                s.stores.popupStore.children = () => 'x'
                s.stores.QuickSettings.open = true
                s.stores.chatFoldedState.data = { targetCharacterId: 'c', targetChatId: 'h', targetMessageId: 'm' }
                s.local.store('A.svelte', 'v', () => 1).set(2)
                s.dialog.alertNormal('hi')
            }
            await flushMicrotasks()
            const number = a.alertNumber()
            const seen: string[] = []
            a.subscribe((change) => { seen.push(...change.names) })
            manager.shared.loadedStore.set(true)

            manager.resetScreens()
            await flushMicrotasks()

            for (const [s, width] of [[a, 1280], [b, 800]] as const) {
                expect(s.stores.settingsOpen.get()).toBe(false)
                expect(s.stores.selectedCharID.get()).toBe(-1)
                expect(s.stores.selIdState.selId).toBe(-1)
                expect(s.stores.MobileGUIStack.get()).toBe(0)
                expect(s.stores.ReloadChatPointer.get()).toEqual({})
                expect(s.stores.popupStore).toEqual({ children: null, mouseX: 0, mouseY: 0, openId: 0 })
                expect(s.stores.QuickSettings).toEqual({ open: false, index: 0 })
                expect(s.stores.chatFoldedState.data).toBeNull()
                expect(s.stores.alertStore.get()).toEqual({ type: 'none', msg: 'n' })
                // 처음 값은 지금의 ClientInfo 로 구한다
                expect(s.stores.SizeStore.get().w).toBe(width)
                expect(s.stores.sideBarStore.get()).toBe(width > 1024)
                expect(s.local.keys()).toEqual([])
            }
            expect(manager.shared.loadedStore.get()).toBe(true)
            expect(manager.get(a.id)).toBe(a)
            expect(a.alertNumber()).toBe(number)
            expect(seen).toContain('settingsOpen')
            expect(seen).toContain('alertStore')
            expect(seen.some((name) => name.startsWith('local:'))).toBe(true)
        })

        it('답을 기다리던 창은 풀린다', async () => {
            const { manager } = make()
            const s = manager.create(desktopClient)
            const asking = s.dialog.alertConfirm('keep?')
            await flushMicrotasks()
            expect(s.isBusy()).toBe(true)
            manager.resetScreens()
            expect(await asking).toBe(false)
            await flushMicrotasks()
            expect(s.isBusy()).toBe(false)
        })
    })
})
