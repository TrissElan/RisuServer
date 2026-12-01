import { describe, expect, it } from 'vitest'
import { compressSync, gzipSync } from 'fflate'
import { Packr } from '../../shared/msgpack'
import type { botPreset } from '../../domain/botpreset'
import type { Database } from '../../domain/database'
import { RisuSaveType, type RemoteBlockFiles, type RisuSaveBlockCache, type RisuSaveCachedBlock } from './blockFormat'
import { checkHeader, decodeRisuSave, type RisuSaveDecodeOptions } from './decoder'
import { RisuSaveEncoder, encodeRisuSave, encodeRisuSaveCompressionStream } from './encoder'
import { SaveKVStore } from './saveKV'

const te = new TextEncoder()
const packr = new Packr({ useRecords: false })

const HEADER = [0x52, 0x49, 0x53, 0x55, 0x53, 0x41, 0x56, 0x45, 0x00]

// 손으로 조립: [타입][압축 여부][이름 길이][이름][데이터 길이(4바이트 리틀 엔디언)][데이터]
function blk(type: number, comp: number, name: string, data: Uint8Array | string): number[] {
    const n = te.encode(name)
    const d = typeof data === 'string' ? te.encode(data) : data
    const len = d.length
    return [type, comp, n.length, ...n, len & 255, (len >>> 8) & 255, (len >>> 16) & 255, (len >>> 24) & 255, ...d]
}
const file = (...blocks: number[][]) => Uint8Array.from([...HEADER, ...blocks.flat()])

function mkdb(partial: Record<string, unknown>): Database {
    return partial as unknown as Database
}

const tpl = { name: 'TEMPLATE' } as unknown as botPreset
const opts = (extra: Partial<RisuSaveDecodeOptions> = {}): RisuSaveDecodeOptions => ({ presetTemplate: tpl, ...extra })

class MemRemote implements RemoteBlockFiles {
    files = new Map<string, Uint8Array>()
    async keys() { return [...this.files.keys()] }
    async get(fileName: string) { return this.files.get(fileName) ?? null }
    async set(fileName: string, data: Uint8Array) { this.files.set(fileName, data) }
}

class MemCache implements RisuSaveBlockCache {
    items = new Map<string, RisuSaveCachedBlock>()
    async get(name: string) { return this.items.get(name) ?? null }
    async set(name: string, block: RisuSaveCachedBlock) { this.items.set(name, block) }
}

describe('checkHeader', () => {
    it('11바이트보다 짧으면 false', () => {
        expect(checkHeader(new Uint8Array(10))).toBe(false)
        expect(checkHeader(Uint8Array.from(HEADER))).toBe(false)
    })
    it('끝 바이트 7, 8, 9 는 raw, compressed, stream', () => {
        const base = [0, 82, 73, 83, 85, 83, 65, 86, 69, 0]
        expect(checkHeader(Uint8Array.from([...base, 7]))).toBe('raw')
        expect(checkHeader(Uint8Array.from([...base, 8]))).toBe('compressed')
        expect(checkHeader(Uint8Array.from([...base, 9]))).toBe('stream')
    })
    it('RISUSAVE\\0 로 시작하면 risusave, 그 밖은 none', () => {
        expect(checkHeader(Uint8Array.from([...HEADER, 1, 0, 0]))).toBe('risusave')
        expect(checkHeader(new Uint8Array(11))).toBe('none')
        // 머리가 10바이트까지만 맞고 마지막이 다른 값
        expect(checkHeader(Uint8Array.from([0, 82, 73, 83, 85, 83, 65, 86, 69, 0, 10]))).toBe('none')
    })
})

