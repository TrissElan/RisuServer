import { describe, expect, it } from 'vitest'
import type { Database } from '../../domain/database'
import { createPresetTemplate } from '../../domain/preset'
import { coldStorageHeader } from '../../engine/coldstorage/data'
import { createColdStorageStore } from '../../engine/coldstorage/store'
import { makePluginStorage } from '../../engine/coldstorage/coldstorage.testkit'
import { createBackupEntryParser, type BackupEntry } from '../../formats/backup/parser'
import { parseEncryptionMeta } from '../../formats/backup/encryption'
import { languageFor } from '../../shared/lang'
import { makeChar, lang as _lang } from '../characters/characters.testkit'
import {
    MemoryBlobStore,
    makeDatabase,
    makeDialog,
    makeIds,
    makeKV,
    makeLogger,
    makeRecordingStore,
} from '../persistence/persistence.testkit'
import { reloadApp } from '../persistence/reloadApp'
import { loadLocalBackup } from './loadLocalBackup'
import { saveLocalBackup, savePartialLocalBackup } from './saveLocalBackup'
import type { ByteSink, ByteSource } from '../shared/fileTransfer'
import type { LocalBackupDeps } from './types'

void _lang

const COLD_KEY = '11111111-2222-4333-8444-555555555555'
const NOW = 1_700_000_000_000

function png(...bytes: number[]) {
    return new Uint8Array(bytes)
}

function makeSink() {
    const writes: Uint8Array[] = []
    const state = { closed: false, aborted: null as unknown }
    const sink: ByteSink = {
        async write(data) { writes.push(data) },
        async close() { state.closed = true },
        async abort(reason) { state.aborted = reason },
    }
    return { sink, writes, state }
}

function fileBytes(writes: Uint8Array[]) {
    const out = new Uint8Array(writes.reduce((n, w) => n + w.length, 0))
    let o = 0
    for (const w of writes) { out.set(w, o); o += w.length }
    return out
}

function entriesOf(bytes: Uint8Array): BackupEntry[] {
    return createBackupEntryParser().push(bytes)
}

function sourceOf(bytes: Uint8Array, chunkSize = 7): ByteSource {
    return {
        size: bytes.length,
        chunks: (async function* () {
            for (let i = 0; i < bytes.length; i += chunkSize) {
                yield bytes.slice(i, i + chunkSize)
            }
        })(),
    }
}

function makeDeps(opts: { db?: Database | null, confirms?: boolean[], blob?: MemoryBlobStore, realReload?: boolean } = {}) {
    const presetTemplate = createPresetTemplate()
    const blob = opts.blob ?? new MemoryBlobStore()
    const dbStore = makeRecordingStore<Database | null>(opts.db === undefined ? makeDatabase(presetTemplate) : opts.db)
    const { dialog, calls } = makeDialog({ alertConfirm: opts.confirms })
    const { logger, errors } = makeLogger()
    const coldBlob = new MemoryBlobStore()
    const store = createColdStorageStore({ blobStore: coldBlob, clock: { now: () => NOW }, logger })
    const kv = makeKV()
    const counters = { reloads: 0, reloadApp: 0 }
    const order: string[] = []
    const stores = {
        loadedStore: makeRecordingStore(false),
        LoadingStatusState: makeRecordingStore(''),
        botMakerMode: makeRecordingStore(false),
        selectedCharID: makeRecordingStore(0),
    }
    const reloadGui = { count: 0 }
    const hook = (name: string) => async () => { order.push(name) }
    // 진짜 reloadApp 을 같은 blob·db·kv·presetTemplate 로 묶는다(가짜는 저장기와 바깥 처리뿐)
    const realReloadApp = () => reloadApp({
        blobStore: blob, kv, db: dbStore, presetTemplate, clock: { now: () => NOW }, ids: makeIds('u'), dialog, logger,
        saver: { start: async () => { order.push('saver.start') }, stop: async () => { order.push('saver.stop') } },
        screenRefresh: { reloadGui: () => { reloadGui.count++; order.push('reloadGui') } },
        unloadAllPlugins: async () => { order.push('unloadAllPlugins') },
        resetSessionScreens: () => { order.push('resetSessionScreens') },
        stores,
        hooks: {
            migratePluginStorage: hook('migratePluginStorage'),
            loadPlugins: hook('loadPlugins'),
            makeColdData: hook('makeColdData'),
            registerModelDynamic: hook('registerModelDynamic'),
            moduleUpdate: hook('moduleUpdate'),
            getUncleanables: async () => [],
        },
    })
    const deps: LocalBackupDeps = {
        db: dbStore,
        blobStore: blob,
        kv,
        clock: { now: () => NOW },
        dialog,
        logger,
        presetTemplate,
        coldStorage: { store, pluginStorage: makePluginStorage() },
        getLanguage: () => languageFor('en'),
        requestFullEncoderReload: () => { counters.reloads++ },
        reloadApp: async () => {
            counters.reloadApp++
            if (opts.realReload) {
                await realReloadApp()
            }
        },
    }
    return { deps, blob, dbStore, calls, errors, store, counters, kv, order, stores, reloadGui }
}

