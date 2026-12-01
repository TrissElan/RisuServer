import { describe, expect, it } from 'vitest'
import { decodeRPack, encodeRPack } from '../../shared/rpack'
import type { RisuModule } from '../../domain/module'
import {
    applyRisumLowLevelAccessAnswer,
    encodeRisum,
    finalizeRisumModule,
    getModuleImportKind,
    getRisumFileName,
    importModuleJson,
    parseRisum,
    readRisum,
    saveRisumAssets,
} from './moduleFile'

// 원본에는 모듈 파일 시험이 없다. 기대값은 원본 코드(modules.ts)를 따라 손으로 구했다.
const idDeps = () => {
    let n = 0
    return { newId: () => `id-${++n}` }
}
const lorebookStub = {
    convertExternalLorebook: (entries: { [key: string]: any }) =>
        Object.keys(entries).map((k) => ({ key: k, content: entries[k].content })) as any,
}
const jsonBytes = (v: unknown) => new TextEncoder().encode(JSON.stringify(v))

// 머리(111, 0, 길이 4바이트 LE, 본문), 에셋마다 (1, 길이 4바이트 LE, 데이터), 끝 0 을 손으로 나눠 읽는다
function splitRisum(buf: Uint8Array) {
    const b = Buffer.from(buf)
    expect(b[0]).toBe(111)
    expect(b[1]).toBe(0)
    const mainLen = b.readUInt32LE(2)
    const main = b.subarray(6, 6 + mainLen)
    let pos = 6 + mainLen
    const assets: Buffer[] = []
    while (b[pos] === 1) {
        const len = b.readUInt32LE(pos + 1)
        assets.push(b.subarray(pos + 5, pos + 5 + len))
        pos += 5 + len
    }
    expect(b[pos]).toBe(0)
    expect(pos + 1).toBe(b.length)
    return { main, assets }
}

const baseModule = (): RisuModule => ({ name: 'm', description: 'd', id: 'i' })

describe('encodeRisum', () => {
    it('에셋이 없으면 머리 + rpack 본문 + 끝 0 이고, 본문은 들여쓰기 2칸 JSON 이며 assets: [] 가 붙는다', async () => {
        const out = await encodeRisum(baseModule(), {
            readImage: async () => { throw new Error('호출되면 안 된다') },
            compressImage: async (d) => d,
        })
        const { main, assets } = splitRisum(out)
        expect(assets.length).toBe(0)
        const text = Buffer.from(await decodeRPack(main)).toString('utf-8')
        expect(text).toBe(
            '{\n  "module": {\n    "name": "m",\n    "description": "d",\n    "id": "i",\n    "assets": []\n  },\n  "type": "risuModule"\n}'
        )
        // 본문은 rpack 으로 싼 바이트다(그대로는 JSON 이 아니다)
        expect(Buffer.from(main).toString('utf-8')).not.toBe(text)
        expect(Buffer.from(await encodeRPack(Buffer.from(text, 'utf-8')))).toEqual(Buffer.from(main))
    })

    it('에셋 경로는 비우고 이름·종류는 남기며, 입력 모듈은 바꾸지 않는다', async () => {
        const m: RisuModule = { ...baseModule(), assets: [['a', 'assets/x.png', 'png'], ['b', 'assets/y.png', 'png']] }
        const out = await encodeRisum(m, {
            readImage: async () => new Uint8Array([1]),
            compressImage: async (d) => d,
        })
        const { main } = splitRisum(out)
        const parsed = JSON.parse(Buffer.from(await decodeRPack(main)).toString('utf-8'))
        expect(parsed.module.assets).toEqual([['a', '', 'png'], ['b', '', 'png']])
        expect(m.assets).toEqual([['a', 'assets/x.png', 'png'], ['b', 'assets/y.png', 'png']])
    })

    it('에셋마다 표시 1, 길이, rpack(압축 결과) 순으로 쓰고, 없는 에셋은 빈 바이트로 압축 함수에 넘긴다', async () => {
        const m: RisuModule = { ...baseModule(), assets: [['a', 'p1', 'png'], ['b', 'p-missing', 'png'], ['c', 'p3', 'png']] }
        const store: Record<string, Uint8Array | null | undefined> = {
            p1: new Uint8Array([10, 20, 30]),
            'p-missing': undefined,
            p3: null,
        }
        const seen: number[][] = []
        const out = await encodeRisum(m, {
            readImage: async (p) => store[p],
            compressImage: async (d) => { seen.push([...d]); return new Uint8Array([...d, 99]) },
        })
        expect(seen).toEqual([[10, 20, 30], [], []])
        const { assets } = splitRisum(out)
        expect(assets.length).toBe(3)
        expect([...await decodeRPack(assets[0])]).toEqual([10, 20, 30, 99])
        expect([...await decodeRPack(assets[1])]).toEqual([99])
        expect([...await decodeRPack(assets[2])]).toEqual([99])
    })

    it('압축 결과가 빈 바이트면 길이 0 인 에셋 덩어리가 된다', async () => {
        const m: RisuModule = { ...baseModule(), assets: [['a', 'p', 'png']] }
        const out = await encodeRisum(m, { readImage: async () => null, compressImage: async (d) => d })
        const { assets } = splitRisum(out)
        expect(assets.length).toBe(1)
        expect(assets[0].length).toBe(0)
    })

    it('파일 이름은 모듈 이름 + .risum', () => {
        expect(getRisumFileName('내 모듈')).toBe('내 모듈.risum')
    })
})

