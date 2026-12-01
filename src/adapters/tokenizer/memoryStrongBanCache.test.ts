import { describe, expect, it } from 'vitest'
import { createMemoryStrongBanCache } from './memoryStrongBanCache'

describe('createMemoryStrongBanCache', () => {
    it('없는 키는 null', async () => {
        expect(await createMemoryStrongBanCache().get('a')).toBeNull()
    })
    it('set 뒤 get, 덮어쓰기, 캐시끼리 분리', async () => {
        const c = createMemoryStrongBanCache()
        await c.set('a', '{"1":-100}')
        expect(await c.get('a')).toBe('{"1":-100}')
        await c.set('a', 'x')
        expect(await c.get('a')).toBe('x')
        expect(await createMemoryStrongBanCache().get('a')).toBeNull()
    })
})
