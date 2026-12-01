import { describe, expect, it } from 'vitest'
import * as fflate from 'fflate'
import { CharXWriter } from './charxWriter'

// 출력을 모으는 쓰기 대상. 쓴 조각과 close 횟수를 기록한다.
function makeSink() {
    const chunks: Uint8Array[] = []
    const state = { closes: 0 }
    return {
        chunks,
        state,
        writer: {
            write(data: Uint8Array) { chunks.push(Uint8Array.from(data)) },
            close() { state.closes++ },
        },
        all() { return Buffer.concat(chunks) },
    }
}

// 2026-03-04T05:06:07Z. 1980~2099 범위 안의 시각이다(zip 항목 시각은 그 밖이면 던진다).
const T = Date.UTC(2026, 2, 4, 5, 6, 7)

function makeWriter(opts: { now?: () => number, timeZone?: string, jpeg?: (img: Uint8Array) => Promise<Uint8Array | null> } = {}) {
    const sink = makeSink()
    const writer = new CharXWriter(sink.writer, {
        now: opts.now ?? (() => T),
        timeZone: () => opts.timeZone ?? 'UTC',
        reencodeJpeg: opts.jpeg ?? (async (img) => img),
    })
    return { sink, writer }
}

describe('CharXWriter 압축 파일 구조', () => {
    it('넣은 순서대로 경로와 내용이 들어간다', async () => {
        const { sink, writer } = makeWriter()
        await writer.init()
        await writer.write('card.json', '{"a":1}')
        await writer.write('assets/emotion/image/a.png', Uint8Array.of(1, 2, 3))
        await writer.write('module.risum', Uint8Array.of(7, 8))
        await writer.end()
        const files = fflate.unzipSync(new Uint8Array(sink.all()))
        expect(Object.keys(files)).toEqual(['card.json', 'assets/emotion/image/a.png', 'module.risum'])
        expect(new TextDecoder().decode(files['card.json'])).toBe('{"a":1}')
        expect(Array.from(files['assets/emotion/image/a.png'])).toEqual([1, 2, 3])
        expect(Array.from(files['module.risum'])).toEqual([7, 8])
    })

    it('문자열은 UTF-8 로 넣는다', async () => {
        const { sink, writer } = makeWriter()
        await writer.write('t.txt', '한글')
        await writer.end()
        const files = fflate.unzipSync(new Uint8Array(sink.all()))
        expect(Array.from(files['t.txt'])).toEqual(Array.from(Buffer.from('한글', 'utf-8')))
    })

    it('압축 수준을 안 주면 0(압축 없음)이고, 주면 그 수준으로 압축한다', async () => {
        const data = new Uint8Array(1000).fill(97)
        const a = makeWriter()
        await a.writer.write('x.bin', data)
        await a.writer.end()
        const b = makeWriter()
        await b.writer.write('x.bin', data, 9)
        await b.writer.end()
        // 수준 0 은 deflate 의 저장 블록이라 원본 1000바이트보다 커진다. 수준 9 는 같은 바이트 반복이라 훨씬 작다.
        expect(a.sink.all().length).toBeGreaterThan(1000)
        expect(b.sink.all().length).toBeLessThan(300)
        // 둘 다 압축 방식 8(deflate): 첫 로컬 헤더의 8~9번째 바이트
        expect(a.sink.all().readUInt16LE(8)).toBe(8)
        expect(b.sink.all().readUInt16LE(8)).toBe(8)
        const files = fflate.unzipSync(new Uint8Array(b.sink.all()))
        expect(files['x.bin'].length).toBe(1000)
    })

    it('close 는 end 로 압축 파일이 끝난 뒤 한 번만 부른다', async () => {
        const { sink, writer } = makeWriter()
        await writer.write('a.txt', 'a')
        await writer.write('b.txt', 'b')
        expect(sink.state.closes).toBe(0)
        await writer.end()
        expect(sink.state.closes).toBe(1)
    })

    it('쓰기 대상이 비동기여도 순서가 지켜진다', async () => {
        const chunks: Uint8Array[] = []
        const writer = new CharXWriter({
            async write(d) { await new Promise(r => setTimeout(r, 1)); chunks.push(Uint8Array.from(d)) },
            async close() {},
        }, { now: () => T, timeZone: () => 'UTC', reencodeJpeg: async (i) => i })
        await writer.write('a.txt', 'a')
        await writer.end()
        const files = fflate.unzipSync(new Uint8Array(Buffer.concat(chunks)))
        expect(Object.keys(files)).toEqual(['a.txt'])
    })
})