describe('새 형식(RisuSave 블록) 읽기', () => {
    it('손으로 조립한 파일을 읽는다', async () => {
        const f = file(
            blk(1, 0, 'root', '{"username":"u","zero":0,"__skip":1}'),
            blk(4, 0, 'preset', '[{"name":"p"}]'),
            blk(5, 0, 'modules', '[1]'),
            blk(10, 0, 'loadouts', '[2]'),
            blk(9, 0, 'plugins', '[3]'),
            blk(11, 0, 'pluginStorage', '{"s":1}'),
            blk(2, 0, 'c', '{"chaId":"c"}'),
            blk(7, 0, 'd', '{"chaId":"d"}'),
            blk(0, 0, 'config', '{"version":1}'),
        )
        const r = await decodeRisuSave(f, opts())
        expect(r.database).toEqual({
            username: 'u', zero: 0,
            botPresets: [{ name: 'p' }], modules: [1], loadouts: [2], plugins: [3], pluginCustomStorage: { s: 1 },
            characters: [{ chaId: 'c' }, { chaId: 'd' }],
        })
        expect(r.kv).toEqual({})
    })

    it('root 의 __ 로 시작하는 키는 데이터베이스에 넣지 않는다', async () => {
        const r = await decodeRisuSave(file(blk(1, 0, 'root', '{"__directory":[],"__x":1,"a":1}')), opts())
        expect(Object.keys(r.database).sort()).toEqual(['a', 'botPresets', 'botPresetsId'])
    })

    it('root 에서 이미 값이 있는 키는 덮어쓰지 않고, 거짓 값이면 덮어쓴다(원본의 !db[key] 검사)', async () => {
        const r = await decodeRisuSave(file(
            blk(1, 0, 'root', '{"a":1,"z":0}'),
            blk(1, 0, 'root', '{"a":2,"z":5}'),
        ), opts())
        expect(r.database).toMatchObject({ a: 1, z: 5 })
    })

    it('ROOT_COMPONENT(8) 블록은 key 에 data 를 넣는다', async () => {
        const r = await decodeRisuSave(file(
            blk(1, 0, 'root', '{}'),
            blk(8, 0, 'comp', '{"key":"foo","data":{"x":1}}'),
        ), opts())
        expect((r.database as any).foo).toEqual({ x: 1 })
    })

    it('알 수 없는 타입(CHAT=3 등)은 건너뛴다', async () => {
        const warns: unknown[][] = []
        const r = await decodeRisuSave(file(
            blk(1, 0, 'root', '{"a":1}'),
            blk(3, 0, 'chat', '{"x":1}'),
            blk(99, 0, 'zz', '{}'),
        ), opts({ log: { warn: (...a) => warns.push(a), error: () => {} } }))
        expect(r.database).toMatchObject({ a: 1 })
        expect(warns.length).toBe(2)
    })

    it('압축 블록(gzip)을 읽는다', async () => {
        const gz = gzipSync(te.encode('{"a":"é😀"}'))
        const r = await decodeRisuSave(file(blk(1, 1, 'root', gz)), opts())
        expect((r.database as any).a).toBe('é😀')
    })

    it('깨진 gzip 블록은 건너뛰고 나머지를 읽는다', async () => {
        const r = await decodeRisuSave(file(
            blk(1, 0, 'root', '{"a":1}'),
            blk(2, 1, 'bad', Uint8Array.from([1, 2, 3, 4])),
            blk(2, 0, 'ok', '{"chaId":"ok"}'),
        ), opts())
        expect(r.database.characters).toEqual([{ chaId: 'ok' }])
    })

    it('블록 내용이 JSON 이 아니면 그 블록만 건너뛴다', async () => {
        const r = await decodeRisuSave(file(
            blk(1, 0, 'root', '{"a":1}'),
            blk(2, 0, 'bad', '{oops'),
            blk(2, 0, 'ok', '{"chaId":"ok"}'),
        ), opts())
        expect(r.database.characters).toEqual([{ chaId: 'ok' }])
    })

    it('끝이 잘린 파일은 읽을 수 있는 데까지 읽는다(길이가 남은 바이트보다 크면 있는 만큼만 쓴다)', async () => {
        const full = file(blk(1, 0, 'root', '{"a":1}'), blk(2, 0, 'c', '{"chaId":"c","n":"long"}'))
        const cut = full.slice(0, full.length - 6) // 마지막 블록 데이터 6바이트 잘림 -> JSON 깨짐
        const r = await decodeRisuSave(cut, opts())
        // 원본은 JSON 해석 전에 db.characters ??= [] 를 하므로 빈 배열이 남는다
        expect(r.database.characters).toEqual([])
        expect(r.database).toMatchObject({ a: 1 })
    })

    it('길이 필드가 4바이트 미만으로 잘렸으면 모자란 바이트를 0으로 본다', async () => {
        // root 블록 뒤에, 타입 2 + 압축 0 + 이름 길이 1 + 이름 'x' + 길이 필드 2바이트만(05 00)
        const f = Uint8Array.from([...file(blk(1, 0, 'root', '{"a":1}')), 2, 0, 1, 0x78, 5, 0])
        const r = await decodeRisuSave(f, opts())
        // 길이 5(00 00 포함 아님: 05 00 + 0 0 -> 5), 데이터는 없으므로 내용 '' -> JSON.parse('') 실패 -> 건너뜀
        expect(r.database).toMatchObject({ a: 1 })
        expect(r.database.characters).toEqual([])
    })

    it('데이터 길이는 리틀 엔디언이다(0x0102 = 258바이트)', async () => {
        const payload = '{"chaId":"c","pad":"' + 'x'.repeat(258 - 20 - 2) + '"}'
        expect(te.encode(payload).length).toBe(258)
        const bytes = blk(2, 0, 'c', payload)
        expect(bytes.slice(4, 8)).toEqual([2, 1, 0, 0])
        const r = await decodeRisuSave(file(blk(1, 0, 'root', '{}'), bytes), opts())
        expect((r.database.characters[0] as any).pad.length).toBe(258 - 22)
    })

    it('유니코드 이름과 내용(대리 쌍 포함)을 읽는다', async () => {
        const r = await decodeRisuSave(file(
            blk(1, 0, 'root', '{}'),
            blk(2, 0, 'é😀', '{"chaId":"é😀","name":"😀\\ud800"}'),
        ), opts())
        expect(r.database.characters).toEqual([{ chaId: 'é😀', name: '😀\ud800' }])
    })

    it('머리만 있는 파일은 root 가 없으므로 봇 프리셋 틀만 채운다', async () => {
        // 머리 9바이트만이면 11바이트 미만이라 checkHeader 는 false 다. 블록 하나(config)를 붙여 11바이트를 넘긴다.
        const r = await decodeRisuSave(file(blk(0, 0, 'config', '{"version":1}')), opts())
        expect(r.database).toEqual({ botPresets: [tpl], botPresetsId: 0 })
    })
})

