import { describe, expect, it } from 'vitest'
import { createActionRegistry } from './actions'
import { APP_ACTION, appLocalState, registerAppActions } from './appActions'
import type { DroppedFile } from './appActions'
import { createTestSession } from './session.testkit'

function setup() {
    const t = createTestSession()
    const registry = createActionRegistry({ logger: t.logger })
    const imported: DroppedFile[] = []
    registerAppActions(registry, { clock: t.clock, importDroppedFile: async (_session, file) => { imported.push(file) } })
    const local = () => appLocalState(t.session.local, t.clock, t.session.clientInfo())
    const run = async (name: string, input: unknown = null) => {
        const r = registry.start(t.session, name, null, input)
        if (r.status === 'started') {
            await r.done
        }
        return r
    }
    return { ...t, local, run, registry, imported }
}

describe('appLocalState: 원본 App.svelte 의 $state', () => {
    it('처음 값: 격자 닫힘, 만우절 아님, 만우절 쪽 0', () => {
        const t = setup()
        expect([t.local().gridOpen.get(), t.local().aprilFools.get(), t.local().aprilFoolsPage.get()]).toEqual([false, false, 0])
    })

    it('만우절은 브라우저의 시간대로 4월 1일일 때만 켜진다', () => {
        // desktopClient 의 시간대는 Asia/Seoul. UTC 3월 31일 15:00 = 서울 4월 1일 00:00
        const on = setup()
        on.clock.value = Date.UTC(2026, 2, 31, 15, 0)
        expect(on.local().aprilFools.get()).toBe(true)
        const off = setup()
        off.clock.value = Date.UTC(2026, 2, 31, 14, 59)
        expect(off.local().aprilFools.get()).toBe(false)
        const after = setup()
        after.clock.value = Date.UTC(2026, 3, 1, 15, 0)
        expect(after.local().aprilFools.get()).toBe(false)
    })

    it('처음에 정해진 뒤에는 시각이 지나도 그대로이다(원본은 컴포넌트가 만들어질 때 한 번)', () => {
        const t = setup()
        t.clock.value = Date.UTC(2026, 2, 31, 15, 0)
        expect(t.local().aprilFools.get()).toBe(true)
        t.clock.value = Date.UTC(2026, 5, 1)
        expect(t.local().aprilFools.get()).toBe(true)
    })
})

describe('앱 동작', () => {
    it('openGrid, endGrid', async () => {
        const t = setup()
        await t.run(APP_ACTION.openGrid)
        expect(t.local().gridOpen.get()).toBe(true)
        await t.run(APP_ACTION.endGrid)
        expect(t.local().gridOpen.get()).toBe(false)
    })

    it('만우절: Enter 와 검색 단추는 다음 쪽으로, Go to Risuai 는 쪽을 0 으로 하고 만우절을 끈다', async () => {
        const t = setup()
        t.clock.value = Date.UTC(2026, 2, 31, 15, 0)
        expect(t.local().aprilFools.get()).toBe(true)
        await t.run(APP_ACTION.aprilFoolsEnter)
        expect(t.local().aprilFoolsPage.get()).toBe(1)
        await t.run(APP_ACTION.aprilFoolsExit)
        expect(t.local().aprilFoolsPage.get()).toBe(0)
        expect(t.local().aprilFools.get()).toBe(false)
        await t.run(APP_ACTION.aprilFoolsNext)
        expect(t.local().aprilFoolsPage.get()).toBe(1)
    })

    it('사전 설정 목록과 페르소나 목록 닫기', async () => {
        const t = setup()
        t.session.stores.openPresetList.set(true)
        t.session.stores.openPersonaList.set(true)
        await t.run(APP_ACTION.closePresetList)
        await t.run(APP_ACTION.closePersonaList)
        expect(t.session.stores.openPresetList.get()).toBe(false)
        expect(t.session.stores.openPersonaList.get()).toBe(false)
    })

    // 원본: reference/src/App.svelte:74-104
    const file = (name: string) => ({ name, type: '', size: 1, bytes: new Uint8Array([1, 2]) })

    it('dropFile: 내부 끌기(앱 안, 사이드바)는 파일이 있어도 무시한다', async () => {
        const t = setup()
        await t.run(APP_ACTION.dropFile, { value: null, fields: { dataTransferTypes: ['Files', 'application/x-risu-app-internal-drag'] }, files: [file('a.json')] })
        await t.run(APP_ACTION.dropFile, { value: null, fields: { dataTransferTypes: ['application/x-risu-sidebar-drag'] }, files: [file('a.json')] })
        expect(t.imported).toEqual([])
    })

    it('dropFile: 파일이 없으면 무시한다', async () => {
        const t = setup()
        await t.run(APP_ACTION.dropFile, { value: null, fields: { dataTransferTypes: ['Files'] }, files: [] })
        await t.run(APP_ACTION.dropFile, { value: null, fields: { dataTransferTypes: ['Files'] } })
        await t.run(APP_ACTION.dropFile)
        expect(t.imported).toEqual([])
    })

    it('dropFile: 첫 파일만 가져오기로 넘긴다', async () => {
        const t = setup()
        await t.run(APP_ACTION.dropFile, { value: null, fields: { dataTransferTypes: ['Files'] }, files: [file('first.json'), file('second.json')] })
        expect(t.imported).toEqual([{ name: 'first.json', bytes: new Uint8Array([1, 2]) }])
    })

    it('dropFile: 모양이 틀린 입력은 거절한다', () => {
        const t = setup()
        const start = (input: unknown) => t.registry.start(t.session, APP_ACTION.dropFile, null, input)
        expect(start({ files: 'x' })).toEqual({ status: 'rejected', reason: 'invalid_input' })
        expect(start({ files: [{ name: 'a', bytes: [1] }] })).toEqual({ status: 'rejected', reason: 'invalid_input' })
        expect(start({ fields: { dataTransferTypes: 'Files' } })).toEqual({ status: 'rejected', reason: 'invalid_input' })
        expect(start('x')).toEqual({ status: 'rejected', reason: 'invalid_input' })
    })
})