describe('CharXWriter JPEG 뒤에 압축 파일 붙이기', () => {
    it('재인코딩한 JPEG 바이트가 맨 앞에 오고 바로 뒤에 압축 파일이 이어진다', async () => {
        const jpeg = Uint8Array.of(0xFF, 0xD8, 1, 2, 3, 4, 5)
        let received: Uint8Array | undefined
        const { sink, writer } = makeWriter({
            jpeg: async (img) => { received = img; return Uint8Array.of(0xFF, 0xD8, 9, 9) },
        })
        await writer.writeJpeg(jpeg)
        expect(received).toBe(jpeg)
        // writeJpeg 만으로는 쓰기 대상에 아무것도 나가지 않는다(다음 write 가 함께 내보낸다)
        expect(sink.chunks.length).toBe(0)
        await writer.write('card.json', '{}')
        await writer.end()
        const out = sink.all()
        expect(Array.from(out.subarray(0, 4))).toEqual([0xFF, 0xD8, 9, 9])
        // 로컬 파일 헤더 서명 PK\x03\x04 가 JPEG 바로 뒤에서 시작한다
        expect(Array.from(out.subarray(4, 8))).toEqual([0x50, 0x4B, 0x03, 0x04])
        // 첫 write 의 조각이 JPEG 와 압축 파일 첫 부분을 함께 담는다
        expect(Array.from(sink.chunks[0].subarray(0, 4))).toEqual([0xFF, 0xD8, 9, 9])
        const files = fflate.unzipSync(new Uint8Array(out.subarray(4)))
        expect(Object.keys(files)).toEqual(['card.json'])
    })

    it('재인코딩할 수 없으면(null) 아무것도 앞에 붙이지 않는다', async () => {
        const { sink, writer } = makeWriter({ jpeg: async () => null })
        await writer.writeJpeg(Uint8Array.of(1, 2, 3))
        await writer.write('a.txt', 'a')
        await writer.end()
        const out = sink.all()
        expect(Array.from(out.subarray(0, 4))).toEqual([0x50, 0x4B, 0x03, 0x04])
    })

    it('write 없이 end 만 불러도 JPEG 바이트는 나간다', async () => {
        const { sink, writer } = makeWriter({ jpeg: async () => Uint8Array.of(0xFF, 0xD8, 5) })
        await writer.writeJpeg(Uint8Array.of(1))
        await writer.end()
        expect(Array.from(sink.all().subarray(0, 3))).toEqual([0xFF, 0xD8, 5])
    })
})

