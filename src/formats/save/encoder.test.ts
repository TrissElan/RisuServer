import { describe, expect, it } from 'vitest'
import { gunzipSync } from 'fflate'
import type { Database } from '../../domain/database'
import { RisuSaveType, type RemoteBlockFiles, type RisuSaveCachedBlock, type RisuSaveBlockCache } from './blockFormat'
import { RisuSaveEncoder, encodeRisuSave, encodeRisuSaveCompressionStream, type toSaveType } from './encoder'
import { SaveKVStore, saveKVSourceFromData } from './saveKV'

const te = new TextEncoder()

// 시험용 데이터베이스(필수 필드를 다 채우지 않는다)
function mkdb(partial: Record<string, unknown>): Database {
    return partial as unknown as Database
}

// 파일 머리: "RISUSAVE" + 0
const HEADER = [0x52, 0x49, 0x53, 0x55, 0x53, 0x41, 0x56, 0x45, 0x00]

// 원본 코드 주석대로 손으로 조립: [타입][압축 여부][이름 길이][이름][데이터 길이(4바이트 리틀 엔디언)][데이터]
function blk(type: number, comp: number, name: string, data: Uint8Array | string): number[] {
    const n = te.encode(name)
    const d = typeof data === 'string' ? te.encode(data) : data
    const len = d.length
    return [type, comp, n.length, ...n, len & 255, (len >>> 8) & 255, (len >>> 16) & 255, (len >>> 24) & 255, ...d]
}

function emptyToSave(): toSaveType {
    return { character: [], chat: [], botPreset: false, modules: false, loadouts: false, plugins: false, pluginCustomStorage: false }
}

class MemRemote implements RemoteBlockFiles {
    files = new Map<string, Uint8Array>()
    sets: string[] = []
    async keys() { return [...this.files.keys()] }
    async get(fileName: string) { return this.files.get(fileName) ?? null }
    async set(fileName: string, data: Uint8Array) { this.sets.push(fileName); this.files.set(fileName, data) }
}

class MemCache implements RisuSaveBlockCache {
    items = new Map<string, RisuSaveCachedBlock>()
    async get(name: string) { return this.items.get(name) ?? null }
    async set(name: string, block: RisuSaveCachedBlock) { this.items.set(name, block) }
}

const smallDb = () => mkdb({
    username: 'u',
    characters: [{ chaId: 'a' }],
    botPresets: [{ name: 'p' }],
    modules: [],
    loadouts: [],
    plugins: [],
    pluginCustomStorage: {},
})

describe('config 블록 바이트', () => {
    it('config 블록 하나는 손으로 계산한 바이트와 같다', async () => {
        const enc = new RisuSaveEncoder()
        await enc.init(mkdb({ characters: [] }))
        const all = new Uint8Array(enc.encode()!)
        // 마지막 블록: 00 00 06 "config" 0d 00 00 00 {"version":1}
        const expectedTail = [0x00, 0x00, 0x06, 0x63, 0x6f, 0x6e, 0x66, 0x69, 0x67, 0x0d, 0x00, 0x00, 0x00,
            0x7b, 0x22, 0x76, 0x65, 0x72, 0x73, 0x69, 0x6f, 0x6e, 0x22, 0x3a, 0x31, 0x7d]
        expect([...all.slice(all.length - expectedTail.length)]).toEqual(expectedTail)
        expect([...all.slice(0, 9)]).toEqual(HEADER)
    })
})