describe('봇 프리셋 틀', () => {
    it('botPresets 가 없거나 비어 있으면 받은 틀 객체를 복제 없이 [틀] 로 넣고 botPresetsId 를 0 으로 한다', async () => {
        for (const content of ['{"a":1}', '{"a":1,"botPresets":[]}']) {
            const r = await decodeRisuSave(file(blk(1, 0, 'root', content), blk(4, 0, 'preset', content.includes('botPresets') ? '[]' : 'null')), opts())
            expect(r.database.botPresets.length).toBe(1)
            expect(r.database.botPresets[0]).toBe(tpl)
            expect(r.database.botPresetsId).toBe(0)
        }
    })

    it('botPresets 가 있으면 그대로 두고 botPresetsId 를 건드리지 않는다', async () => {
        const r = await decodeRisuSave(file(blk(1, 0, 'root', '{"botPresetsId":3}'), blk(4, 0, 'preset', '[{"name":"a"}]')), opts())
        expect(r.database.botPresets).toEqual([{ name: 'a' }])
        expect(r.database.botPresetsId).toBe(3)
    })

    it('옛 형식 읽기에는 프리셋 틀을 채우지 않는다(원본의 레거시 경로는 채우지 않는다)', async () => {
        const f = Uint8Array.from([0, 82, 73, 83, 85, 83, 65, 86, 69, 0, 7, ...packr.encode({ a: 1 })])
        const r = await decodeRisuSave(f, opts())
        expect(r.database).toEqual({ a: 1 })
    })
})