describe('CharXWriter 파일 이름 처리', () => {
    async function namesFor(keys: string[], now?: () => number) {
        const { sink, writer } = makeWriter({ now })
        for (const k of keys) await writer.write(k, 'x')
        await writer.end()
        return Object.keys(fflate.unzipSync(new Uint8Array(sink.all())))
    }

    it('금지 문자 <>:"\\|?* 와 제어 문자는 _ 로 바꾸고 / 는 그대로 둔다', async () => {
        expect(await namesFor(['a<b>c:d"e.txt'])).toEqual(['a_b_c_d_e.txt'])
        expect(await namesFor(['dir\\a|b?c*d.txt'])).toEqual(['dir_a_b_c_d.txt'])
        expect(await namesFor(['a\x01b\x1Fc.txt'])).toEqual(['a_b_c.txt'])
        expect(await namesFor(['assets/x/a.png'])).toEqual(['assets/x/a.png'])
    })

    it('끝의 점과 공백을 지운다', async () => {
        expect(await namesFor(['foo.txt. .'])).toEqual(['foo.txt'])
        expect(await namesFor(['foo.txt   '])).toEqual(['foo.txt'])
    })

    it('윈도우 예약 이름(확장자가 붙어도 포함)은 앞에 _ 를 붙인다', async () => {
        expect(await namesFor(['con.txt'])).toEqual(['_con.txt'])
        expect(await namesFor(['COM1.png'])).toEqual(['_COM1.png'])
        expect(await namesFor(['lpt9.x.y'])).toEqual(['_lpt9.x.y'])
        // 예약 이름이 아닌 것(com0, 뒤에 글자가 더 붙음)은 그대로
        expect(await namesFor(['com0.txt'])).toEqual(['com0.txt'])
        expect(await namesFor(['console.txt'])).toEqual(['console.txt'])
    })

    it('같은 이름이 또 오면 마지막 확장자 앞에 _1, _2 를 붙인다', async () => {
        expect(await namesFor(['a.txt', 'a.txt', 'a.txt'])).toEqual(['a.txt', 'a_1.txt', 'a_2.txt'])
        expect(await namesFor(['a.tar.gz', 'a.tar.gz'])).toEqual(['a.tar.gz', 'a.tar_1.gz'])
    })

    it('이름이 비거나 . .. 이면 file_ 뒤에 현재 시각을 붙인다(원본 그대로 점이 없으면 이름이 빈 문자열이 된다)', async () => {
        // 시각에 소수점이 있으면 마지막 확장자로 나뉘어 이름이 남는다
        // 이름은 'file_' + now 를 문자열로 붙인 것이다(T = 1772600767000)
        expect(await namesFor(['', '.'], () => T + 0.5)).toEqual(['file_1772600767000.5', 'file_1772600767000_1.5'])
        expect(await namesFor(['..'], () => T + 0.5)).toEqual(['file_1772600767000.5'])
    })

    it('원본 그대로 점이 없는 이름은 이름 부분이 비어 빈 문자열이 된다', async () => {
        // 원본 sanitize: splitName.slice(0,-1).join('.') 가 점이 없는 이름에서는 빈 문자열이다
        expect(await namesFor(['card'])).toEqual([''])
        // 같은 일이 또 일어나면 _1 이 붙는다
        expect(await namesFor(['card', 'readme'])).toEqual(['', '_1'])
    })
})