describe('readRisum', () => {
    const saver = () => {
        const saved: number[][] = []
        return {
            saved,
            saveAsset: async (d: Uint8Array) => { saved.push([...d]); return `assets/${saved.length}.png` },
            sleep: async () => {},
            ...idDeps(),
        }
    }

    it('만든 뒤 읽으면 같은 모듈이 나오고 id 는 새로 받고 에셋 경로는 저장된 경로가 된다', async () => {
        const m: RisuModule = {
            name: '모듈', description: '설명 😀', id: 'old', cjs: 'x', hideIcon: true,
            lorebook: [{ key: 'k', comment: 'c', content: 'v', mode: 'normal', insertorder: 1, alwaysActive: false, secondkey: '', selective: false } as any],
            assets: [['a', 'p1', 'png'], ['b', 'p2', 'jpg']],
        }
        const data: Record<string, Uint8Array> = { p1: new Uint8Array([1, 2, 3]), p2: new Uint8Array([4]) }
        const bytes = await encodeRisum(m, { readImage: async (p) => data[p], compressImage: async (d) => d })
        const deps = saver()
        const res = await readRisum(bytes, deps)
        expect(res).toBeDefined()
        expect(deps.saved.map((x) => x.join(','))).toEqual(['1,2,3', '4'])
        expect(res!.module).toEqual({ ...m, id: 'id-1', assets: [['a', 'assets/1.png', 'png'], ['b', 'assets/2.png', 'jpg']] })
        expect(res!.needsLowLevelAccessConfirm).toBe(false)
    })

    it('mcp 는 지우고 lowLevelAccess 가 참이면 확인이 필요하다고 표시한다', async () => {
        const m: RisuModule = { ...baseModule(), lowLevelAccess: true, mcp: { url: 'http://x' } }
        const bytes = await encodeRisum(m, { readImage: async () => null, compressImage: async (d) => d })
        const res = await readRisum(bytes, saver())
        expect(res!.module.mcp).toBeUndefined()
        expect('mcp' in res!.module).toBe(false)
        expect(res!.needsLowLevelAccessConfirm).toBe(true)
        expect(res!.module.lowLevelAccess).toBe(true)
    })

    it('확인 거절이면 lowLevelAccess 를 거짓으로, 승인이면 그대로 둔다', () => {
        const a = applyRisumLowLevelAccessAnswer({ ...baseModule(), lowLevelAccess: true }, false)
        expect(a.lowLevelAccess).toBe(false)
        const b = applyRisumLowLevelAccessAnswer({ ...baseModule(), lowLevelAccess: true }, true)
        expect(b.lowLevelAccess).toBe(true)
        const c = applyRisumLowLevelAccessAnswer(baseModule(), false)
        expect('lowLevelAccess' in c).toBe(false)
    })

    it('finalizeRisumModule: lowLevelAccess 가 없거나 거짓이면 확인이 필요 없다', () => {
        expect(finalizeRisumModule(baseModule(), idDeps()).needsLowLevelAccessConfirm).toBe(false)
        expect(finalizeRisumModule({ ...baseModule(), lowLevelAccess: false }, idDeps()).needsLowLevelAccessConfirm).toBe(false)
    })

    async function makeFile(mainObj: unknown, assetChunks: Uint8Array[] = [], opts: { magic?: number, version?: number, end?: boolean } = {}) {
        const main = await encodeRPack(Buffer.from(JSON.stringify(mainObj), 'utf-8'))
        const parts: number[] = [opts.magic ?? 111, opts.version ?? 0]
        const len = Buffer.alloc(4); len.writeUInt32LE(main.length)
        const all = [Buffer.from(parts), len, Buffer.from(main)]
        for (const c of assetChunks) {
            const l = Buffer.alloc(4); l.writeUInt32LE(c.length)
            all.push(Buffer.from([1]), l, Buffer.from(c))
        }
        if (opts.end !== false) all.push(Buffer.from([0]))
        return new Uint8Array(Buffer.concat(all))
    }

    it('머리 바이트가 틀리면 undefined', async () => {
        const good = { type: 'risuModule', module: baseModule() }
        expect(await readRisum(await makeFile(good, [], { magic: 110 }), saver())).toBeUndefined()
        expect(await readRisum(await makeFile(good, [], { version: 1 }), saver())).toBeUndefined()
    })

    it('본문 종류가 risuModule 이 아니면 undefined', async () => {
        expect(await readRisum(await makeFile({ type: 'other', module: baseModule() }), saver())).toBeUndefined()
    })

    it('에셋 표시가 0 도 1 도 아니면 undefined 이고 아무것도 저장하지 않는다', async () => {
        const f = await makeFile({ type: 'risuModule', module: { ...baseModule(), assets: [['a', '', 'png']] } }, [await encodeRPack(new Uint8Array([1]))])
        const broken = Buffer.from(f)
        broken[broken.length - 1] = 2
        const deps = saver()
        expect(await readRisum(new Uint8Array(broken), deps)).toBeUndefined()
        expect(deps.saved.length).toBe(0)
    })

    it('빈 파일, 1바이트 파일은 버퍼 범위 오류를 던진다', async () => {
        await expect(readRisum(new Uint8Array(0), saver())).rejects.toThrow(RangeError)
        await expect(readRisum(new Uint8Array([111]), saver())).rejects.toThrow(RangeError)
        await expect(readRisum(new Uint8Array([111, 0]), saver())).rejects.toThrow(RangeError)
        await expect(readRisum(new Uint8Array([111, 0, 5, 0, 0]), saver())).rejects.toThrow(RangeError)
    })

    it('본문이 JSON 이 아니면 던진다', async () => {
        const main = await encodeRPack(Buffer.from('not json'))
        const len = Buffer.alloc(4); len.writeUInt32LE(main.length)
        const f = Buffer.concat([Buffer.from([111, 0]), len, Buffer.from(main), Buffer.from([0])])
        await expect(readRisum(new Uint8Array(f), saver())).rejects.toThrow(SyntaxError)
    })

    it('끝 표시 0 이 없으면 던진다', async () => {
        const f = await makeFile({ type: 'risuModule', module: baseModule() }, [], { end: false })
        await expect(readRisum(f, saver())).rejects.toThrow(RangeError)
    })

    it('본문 길이가 파일보다 길어도 가능한 만큼만 읽고 이어서 읽다 던진다', async () => {
        const f = await makeFile({ type: 'risuModule', module: baseModule() })
        const cut = f.subarray(0, f.length - 3)
        await expect(readRisum(new Uint8Array(cut), saver())).rejects.toThrow()
    })

    it('Buffer 의 일부 구간(byteOffset 이 있는 Uint8Array)도 읽는다', async () => {
        const f = await makeFile({ type: 'risuModule', module: baseModule() })
        const padded = new Uint8Array(f.length + 5)
        padded.set(f, 3)
        const res = await readRisum(padded.subarray(3, 3 + f.length), saver())
        expect(res!.module.name).toBe('m')
    })

    it('모듈에 module 키가 없으면 TypeError', async () => {
        const f = await makeFile({ type: 'risuModule' })
        await expect(parseRisum(f)).rejects.toThrow(TypeError)
    })
})

