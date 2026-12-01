import { describe, expect, it } from 'vitest'
import { encodeBackupEntryHeader } from './entry'
import { createBackupEntryParser } from './parser'

// 손으로 쓴 바이트(원본 LocalWriter.writeBackup 의 배치)
function raw(name: string, data: number[]): Uint8Array {
    const nameBytes = new TextEncoder().encode(name)
    return new Uint8Array([
        nameBytes.length, 0, 0, 0,
        ...nameBytes,
        data.length, 0, 0, 0,
        ...data,
    ])
}

function concat(parts: Uint8Array[]) {
    const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
    let o = 0
    for (const p of parts) { out.set(p, o); o += p.length }
    return out
}

describe('createBackupEntryParser', () => {
    it('항목을 파일 순서대로 읽는다', () => {
        const file = concat([raw('a.png', [1, 2, 3]), raw('database.risudat', [9])])
        const entries = createBackupEntryParser().push(file)
        expect(entries.map(e => e.name)).toEqual(['a.png', 'database.risudat'])
        expect([...entries[0].data]).toEqual([1, 2, 3])
        expect([...entries[1].data]).toEqual([9])
    })

    it('한 바이트씩 넣어도 같은 결과다', () => {
        const file = concat([raw('a.png', [1, 2, 3]), raw('가.png', []), raw('b.png', [7, 7])])
        const parser = createBackupEntryParser()
        const got: { name: string, data: number[] }[] = []
        for (const byte of file) {
            for (const e of parser.push(new Uint8Array([byte]))) got.push({ name: e.name, data: [...e.data] })
        }
        expect(got).toEqual([
            { name: 'a.png', data: [1, 2, 3] },
            { name: '가.png', data: [] },
            { name: 'b.png', data: [7, 7] },
        ])
    })

    it('끝까지 읽히지 않은 항목은 버린다(잘린 파일)', () => {
        const full = concat([raw('a.png', [1, 2, 3]), raw('b.png', [4, 5, 6])])
        const cut = full.slice(0, full.length - 1)
        const entries = createBackupEntryParser().push(cut)
        expect(entries.map(e => e.name)).toEqual(['a.png'])
    })

    it('4바이트가 안 되는 조각은 기다린다', () => {
        expect(createBackupEntryParser().push(new Uint8Array([1, 0]))).toEqual([])
    })

    it('엉뚱한 바이트는 길이를 아주 크게 읽어 항목 없이 끝난다', () => {
        const garbage = new Uint8Array(32).fill(0xff)
        expect(createBackupEntryParser().push(garbage)).toEqual([])
    })

    it('encodeBackupEntryHeader + 데이터가 손으로 쓴 바이트와 같다', () => {
        const data = [5, 6, 7]
        const built = concat([encodeBackupEntryHeader('x/a.png', data.length), new Uint8Array(data)])
        expect([...built]).toEqual([...raw('a.png', data)])
    })
})