describe('__directory 와 블록 캐시', () => {
    const rootWithDir = '{"a":1,"__directory":["x","config"]}'

    it('__directory 에 있는데 파일에 없는 블록은 캐시에서 채운다', async () => {
        const cache = new MemCache()
        cache.items.set('x', { type: RisuSaveType.CHARACTER_WITH_CHAT, data: '{"chaId":"x"}', name: 'x' })
        const r = await decodeRisuSave(file(blk(1, 0, 'root', rootWithDir), blk(0, 0, 'config', '{}')), opts({ blockCache: cache }))
        expect(r.database.characters).toEqual([{ chaId: 'x' }])
    })

    it('캐시에 없거나 캐시를 주지 않으면 그 블록은 비어 있는 채로 둔다', async () => {
        const f = file(blk(1, 0, 'root', rootWithDir), blk(0, 0, 'config', '{}'))
        expect((await decodeRisuSave(f, opts({ blockCache: new MemCache() }))).database.characters).toBeUndefined()
        expect((await decodeRisuSave(f, opts())).database.characters).toBeUndefined()
    })

    it('파일에 이미 있는 블록은 캐시를 보지 않는다', async () => {
        const cache = new MemCache()
        cache.items.set('x', { type: 2, data: '{"chaId":"cache"}', name: 'x' })
        const f = file(blk(1, 0, 'root', rootWithDir), blk(2, 0, 'x', '{"chaId":"file"}'))
        const r = await decodeRisuSave(f, opts({ blockCache: cache }))
        expect(r.database.characters).toEqual([{ chaId: 'file' }])
    })

    it('캐시를 읽다 던져도 나머지 디코딩은 계속한다', async () => {
        const errors: unknown[][] = []
        const bad: RisuSaveBlockCache = { get: async () => { throw new Error('boom') }, set: async () => {} }
        const r = await decodeRisuSave(file(blk(1, 0, 'root', rootWithDir)), opts({ blockCache: bad, log: { warn: () => {}, error: (...a) => errors.push(a) } }))
        expect(r.database).toMatchObject({ a: 1 })
        expect(errors.length).toBe(2)
    })

    it('인코더가 쓴 캐시로 잘린 파일을 복구한다', async () => {
        const cache = new MemCache()
        const enc = new RisuSaveEncoder({ blockCache: cache })
        const db = mkdb({ characters: [{ chaId: 'a' }, { chaId: 'b' }], botPresets: [{ name: 'p' }], modules: [], loadouts: [], plugins: [], pluginCustomStorage: {} })
        await enc.init(db)
        await enc.set(db, { character: [], chat: [], botPreset: false, modules: false, loadouts: false, plugins: false, pluginCustomStorage: false })
        const full = new Uint8Array(enc.encode()!)
        // 마지막 블록(config)의 앞(= b 블록 끝)까지로 자른다: config 블록 크기 = 3+6+4+13 = 26
        const cut = full.slice(0, full.length - 26)
        const r = await decodeRisuSave(cut, opts({ blockCache: cache }))
        expect(r.database.characters).toEqual([{ chaId: 'a' }, { chaId: 'b' }])
        // 캐시가 없으면 config 만 빠진다(캐릭터는 파일에 있다)
        const r2 = await decodeRisuSave(cut, opts())
        expect(r2.database.characters).toEqual([{ chaId: 'a' }, { chaId: 'b' }])
    })
})

