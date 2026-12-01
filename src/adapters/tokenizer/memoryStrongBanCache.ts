import type { StrongBanCache } from '../../ports/strongBanCache'

// 메모리에만 두는 StrongBanCache. 영구 저장 구현은 따로 정한다.
// 원본: reference/src/ts/tokenizer.ts:493-494, 540 (localStorage 자리)
export function createMemoryStrongBanCache(): StrongBanCache {
    const map = new Map<string, string>()
    return {
        async get(key) {
            return map.has(key) ? (map.get(key) as string) : null
        },
        async set(key, value) {
            map.set(key, value)
        },
    }
}