describe('saveRisumAssets (동시 저장 10개, 5000ms 간격 3번 재시도)', () => {
    // 저장 함수는 rpack 을 푼 바이트를 받는다. 푼 결과가 [i] 가 되도록 [i] 를 rpack 으로 싸 둔다
    const makeParsed = async (n: number) => ({
        module: { ...baseModule(), assets: Array.from({ length: n }, (_, i) => [`a${i}`, '', 'png'] as [string, string, string]) } as RisuModule,
        assetData: await Promise.all(Array.from({ length: n }, (_, i) => encodeRPack(new Uint8Array([i])))),
    })

    it('동시에 저장하는 수는 10개를 넘지 않고 10개까지 찬다', async () => {
        const parsed = await makeParsed(25)
        let running = 0
        let maxRunning = 0
        await saveRisumAssets(parsed, {
            saveAsset: async (d) => {
                running++
                maxRunning = Math.max(maxRunning, running)
                await new Promise((r) => setTimeout(r, 5))
                running--
                return `p${d[0]}`
            },
            sleep: async () => { throw new Error('재시도 없어야 한다') },
        })
        expect(maxRunning).toBe(10)
        expect(parsed.module.assets!.map((a) => a[1])).toEqual(Array.from({ length: 25 }, (_, i) => `p${i}`))
    })

    it('실패한 것만 5000ms 쉬고 다시 저장한다', async () => {
        const parsed = await makeParsed(3)
        const attempts: Record<number, number> = {}
        const sleeps: number[] = []
        await saveRisumAssets(parsed, {
            saveAsset: async (d) => {
                attempts[d[0]] = (attempts[d[0]] ?? 0) + 1
                if (d[0] === 1 && attempts[1] <= 2) throw new Error('fail')
                return `p${d[0]}`
            },
            sleep: async (ms) => { sleeps.push(ms) },
        })
        expect(attempts).toEqual({ 0: 1, 1: 3, 2: 1 })
        expect(sleeps).toEqual([5000, 5000])
        expect(parsed.module.assets!.map((a) => a[1])).toEqual(['p0', 'p1', 'p2'])
    })

    it('끝내 실패하면 처음 1번 + 재시도 3번 해보고 Failed to save N assets 를 던진다', async () => {
        const parsed = await makeParsed(2)
        let calls = 0
        const sleeps: number[] = []
        await expect(saveRisumAssets(parsed, {
            saveAsset: async (d) => { calls++; if (d[0] === 0) throw new Error('x'); return 'ok' },
            sleep: async (ms) => { sleeps.push(ms) },
        })).rejects.toThrow('Failed to save 1 assets')
        expect(calls).toBe(1 + 4) // 에셋 1은 한 번, 에셋 0은 4번(처음 + 재시도 3)
        expect(sleeps).toEqual([5000, 5000, 5000])
    })

    it('에셋 덩어리가 모듈의 assets 보다 많으면 메타데이터 없음으로 실패 처리한다', async () => {
        const parsed = { module: { ...baseModule() } as RisuModule, assetData: [new Uint8Array([1])] }
        let saved = 0
        await expect(saveRisumAssets(parsed, {
            saveAsset: async () => { saved++; return 'x' },
            sleep: async () => {},
        })).rejects.toThrow('Failed to save 1 assets')
        expect(saved).toBe(0)
    })

    it('에셋이 하나도 없으면 아무것도 하지 않는다', async () => {
        await saveRisumAssets({ module: baseModule(), assetData: [] }, {
            saveAsset: async () => { throw new Error('x') },
            sleep: async () => { throw new Error('x') },
        })
    })

    it('진행 표시 함수는 한 건이 끝날 때마다 (끝난 수, 전체 수)로 불린다', async () => {
        const parsed = await makeParsed(2)
        const log: string[] = []
        await saveRisumAssets(parsed, {
            saveAsset: async () => 'x',
            sleep: async () => {},
            onProgress: (c, t) => log.push(`${c}/${t}`),
        })
        expect(log).toEqual(['1/2', '2/2'])
    })
})