function dbWithCharacter(over: Partial<Database> = {}) {
    const db = makeDatabase()
    db.characters = [makeChar({ name: 'Alice', image: 'assets/a.png' })]
    return Object.assign(db, over)
}

describe('saveLocalBackup', () => {
    it('에셋(.png)만 키 순서대로, 그다음 채팅 보관 항목, 마지막에 database.risudat 를 쓴다', async () => {
        const db = dbWithCharacter()
        db.characters[0].chats[0].message = [{ role: 'char', data: coldStorageHeader + COLD_KEY, time: 0 } as any]
        const t = makeDeps({ db })
        await t.blob.set('assets/a.png', png(1, 2))
        await t.blob.set('assets/b.png', png(3))
        await t.blob.set('assets/c.txt', png(9))
        await t.blob.set('database/database.bin', png(9))
        await t.store.set(COLD_KEY, { message: [] })
        const out = makeSink()

        await saveLocalBackup(t.deps, { openSink: async () => out.sink })

        const entries = entriesOf(fileBytes(out.writes))
        expect(entries.map(e => e.name)).toEqual(['a.png', 'b.png', `coldstorage_${COLD_KEY}.json`, 'database.risudat'])
        expect([...entries[0].data]).toEqual([1, 2])
        expect(JSON.parse(new TextDecoder().decode(entries[2].data))).toEqual({ message: [] })
        expect(out.state.closed).toBe(true)
        expect(t.calls.at(-1)).toEqual({ name: 'alertNormal', args: ['Success'] })
    })

    it('진행 표시 글은 원본과 같다', async () => {
        const t = makeDeps({ db: dbWithCharacter() })
        await t.blob.set('assets/a.png', png(1))
        await t.blob.set('x', png(1))
        await saveLocalBackup(t.deps, { openSink: async () => makeSink().sink })
        const waits = t.calls.filter(c => c.name === 'alertWait').map(c => c.args[0])
        expect(waits).toEqual([
            'Saving local backup...',
            'Saving local Backup... (1 / 2)',
            'Saving local Backup... (2 / 2)',
            'Saving local Backup... (Saving database)',
        ])
    })

    it('암호키가 있으면 encryption.risudat 가 database.risudat 바로 앞에 오고, 시각은 Clock 의 값이다', async () => {
        const t = makeDeps({ db: dbWithCharacter() })
        const out = makeSink()
        await saveLocalBackup(t.deps, { openSink: async () => out.sink, encryptionKey: 'k1' })
        const entries = entriesOf(fileBytes(out.writes))
        expect(entries.map(e => e.name)).toEqual(['encryption.risudat', 'database.risudat'])
        expect(parseEncryptionMeta(entries[0].data)).toEqual({ status: 'encrypted', time: NOW })
    })

    it('openSink 가 null 이면 Failed 를 알리고 끝낸다', async () => {
        const t = makeDeps({ db: dbWithCharacter() })
        await saveLocalBackup(t.deps, { openSink: async () => null })
        expect(t.calls.map(c => c.name)).toEqual(['alertWait', 'alertError'])
        expect(t.calls[1].args).toEqual(['Failed'])
    })

    it('채팅 보관 항목이 없는데 사용자가 거절하면 파일을 열지 않는다', async () => {
        const db = dbWithCharacter()
        db.characters[0].chats[0].message = [{ role: 'char', data: coldStorageHeader + COLD_KEY, time: 0 } as any]
        const t = makeDeps({ db, confirms: [false] })
        let opened = false
        await saveLocalBackup(t.deps, { openSink: async () => { opened = true; return makeSink().sink } })
        expect(opened).toBe(false)
        expect(t.calls.map(c => c.name)).toEqual(['alertWait', 'alertConfirm'])
    })

    it('읽을 수 없는 에셋은 건너뛰고, 끝에 어느 캐릭터의 무엇인지 알린다', async () => {
        const blob = new MemoryBlobStore()
        await blob.set('assets/a.png', png(1))
        await blob.set('assets/gone.png', png(2))
        await blob.set('assets/z.png', png(5))
        const realGet = blob.get.bind(blob)
        blob.get = async (key: string) => key === 'assets/gone.png' ? null : realGet(key)
        const db = dbWithCharacter()
        db.characters[0].emotionImages = [['happy', 'assets/gone.png']]
        const t = makeDeps({ db, blob })
        const out = makeSink()
        await saveLocalBackup(t.deps, { openSink: async () => out.sink })
        expect(entriesOf(fileBytes(out.writes)).map(e => e.name)).toEqual(['a.png', 'z.png', 'database.risudat'])
        const last = t.calls.at(-1)!
        expect(last.name).toBe('alertMd')
        expect(last.args[0]).toBe(
            'Backup Successful, but the following assets were missing and skipped:\n\n'
            + '* **happy** (from *Alice*)  \n  *File: assets/gone.png*\n')
        const waits = t.calls.filter(c => c.name === 'alertWait').map(c => c.args[0] as string)
        expect(waits).toContain("Saving local Backup... (3 / 3)\n(Skipping... 'happy' from Alice)")
    })

    it('쓰다가 오류가 나면 sink.abort 를 부르고 오류를 그대로 던진다', async () => {
        const t = makeDeps({ db: dbWithCharacter() })
        await t.blob.set('assets/a.png', png(1))
        const out = makeSink()
        const boom = new Error('disk full')
        out.sink.write = async () => { throw boom }
        await expect(saveLocalBackup(t.deps, { openSink: async () => out.sink })).rejects.toBe(boom)
        expect(out.state.aborted).toBe(boom)
        expect(out.state.closed).toBe(false)
    })

    it('데이터베이스가 없으면 던진다', async () => {
        const t = makeDeps({ db: null })
        await expect(saveLocalBackup(t.deps, { openSink: async () => makeSink().sink })).rejects.toThrow('Database is not loaded')
    })
})