describe('RisuSaveEncoder.init', () => {
    it('블록 순서와 바이트가 원본 코드에 적힌 대로다(압축 없음)', async () => {
        const out = await encodeRisuSave(smallDb())
        const expected = [
            ...HEADER,
            ...blk(1, 0, 'root', '{"username":"u","loadouts":[],"plugins":[],"pluginCustomStorage":{}}'),
            ...blk(4, 0, 'preset', '[{"name":"p"}]'),
            ...blk(5, 0, 'modules', '[]'),
            ...blk(10, 0, 'loadouts', '[]'),
            ...blk(9, 0, 'plugins', '[]'),
            ...blk(11, 0, 'pluginStorage', '{}'),
            ...blk(2, 0, 'a', '{"chaId":"a"}'),
            ...blk(0, 0, 'config', '{"version":1}'),
        ]
        expect([...out]).toEqual(expected)
    })

    it('init 만 한 파일의 root 에는 __directory 가 없다', async () => {
        const out = await encodeRisuSave(smallDb())
        expect(new TextDecoder().decode(out)).not.toContain('__directory')
    })

    it('값이 없는 필드의 블록은 데이터 길이가 0이다(JSON.stringify(undefined) 를 빈 데이터로 쓴다)', async () => {
        const out = await encodeRisuSave(mkdb({}))
        const expected = [
            ...HEADER,
            ...blk(1, 0, 'root', '{}'),
            ...blk(4, 0, 'preset', ''),
            ...blk(5, 0, 'modules', ''),
            ...blk(10, 0, 'loadouts', ''),
            ...blk(9, 0, 'plugins', ''),
            ...blk(11, 0, 'pluginStorage', ''),
            ...blk(0, 0, 'config', '{"version":1}'),
        ]
        expect([...out]).toEqual(expected)
    })

    it('이름 길이는 이름의 UTF-8 바이트 수이고 데이터 길이도 바이트 수다(유니코드 대리 쌍 포함)', async () => {
        // '😀' 는 UTF-8 4바이트, 'é' 는 2바이트. JSON.stringify 는 짝 맞는 대리 쌍을 그대로 둔다.
        const out = await encodeRisuSave(mkdb({ characters: [{ chaId: 'é😀', name: '😀' }] }))
        const data = '{"chaId":"é😀","name":"😀"}'
        const expectedBlock = blk(2, 0, 'é😀', data)
        expect(expectedBlock[2]).toBe(6) // 2 + 4
        const hay = [...out].join(',')
        expect(hay).toContain(expectedBlock.join(','))
        // 데이터 바이트 길이: é 는 +1, 😀 는 각각 +2(문자 수가 아니라 바이트 수)
        expect(te.encode(data).length).toBe(data.length + 1 + 2 + 2)
        expect(expectedBlock.slice(3 + 6, 3 + 6 + 4)).toEqual([data.length + 5, 0, 0, 0])
    })

    it('짝 없는 대리 쌍은 JSON 에서 \\ud800 으로 이스케이프되어 들어간다', async () => {
        const out = await encodeRisuSave(mkdb({ characters: [{ chaId: 'x', name: '\ud800' }] }))
        const expectedBlock = blk(2, 0, 'x', '{"chaId":"x","name":"\\ud800"}')
        expect([...out].join(',')).toContain(expectedBlock.join(','))
    })

    it('압축을 켜면 압축 여부 바이트가 1이고 데이터는 gzip 이다', async () => {
        const out = await encodeRisuSave(smallDb(), { compression: true })
        expect([...out.slice(0, 9)]).toEqual(HEADER)
        // 첫 블록(root)을 읽는다
        let off = 9
        const names: string[] = []
        const payloads: Record<string, string> = {}
        while (off < out.length) {
            const type = out[off]
            const comp = out[off + 1]
            const nl = out[off + 2]
            const name = new TextDecoder().decode(out.slice(off + 3, off + 3 + nl))
            const len = out[off + 3 + nl] | (out[off + 4 + nl] << 8) | (out[off + 5 + nl] << 16) | (out[off + 6 + nl] * 2 ** 24)
            const body = out.slice(off + 7 + nl, off + 7 + nl + len)
            expect(comp).toBe(1)
            expect(type).toBeGreaterThanOrEqual(0)
            // gzip 매직 1f 8b
            expect(body[0]).toBe(0x1f)
            expect(body[1]).toBe(0x8b)
            names.push(name)
            payloads[name] = new TextDecoder().decode(gunzipSync(body))
            off += 7 + nl + len
        }
        expect(names).toEqual(['root', 'preset', 'modules', 'loadouts', 'plugins', 'pluginStorage', 'a', 'config'])
        expect(payloads.a).toBe('{"chaId":"a"}')
        expect(payloads.config).toBe('{"version":1}')
    })

    it('정수처럼 보이는 캐릭터 id 는 JS 객체 키 순서대로 앞(오름차순)에 온다', async () => {
        const out = await encodeRisuSave(mkdb({ characters: [{ chaId: 'b' }, { chaId: '10' }, { chaId: '2' }] }))
        // 정수 키 2, 10 이 먼저, 그 뒤 root, preset, ..., b, config
        const expected = [
            ...HEADER,
            ...blk(2, 0, '2', '{"chaId":"2"}'),
            ...blk(2, 0, '10', '{"chaId":"10"}'),
            ...blk(1, 0, 'root', '{}'),
            ...blk(4, 0, 'preset', ''),
            ...blk(5, 0, 'modules', ''),
            ...blk(10, 0, 'loadouts', ''),
            ...blk(9, 0, 'plugins', ''),
            ...blk(11, 0, 'pluginStorage', ''),
            ...blk(2, 0, 'b', '{"chaId":"b"}'),
            ...blk(0, 0, 'config', '{"version":1}'),
        ]
        expect([...out]).toEqual(expected)
    })

    it('KV 블록은 kv:<이름> 이름, 타입 12 로 config 앞에 들어간다', async () => {
        const kv = new SaveKVStore()
        kv.set('ns', 'k1', { a: 1 })
        kv.set('ns', '0', 'x')
        const out = await encodeRisuSave(mkdb({ characters: [] }), { kv })
        const content = '{"version":1,"entries":[{"k":"k1","v":{"a":1}},{"k":"0","v":"x"}]}'
        const expected = [
            ...HEADER,
            ...blk(1, 0, 'root', '{}'),
            ...blk(4, 0, 'preset', ''),
            ...blk(5, 0, 'modules', ''),
            ...blk(10, 0, 'loadouts', ''),
            ...blk(9, 0, 'plugins', ''),
            ...blk(11, 0, 'pluginStorage', ''),
            ...blk(12, 0, 'kv:ns', content),
            ...blk(0, 0, 'config', '{"version":1}'),
        ]
        expect([...out]).toEqual(expected)
    })

    it('비어 있는 KV 이름 공간은 블록을 만들지 않는다', async () => {
        const kv = saveKVSourceFromData({ empty: { version: 1, entries: [] }, bad: { version: 1, entries: [{ k: 1, v: 2 } as never] } })
        const out = await encodeRisuSave(mkdb({ characters: [] }), { kv })
        expect(new TextDecoder().decode(out)).not.toContain('kv:')
    })
})

