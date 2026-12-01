import { describe, expect, it } from 'vitest'
import type { RisuModule } from './module'
import {
    collectEnabledModuleIds,
    createModuleSelector,
    deduplicateModuleById,
    getModuleById,
    getModuleByIds,
} from './moduleSelection'

// 기대값은 원본 reference/src/ts/process/modules.ts:362-433,590-593 을 따라 손으로 구했다.

function mod(id: string, extra: Partial<RisuModule> = {}): RisuModule {
    return { name: 'n' + id, description: '', id, ...extra }
}

describe('getModuleByIds', () => {
    it('id 나 namespace 가 맞는 모듈을 db 순서대로 고르고 같은 id 는 하나만 둔다', () => {
        const db = { modules: [mod('a'), mod('b', { namespace: 'ns' }), mod('a'), mod('c')] }
        const r = getModuleByIds(db, ['ns', 'a'])
        expect(r.map(m => m.id)).toEqual(['a', 'b'])
        expect(r[0]).toBe(db.modules[0])
    })
    it('namespace 가 없는 모듈은 namespace 로 찾지 않는다', () => {
        const db = { modules: [mod('a')] }
        expect(getModuleByIds(db, [])).toEqual([])
        expect(getModuleByIds(db, ['undefined'])).toEqual([])
    })
})

describe('deduplicateModuleById', () => {
    it('먼저 나온 것만 남긴다', () => {
        const x1 = mod('x', { name: '1' })
        const x2 = mod('x', { name: '2' })
        expect(deduplicateModuleById([x1, mod('y'), x2])).toEqual([x1, mod('y')])
    })
})

describe('getModuleById', () => {
    const embedded = mod('emb')
    it('db 에서 id 로 찾는다', () => {
        const db = { modules: [mod('a'), mod('b')] }
        expect(getModuleById(db, null, 'b')).toBe(db.modules[1])
    })
    it('$embedded 는 페르소나의 모듈을 돌려준다', () => {
        const db = { modules: [mod('a')] }
        expect(getModuleById(db, { embeddedModule: embedded }, '$embedded')).toBe(embedded)
        expect(getModuleById(db, {}, '$embedded')).toBeNull()
        expect(getModuleById(db, null, '$embedded')).toBeNull()
    })
    it('다른 id 인데 못 찾으면 null', () => {
        expect(getModuleById({ modules: [] }, { embeddedModule: embedded }, 'emb')).toBeNull()
    })
    it('db 에 $embedded 가 있으면 그것을 먼저 돌려준다', () => {
        const db = { modules: [mod('$embedded')] }
        expect(getModuleById(db, { embeddedModule: embedded }, '$embedded')).toBe(db.modules[0])
    })
})

describe('collectEnabledModuleIds', () => {
    it('전역, 채팅, 캐릭터, 페르소나, 연동 순으로 모은다', () => {
        const ids = collectEnabledModuleIds({
            db: { modules: [], enabledModules: ['g1'], moduleIntergration: ' i1 , i2' },
            currentChat: { modules: ['c1'] },
            character: { modules: ['k1'] },
            persona: { embeddedModule: mod('p1') },
        })
        expect(ids).toEqual(['g1', 'c1', 'k1', 'p1', 'i1', 'i2'])
    })
    it('없는 값은 건너뛴다', () => {
        const ids = collectEnabledModuleIds({
            db: { modules: [], enabledModules: undefined as unknown as string[], moduleIntergration: '' },
            currentChat: {},
            character: {},
            persona: null,
        })
        expect(ids).toEqual([])
    })
    it('받은 enabledModules 배열을 고치지 않는다', () => {
        const enabled = ['g1']
        collectEnabledModuleIds({
            db: { modules: [], enabledModules: enabled, moduleIntergration: 'x' },
            currentChat: { modules: ['c1'] },
        })
        expect(enabled).toEqual(['g1'])
    })
})

describe('createModuleSelector', () => {
    it('같은 id 목록이면 직전 결과를 그대로 돌려주고 refresh 뒤에는 다시 고른다', () => {
        const sel = createModuleSelector()
        const db = { modules: [mod('a')], enabledModules: ['a'], moduleIntergration: '' }
        const first = sel.getModules({ db })
        expect(first.map(m => m.id)).toEqual(['a'])
        // db 가 바뀌어도 id 목록이 같으면 직전 결과
        db.modules = [mod('a'), mod('a2', { namespace: 'a' })]
        expect(sel.getModules({ db })).toBe(first)
        sel.refresh()
        expect(sel.getModules({ db }).map(m => m.id)).toEqual(['a', 'a2'])
    })
    it('id 목록이 달라지면 다시 고른다', () => {
        const sel = createModuleSelector()
        const db = { modules: [mod('a'), mod('b')], enabledModules: ['a'], moduleIntergration: '' }
        expect(sel.getModules({ db }).map(m => m.id)).toEqual(['a'])
        expect(sel.getModules({ db, character: { modules: ['b'] } }).map(m => m.id)).toEqual(['a', 'b'])
    })
    it('처음에 id 가 하나도 없으면 빈 목록(직전 값 빈 문자열과 같아 처음 배열을 돌려준다)', () => {
        const sel = createModuleSelector()
        const db = { modules: [mod('a')], enabledModules: [], moduleIntergration: '' }
        expect(sel.getModules({ db })).toEqual([])
    })
    it('선택기마다 따로 기억한다', () => {
        const a = createModuleSelector()
        const b = createModuleSelector()
        const db = { modules: [mod('a')], enabledModules: ['a'], moduleIntergration: '' }
        a.getModules({ db })
        db.modules = [mod('a', { name: 'changed' })]
        expect(b.getModules({ db })[0].name).toBe('changed')
        expect(a.getModules({ db })[0].name).toBe('na')
    })
})