describe('remote 블록 읽기', () => {
    const ref = (name: string) => blk(6, 0, name, `{"v":1,"type":2,"name":"${name}"}`)

    it('참조 블록의 파일을 읽어 캐릭터로 처리한다', async () => {
        const remote = new MemRemote()
        remote.files.set('remotes/c1.local.bin', te.encode('{"chaId":"c1","name":"one"}'))
        const r = await decodeRisuSave(file(blk(1, 0, 'root', '{}'), ref('c1')), opts({ remoteFiles: remote }))
        expect(r.database.characters).toEqual([{ chaId: 'c1', name: 'one' }])
    })

    it('참조한 캐릭터는 참조 블록 뒤(처리 목록 맨 끝)에 붙는다', async () => {
        const remote = new MemRemote()
        remote.files.set('remotes/r.local.bin', te.encode('{"chaId":"r"}'))
        const r = await decodeRisuSave(file(blk(1, 0, 'root', '{}'), ref('r'), blk(2, 0, 'inline', '{"chaId":"inline"}')), opts({ remoteFiles: remote }))
        expect(r.database.characters.map((c: any) => c.chaId)).toEqual(['inline', 'r'])
    })

    it('파일이 없으면 경고하고 건너뛴다', async () => {
        const warns: unknown[][] = []
        const r = await decodeRisuSave(file(blk(1, 0, 'root', '{}'), ref('gone')), opts({ remoteFiles: new MemRemote(), log: { warn: (...a) => warns.push(a), error: () => {} } }))
        expect(r.database.characters).toBeUndefined()
        expect(warns[0][0]).toContain('remotes/gone.local.bin')
    })

    it('remoteFiles 를 주지 않아도 같은 방식으로 건너뛴다', async () => {
        const r = await decodeRisuSave(file(blk(1, 0, 'root', '{}'), ref('gone')), opts())
        expect(r.database.characters).toBeUndefined()
    })

    it('참조의 type 으로 블록 종류를 정한다', async () => {
        const remote = new MemRemote()
        remote.files.set('remotes/m.local.bin', te.encode('[{"id":1}]'))
        const r = await decodeRisuSave(file(blk(1, 0, 'root', '{}'), blk(6, 0, 'm', '{"v":1,"type":5,"name":"m"}')), opts({ remoteFiles: remote }))
        expect(r.database.modules).toEqual([{ id: 1 }])
    })

    it('인코더가 만든 remote 파일 + 참조 파일을 왕복한다(압축 켬)', async () => {
        const remote = new MemRemote()
        const db = mkdb({ enableRemoteSaving: true, characters: [{ chaId: 'c1', n: 1 }, { chaId: 'c2', n: 2 }], botPresets: [{ name: 'p' }], modules: [], loadouts: [], plugins: [], pluginCustomStorage: {} })
        const enc = new RisuSaveEncoder({ remoteFiles: remote })
        await enc.init(db, { compression: true, skipRemoteSavingOnCharacters: false })
        const bytes = new Uint8Array(enc.encode()!)
        const r = await decodeRisuSave(bytes, opts({ remoteFiles: remote }))
        expect(r.database.characters).toEqual([{ chaId: 'c1', n: 1 }, { chaId: 'c2', n: 2 }])
    })
})

