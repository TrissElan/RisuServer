import { crc32 as zlibCrc32 } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { AppendableBuffer } from './appendableBuffer'
import { PngChunk, type PngByteWriter } from './chunk'

// ---- 테스트용 PNG 조립 도구 (원본 코드를 쓰지 않고 PNG 규격대로 따로 만든다) ----
const SIGNATURE = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

function u32be(n: number): Uint8Array {
    return new Uint8Array([(n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff])
}

function chunk(type: string, data: Uint8Array): Uint8Array {
    const typeBytes = new TextEncoder().encode(type)
    const body = Buffer.concat([typeBytes, data])
    return new Uint8Array(Buffer.concat([u32be(data.length), body, u32be(zlibCrc32(body))]))
}

function textChunk(key: string, value: string): Uint8Array {
    return chunk('tEXt', new Uint8Array(Buffer.concat([Buffer.from(key), Buffer.from([0]), Buffer.from(value)])))
}

function join(...parts: Uint8Array[]): Uint8Array {
    return new Uint8Array(Buffer.concat(parts))
}

const IHDR = chunk('IHDR', new Uint8Array([0, 0, 0, 1, 0, 0, 0, 1, 8, 2, 0, 0, 0]))
const IDAT = chunk('IDAT', new Uint8Array([0x78, 0x9c, 0x63, 0x60, 0x60, 0x60, 0x00, 0x00, 0x00, 0x04, 0x00, 0x01]))
const IEND = chunk('IEND', new Uint8Array(0))

// 큰 배열은 toEqual 이 느리므로(300000바이트에 약 800ms) 길이와 Buffer.compare 로 비교한다.
function expectSameBytes(actual: Uint8Array | null | undefined, expected: Uint8Array) {
    expect(actual).not.toBeNull()
    expect(actual).not.toBeUndefined()
    expect(actual!.length).toBe(expected.length)
    expect(Buffer.compare(actual!, expected)).toBe(0)
}

function collector():PngByteWriter & { bytes(): Uint8Array, closed: boolean } {
    const parts: Uint8Array[] = []
    const w = {
        closed: false,
        async write(data: Uint8Array) { parts.push(new Uint8Array(data)) },
        async close() { await Promise.resolve(); w.closed = true },
        bytes() { return join(...parts) },
    }
    return w
}

async function* pieces(data: Uint8Array, size: number): AsyncGenerator<Uint8Array> {
    for (let i = 0; i < data.length; i += size) {
        yield data.slice(i, i + size)
    }
}

async function collect(gen: AsyncGenerator<{ key: string, value: string } | AppendableBuffer, null>) {
    const texts: { key: string, value: string }[] = []
    let trimmed: Uint8Array | null = null
    for await (const item of gen) {
        if (item instanceof AppendableBuffer) {
            trimmed = item.buffer
        } else {
            texts.push(item)
        }
    }
    return { texts, trimmed }
}

describe('테스트 도구 자체 확인', () => {
    it('IEND 청크는 PNG 규격의 고정 바이트다', () => {
        // 길이 0, 'IEND', CRC AE 42 60 82
        expect(Array.from(IEND)).toEqual([0, 0, 0, 0, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82])
    })
})

describe('PngChunk.read', () => {
    it('원하는 키의 tEXt 값만 읽는다', () => {
        const png = join(SIGNATURE, IHDR, textChunk('chara', 'abc'), textChunk('other', 'zzz'), IDAT, IEND)
        expect(PngChunk.read(png, ['chara'])).toEqual({ chara: 'abc' })
        expect(PngChunk.read(png, ['chara', 'other'])).toEqual({ chara: 'abc', other: 'zzz' })
        expect(PngChunk.read(png, ['nope'])).toEqual({})
    })

    it('같은 키가 둘이면 나중 것이 이긴다', () => {
        const png = join(SIGNATURE, IHDR, textChunk('chara', 'one'), textChunk('chara', 'two'), IEND)
        expect(PngChunk.read(png, ['chara'])).toEqual({ chara: 'two' })
    })

    it('값에 한글·널 이후 내용도 UTF-8 로 읽는다', () => {
        const png = join(SIGNATURE, IHDR, textChunk('ccv3', '한글 값'), IEND)
        expect(PngChunk.read(png, ['ccv3'])).toEqual({ ccv3: '한글 값' })
    })

    it('checkCrc: 맞으면 통과, 틀리면 던진다', () => {
        const good = join(SIGNATURE, IHDR, textChunk('chara', 'abc'), IEND)
        expect(PngChunk.read(good, ['chara'], { checkCrc: true })).toEqual({ chara: 'abc' })
        const bad = new Uint8Array(good)
        // 'chara' 청크 값 바이트 하나를 바꾼다. 위치: 서명 8 + IHDR 25 + 길이/타입 8 + 'chara\0' 6 = 47
        bad[47] ^= 0xff
        expect(() => PngChunk.read(bad, ['chara'], { checkCrc: true })).toThrow('crc check failed')
        // checkCrc 가 꺼져 있으면 내용만 달라진 채 읽힌다
        expect(PngChunk.read(bad, ['chara']).chara).not.toBe('abc')
    })

    it('tEXt 가 없으면 {}', () => {
        expect(PngChunk.read(join(SIGNATURE, IHDR, IDAT, IEND), ['chara'])).toEqual({})
    })

    it('서명뿐인 입력은 {}', () => {
        expect(PngChunk.read(SIGNATURE, ['chara'])).toEqual({})
    })
})

describe('PngChunk.trim', () => {
    it('모든 tEXt 를 빼고, 서명은 넣지 않으며, IEND 는 두 번 나오고 뒤 내용이 이어진다 (원본 동작 그대로)', () => {
        // 원본 코드를 따라간 값: 출력 = IHDR + IDAT + IEND(루프 안) + data.slice(IEND 시작..끝) = IEND + 뒤 바이트
        const tail = new Uint8Array([1, 2, 3])
        const png = join(SIGNATURE, IHDR, textChunk('chara', 'abc'), IDAT, textChunk('x', 'y'), IEND, tail)
        expect(Array.from(PngChunk.trim(png))).toEqual(Array.from(join(IHDR, IDAT, IEND, IEND, tail)))
    })

    it('IEND 가 없으면 끝까지 돌고 마지막에 빈 조각이 붙는다', () => {
        const png = join(SIGNATURE, IHDR, textChunk('chara', 'abc'), IDAT)
        expect(Array.from(PngChunk.trim(png))).toEqual(Array.from(join(IHDR, IDAT)))
    })
})

describe('PngChunk.write', () => {
    it('기존 tEXt 를 모두 지우고 새 tEXt 를 키 순서대로 넣은 뒤 IEND 를 만든다', async () => {
        const png = join(SIGNATURE, IHDR, textChunk('Comment', 'old'), IDAT, textChunk('chara', 'old'), IEND)
        const out = await PngChunk.write(png, { chara: 'new', ccv3: '한글' })
        expect(Array.from(out as Uint8Array)).toEqual(Array.from(join(SIGNATURE, IHDR, IDAT, textChunk('chara', 'new'), textChunk('ccv3', '한글'), IEND)))
    })

    it('writer 를 주면 거기에 쓰고 닫고 undefined 를 돌려준다', async () => {
        const png = join(SIGNATURE, IHDR, IDAT, IEND)
        const w = collector()
        const ret = await PngChunk.write(png, { chara: 'v' }, { writer: w })
        expect(ret).toBeUndefined()
        expect(w.closed).toBe(true)
        expect(w.bytes()).toEqual(join(SIGNATURE, IHDR, IDAT, textChunk('chara', 'v'), IEND))
    })

    it('chunks 가 비어 있으면 tEXt 만 빠진다', async () => {
        const png = join(SIGNATURE, IHDR, textChunk('a', 'b'), IDAT, IEND)
        expect(Array.from((await PngChunk.write(png, {})) as Uint8Array)).toEqual(Array.from(join(SIGNATURE, IHDR, IDAT, IEND)))
    })

    it('쓴 결과를 read 로 다시 읽으면 같은 값 (CRC 포함)', async () => {
        const png = join(SIGNATURE, IHDR, IDAT, IEND)
        const out = await PngChunk.write(png, { chara: 'x'.repeat(300) }) as Uint8Array
        expect(PngChunk.read(out, ['chara'], { checkCrc: true })).toEqual({ chara: 'x'.repeat(300) })
    })
})

describe('PngChunk.streamWriter (고친 결함: 기존 tEXt 앞부분 잘림)', () => {
    async function run(png: Uint8Array, entries: [string, string | Uint8Array][]) {
        const w = collector()
        const s = new PngChunk.streamWriter(png, w)
        await s.init()
        for (const [k, v] of entries) {
            await s.write(k, v)
        }
        await s.end()
        return w
    }

    it('ccv3/chara 가 아닌 기존 tEXt 는 바이트 그대로 남고, ccv3/chara 는 빠진다', async () => {
        const comment = textChunk('Comment', 'keep me')
        const png = join(SIGNATURE, IHDR, comment, textChunk('chara', 'old'), IDAT, textChunk('ccv3', 'old'), IEND)
        const w = await run(png, [['chara', 'new']])
        expect(w.bytes()).toEqual(join(SIGNATURE, IHDR, comment, IDAT, textChunk('chara', 'new'), IEND))
        expect(w.closed).toBe(true)
    })

    it('키 길이가 1, 4, 6, 7, 8, 20 인 tEXt 도 처음부터 끝까지 그대로', async () => {
        const keys = ['a', 'ccv4', 'Author', 'Comment', 'Software', 'Creation Time of image']
        const chunks = keys.map((k, i) => textChunk(k, `value-${i}`))
        const png = join(SIGNATURE, IHDR, ...chunks, IDAT, IEND)
        const w = await run(png, [])
        expect(w.bytes()).toEqual(join(SIGNATURE, IHDR, ...chunks, IDAT, IEND))
    })

    it("키가 'chara' 로 시작해도 더 길면(charaX) 남긴다", async () => {
        const keep = textChunk('charaX', 'v')
        const png = join(SIGNATURE, IHDR, keep, IEND)
        const w = await run(png, [])
        expect(w.bytes()).toEqual(join(SIGNATURE, IHDR, keep, IEND))
    })

    it('새로 쓴 tEXt 는 규격대로(길이, 타입, 키, 0, 값, CRC)이고 값은 바이트열도 된다', async () => {
        const png = join(SIGNATURE, IHDR, IEND)
        const w = await run(png, [['ccv3', 'abc'], ['bin', new Uint8Array([1, 2, 3])]])
        const expected = join(SIGNATURE, IHDR, textChunk('ccv3', 'abc'),
            chunk('tEXt', new Uint8Array([0x62, 0x69, 0x6e, 0, 1, 2, 3])), IEND)
        expect(w.bytes()).toEqual(expected)
    })

    it('결과를 read 로 읽으면 새 값과 보존된 값이 함께 보인다', async () => {
        const png = join(SIGNATURE, IHDR, textChunk('Comment', 'c'), textChunk('chara', 'old'), IEND)
        const w = await run(png, [['chara', '새 값']])
        expect(PngChunk.read(w.bytes(), ['Comment', 'chara'], { checkCrc: true })).toEqual({ Comment: 'c', chara: '새 값' })
    })

    it('IEND 뒤에 붙은 바이트는 버린다', async () => {
        const png = join(SIGNATURE, IHDR, IEND, new Uint8Array([9, 9, 9]))
        const w = await run(png, [])
        expect(w.bytes()).toEqual(join(SIGNATURE, IHDR, IEND))
    })
})

describe('PngChunk.readGenerator', () => {
    const png = join(SIGNATURE, IHDR, textChunk('chara', 'abc'), IDAT, textChunk('ccv3', '한글'), IEND)

    it('바이트 전체 입력: tEXt 를 순서대로 내고, returnTrimed 면 tEXt 없는 PNG 를 마지막에 낸다', async () => {
        const { texts, trimmed } = await collect(PngChunk.readGenerator(png, { returnTrimed: true }))
        expect(texts).toEqual([{ key: 'chara', value: 'abc' }, { key: 'ccv3', value: '한글' }])
        expect(trimmed).toEqual(join(SIGNATURE, IHDR, IDAT, IEND))
    })

    it('returnTrimed 가 없으면 tEXt 만 낸다', async () => {
        const { texts, trimmed } = await collect(PngChunk.readGenerator(png))
        expect(texts).toHaveLength(2)
        expect(trimmed).toBeNull()
    })

    it('조각 입력(비동기 반복)도 같은 결과: 조각 크기 1, 3, 7, 1000', async () => {
        for (const size of [1, 3, 7, 1000]) {
            const { texts, trimmed } = await collect(PngChunk.readGenerator(pieces(png, size), { returnTrimed: true }))
            expect(texts).toEqual([{ key: 'chara', value: 'abc' }, { key: 'ccv3', value: '한글' }])
            expect(trimmed).toEqual(join(SIGNATURE, IHDR, IDAT, IEND))
        }
    })

    it('checkCrc: 바이트 전체 입력은 틀린 CRC 에서 던진다', async () => {
        const bad = new Uint8Array(png)
        bad[bad.length - 1 - 12 - 3] ^= 0xff // IEND(12바이트) 앞 ccv3 청크의 CRC 마지막 바이트 근처
        await expect(collect(PngChunk.readGenerator(bad, { checkCrc: true }))).rejects.toThrow('crc check failed')
    })

    it('checkCrc: 조각 입력은 CRC 를 검사하지 않는다', async () => {
        const bad = new Uint8Array(png)
        bad[bad.length - 1 - 12 - 3] ^= 0xff
        const { texts } = await collect(PngChunk.readGenerator(pieces(bad, 5), { checkCrc: true }))
        expect(texts).toHaveLength(2)
    })

    it('큰 조각 입력(앞부분을 버리는 경로, 오프셋 200000 초과)도 결과가 같다', async () => {
        const bigIdat = chunk('IDAT', new Uint8Array(300000).map((_, i) => i % 251))
        const big = join(SIGNATURE, IHDR, bigIdat, textChunk('chara', 'after-big'), IEND)
        const whole = await collect(PngChunk.readGenerator(big, { returnTrimed: true }))
        const streamed = await collect(PngChunk.readGenerator(pieces(big, 10000), { returnTrimed: true }))
        expect(whole.texts).toEqual([{ key: 'chara', value: 'after-big' }])
        expectSameBytes(whole.trimmed, join(SIGNATURE, IHDR, bigIdat, IEND))
        expect(streamed.texts).toEqual(whole.texts)
        expectSameBytes(streamed.trimmed, whole.trimmed!)
    })

    it('서명만 있는 바이트 입력은 아무것도 내지 않는다', async () => {
        const { texts, trimmed } = await collect(PngChunk.readGenerator(SIGNATURE, { returnTrimed: true }))
        expect(texts).toEqual([])
        expect(trimmed).toEqual(SIGNATURE)
    })
})

describe('AppendableBuffer', () => {
    it('이어 붙이고, 앞을 덜어내도 length 는 덜어낸 만큼을 포함한다', () => {
        const b = new AppendableBuffer()
        b.append(new Uint8Array([1, 2, 3, 4, 5]))
        expect(b.length()).toBe(5)
        expect(Array.from(b.buffer)).toEqual([1, 2, 3, 4, 5])
        b.deappend(2)
        expect(b.length()).toBe(5)
        expect(b.deapended).toBe(2)
        expect(Array.from(b.slice(2, 5))).toEqual([3, 4, 5])
    })

    it('128바이트를 넘으면 두 배씩 늘어난다', () => {
        const b = new AppendableBuffer()
        const data = new Uint8Array(1000).map((_, i) => i % 256)
        b.append(data)
        expect(b.buffer).toEqual(data)
    })

    it('clear 는 처음 상태로 되돌린다', () => {
        const b = new AppendableBuffer()
        b.append(new Uint8Array([1]))
        b.deappend(1)
        b.clear()
        expect(b.length()).toBe(0)
        expect(b.deapended).toBe(0)
        expect(b.buffer).toHaveLength(0)
    })
})