describe('RisuSaveEncoder.set', () => {
    it('root 에 __directory 를 넣고 root 블록은 처음 자리에 둔다. 바뀐 블록만 다시 만든다', async () => {
        const db = smallDb() as unknown as Record<string, any>
        const enc = new RisuSaveEncoder()
        await enc.init(db as unknown as Database)
        db.username = 'v'
        db.botPresets = [{ name: 'changed' }]
        db.characters = [{ chaId: 'a', name: 'ignored-because-not-flagged' }]
        await enc.set(db as unknown as Database, emptyToSave())
        const out = new Uint8Array(enc.encode()!)
        const expected = [
            ...HEADER,
            // set 의 root 는 loadouts/plugins/pluginCustomStorage 를 뺀다
            ...blk(1, 0, 'root', '{"username":"v","__directory":["preset","modules","loadouts","plugins","pluginStorage","a","config"]}'),
            ...blk(4, 0, 'preset', '[{"name":"p"}]'),
            ...blk(5, 0, 'modules', '[]'),
            ...blk(10, 0, 'loadouts', '[]'),
            ...blk(9, 0, 'plugins', '[]'),
            ...blk(11, 0, 'pluginStorage', '{}'),
            ...blk(2, 0, 'a', '{"chaId":"a"}'),
            ...blk(0, 0, 'config', '{"version":1}'),
        ]
        expect([...out]).toEqual(expected)
    })

    it('toSave 에 든 캐릭터와 botPreset 은 다시 인코딩하고, 목록에서 빠진 캐릭터 블록은 지운다', async () => {
        const db = mkdb({
            characters: [{ chaId: 'a' }, { chaId: 'b' }],
            botPresets: [{ name: 'p' }],
            modules: [], loadouts: [], plugins: [], pluginCustomStorage: {},
        }) as unknown as Record<string, any>
        const enc = new RisuSaveEncoder()
        await enc.init(db as unknown as Database)
        db.characters = [{ chaId: 'a', name: 'new' }]
        db.botPresets = [{ name: 'q' }]
        const toSave = emptyToSave()
        toSave.character = ['a', 'b']
        toSave.botPreset = true
        await enc.set(db as unknown as Database, toSave)
        const out = new Uint8Array(enc.encode()!)
        const expected = [
            ...HEADER,
            ...blk(1, 0, 'root', '{"__directory":["preset","modules","loadouts","plugins","pluginStorage","a","config"]}'),
            ...blk(4, 0, 'preset', '[{"name":"q"}]'),
            ...blk(5, 0, 'modules', '[]'),
            ...blk(10, 0, 'loadouts', '[]'),
            ...blk(9, 0, 'plugins', '[]'),
            ...blk(11, 0, 'pluginStorage', '{}'),
            ...blk(2, 0, 'a', '{"chaId":"a","name":"new"}'),
            ...blk(0, 0, 'config', '{"version":1}'),
        ]
        expect([...out]).toEqual(expected)
        // 원본처럼 처리된 id 는 toSave.character 에서 빠지고 남은 것(b)만 남는다
        expect(toSave.character).toEqual(['b'])
    })

    it('새 캐릭터(블록 없음)는 toSave 에 없어도 인코딩하고, 새 이름 블록은 config 뒤에 붙는다', async () => {
        const db = mkdb({ characters: [{ chaId: 'a' }], botPresets: [], modules: [], loadouts: [], plugins: [], pluginCustomStorage: {} }) as unknown as Record<string, any>
        const enc = new RisuSaveEncoder()
        await enc.init(db as unknown as Database)
        db.characters = [{ chaId: 'a' }, { chaId: 'n' }]
        await enc.set(db as unknown as Database, emptyToSave())
        const out = new TextDecoder().decode(new Uint8Array(enc.encode()!))
        expect(out.indexOf('"chaId":"n"')).toBeGreaterThan(out.indexOf('config'))
        expect(out).toContain('"__directory":["preset","modules","loadouts","plugins","pluginStorage","a","config","n"]')
    })

    it('toSave 의 loadouts, plugins, pluginCustomStorage, modules 플래그를 따른다', async () => {
        const db = mkdb({ characters: [], botPresets: [], modules: [], loadouts: [], plugins: [], pluginCustomStorage: {} }) as unknown as Record<string, any>
        const enc = new RisuSaveEncoder()
        await enc.init(db as unknown as Database)
        db.modules = [1]; db.loadouts = [2]; db.plugins = [3]; db.pluginCustomStorage = { z: 4 }
        const toSave = emptyToSave()
        toSave.modules = true; toSave.loadouts = true; toSave.plugins = true; toSave.pluginCustomStorage = true
        await enc.set(db as unknown as Database, toSave)
        const out = new Uint8Array(enc.encode()!)
        const expected = [
            ...HEADER,
            ...blk(1, 0, 'root', '{"__directory":["preset","modules","loadouts","plugins","pluginStorage","config"]}'),
            ...blk(4, 0, 'preset', '[]'),
            ...blk(5, 0, 'modules', '[1]'),
            ...blk(10, 0, 'loadouts', '[2]'),
            ...blk(9, 0, 'plugins', '[3]'),
            ...blk(11, 0, 'pluginStorage', '{"z":4}'),
            ...blk(0, 0, 'config', '{"version":1}'),
        ]
        expect([...out]).toEqual(expected)
    })

    it('toSave.kv 의 이름 공간은 다시 인코딩하고, 비게 된 것은 블록을 지운다', async () => {
        const kv = new SaveKVStore()
        kv.set('a', 'k', 1)
        kv.set('b', 'k', 2)
        const db = mkdb({ characters: [], botPresets: [], modules: [], loadouts: [], plugins: [], pluginCustomStorage: {} }) as unknown as Database
        const enc = new RisuSaveEncoder()
        await enc.init(db, { kv })
        kv.set('a', 'k', 10)
        kv.delete('b', 'k')
        const toSave = emptyToSave()
        toSave.kv = kv.takeDirty()
        await enc.set(db, toSave)
        const out = new TextDecoder().decode(new Uint8Array(enc.encode()!))
        expect(out).toContain('{"version":1,"entries":[{"k":"k","v":10}]}')
        expect(out).not.toContain('kv:b')
        expect(out).toContain('"__directory":["preset","modules","loadouts","plugins","pluginStorage","kv:a","config"]')
    })

    it('config 블록이 없으면(init 전) encode 는 null 을 돌려준다', () => {
        expect(new RisuSaveEncoder().encode()).toBeNull()
    })
})