describe('importModuleJson', () => {
    it('risuModule: 새 id, mcp 삭제, lowLevelAccess 이면 확인 필요', () => {
        const r = importModuleJson(jsonBytes({ type: 'risuModule', name: 'n', id: 'old', mcp: { url: 'u' }, lowLevelAccess: true }), { ...idDeps(), ...lorebookStub })
        expect(r).toEqual({
            kind: 'module',
            module: { type: 'risuModule', name: 'n', id: 'id-1', lowLevelAccess: true },
            needsLowLevelAccessConfirm: true,
        })
    })

    it('risuModule: lowLevelAccess 가 없으면 확인이 필요 없다', () => {
        const r = importModuleJson(jsonBytes({ type: 'risuModule', name: 'n', id: 'old' }), { ...idDeps(), ...lorebookStub })
        expect(r.kind === 'module' && r.needsLowLevelAccessConfirm).toBe(false)
    })

    it('risuModule: 이름이나 id 가 비면 noData 이고 알림은 alertError(error)', () => {
        const d = { ...idDeps(), ...lorebookStub }
        expect(importModuleJson(jsonBytes({ type: 'risuModule', name: '', id: 'x' }), d)).toEqual({ kind: 'noData', alert: 'error' })
        expect(importModuleJson(jsonBytes({ type: 'risuModule', name: 'x' }), d)).toEqual({ kind: 'noData', alert: 'error' })
        // 이름이 없으면 lowLevelAccess 가 참이어도 확인창 전에 끝난다(modules.ts:301-306)
        expect(importModuleJson(jsonBytes({ type: 'risuModule', id: 'x' }), d)).toEqual({ kind: 'noData', alert: 'error' })
        expect(importModuleJson(jsonBytes({ type: 'risuModule', id: 'x', lowLevelAccess: true }), d)).toEqual({ kind: 'noData', alert: 'error' })
    })

    it('risu 로어북(data 가 배열)은 모듈로 바꾼다. 이름·설명이 비면 기본 문구', () => {
        const lores = [{ key: 'a' }]
        const r = importModuleJson(jsonBytes({ type: 'risu', data: lores }), { ...idDeps(), ...lorebookStub })
        expect(r).toEqual({
            kind: 'module',
            module: { name: 'Imported Lorebook', description: 'Converted from risu lorebook', lorebook: lores, id: 'id-1' },
            needsLowLevelAccessConfirm: false,
        })
        const r2 = importModuleJson(jsonBytes({ type: 'risu', name: 'N', description: 'D', data: lores }), { ...idDeps(), ...lorebookStub })
        expect(r2.kind === 'module' && r2.module.name).toBe('N')
        expect(r2.kind === 'module' && r2.module.description).toBe('D')
    })

    it('type 이 risu 라도 data 가 배열이 아니면(HypaV3 내보내기) 로어북이 아니다', () => {
        const d = { ...idDeps(), ...lorebookStub }
        expect(importModuleJson(jsonBytes({ type: 'risu', ver: 1, data: { name: 'HypaV3' } }), d)).toEqual({ kind: 'noData', alert: 'normal' })
    })

    it('entries 가 있으면 외부 로어북 변환 함수를 거친다. 빈 객체도 진짜 값이므로 변환한다', () => {
        const seen: unknown[] = []
        const d = { ...idDeps(), convertExternalLorebook: (e: any) => { seen.push(e); return [{ key: 'z' }] as any } }
        const r = importModuleJson(jsonBytes({ entries: { 0: { content: 'c' } } }), d)
        expect(seen).toEqual([{ 0: { content: 'c' } }])
        expect(r).toEqual({
            kind: 'module',
            module: { name: 'Imported Lorebook', description: 'Converted from external lorebook', lorebook: [{ key: 'z' }], id: 'id-1' },
            needsLowLevelAccessConfirm: false,
        })
        const r2 = importModuleJson(jsonBytes({ entries: {} }), d)
        expect(r2.kind).toBe('module')
    })

    it('regex 는 data 가 있어야 모듈이 된다', () => {
        const d = { ...idDeps(), ...lorebookStub }
        const r = importModuleJson(jsonBytes({ type: 'regex', data: [{ in: 'a' }] }), d)
        expect(r).toEqual({
            kind: 'module',
            module: { name: 'Imported Regex', description: 'Converted from risu regex', regex: [{ in: 'a' }], id: 'id-1' },
            needsLowLevelAccessConfirm: false,
        })
        expect(importModuleJson(jsonBytes({ type: 'regex' }), d)).toEqual({ kind: 'noData', alert: 'normal' })
    })

    it('JSON 이 아니거나 null 이거나 변환 중 오류가 나면 noData 이고 알림은 alertNormal(normal)', () => {
        const d = { ...idDeps(), ...lorebookStub }
        expect(importModuleJson(new TextEncoder().encode('{broken'), d)).toEqual({ kind: 'noData', alert: 'normal' })
        expect(importModuleJson(new Uint8Array(0), d)).toEqual({ kind: 'noData', alert: 'normal' })
        expect(importModuleJson(jsonBytes(null), d)).toEqual({ kind: 'noData', alert: 'normal' })
        expect(importModuleJson(jsonBytes(5), d)).toEqual({ kind: 'noData', alert: 'normal' })
        const thrower = { ...idDeps(), convertExternalLorebook: () => { throw new Error('x') } }
        expect(importModuleJson(jsonBytes({ entries: { a: {} } }), thrower)).toEqual({ kind: 'noData', alert: 'normal' })
    })

    it('문자열 JSON 은 어느 갈래에도 맞지 않아 alertNormal(normal)', () => {
        const d = { ...idDeps(), ...lorebookStub }
        expect(importModuleJson(jsonBytes('risuModule'), d)).toEqual({ kind: 'noData', alert: 'normal' })
    })

    it('배열 JSON: [].entries 는 Array.prototype.entries 함수라 참이므로 entries 갈래를 탄다(원본 modules.ts:333). 알림 없이 빈 로어북 모듈이 된다', () => {
        const seen: unknown[] = []
        const d = { ...idDeps(), convertExternalLorebook: (e: any) => { seen.push(e); return [] as any } }
        const r = importModuleJson(jsonBytes([]), d)
        expect(typeof seen[0]).toBe('function')
        expect(r).toEqual({
            kind: 'module',
            module: { name: 'Imported Lorebook', description: 'Converted from external lorebook', lorebook: [], id: 'id-1' },
            needsLowLevelAccessConfirm: false,
        })
    })

    it('깨진 UTF-8 이름은 npm buffer 규칙대로 U+FFFD 두 개가 된다 (원본 modules.ts:299 의 브라우저 Buffer)', () => {
        // 'M', E3, 81, 'N': E3 은 3바이트 시작인데 셋째 바이트가 N 이라 U+FFFD 하나, 81 은 홀로 있는 이어짐 바이트라 U+FFFD 하나
        const cat = (...parts: (string | number[])[]) => new Uint8Array(parts.flatMap((p) => typeof p === 'string' ? Array.from(new TextEncoder().encode(p)) : p))
        const data = cat('{"type":"risuModule","name":"M', [0xe3, 0x81], 'N","id":"x"}')
        const r = importModuleJson(data, { ...idDeps(), ...lorebookStub })
        expect(r.kind === 'module' && r.module.name).toBe('M\uFFFD\uFFFDN')
    })

    it('UTF-8 한글·대리 쌍 이름을 그대로 둔다', () => {
        const r = importModuleJson(jsonBytes({ type: 'risuModule', name: '모듈😀', id: 'x' }), { ...idDeps(), ...lorebookStub })
        expect(r.kind === 'module' && r.module.name).toBe('모듈😀')
    })
})

describe('parseRisum 이 끝을 넘어 읽을 때 (원본 modules.ts:128-132 의 npm buffer 오류)', () => {
    it('길이 4바이트가 모자라면 readUInt32LE 오류', async () => {
        await expect(parseRisum(new Uint8Array([111, 0, 10, 0]))).rejects.toMatchObject({ name: 'RangeError', message: 'Trying to access beyond buffer length' })
    })
    it('버전 바이트가 없으면 readUInt8 오류', async () => {
        await expect(parseRisum(new Uint8Array([111]))).rejects.toMatchObject({ name: 'RangeError', message: 'Trying to access beyond buffer length' })
    })
})

describe('getModuleImportKind', () => {
    it('파일 이름 끝으로 갈래를 정한다', () => {
        expect(getModuleImportKind('a.charx')).toBe('charx')
        expect(getModuleImportKind('a.risum')).toBe('risum')
        expect(getModuleImportKind('a.json')).toBe('json')
        expect(getModuleImportKind('a.lorebook')).toBe('json')
        expect(getModuleImportKind('a.RISUM')).toBe('json')
    })
})