describe('왕복(인코딩 후 디코딩)', () => {
    const bigDb = () => mkdb({
        username: '사용자😀',
        temperature: 80,
        characters: [
            { chaId: 'c', name: 'C', chats: [{ message: [{ role: 'user', data: 'hi' }] }] },
            { chaId: 'a', name: 'A' },
            { chaId: 'b', name: 'B' },
        ],
        botPresets: [{ name: 'p1' }, { name: 'p2' }],
        botPresetsId: 1,
        modules: [{ id: 'm' }],
        loadouts: [{ id: 'l' }],
        plugins: [{ name: 'pl' }],
        pluginCustomStorage: { k: 'v' },
    })

    for (const compression of [false, true]) {
        it(`같은 데이터가 나온다 (compression=${compression})`, async () => {
            const bytes = await encodeRisuSave(bigDb(), { compression })
            const r = await decodeRisuSave(bytes, opts())
            expect(r.database).toEqual(JSON.parse(JSON.stringify(bigDb())))
        })
    }

    it('긴 문자열이 든 데이터베이스의 세이브 왕복', async () => {
        const db = mkdb({
            username: '사용자',
            mainPrompt: 'x'.repeat(70000),
            characters: [{ chaId: 'c', name: 'C', desc: '한글😀'.repeat(5000), chats: [{ message: [{ role: 'user', data: 'y'.repeat(300) }] }] }],
            botPresets: [{ name: 'p', mainPrompt: 'z'.repeat(1000) }],
            botPresetsId: 0,
        })
        // (a) RisuSave 블록 경로, 압축 끔/켬
        for (const compression of [false, true]) {
            const bytes = await encodeRisuSave(db, { compression })
            const r = await decodeRisuSave(bytes, opts())
            expect(r.database).toEqual(JSON.parse(JSON.stringify(db)))
        }
        // (b) msgpack 경로: 옛 형식 stream(머리 끝 9)
        const stream = await encodeRisuSaveCompressionStream(db)
        const r2 = await decodeRisuSave(stream, opts())
        expect(r2.database).toEqual(db)
    })

    it('캐릭터 순서를 보존한다', async () => {
        const bytes = await encodeRisuSave(bigDb())
        const r = await decodeRisuSave(bytes, opts())
        expect(r.database.characters.map((c) => c.chaId)).toEqual(['c', 'a', 'b'])
    })

    it('정수처럼 보이는 id 는 원본의 객체 키 순서대로 앞으로 온다', async () => {
        // 파일 안 순서: '2', '10' (정수 키 오름차순), 그 다음 root, ..., 'b'
        const bytes = await encodeRisuSave(mkdb({ characters: [{ chaId: 'b' }, { chaId: '10' }, { chaId: '2' }], botPresets: [{}] }))
        const r = await decodeRisuSave(bytes, opts())
        expect(r.database.characters.map((c) => c.chaId)).toEqual(['2', '10', 'b'])
    })

    it('빈 데이터베이스는 프리셋 틀만 채워진다(블록이 비어 있어 JSON 해석이 실패해 건너뛴다)', async () => {
        const bytes = await encodeRisuSave(mkdb({}))
        const r = await decodeRisuSave(bytes, opts())
        expect(r.database).toEqual({ botPresets: [tpl], botPresetsId: 0 })
    })

    it('set 으로 만든 파일(__directory 포함)도 읽는다', async () => {
        const db = bigDb()
        const enc = new RisuSaveEncoder()
        await enc.init(db)
        await enc.set(db, { character: [], chat: [], botPreset: false, modules: false, loadouts: false, plugins: false, pluginCustomStorage: false })
        const r = await decodeRisuSave(new Uint8Array(enc.encode()!), opts())
        expect(r.database).toEqual(JSON.parse(JSON.stringify(bigDb())))
        expect((r.database as any).__directory).toBeUndefined()
    })

    it('KV 블록을 읽는다', async () => {
        const kv = new SaveKVStore()
        kv.set('ns', 'k', { a: [1, 2] })
        kv.set('ns', '0', null)
        kv.set('other', 'z', 'é')
        const bytes = await encodeRisuSave(bigDb(), { kv })
        const r = await decodeRisuSave(bytes, opts())
        expect(r.kv).toEqual({
            ns: { version: 1, entries: [{ k: 'k', v: { a: [1, 2] } }, { k: '0', v: null }] },
            other: { version: 1, entries: [{ k: 'z', v: 'é' }] },
        })
    })

    it('KV 데이터를 읽어 다시 인코딩해도 같다', async () => {
        const kv = new SaveKVStore()
        kv.set('ns', 'k', 1)
        const bytes = await encodeRisuSave(bigDb(), { kv })
        const r = await decodeRisuSave(bytes, opts())
        const kv2 = new SaveKVStore()
        kv2.load(r.kv)
        const bytes2 = await encodeRisuSave(r.database, { kv: kv2 })
        const r2 = await decodeRisuSave(bytes2, opts())
        expect(r2.kv).toEqual(r.kv)
    })

    it('kv: 로 시작하지 않는 이름의 KV(12) 블록은 무시한다', async () => {
        const r = await decodeRisuSave(file(blk(1, 0, 'root', '{}'), blk(12, 0, 'nokv', '{"version":1,"entries":[]}')), opts())
        expect(r.kv).toEqual({})
    })
})