describe('블록 캐시', () => {
    it('인코더는 만드는 블록마다 캐시에 {type, data, name} 을 쓴다', async () => {
        const cache = new MemCache()
        const enc = new RisuSaveEncoder({ blockCache: cache })
        await enc.init(smallDb())
        expect(cache.items.get('a')).toEqual({ type: RisuSaveType.CHARACTER_WITH_CHAT, data: '{"chaId":"a"}', name: 'a' })
        expect(cache.items.get('config')).toEqual({ type: 0, data: '{"version":1}', name: 'config' })
        expect([...cache.items.keys()].sort()).toEqual(['a', 'config', 'loadouts', 'modules', 'plugins', 'pluginStorage', 'preset', 'root'].sort())
    })

    it('압축을 켜도 캐시에는 압축 전 문자열을 쓴다', async () => {
        const cache = new MemCache()
        const enc = new RisuSaveEncoder({ blockCache: cache })
        await enc.init(smallDb(), { compression: true })
        expect(cache.items.get('preset')?.data).toBe('[{"name":"p"}]')
    })
})

describe('remote 블록', () => {
    const remoteDb = (enable: boolean) => mkdb({
        enableRemoteSaving: enable,
        characters: [{ chaId: 'c1', name: 'one' }],
        botPresets: [], modules: [], loadouts: [], plugins: [], pluginCustomStorage: {},
    })

    it('enableRemoteSaving 이 참이면 캐릭터는 별도 파일로 가고 블록에는 참조(타입 6)가 들어간다', async () => {
        const remote = new MemRemote()
        const enc = new RisuSaveEncoder({ remoteFiles: remote })
        await enc.init(remoteDb(true), { skipRemoteSavingOnCharacters: false })
        expect(new TextDecoder().decode(remote.files.get('remotes/c1.local.bin')!)).toBe('{"chaId":"c1","name":"one"}')
        const out = new Uint8Array(enc.encode()!)
        const ref = blk(6, 0, 'c1', '{"v":1,"type":2,"name":"c1"}')
        expect([...out].join(',')).toContain(ref.join(','))
    })

    it('압축을 켜도 remote 참조 블록은 압축하지 않고 파일은 원문 UTF-8 이다', async () => {
        const remote = new MemRemote()
        const enc = new RisuSaveEncoder({ remoteFiles: remote })
        await enc.init(remoteDb(true), { compression: true, skipRemoteSavingOnCharacters: false })
        const out = new Uint8Array(enc.encode()!)
        const ref = blk(6, 0, 'c1', '{"v":1,"type":2,"name":"c1"}')
        expect([...out].join(',')).toContain(ref.join(','))
        expect(new TextDecoder().decode(remote.files.get('remotes/c1.local.bin')!)).toBe('{"chaId":"c1","name":"one"}')
    })

    it('enableRemoteSaving 이 거짓이면 캐릭터는 파일 안에 그대로 들어간다', async () => {
        const remote = new MemRemote()
        const enc = new RisuSaveEncoder({ remoteFiles: remote })
        await enc.init(remoteDb(false))
        expect(remote.files.size).toBe(0)
        const out = new Uint8Array(enc.encode()!)
        expect([...out].join(',')).toContain(blk(2, 0, 'c1', '{"chaId":"c1","name":"one"}').join(','))
    })

    it('remote:false 이면 켜져 있어도 별도 파일을 쓰지 않는다', async () => {
        const remote = new MemRemote()
        const enc = new RisuSaveEncoder({ remote: false, remoteFiles: remote })
        await enc.init(remoteDb(true))
        expect(remote.files.size).toBe(0)
    })

    it('remoteFiles 가 없으면 별도 파일을 쓰지 않고 인라인으로 만든다', async () => {
        const enc = new RisuSaveEncoder()
        await enc.init(remoteDb(true))
        const out = new Uint8Array(enc.encode()!)
        expect([...out].join(',')).toContain(blk(2, 0, 'c1', '{"chaId":"c1","name":"one"}').join(','))
    })

    it('skipRemoteSaving(기본)이면 파일이 이미 있을 때 다시 쓰지 않는다', async () => {
        const remote = new MemRemote()
        remote.files.set('remotes/c1.local.bin', te.encode('OLD'))
        const enc = new RisuSaveEncoder({ remoteFiles: remote })
        await enc.init(remoteDb(true))
        expect(remote.sets).toEqual([])
        expect(new TextDecoder().decode(remote.files.get('remotes/c1.local.bin')!)).toBe('OLD')
        // 참조 블록은 그대로 들어간다
        const out = new Uint8Array(enc.encode()!)
        expect([...out].join(',')).toContain(blk(6, 0, 'c1', '{"v":1,"type":2,"name":"c1"}').join(','))
    })

    it('skipRemoteSaving(기본)이어도 파일이 없으면 쓴다', async () => {
        const remote = new MemRemote()
        const enc = new RisuSaveEncoder({ remoteFiles: remote })
        await enc.init(remoteDb(true))
        expect(remote.sets).toEqual(['remotes/c1.local.bin'])
    })

    it('존재 확인은 이름마다 한 번이다. 확인한 이름은 이후 파일이 없어도 건너뛴다(원본의 모듈 전역 Set 동작)', async () => {
        const remote = new MemRemote()
        const checked = new Set<string>()
        const e1 = new RisuSaveEncoder({ remoteFiles: remote, checkedRemoteExistence: checked })
        await e1.init(remoteDb(true))
        expect(checked.has('c1')).toBe(true)
        remote.files.clear()
        remote.sets = []
        const e2 = new RisuSaveEncoder({ remoteFiles: remote, checkedRemoteExistence: checked })
        await e2.init(remoteDb(true))
        expect(remote.sets).toEqual([])
        // 집합을 나누지 않으면 다시 확인해서 쓴다
        const e3 = new RisuSaveEncoder({ remoteFiles: remote })
        await e3.init(remoteDb(true))
        expect(remote.sets).toEqual(['remotes/c1.local.bin'])
    })

    it('set 에서도 캐릭터는 remote 로 쓴다', async () => {
        const remote = new MemRemote()
        const db = remoteDb(true) as unknown as Record<string, any>
        const enc = new RisuSaveEncoder({ remoteFiles: remote })
        await enc.init(db as unknown as Database)
        db.characters = [{ chaId: 'c1', name: 'two' }]
        const toSave = emptyToSave()
        toSave.character = ['c1']
        await enc.set(db as unknown as Database, toSave)
        expect(new TextDecoder().decode(remote.files.get('remotes/c1.local.bin')!)).toBe('{"chaId":"c1","name":"two"}')
    })

    it('encodeBlock 의 force 는 enableRemoteSaving 이 거짓이어도 remote 로 쓴다', async () => {
        const remote = new MemRemote()
        const enc = new RisuSaveEncoder({ remoteFiles: remote })
        await enc.init(remoteDb(false))
        const b = await enc.encodeBlock({ compression: false, data: '{"x":1}', type: RisuSaveType.CHARACTER_WITH_CHAT, name: 'f1' }, { remote: 'force' })
        expect(new TextDecoder().decode(remote.files.get('remotes/f1.local.bin')!)).toBe('{"x":1}')
        expect([...b]).toEqual(blk(6, 0, 'f1', '{"v":1,"type":2,"name":"f1"}'))
    })
})

describe('encodeRisuSaveCompressionStream', () => {
    it('머리(0 RISUSAVE 0 9) 뒤에 msgpack 을 gzip 한 데이터가 온다', async () => {
        const out = await encodeRisuSaveCompressionStream({ a: 1 })
        expect([...out.slice(0, 11)]).toEqual([0, 82, 73, 83, 85, 83, 65, 86, 69, 0, 9])
        // msgpack 규격: de 00 01 = 항목 1개인 map16, a1 61 = 문자열 "a", 01 = 정수 1 (인코더의 Packr({ useRecords:false }) 는 객체를 map16 으로 쓴다)
        expect([...gunzipSync(out.slice(11))]).toEqual([0xde, 0x00, 0x01, 0xa1, 0x61, 0x01])
    })
})