describe('savePartialLocalBackup', () => {
    it('첫째·둘째 확인에서 거절하면 아무것도 쓰지 않는다', async () => {
        const t = makeDeps({ db: dbWithCharacter(), confirms: [true, false] })
        await savePartialLocalBackup(t.deps, { openSink: async () => { throw new Error('열면 안 된다') } })
        expect(t.calls.map(c => c.name)).toEqual(['alertConfirm', 'alertConfirm'])
        expect(t.calls[0].args[0]).toBe(languageFor('en').partialBackupFirstConfirm)
        expect(t.calls[1].args[0]).toBe(languageFor('en').partialBackupSecondConfirm)
        const first = makeDeps({ db: dbWithCharacter(), confirms: [false] })
        await savePartialLocalBackup(first.deps, { openSink: async () => { throw new Error('열면 안 된다') } })
        expect(first.calls.map(c => c.name)).toEqual(['alertConfirm'])
    })

    it('프로필 그림·아이콘·폴더 그림·프리셋 그림만 넣고 표정 그림은 넣지 않으며 암호화하지 않는다', async () => {
        const db = dbWithCharacter({ userIcon: 'assets/user.png' })
        db.characters[0].emotionImages = [['happy', 'assets/emo.png']]
        db.personas = [{ name: 'P', icon: 'assets/persona.png' } as any]
        db.characterOrder = [{ name: 'F', data: [], color: '', id: 'f', img: 'assets/folder.png' }]
        db.botPresets[0].image = 'assets/preset.png'
        const t = makeDeps({ db, confirms: [true, true] })
        for (const k of ['a', 'emo', 'user', 'persona', 'folder', 'preset', 'other']) {
            await t.blob.set(`assets/${k}.png`, png(1))
        }
        const out = makeSink()
        await savePartialLocalBackup(t.deps, { openSink: async () => out.sink })
        expect(entriesOf(fileBytes(out.writes)).map(e => e.name)).toEqual([
            'a.png', 'user.png', 'persona.png', 'folder.png', 'preset.png', 'database.risudat',
        ])
        const waits = t.calls.filter(c => c.name === 'alertWait').map(c => c.args[0])
        expect(waits[0]).toBe('Saving partial local backup...')
        expect(waits).toContain('Saving partial local backup... (1 / 5)')
        expect(waits.at(-1)).toBe('Saving partial local backup... (Saving database)')
    })

    it('빠진 에셋이 있으면 부분 백업용 머리말로 알린다', async () => {
        const t = makeDeps({ db: dbWithCharacter(), confirms: [true, true] })
        await savePartialLocalBackup(t.deps, { openSink: async () => makeSink().sink })
        const last = t.calls.at(-1)!
        expect(last.name).toBe('alertMd')
        expect(last.args[0]).toBe(
            'Partial backup successful, but the following profile images were missing and skipped:\n\n'
            + '* **Profile Image** (from *Alice*)  \n  *File: assets/a.png*\n')
    })
})

