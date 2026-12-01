import { describe, expect, it } from 'vitest'
import * as fflate from 'fflate'
import { ReadableStream } from 'node:stream/web'
import { CharXImporter } from './charxImporter'
import { CharXWriter } from './charxWriter'

const enc = (s: string) => new TextEncoder().encode(s)

// 압축 방식 8(deflate)로 압축 파일을 만든다. 저장(무압축) 방식은 이 읽기가 지원하지 않는다.
function makeZip(files: Record<string, Uint8Array>) {
    const input: Record<string, [Uint8Array, fflate.ZipOptions]> = {}
    for (const [k, v] of Object.entries(files)) input[k] = [v, { level: 6 }]
    return fflate.zipSync(input)
}

function immediateStore() {
    const saved: Uint8Array[] = []
    return {
        saved,
        store: {
            async saveAsset(data: Uint8Array) {
                saved.push(data)
                return `saved/${saved.length}`
            },
        },
    }
}

async function* chunked(data: Uint8Array, size: number) {
    for (let i = 0; i < data.length; i += size) {
        yield data.subarray(i, Math.min(i + size, data.length))
    }
}

describe('CharXImporter 파일 구별', () => {
    it('card.json, module.risum, 그 밖의 파일(에셋)을 구별한다', async () => {
        const { store, saved } = immediateStore()
        const imp = new CharXImporter({ assets: store })
        const zip = makeZip({
            'card.json': enc('{"spec":"chara_card_v3"}'),
            'module.risum': Uint8Array.of(1, 2, 3),
            'assets/emotion/image/happy.png': Uint8Array.of(9, 8, 7),
            'assets/other/audio/a.mp3': Uint8Array.of(5),
            'x_meta/happy.json': enc('{"type":"PNG"}'),
            'sub/card.json': enc('{"no":1}'),
        })
        await imp.parse(zip)
        await imp.done()
        expect(imp.cardData).toBe('{"spec":"chara_card_v3"}')
        expect(Array.from(imp.moduleData!)).toEqual([1, 2, 3])
        // card.json 이 아닌 .json 은 무시되고, 에셋은 파일 이름 -> 저장된 경로로 모인다
        expect(imp.assets).toEqual({
            'assets/emotion/image/happy.png': 'saved/1',
            'assets/other/audio/a.mp3': 'saved/2',
        })
        expect(saved.map(d => Array.from(d))).toEqual([[9, 8, 7], [5]])
        expect(imp.excludedFiles).toEqual([])
        // 다 읽은 파일의 임시 버퍼는 지워진다
        expect(Object.keys(imp.assetBuffers)).toEqual([])
    })

    it('card.json 의 한글을 UTF-8 로 읽는다', async () => {
        const { store } = immediateStore()
        const imp = new CharXImporter({ assets: store })
        await imp.parse(makeZip({ 'card.json': enc('{"name":"한글"}') }))
        await imp.done()
        expect(imp.cardData).toBe('{"name":"한글"}')
    })

    it('card.json 이 없으면 cardData 는 undefined 다', async () => {
        const { store } = immediateStore()
        const imp = new CharXImporter({ assets: store })
        await imp.parse(makeZip({ 'a.png': Uint8Array.of(1) }))
        await imp.done()
        expect(imp.cardData).toBeUndefined()
        expect(imp.moduleData).toBeUndefined()
    })
})

