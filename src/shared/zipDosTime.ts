// zip 항목의 DOS 수정 시각·날짜 계산과 zip 바이트 안의 시각 자리 고쳐 쓰기. 이 앱의 데이터를 모르는 순수 도구다.
import type { ZonedParts } from './zonedTime'

// fflate err(10) 과 같은 문구와 code
function zipDateRangeError(): Error {
    const e = new Error('date not in range 1980-2099') as Error & { code: number }
    e.code = 10
    return e
}

// 원본: node_modules/fflate/esm/index.mjs:1902-1905 (wzh 의 시각 계산과 범위 검사), 217,224-232 (err(10))
export function dosDateTime(parts: ZonedParts): number {
    const y = parts.year - 1980
    if (y < 0 || y > 119) throw zipDateRangeError()
    return ((y << 25) | (parts.month << 21) | (parts.day << 16) | (parts.hour << 11) | (parts.minute << 5) | (parts.second >> 1)) >>> 0
}

// 원본: node_modules/fflate/esm/index.mjs:980-983 (wbytes, 리틀엔디언), 1905
export function writeDosDateTime(buf: Uint8Array, offset: number, value: number): void {
    buf[offset] = value & 255
    buf[offset + 1] = (value >>> 8) & 255
    buf[offset + 2] = (value >>> 16) & 255
    buf[offset + 3] = (value >>> 24) & 255
}

// 원본: node_modules/fflate/esm/index.mjs:1893-1905, 2092-2096 (로컬 파일 머리의 +10..13 시각·날짜)
export function patchLocalHeaderTime(chunk: Uint8Array, value: number): Uint8Array {
    if (chunk.length < 30 || chunk[0] !== 0x50 || chunk[1] !== 0x4B || chunk[2] !== 0x03 || chunk[3] !== 0x04) {
        throw new Error('zip 로컬 파일 머리가 아니다')
    }
    const out = chunk.slice()
    writeDosDateTime(out, 10, value)
    return out
}

// 원본: node_modules/fflate/esm/index.mjs:1893-1917, 2181-2196 (중앙 디렉터리 항목의 +12..15 시각·날짜, 항목 길이 46+이름+추가+주석)
export function patchCentralDirectoryTimes(chunk: Uint8Array, values: readonly number[]): Uint8Array {
    const out = chunk.slice()
    const u16 = (i: number) => out[i] | (out[i + 1] << 8)
    let pos = 0
    for (const v of values) {
        if (pos + 46 > out.length || out[pos] !== 0x50 || out[pos + 1] !== 0x4B || out[pos + 2] !== 0x01 || out[pos + 3] !== 0x02) {
            throw new Error('zip 중앙 디렉터리 항목이 아니다')
        }
        writeDosDateTime(out, pos + 12, v)
        pos += 46 + u16(pos + 28) + u16(pos + 30) + u16(pos + 32)
    }
    if (pos + 4 > out.length || out[pos] !== 0x50 || out[pos + 1] !== 0x4B || out[pos + 2] !== 0x05 || out[pos + 3] !== 0x06) {
        throw new Error('zip 중앙 디렉터리 항목 수가 맞지 않는다')
    }
    return out
}