describe('loadLocalBackup', () => {
    async function makeBackup(opts: { encryptionKey?: string } = {}) {
        const db = dbWithCharacter()
        db.characters[0].chats[0].message = [{ role: 'char', data: coldStorageHeader + COLD_KEY, time: 0 } as any]
        const t = makeDeps({ db })
        await t.blob.set('assets/a.png', png(1, 2, 3))
        await t.store.set(COLD_KEY, { message: [{ role: 'user', data: 'hi' }] })
        const out = makeSink()
        await saveLocalBackup(t.deps, { openSink: async () => out.sink, encryptionKey: opts.encryptionKey })
        return fileBytes(out.writes)
    }

    it('저장한 백업을 되살린다: 에셋, 채팅 보관 항목, 데이터베이스, 세이브 파일', async () => {
        const file = await makeBackup()
        const t = makeDeps({ db: null })

        await loadLocalBackup(t.deps, { source: sourceOf(file) })

        expect([...(await t.blob.get('assets/a.png'))!]).toEqual([1, 2, 3])
        expect(await t.store.get(COLD_KEY)).toEqual({ message: [{ role: 'user', data: 'hi' }] })
        expect(t.dbStore.get()!.characters[0].name).toBe('Alice')
        expect(await t.blob.get('database/database.bin')).not.toBeNull()
        expect(t.counters).toEqual({ reloads: 1, reloadApp: 1 })
        expect(t.calls.at(-2)).toEqual({ name: 'setAlert', args: [{ type: 'wait', msg: 'Success, Refreshing your app.' }] })
        expect(t.calls.at(-1)).toEqual({ name: 'alertNormal', args: ['Success'] })
    })

    it('옛 모양의 백업을 불러오면 다시 불러오기가 기본값을 채우고 형식을 고친다', async () => {
        // 기대값 근거: reference/src/ts/storage/database.svelte.ts:30-60 (setDatabase 의 기본값), formatversion 5 는 loadData.test.ts 와 같은 근거
        const old = dbWithCharacter()
        const raw = old as unknown as Record<string, unknown>
        delete raw.temperature
        delete raw.apiType
        delete raw.maxContext
        delete raw.formatversion
        const source = makeDeps({ db: old })
        const out = makeSink()
        await saveLocalBackup(source.deps, { openSink: async () => out.sink })
        const file = fileBytes(out.writes)

        const t = makeDeps({ db: null, realReload: true })
        await loadLocalBackup(t.deps, { source: sourceOf(file) })

        const db = t.dbStore.get()!
        expect(db.temperature).toBe(80)
        expect(db.apiType).toBe('gemini-3-flash-preview')
        expect(db.maxContext).toBe(4000)
        expect(db.formatversion).toBe(5)
        expect(t.stores.loadedStore.get()).toBe(true)
        expect(t.stores.selectedCharID.get()).toBe(-1)
        expect(t.order.filter((o) => o === 'saver.stop')).toHaveLength(1)
        expect(t.order.filter((o) => o === 'saver.start')).toHaveLength(1)
        expect(t.order.indexOf('saver.stop')).toBeLessThan(t.order.indexOf('saver.start'))
        expect(t.reloadGui.count).toBe(1)
        expect(t.calls.at(-1)).toEqual({ name: 'alertNormal', args: ['Success'] })
    })

    it('진행률은 조각마다 받은 바이트 수로 만든다', async () => {
        const file = await makeBackup()
        const t = makeDeps({ db: null })
        await loadLocalBackup(t.deps, { source: sourceOf(file, 1000) })
        const waits = t.calls.filter(c => c.name === 'alertWait').map(c => c.args[0] as string)
        const chunks = Math.ceil(file.length / 1000)
        expect(waits).toHaveLength(chunks)
        expect(waits[0]).toBe(`Loading local Backup... (${((1000 / file.length) * 100).toFixed(2)}%)`)
        expect(waits.at(-1)).toBe('Loading local Backup... (100.00%)')
    })

    it('조각 크기가 달라도 같은 결과다', async () => {
        const file = await makeBackup()
        for (const size of [1, 3, 64, file.length]) {
            const t = makeDeps({ db: null })
            await loadLocalBackup(t.deps, { source: sourceOf(file, size) })
            expect(t.dbStore.get()!.characters[0].name).toBe('Alice')
        }
    })

    it('암호화된 백업은 같은 키로 되살린다', async () => {
        const file = await makeBackup({ encryptionKey: 'secret' })
        const t = makeDeps({ db: null })
        await loadLocalBackup(t.deps, { source: sourceOf(file), encryptionKey: 'secret' })
        expect(t.dbStore.get()!.characters[0].name).toBe('Alice')
        expect(t.calls.some(c => c.name === 'alertError')).toBe(false)
    })

    it('askEncryptionKey: 암호화되지 않은 백업이면 부르지 않는다', async () => {
        const file = await makeBackup()
        expect(entriesOf(file).map(e => e.name)).not.toContain('encryption.risudat')
        const t = makeDeps({ db: null })
        let asked = 0
        await loadLocalBackup(t.deps, { source: sourceOf(file), askEncryptionKey: async () => { asked++; return 'x' } })
        expect(asked).toBe(0)
        expect(t.dbStore.get()!.characters[0].name).toBe('Alice')
    })

    it('askEncryptionKey: 암호화된 백업이면 한 번 부르고 그 키로 푼다', async () => {
        const file = await makeBackup({ encryptionKey: 'secret' })
        const t = makeDeps({ db: null })
        let asked = 0
        await loadLocalBackup(t.deps, { source: sourceOf(file), askEncryptionKey: async () => { asked++; return 'secret' } })
        expect(asked).toBe(1)
        expect(t.dbStore.get()!.characters[0].name).toBe('Alice')
        expect(t.calls.some(c => c.name === 'alertError')).toBe(false)
    })

    it('암호키가 틀리면 복호화 실패를 알리고, 복호화하지 않은 채로 읽어 보다가 실패한다(원본과 같다)', async () => {
        const file = await makeBackup({ encryptionKey: 'secret' })
        const t = makeDeps({ db: null })
        let failure: unknown = null
        try {
            await loadLocalBackup(t.deps, { source: sourceOf(file), encryptionKey: 'wrong' })
        } catch (e) {
            failure = e
        }
        expect(t.calls.filter(c => c.name === 'alertError').map(c => c.args[0])).toContain(
            'Failed to decrypt database backup, will attempt to load it without decryption.')
        expect(t.errors[0][0]).toBe('Failed to decrypt database backup:')
        // 암호문을 그대로 읽으므로 되살려지지 않는다
        expect(t.counters).toEqual({ reloads: 0, reloadApp: 0 })
        expect(await t.blob.get('database/database.bin')).toBeNull()
        void failure
    })

    it('암호화된 백업인데 키를 주지 않아도 같은 방식으로 알린다', async () => {
        const file = await makeBackup({ encryptionKey: 'secret' })
        const t = makeDeps({ db: null })
        await loadLocalBackup(t.deps, { source: sourceOf(file) }).catch(() => {})
        expect(t.calls.filter(c => c.name === 'alertError').map(c => c.args[0])).toContain(
            'Failed to decrypt database backup, will attempt to load it without decryption.')
        expect(t.counters.reloads).toBe(0)
        expect(t.counters.reloadApp).toBe(0)
    })

    it('database.risudat 가 없으면 Failed, Is file corrupted? 를 알리고 아무것도 바꾸지 않는다', async () => {
        const file = await makeBackup()
        const entries = entriesOf(file)
        const withoutDb = entries.filter(e => e.name !== 'database.risudat')
        const out = makeSink()
        const { createBackupWriter } = await import('./backupWriter')
        const w = createBackupWriter(out.sink)
        for (const e of withoutDb) await w.writeBackup(e.name, e.data)
        const t = makeDeps({ db: null })
        await loadLocalBackup(t.deps, { source: sourceOf(fileBytes(out.writes)) })
        expect(t.calls.at(-1)).toEqual({ name: 'alertError', args: ['Failed, Is file corrupted?'] })
        expect(t.dbStore.get()).toBeNull()
        expect(t.counters.reloads).toBe(0)
        expect(t.counters.reloadApp).toBe(0)
    })

    it('빈 파일이나 잘린 파일은 Failed, Is file corrupted? 이다', async () => {
        const file = await makeBackup()
        const t = makeDeps({ db: null })
        await loadLocalBackup(t.deps, { source: sourceOf(file.slice(0, file.length - 5)) })
        expect(t.calls.at(-1)).toEqual({ name: 'alertError', args: ['Failed, Is file corrupted?'] })
        expect(t.counters.reloadApp).toBe(0)
        const empty = makeDeps({ db: null })
        await loadLocalBackup(empty.deps, { source: sourceOf(new Uint8Array()) })
        expect(empty.calls.at(-1)).toEqual({ name: 'alertError', args: ['Failed, Is file corrupted?'] })
        expect(empty.counters.reloadApp).toBe(0)
    })

    it('encryption.risudat 가 깨졌으면 알리고 복호화 없이 읽는다', async () => {
        const file = await makeBackup()
        const { createBackupWriter } = await import('./backupWriter')
        const out = makeSink()
        const w = createBackupWriter(out.sink)
        for (const e of entriesOf(file)) {
            if (e.name === 'database.risudat') {
                await w.writeBackup('encryption.risudat', new TextEncoder().encode('not json'))
                await w.writeBackup('encryption.risudat', new TextEncoder().encode('{"type":"none"}'))
            }
            await w.writeBackup(e.name, e.data)
        }
        const t = makeDeps({ db: null })
        await loadLocalBackup(t.deps, { source: sourceOf(fileBytes(out.writes)) })
        expect(t.calls.filter(c => c.name === 'alertError').map(c => c.args[0])).toEqual([
            'Failed to parse encryption metadata, will attempt to load database backup without decryption.',
            'Invalid encryption metadata, will attempt to load database backup without decryption.',
        ])
        expect(t.dbStore.get()!.characters[0].name).toBe('Alice')
    })

    it('채팅 보관 항목이 백업에 없으면 확인을 묻고, 거절하면 되살리지 않는다', async () => {
        const db = dbWithCharacter()
        db.characters[0].chats[0].message = [{ role: 'char', data: coldStorageHeader + COLD_KEY, time: 0 } as any]
        const src = makeDeps({ db, confirms: [true] })
        const out = makeSink()
        // 채팅 보관 항목이 없는 채로 백업한다(사용자가 계속하기를 고른다)
        await saveLocalBackup(src.deps, { openSink: async () => out.sink })
        const t = makeDeps({ db: null, confirms: [false] })
        await loadLocalBackup(t.deps, { source: sourceOf(fileBytes(out.writes)) })
        expect(t.calls.at(-1)!.name).toBe('alertConfirm')
        expect(t.dbStore.get()).toBeNull()
        expect(await t.blob.get('database/database.bin')).toBeNull()
        expect(t.counters.reloads).toBe(0)
        expect(t.counters.reloadApp).toBe(0)
    })

    it('플러그인 저장소 항목은 데이터베이스를 읽은 뒤에 가려내 되살린다', async () => {
        const PLUGIN_KEY = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee'
        const STRAY_KEY = 'ffffffff-bbbb-4ccc-8ddd-eeeeeeeeeeee'
        const db = dbWithCharacter()
        db.pluginCustomStorage = { _coldplugin: { x: PLUGIN_KEY } } as any
        const src = makeDeps({ db })
        const out = makeSink()
        const { createBackupWriter } = await import('./backupWriter')
        await src.store.set(PLUGIN_KEY, 'plain string')
        // 보관 항목 모양이 아닌 값(플러그인 저장소 값)과, 어디서도 가리키지 않는 값을 직접 쓴다
        const w = createBackupWriter(out.sink)
        await w.writeBackup(`coldstorage_${PLUGIN_KEY}.json`, new TextEncoder().encode('"plain string"'))
        await w.writeBackup(`coldstorage_${STRAY_KEY}.json`, new TextEncoder().encode('"stray"'))
        const dbSink = makeSink()
        await saveLocalBackup(src.deps, { openSink: async () => dbSink.sink })
        const database = entriesOf(fileBytes(dbSink.writes)).find(e => e.name === 'database.risudat')!
        await w.writeBackup('database.risudat', database.data)

        const t = makeDeps({ db: null })
        await loadLocalBackup(t.deps, { source: sourceOf(fileBytes(out.writes)) })
        expect(await t.store.get(PLUGIN_KEY)).toBe('plain string')
        expect(await t.store.get(STRAY_KEY)).toBeNull()
        expect(t.dbStore.get()!.characters[0].name).toBe('Alice')
    })
})