describe('CharXImporter 입력 종류', () => {
    const zip = makeZip({
        'card.json': enc('{"k":"v"}'),
        'assets/a.png': new Uint8Array(3000).map((_, i) => i % 251),
        'module.risum': Uint8Array.of(4, 5, 6),
    })

    it('바이트 전체와 바이트 조각의 비동기 반복은 같은 결과를 낸다', async () => {
        const a = immediateStore()
        const impA = new CharXImporter({ assets: a.store })
        await impA.parse(zip)
        await impA.done()

        const b = immediateStore()
        const impB = new CharXImporter({ assets: b.store })
        await impB.parse(chunked(zip, 7))
        await impB.done()

        expect(impB.cardData).toBe(impA.cardData)
        expect(Array.from(impB.moduleData!)).toEqual(Array.from(impA.moduleData!))
        expect(impB.assets).toEqual(impA.assets)
        expect(b.saved.map(d => Array.from(d))).toEqual(a.saved.map(d => Array.from(d)))
    })

    it('ReadableStream 도 받는다', async () => {
        const { store } = immediateStore()
        const imp = new CharXImporter({ assets: store })
        const stream = new ReadableStream<Uint8Array>({
            start(controller) {
                controller.enqueue(zip.subarray(0, 100))
                controller.enqueue(zip.subarray(100))
                controller.close()
            },
        })
        await imp.parse(stream)
        await imp.done()
        expect(imp.cardData).toBe('{"k":"v"}')
        expect(Object.keys(imp.assets)).toEqual(['assets/a.png'])
    })

    it('JPEG 뒤에 압축 파일이 붙은 형식을 읽는다', async () => {
        const jpeg = Uint8Array.of(0xFF, 0xD8, 1, 2, 3, 4, 5, 6, 7)
        const out: Uint8Array[] = []
        const w = new CharXWriter(
            { write(d) { out.push(Uint8Array.from(d)) }, close() {} },
            { now: () => Date.UTC(2026, 2, 4, 5, 6, 7), timeZone: () => 'UTC', reencodeJpeg: async (i) => i },
        )
        await w.writeJpeg(jpeg)
        await w.write('card.json', '{"j":1}')
        await w.write('assets/a.png', Uint8Array.of(1, 1, 1))
        await w.end()
        const { store } = immediateStore()
        const imp = new CharXImporter({ assets: store })
        await imp.parse(new Uint8Array(Buffer.concat(out)))
        await imp.done()
        expect(imp.cardData).toBe('{"j":1}')
        expect(imp.assets).toEqual({ 'assets/a.png': 'saved/1' })
    })

    it('빈 입력은 아무것도 읽지 않고 끝난다', async () => {
        const { store } = immediateStore()
        const imp = new CharXImporter({ assets: store })
        await imp.parse(new Uint8Array(0))
        await imp.done()
        expect(imp.cardData).toBeUndefined()
        expect(imp.assets).toEqual({})
    })
})

describe('CharXImporter 크기 조건', () => {
    it('원본 식(originalSize ?? 0 < 50MB)대로 크기가 0 인 항목은 시작하지 않는다', async () => {
        const { store, saved } = immediateStore()
        const imp = new CharXImporter({ assets: store })
        await imp.parse(makeZip({
            'empty.png': new Uint8Array(0),
            'a.png': Uint8Array.of(1),
        }))
        await imp.done()
        // originalSize 가 0 이면 `0 ?? ...` 는 0 이라 거짓이다. 시작하지 않아 저장되지 않고 임시 버퍼가 남는다.
        expect(imp.assets).toEqual({ 'a.png': 'saved/1' })
        expect(saved.length).toBe(1)
        expect(Object.keys(imp.assetBuffers)).toEqual(['empty.png'])
    })

    it('50MB 를 넘는 파일은 저장하지 않고 excludedFiles 에 넣는다', async () => {
        const { store, saved } = immediateStore()
        const imp = new CharXImporter({ assets: store })
        const big = new Uint8Array(50 * 1024 * 1024 + 1)
        const zip = fflate.zipSync({ 'big.png': [big, { level: 1 }], 'small.png': [Uint8Array.of(2), { level: 6 }] })
        await imp.parse(zip)
        await imp.done()
        expect(imp.excludedFiles).toEqual(['big.png'])
        expect(imp.assets).toEqual({ 'small.png': 'saved/1' })
        expect(saved.length).toBe(1)
    }, 30000)

    it('정확히 50MB 인 파일은 제외하지 않는다(초과만 제외)', async () => {
        const { store, saved } = immediateStore()
        const imp = new CharXImporter({ assets: store })
        const exact = new Uint8Array(50 * 1024 * 1024)
        const zip = fflate.zipSync({ 'exact.png': [exact, { level: 1 }] })
        await imp.parse(zip)
        await imp.done()
        expect(imp.excludedFiles).toEqual([])
        expect(saved.length).toBe(1)
        expect(saved[0].length).toBe(50 * 1024 * 1024)
    }, 30000)
})

