import { describe, expect, it } from 'vitest'
import { cleanColdStorage } from './clean'
import { coldStorageHeader } from './data'
import { collectColdStorageBackupPayloads, confirmIncompleteColdStorageOperation, listColdDataKeys } from './keys'
import { makeColdDeps, makePluginStorage } from './coldstorage.testkit'

// 기대값은 원본 reference/src/ts/process/coldstorage.svelte.ts:252-270, 322-415 를 읽어 구했다.
const K1 = '11111111-1111-1111-1111-111111111111'
const K2 = '22222222-2222-2222-2222-222222222222'
const K3 = '33333333-3333-3333-3333-333333333333'

describe('listColdDataKeys', () => {
    it('DB 에서 모은 키에 플러그인 저장소가 가리키는 키를 더한다', async () => {
        const plugin = makePluginStorage({ referencedIds: async () => [K3, K1] })
        const { deps } = makeColdDeps({ pluginStorage: plugin })
        const keys = await listColdDataKeys(deps, { characters: [{ coldstorage: K1, chats: [] }], pluginCustomStorage: {} } as any)
        expect(keys).toEqual([K1, K3])
    })
})

describe('collectColdStorageBackupPayloads', () => {
    it('읽은 것, 없는 것, 모양이 틀린 것을 나눈다', async () => {
        const { deps } = makeColdDeps()
        await deps.store.set(K1, { character: { name: 'a' } })
        await deps.store.set(K2, { nope: true })
        const db: any = { characters: [{ coldstorage: K1, coldStoragedChats: [K2, K3], chats: [] }], pluginCustomStorage: {} }
        const r = await collectColdStorageBackupPayloads(deps, db)
        expect(r.payloads.map(p => p.key)).toEqual([K1])
        expect(r.payloads[0].backupName).toBe(`coldstorage_${K1}.json`)
        expect(new TextDecoder().decode(r.payloads[0].encoded)).toBe('{"character":{"name":"a"}}')
        expect(r.invalidKeys).toEqual([K2])
        expect(r.missingKeys).toEqual([K3])
    })

    it('옛 플러그인 저장소 항목은 비어 있어도 null 로 받아들인다', async () => {
        const { deps } = makeColdDeps()
        const db: any = { characters: [], pluginCustomStorage: { _coldplugin: { p: K1 } } }
        const r = await collectColdStorageBackupPayloads(deps, db)
        expect(r.payloads.map(p => [p.key, p.value])).toEqual([[K1, null]])
        expect(r.missingKeys).toEqual([])
    })

    it('플러그인 저장소가 가리키는 항목은 0, 빈 문자열 같은 값도 받아들인다', async () => {
        const plugin = makePluginStorage({ referencedIds: async () => [K1, K2] })
        const { deps } = makeColdDeps({ pluginStorage: plugin })
        await deps.store.set(K1, 0)
        await deps.store.set(K2, '')
        const r = await collectColdStorageBackupPayloads(deps, { characters: [], pluginCustomStorage: {} } as any)
        expect(r.payloads.map(p => p.value)).toEqual([0, ''])
    })

    it('지금 쓰는 DB 일 때만 플러그인 저장소를 먼저 저장한다', async () => {
        const plugin = makePluginStorage()
        const { deps, liveDb } = makeColdDeps({ pluginStorage: plugin })
        await collectColdStorageBackupPayloads(deps, { characters: [], pluginCustomStorage: {} } as any)
        expect(plugin.flushed).toBe(0)
        await collectColdStorageBackupPayloads(deps, Object.assign(liveDb, { characters: [], pluginCustomStorage: {} }) as any)
        expect(plugin.flushed).toBe(1)
    })

    it('저장에 실패해도 백업 모으기는 계속한다', async () => {
        const plugin = makePluginStorage({ flush: async () => { throw new Error('x') } })
        const { deps, liveDb } = makeColdDeps({ pluginStorage: plugin })
        await expect(collectColdStorageBackupPayloads(deps, Object.assign(liveDb, { characters: [], pluginCustomStorage: {} }) as any)).resolves.toBeDefined()
    })
})

describe('confirmIncompleteColdStorageOperation', () => {
    const db: any = { characters: [{ name: 'Bot', chaId: 'b', coldstorage: K1, chats: [] }] }

    it('빠진 것이 없으면 묻지 않고 참이다', async () => {
        const { deps, calls } = makeColdDeps()
        expect(await confirmIncompleteColdStorageOperation(deps, db, [], 'backup')).toBe(true)
        expect(calls).toHaveLength(0)
    })

    it('백업은 백업 문구로, 복원은 복원 문구로 묻고 답을 돌려준다', async () => {
        const a = makeColdDeps({ confirmAnswer: false })
        expect(await confirmIncompleteColdStorageOperation(a.deps, db, [K1, K1, K2], 'backup')).toBe(false)
        expect(a.calls[0].args[0]).toBe(a.deps.getLanguage().errors.coldStorageIncompleteBackupConfirm('Bot', 2, 1))
        expect(String(a.calls[0].args[0])).toContain('Create the incomplete backup anyway?')

        const b = makeColdDeps({ confirmAnswer: true })
        expect(await confirmIncompleteColdStorageOperation(b.deps, db, [K1], 'restore')).toBe(true)
        expect(String(b.calls[0].args[0])).toContain('Continue with the incomplete restore anyway?')
    })
})

describe('cleanColdStorage', () => {
    it('쓰이지 않는 항목만 지우고, 플러그인 저장소가 지키는 항목은 남긴다', async () => {
        const plugin = makePluginStorage({ protectedIds: () => [K3] })
        const { deps, calls } = makeColdDeps({ pluginStorage: plugin })
        for (const k of [K1, K2, K3, 'unused']) await deps.store.set(k, { message: [] })
        const db: any = {
            characters: [{ chats: [{ message: [{ data: coldStorageHeader + K1 }] }] }],
            pluginCustomStorage: {},
        }
        await cleanColdStorage(deps, db)
        expect((await deps.store.list()).items.sort()).toEqual([K1, K3])
        expect(calls.at(-1)!.name).toBe('alertClear')
    })
})