// zip 항목 시각. 손으로 구한 값(now = Date.UTC(2026,2,4,5,6,7)):
//  날짜 = ((2026-1980)<<9)|(3<<5)|4 = 0x5C64 -> 바이트 64 5C
//  시각 UTC 05:06:07 = (5<<11)|(6<<5)|(7>>1) = 0x28C3 -> C3 28, Asia/Seoul 14:06:07 = 0x70C3 -> C3 70, America/New_York 00:06:07 = 0x00C3 -> C3 00
describe('CharXWriter 압축 파일 항목 시각', () => {
    async function writeOne(opts: { now?: number, timeZone: string }) {
        const { sink, writer } = makeWriter({ now: () => opts.now ?? T, timeZone: opts.timeZone })
        await writer.write('a.txt', 'a')
        await writer.end()
        return new Uint8Array(sink.all())
    }

    // 로컬 머리(항목 시작 +10..13)와 중앙 디렉터리(서명 50 4B 01 02 +12..+15)의 시각·날짜 4바이트
    function stamps(out: Uint8Array) {
        const local = Array.from(out.subarray(10, 14))
        let c = -1
        for (let i = 0; i + 3 < out.length; i++) {
            if (out[i] === 0x50 && out[i + 1] === 0x4B && out[i + 2] === 0x01 && out[i + 3] === 0x02) { c = i; break }
        }
        expect(c).toBeGreaterThan(0)
        return { local, central: Array.from(out.subarray(c + 12, c + 16)) }
    }

    it('UTC: C3 28 64 5C, 중앙 디렉터리도 같다', async () => {
        const s = stamps(await writeOne({ timeZone: 'UTC' }))
        expect(s.local).toEqual([0xC3, 0x28, 0x64, 0x5C])
        expect(s.central).toEqual([0xC3, 0x28, 0x64, 0x5C])
    })

    it('Asia/Seoul: C3 70 64 5C', async () => {
        const s = stamps(await writeOne({ timeZone: 'Asia/Seoul' }))
        expect(s.local).toEqual([0xC3, 0x70, 0x64, 0x5C])
        expect(s.central).toEqual([0xC3, 0x70, 0x64, 0x5C])
    })

    it('America/New_York: C3 00 64 5C', async () => {
        const s = stamps(await writeOne({ timeZone: 'America/New_York' }))
        expect(s.local).toEqual([0xC3, 0x00, 0x64, 0x5C])
        expect(s.central).toEqual([0xC3, 0x00, 0x64, 0x5C])
    })

    it('서버 시간대가 달라도 사용자 시간대의 값이 적힌다', async () => {
        const before = process.env.TZ
        try {
            process.env.TZ = 'Asia/Kolkata'
            // 05:06:07Z 는 Kolkata(+5:30) 10:36:07 이다. 바뀌었는지 먼저 확인한다.
            expect(new Date(Date.UTC(2026, 2, 4, 5, 6, 7)).getHours()).toBe(10)
            const s = stamps(await writeOne({ timeZone: 'America/New_York' }))
            expect(s.local).toEqual([0xC3, 0x00, 0x64, 0x5C])
            expect(s.central).toEqual([0xC3, 0x00, 0x64, 0x5C])
        } finally {
            if (before === undefined) delete process.env.TZ
            else process.env.TZ = before
        }
    })

    it('범위: 1979-12-31 23:00Z 는 UTC 에서 1980 이전이라 던지고, Asia/Seoul(1980-01-01 08:00)에서는 성공한다', async () => {
        const now = Date.UTC(1979, 11, 31, 23, 0, 0)
        await expect(writeOne({ now, timeZone: 'UTC' })).rejects.toThrow('date not in range 1980-2099')
        // 날짜 = (0<<9)|(1<<5)|1 = 0x0021 -> 21 00, 시각 = 8<<11 = 0x4000 -> 00 40
        const s = stamps(await writeOne({ now, timeZone: 'Asia/Seoul' }))
        expect(s.local).toEqual([0x00, 0x40, 0x21, 0x00])
        expect(s.central).toEqual([0x00, 0x40, 0x21, 0x00])
    })

    it('같은 now 와 timeZone 이면 두 번 만든 바이트가 같다', async () => {
        const a = await writeOne({ timeZone: 'Asia/Seoul' })
        const b = await writeOne({ timeZone: 'Asia/Seoul' })
        expect(Array.from(a)).toEqual(Array.from(b))
    })

    // 서명이 n 번째로 나오는 위치(n 은 1부터)
    function findSig(out: Uint8Array, sig: number[], n: number, from = 0) {
        let seen = 0
        for (let i = from; i + 3 < out.length; i++) {
            if (out[i] === sig[0] && out[i + 1] === sig[1] && out[i + 2] === sig[2] && out[i + 3] === sig[3]) {
                seen++
                if (seen === n) return i
            }
        }
        return -1
    }
    const LOCAL = [0x50, 0x4B, 0x03, 0x04]
    const CENTRAL = [0x50, 0x4B, 0x01, 0x02]

    async function withTZ(tz: string, fn: () => Promise<void>) {
        const before = process.env.TZ
        try {
            process.env.TZ = tz
            await fn()
        } finally {
            if (before === undefined) delete process.env.TZ
            else process.env.TZ = before
        }
    }

    it('서버 시간대가 봄에 건너뛰는 시각이어도 그 시각이 그대로 적힌다', async () => {
        await withTZ('Europe/London', async () => {
            expect(new Date(Date.UTC(2026, 6, 1, 12)).getHours()).toBe(13)
            const s = stamps(await writeOne({ now: Date.UTC(2026, 2, 29, 1, 30, 0), timeZone: 'UTC' }))
            expect(s.local).toEqual([0xC0, 0x0B, 0x7D, 0x5C])
            expect(s.central).toEqual([0xC0, 0x0B, 0x7D, 0x5C])
        })
    })

    it('사용자 시간대의 서머타임 경계(America/New_York)', async () => {
        const cases: [number, number[]][] = [
            [Date.UTC(2026, 2, 8, 6, 30, 0), [0xC0, 0x0B, 0x68, 0x5C]],
            [Date.UTC(2026, 2, 8, 7, 30, 0), [0xC0, 0x1B, 0x68, 0x5C]],
            [Date.UTC(2026, 10, 1, 5, 30, 0), [0xC0, 0x0B, 0x61, 0x5D]],
            [Date.UTC(2026, 10, 1, 6, 30, 0), [0xC0, 0x0B, 0x61, 0x5D]],
        ]
        for (const [now, bytes] of cases) {
            const s = stamps(await writeOne({ now, timeZone: 'America/New_York' }))
            expect(s.local).toEqual(bytes)
            expect(s.central).toEqual(bytes)
        }
    })

    it('날짜가 바뀌는 경우(Asia/Seoul)', async () => {
        let s = stamps(await writeOne({ now: Date.UTC(2026, 11, 31, 15, 0, 0), timeZone: 'Asia/Seoul' }))
        expect(s.local).toEqual([0x00, 0x00, 0x21, 0x5E])
        expect(s.central).toEqual([0x00, 0x00, 0x21, 0x5E])
        s = stamps(await writeOne({ now: Date.UTC(2026, 11, 31, 14, 59, 59), timeZone: 'Asia/Seoul' }))
        expect(s.local).toEqual([0x7D, 0xBF, 0x9F, 0x5D])
        expect(s.central).toEqual([0x7D, 0xBF, 0x9F, 0x5D])
    })

    it('홀수 초는 2초 단위로 내린다', async () => {
        const s = stamps(await writeOne({ now: Date.UTC(2026, 2, 4, 5, 6, 59), timeZone: 'UTC' }))
        expect(s.local).toEqual([0xDD, 0x28, 0x64, 0x5C])
        expect(s.central).toEqual([0xDD, 0x28, 0x64, 0x5C])
    })

    it('범위의 끝: 2099-12-31 23:59:58 은 되고 2100 년은 던진다', async () => {
        const s = stamps(await writeOne({ now: Date.UTC(2099, 11, 31, 23, 59, 58), timeZone: 'UTC' }))
        expect(s.local).toEqual([0x7D, 0xBF, 0x9F, 0xEF])
        expect(s.central).toEqual([0x7D, 0xBF, 0x9F, 0xEF])
        let caught: any
        try { await writeOne({ now: Date.UTC(2099, 11, 31, 23, 59, 58), timeZone: 'Asia/Seoul' }) } catch (e) { caught = e }
        expect(caught).toBeInstanceOf(Error)
        expect(caught.message).toBe('date not in range 1980-2099')
        expect(caught.code).toBe(10)
        await expect(writeOne({ now: Date.UTC(2100, 0, 1, 0, 0, 0), timeZone: 'UTC' })).rejects.toThrow('date not in range 1980-2099')
    })

    it('서버 시간대가 UTC+14, UTC-12 여도 1980-01-01 00:00:00 이 적힌다', async () => {
        await withTZ('Pacific/Kiritimati', async () => {
            expect(new Date(Date.UTC(2026, 2, 4, 5, 6, 7)).getHours()).toBe(19)
            const s = stamps(await writeOne({ now: Date.UTC(1980, 0, 1, 0, 0, 0), timeZone: 'UTC' }))
            expect(s.local).toEqual([0x00, 0x00, 0x21, 0x00])
            expect(s.central).toEqual([0x00, 0x00, 0x21, 0x00])
        })
        await withTZ('Etc/GMT+12', async () => {
            expect(new Date(Date.UTC(2026, 2, 4, 5, 6, 7)).getHours()).toBe(17)
            const s = stamps(await writeOne({ now: Date.UTC(1980, 0, 1, 0, 0, 0), timeZone: 'UTC' }))
            expect(s.local).toEqual([0x00, 0x00, 0x21, 0x00])
            expect(s.central).toEqual([0x00, 0x00, 0x21, 0x00])
        })
    })

    it('now 는 add 때 한 번, end 때 항목마다 한 번 부른다', async () => {
        const calls: number[] = []
        const seq = [T, T + 2000]
        const { sink, writer } = makeWriter({ now: () => { const v = seq[calls.length]; calls.push(v); return v } })
        await writer.write('a.txt', 'a')
        expect(calls.length).toBe(1)
        await writer.end()
        expect(calls.length).toBe(2)
        const out = new Uint8Array(sink.all())
        expect(Array.from(out.subarray(10, 14))).toEqual([0xC3, 0x28, 0x64, 0x5C])
        const c = findSig(out, CENTRAL, 1)
        expect(Array.from(out.subarray(c + 12, c + 16))).toEqual([0xC4, 0x28, 0x64, 0x5C])
    })

    it('항목 둘: now 순서는 로컬1, 로컬2, 중앙1, 중앙2', async () => {
        const calls: number[] = []
        const seq = [T, T + 2000, T + 4000, T + 6000]
        const { sink, writer } = makeWriter({ now: () => { const v = seq[calls.length]; calls.push(v); return v } })
        await writer.write('a.txt', 'a')
        await writer.write('b.txt', 'b')
        await writer.end()
        expect(calls.length).toBe(4)
        const out = new Uint8Array(sink.all())
        const l1 = findSig(out, LOCAL, 1)
        const l2 = findSig(out, LOCAL, 2)
        const c1 = findSig(out, CENTRAL, 1)
        const c2 = findSig(out, CENTRAL, 2)
        expect(Array.from(out.subarray(l1 + 10, l1 + 14))).toEqual([0xC3, 0x28, 0x64, 0x5C])
        expect(Array.from(out.subarray(l2 + 10, l2 + 14))).toEqual([0xC4, 0x28, 0x64, 0x5C])
        expect(Array.from(out.subarray(c1 + 12, c1 + 16))).toEqual([0xC5, 0x28, 0x64, 0x5C])
        expect(Array.from(out.subarray(c2 + 12, c2 + 16))).toEqual([0xC6, 0x28, 0x64, 0x5C])
    })

    it('JPEG 를 앞에 붙여도 시각 자리가 맞고 압축 파일이 풀린다', async () => {
        const { sink, writer } = makeWriter({ jpeg: async () => Uint8Array.of(0xFF, 0xD8, 9, 9) })
        await writer.writeJpeg(Uint8Array.of(1))
        await writer.write('a.txt', 'a')
        await writer.end()
        const out = new Uint8Array(sink.all())
        expect(Array.from(out.subarray(4 + 10, 4 + 14))).toEqual([0xC3, 0x28, 0x64, 0x5C])
        const c = findSig(out, CENTRAL, 1)
        expect(Array.from(out.subarray(c + 12, c + 16))).toEqual([0xC3, 0x28, 0x64, 0x5C])
        expect(Object.keys(fflate.unzipSync(out.subarray(4)))).toEqual(['a.txt'])
    })
})