describe('CharXImporter 동시 저장 수 제한', () => {
    it('에셋 저장은 동시에 10개까지만 진행한다', async () => {
        const files: Record<string, Uint8Array> = {}
        for (let i = 0; i < 25; i++) files[`a${i}.png`] = Uint8Array.of(i)
        let inFlight = 0
        let maxInFlight = 0
        let calls = 0
        const pending: Array<() => void> = []
        const imp = new CharXImporter({
            assets: {
                saveAsset(data: Uint8Array) {
                    calls++
                    inFlight++
                    maxInFlight = Math.max(maxInFlight, inFlight)
                    return new Promise<string>(resolve => {
                        pending.push(() => { inFlight--; resolve(`id${data[0]}`) })
                    })
                },
            },
        })
        await imp.parse(makeZip(files))
        const tick = () => new Promise(r => setTimeout(r, 0))
        await tick()
        // 25개를 다 읽었지만 저장은 10개만 시작했다
        expect(calls).toBe(10)
        expect(inFlight).toBe(10)
        const donePromise = imp.done()
        while (pending.length > 0) {
            pending.shift()!()
            await tick()
        }
        await donePromise
        expect(calls).toBe(25)
        expect(maxInFlight).toBe(10)
        expect(Object.keys(imp.assets).length).toBe(25)
        expect(imp.assets['a24.png']).toBe('id24')
    })
})

describe('CharXImporter 완료와 오류', () => {
    it('parse 전에 done 을 부르면 오류다', async () => {
        const { store } = immediateStore()
        const imp = new CharXImporter({ assets: store })
        await expect(imp.done()).rejects.toThrow('parse() must be called before done()')
    })

    it('저장 오류가 하나면 그 오류를 그대로 던진다', async () => {
        const boom = new Error('boom')
        const imp = new CharXImporter({
            assets: { async saveAsset(d: Uint8Array) { if (d[0] === 2) throw boom; return 'ok' } },
        })
        await imp.parse(makeZip({ 'a.png': Uint8Array.of(1), 'b.png': Uint8Array.of(2) }))
        await expect(imp.done()).rejects.toBe(boom)
        // 성공한 것은 남는다
        expect(imp.assets).toEqual({ 'a.png': 'ok' })
    })

    it('저장 오류가 둘 이상이면 AggregateError 로 모은다', async () => {
        const imp = new CharXImporter({
            assets: { async saveAsset(d: Uint8Array) { if (d[0] >= 2) throw new Error(`e${d[0]}`); return 'ok' } },
        })
        await imp.parse(makeZip({ 'a.png': Uint8Array.of(1), 'b.png': Uint8Array.of(2), 'c.png': Uint8Array.of(3) }))
        const err = await imp.done().catch(e => e)
        expect(err).toBeInstanceOf(AggregateError)
        expect(err.message).toBe('Failed to save 2 assets')
        expect(err.errors.map((e: Error) => e.message).sort()).toEqual(['e2', 'e3'])
    })

    it('Error 가 아닌 값을 던져도 Error 로 감싼다', async () => {
        const imp = new CharXImporter({
            assets: { async saveAsset(): Promise<string> { throw 'plain' } },
        })
        await imp.parse(makeZip({ 'a.png': Uint8Array.of(1) }))
        const err = await imp.done().catch(e => e)
        expect(err).toBeInstanceOf(Error)
        expect(err.message).toBe('plain')
    })

    it('에셋이 없으면 done 이 바로 끝난다', async () => {
        const { store } = immediateStore()
        const imp = new CharXImporter({ assets: store })
        await imp.parse(makeZip({ 'card.json': enc('{}') }))
        await expect(imp.done()).resolves.toBeUndefined()
    })
})

describe('CharXImporter 진행 표시', () => {
    it('alertInfo 가 참이면 저장이 하나 끝날 때마다 wait 를 알린다', async () => {
        const events: Array<{ type: string, msg: string }> = []
        const { store } = immediateStore()
        const imp = new CharXImporter({ assets: store, progress: { set: (d) => { events.push({ type: d.type, msg: d.msg }) } } })
        imp.alertInfo = true
        await imp.parse(makeZip({ 'a.png': Uint8Array.of(1), 'b.png': Uint8Array.of(2) }))
        await imp.done()
        expect(events).toEqual([
            { type: 'wait', msg: 'Loading... (Saving Assets 1/2)' },
            { type: 'wait', msg: 'Loading... (Saving Assets 2/2)' },
        ])
    })

    it('alertInfo 가 거짓(기본)이면 알리지 않는다', async () => {
        const events: unknown[] = []
        const { store } = immediateStore()
        const imp = new CharXImporter({ assets: store, progress: { set: (d) => { events.push(d) } } })
        expect(imp.alertInfo).toBe(false)
        await imp.parse(makeZip({ 'a.png': Uint8Array.of(1) }))
        await imp.done()
        expect(events).toEqual([])
    })
})
