import { describe, expect, it } from 'vitest'
import { createActionRegistry, snapshotDatabase } from '../../session/actions'
import { createTestSession } from '../../session/session.testkit'
import { languageFor } from '../../../shared/lang'
import { createSettingCatalogs } from '../../setting/catalog'
import {
    CUSTOM_SIDEBAR_CONFIG_ACTION as A,
    customSidebarConfigLocalState,
    registerCustomSidebarConfigActions,
} from './CustomSidebarConfigActions'
import type { Database } from '../../../domain/database'

// 기대값은 원본 reference/src/lib/Others/CustomSidebarConfig.svelte 의 핸들러를 읽어 구했다.
// 원본과 같은 모양인지는 parity/viewOthersCustomSidebarConfig.test.ts 가 원본을 mount 해 견준다.

const EN = languageFor('en')

function makeDb(items: Record<string, unknown>[] = []): Database {
    return {
        usePlainFetch: false,
        language: 'en',
        characters: [],
        personas: [],
        selectedPersona: 0,
        username: 'User',
        customSidebarItems: items,
    } as unknown as Database
}

function setup(items: Record<string, unknown>[] = []) {
    const t = createTestSession({ db: makeDb(items) })
    const violations: string[] = []
    const registry = createActionRegistry({
        logger: t.logger,
        databaseCheck: {
            snapshot: () => snapshotDatabase(t.db),
            onViolation: (name) => { violations.push(name) },
        },
    })
    registerCustomSidebarConfigActions(registry, {
        getDatabase: () => t.db as unknown as Database,
        getLanguage: () => EN,
        ids: { uuid: () => 'new-id' },
        catalogs: createSettingCatalogs(),
    })
    const run = async (name: string, args: unknown, input: unknown = null) => {
        const result = registry.start(t.session, name, args, input)
        if (result.status === 'started') {
            await result.done
        }
        return result
    }
    return { ...t, registry, run, violations, stateOf: () => customSidebarConfigLocalState(t.session.local) }
}

describe('CustomSidebarConfig 동작: 닫기와 쪽 바꾸기', () => {
    it('닫기는 창을 끈다. DB 를 고치지 않는다', async () => {
        const t = setup()
        t.session.stores.customSideBarConfigDialogStore.open = true
        const result = await t.run(A.close, null, null)
        expect(result.status).toBe('started')
        expect(t.session.stores.customSideBarConfigDialogStore.open).toBe(false)
        expect(t.violations).toEqual([])
    })

    it('설정 쪽으로 들어가면 검색 글을 지우고 쪽을 바꾼다', async () => {
        const t = setup()
        t.stateOf().search.set('theme')
        await t.run(A.setPage, { page: 'addSettingsSubmenu' })
        expect(t.stateOf().search.get()).toBe('')
        expect(t.stateOf().configPage.get()).toBe('addSettingsSubmenu')
        expect(t.violations).toEqual([])
    })

    it('add 쪽으로 가도 검색 글은 그대로 둔다', async () => {
        const t = setup()
        t.stateOf().search.set('keep')
        await t.run(A.setPage, { page: 'add' })
        expect(t.stateOf().search.get()).toBe('keep')
        expect(t.stateOf().configPage.get()).toBe('add')
    })

    it('정해진 쪽이 아니면 거절한다', async () => {
        const t = setup()
        const result = await t.run(A.setPage, { page: 'other' })
        expect(result).toEqual({ status: 'rejected', reason: 'invalid_args' })
        expect(t.stateOf().configPage.get()).toBe('list')
    })

    it('검색 글 쓰기는 입력 글을 검색 글로 둔다. DB 를 고치지 않는다', async () => {
        const t = setup()
        await t.run(A.setSearch, null, 'theme')
        expect(t.stateOf().search.get()).toBe('theme')
        expect(t.violations).toEqual([])
    })

    it('검색 글 쓰기는 글이 아니면 거절한다', async () => {
        const t = setup()
        const result = await t.run(A.setSearch, null, 3)
        expect(result).toEqual({ status: 'rejected', reason: 'invalid_input' })
    })
})

describe('CustomSidebarConfig 동작: 항목 지우기', () => {
    it('id 가 같은 항목만 지운다', async () => {
        const t = setup([
            { id: 'a', type: 'model', subType: 'none', label: 'Model' },
            { id: 'b', type: 'persona', subType: 'none', label: 'Persona' },
        ])
        await t.run(A.deleteItem, { id: 'a' })
        expect(t.db.customSidebarItems).toEqual([{ id: 'b', type: 'persona', subType: 'none', label: 'Persona' }])
    })

    it('없는 id 면 목록이 그대로 남는다', async () => {
        const t = setup([{ id: 'a', type: 'model', subType: 'none', label: 'Model' }])
        await t.run(A.deleteItem, { id: 'zzz' })
        expect(t.db.customSidebarItems).toEqual([{ id: 'a', type: 'model', subType: 'none', label: 'Model' }])
    })

    it('id 가 글이 아니면 거절한다', async () => {
        const t = setup([{ id: 'a', type: 'model', subType: 'none', label: 'Model' }])
        const result = await t.run(A.deleteItem, { id: 1 })
        expect(result).toEqual({ status: 'rejected', reason: 'invalid_args' })
        expect(t.db.customSidebarItems).toHaveLength(1)
    })
})

describe('CustomSidebarConfig 동작: 항목 더하기', () => {
    it.each([
        ['model', 'model'],
        ['preset', 'presets'],
        ['loadout', 'loadouts'],
        ['persona', 'persona'],
    ] as const)('%s 항목은 원본과 같은 모양으로 더해지고 목록으로 돌아간다', async (type, key) => {
        const t = setup()
        t.stateOf().configPage.set('add')
        await t.run(A.addItem, { type })
        expect(t.db.customSidebarItems).toEqual([
            { id: 'new-id', type, subType: 'none', label: EN[key] },
        ])
        expect(t.stateOf().configPage.get()).toBe('list')
    })

    it('정해지지 않은 종류는 거절한다', async () => {
        const t = setup()
        const result = await t.run(A.addItem, { type: 'setting' })
        expect(result).toEqual({ status: 'rejected', reason: 'invalid_args' })
        expect(t.db.customSidebarItems).toEqual([])
    })

    it('설정 항목은 type setting, subType 은 항목 번호, label 은 언어 표의 글로 더해진다', async () => {
        const t = setup()
        t.stateOf().configPage.set('addSettingsSubmenu')
        await t.run(A.addSettingItem, { subType: 'display.theme' })
        expect(t.db.customSidebarItems).toEqual([
            { id: 'new-id', type: 'setting', subType: 'display.theme', label: EN.theme },
        ])
        expect(t.stateOf().configPage.get()).toBe('list')
    })

    it('목록에 없는 설정 항목 번호는 거절하고 DB 를 고치지 않는다', async () => {
        const t = setup()
        const result = await t.run(A.addSettingItem, { subType: 'no.such.setting' })
        expect(result).toEqual({ status: 'rejected', reason: 'invalid_args' })
        expect(t.db.customSidebarItems).toEqual([])
    })

    it('브라우저가 보낸 label 은 쓰지 않는다', async () => {
        const t = setup()
        await t.run(A.addSettingItem, { subType: 'display.theme', label: 'fake' })
        expect(t.db.customSidebarItems).toEqual([
            { id: 'new-id', type: 'setting', subType: 'display.theme', label: EN.theme },
        ])
    })
})