describe('옛 형식', () => {
    const base = [0, 82, 73, 83, 85, 83, 65, 86, 69, 0]
    const obj = { a: 1, s: '문자열😀', arr: [1, 2.5, null, true], nested: { x: 'y' } }

    it('raw(머리 끝 7): 머리 뒤가 msgpack 이다', async () => {
        const r = await decodeRisuSave(Uint8Array.from([...base, 7, ...packr.encode(obj)]), opts())
        expect(r.database).toEqual(obj)
        expect(r.kv).toEqual({})
    })

    it('compressed(머리 끝 8): 머리 뒤가 deflate(zlib) 한 msgpack 이다', async () => {
        const r = await decodeRisuSave(Uint8Array.from([...base, 8, ...compressSync(packr.encode(obj))]), opts())
        expect(r.database).toEqual(obj)
    })

    it('stream(머리 끝 9): 머리 뒤가 gzip 한 msgpack 이다', async () => {
        const r = await decodeRisuSave(Uint8Array.from([...base, 9, ...gzipSync(packr.encode(obj))]), opts())
        expect(r.database).toEqual(obj)
    })

    it('머리가 없는 msgpack 은 그대로 읽는다', async () => {
        const r = await decodeRisuSave(packr.encode(obj), opts())
        expect(r.database).toEqual(obj)
    })

    it('11바이트보다 짧은 msgpack 도 그대로 읽는다(checkHeader 가 false)', async () => {
        const r = await decodeRisuSave(packr.encode({ a: 1 }), opts())
        expect(r.database).toEqual({ a: 1 })
    })

    it('"\\0\\0RISU" 머리의 옛 형식은 폴백으로 읽는다', async () => {
        const f = Uint8Array.from([0, 0, 82, 73, 83, 85, ...packr.encode(obj)])
        const r = await decodeRisuSave(f, opts())
        expect(r.database).toEqual(obj)
    })

    it('stream 머리 뒤가 깨져 있으면 이미 머리를 뗀 데이터로 폴백한다', async () => {
        // 머리 뗀 뒤 "\0\0RISU" + msgpack 이 오는 경우: 폴백이 6바이트를 떼고 읽는다
        const f = Uint8Array.from([...base, 9, 0, 0, 82, 73, 83, 85, ...packr.encode(obj)])
        const r = await decodeRisuSave(f, opts())
        expect(r.database).toEqual(obj)
    })

    it('폴백의 마지막 수단: 통째로 deflate 한 JSON', async () => {
        const json = { a: 1, t: '텍스트' }
        const f = compressSync(te.encode(JSON.stringify(json)))
        const r = await decodeRisuSave(f, opts())
        expect(r.database).toEqual(json)
    })

    it('폴백의 마지막 수단: 통째로 deflate 한 msgpack', async () => {
        const f = compressSync(packr.encode(obj))
        const r = await decodeRisuSave(f, opts())
        expect(r.database).toEqual(obj)
    })

    it('아무 형식도 아니면 던진다', async () => {
        await expect(decodeRisuSave(Uint8Array.from([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]), opts())).rejects.toThrow()
    })

    it('RisuSave 머리인데 root 가 깨져 있으면 옛 폴백으로 넘어가고, 폴백도 실패하면 던진다', async () => {
        const errors: unknown[][] = []
        await expect(decodeRisuSave(file(blk(1, 0, 'root', '{bad json')), opts({ log: { warn: () => {}, error: (...a) => errors.push(a) } }))).rejects.toThrow()
        expect(errors.length).toBeGreaterThanOrEqual(2)
    })
})
