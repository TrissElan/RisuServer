import { describe, expect, it } from 'vitest'
import { encodeBackupEntryHeader, getBasename } from './entry'

describe('getBasename', () => {
    it('슬래시와 역슬래시 뒤의 이름만 남긴다', () => {
        expect(getBasename('assets/a.png')).toBe('a.png')
        expect(getBasename('assets\\sub\\a.png')).toBe('a.png')
        expect(getBasename('a.png')).toBe('a.png')
        expect(getBasename('dir/')).toBe('')
    })
})

describe('encodeBackupEntryHeader', () => {
    it('이름 길이(4, 작은 바이트 순서) + 이름 + 데이터 길이(4) 순서다', () => {
        // 원본 LocalWriter.writeBackup 의 쓰기 순서: Uint32Array([이름 바이트 수]), 이름, Uint32Array([데이터 바이트 수])
        const header = encodeBackupEntryHeader('assets/abc.png', 0x01020304)
        expect([...header]).toEqual([
            7, 0, 0, 0,
            0x61, 0x62, 0x63, 0x2e, 0x70, 0x6e, 0x67,
            0x04, 0x03, 0x02, 0x01,
        ])
    })

    it('이름의 길이는 글자 수가 아니라 UTF-8 바이트 수다', () => {
        const header = encodeBackupEntryHeader('가.png', 0)
        expect(new DataView(header.buffer).getUint32(0, true)).toBe(3 + 4)
    })

    it('Uint32 를 넘는 데이터 길이는 원본처럼 잘린다', () => {
        const header = encodeBackupEntryHeader('a', 2 ** 32 + 5)
        expect(new DataView(header.buffer).getUint32(5, true)).toBe(5)
    })
})
