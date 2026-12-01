import { describe, expect, it } from 'vitest'
import type { character, groupChat } from './character'
import type { RisuModule } from './module'
import {
    applyModuleToCharacter,
    collectModuleAssets,
    collectModuleLorebooks,
    collectModuleMcps,
    collectModuleRegexScripts,
    collectModuleToggles,
    computeModuleDisplayState,
    moduleListKey,
} from './moduleCollect'

// 기대값은 원본 reference/src/ts/process/modules.ts:435-460,481-593 을 따라 손으로 구했다.

function mod(id: string, extra: Partial<RisuModule> = {}): RisuModule {
    return { name: 'n' + id, description: '', id, ...extra }
}
const lore = (k: string) => ({ key: k, secondkey: '', insertorder: 1, comment: '', content: '', mode: 'normal' as const, alwaysActive: false, selective: false })
const rx = (c: string) => ({ comment: c, in: 'a', out: 'b', type: 'editoutput' })

describe('종류별로 모으기', () => {
    const modules = [
        mod('a', { lorebook: [lore('1')], assets: [['x', 'p', 'png']], regex: [rx('r1')], customModuleToggle: 't1', mcp: { url: 'http://m1' } }),
        null,
        mod('b', { lorebook: [lore('2')], assets: [['y', 'q', 'jpg']], regex: [rx('r2')], customModuleToggle: 't2' }),
        mod('c', { mcp: { url: 'http://m3' } }),
    ]
    it('로어북을 이어 붙이고 비어 있는 항목은 건너뛴다', () => {
        expect(collectModuleLorebooks(modules).map(l => l.key)).toEqual(['1', '2'])
    })
    it('에셋', () => {
        expect(collectModuleAssets(modules)).toEqual([['x', 'p', 'png'], ['y', 'q', 'jpg']])
    })
    it('정규식', () => {
        expect(collectModuleRegexScripts(modules).map(r => r.comment)).toEqual(['r1', 'r2'])
    })
    it('토글은 앞뒤에 줄바꿈을 붙여 잇는다', () => {
        expect(collectModuleToggles(modules)).toBe('\nt1\n\nt2\n')
        expect(collectModuleToggles([])).toBe('')
    })
    it('mcp 주소는 없는 것을 뺀다', () => {
        expect(collectModuleMcps([modules[0]!, modules[2]!, modules[3]!])).toEqual(['http://m1', 'http://m3'])
    })
    // 기대값은 원본 reference/src/ts/process/modules.ts:509-513 (map(v => v.mcp?.url).filter(v => v))을 따라 구했다.
    it('mcp 주소가 빈 문자열인 모듈은 뺀다', () => {
        expect(collectModuleMcps([mod('a', { mcp: { url: '' } }), mod('b', { mcp: { url: 'https://a.test/mcp' } })])).toEqual(['https://a.test/mcp'])
    })
    it('mcp 주소는 모듈 순서를 지킨다', () => {
        expect(collectModuleMcps([mod('a', { mcp: { url: 'b' } }), mod('b', { mcp: { url: 'a' } }), mod('c', { mcp: { url: 'c' } })])).toEqual(['b', 'a', 'c'])
    })
    it('같은 mcp 주소가 두 모듈에 있으면 둘 다 남는다(원본은 중복을 없애지 않는다)', () => {
        expect(collectModuleMcps([mod('a', { mcp: { url: 'internal:dice' } }), mod('b', { mcp: { url: 'internal:dice' } })])).toEqual(['internal:dice', 'internal:dice'])
    })
    it('mcp 결과는 부를 때마다 새 배열이다', () => {
        const list = [mod('a', { mcp: { url: 'a' } })]
        const first = collectModuleMcps(list)
        first.push('zzz')
        expect(collectModuleMcps(list)).toEqual(['a'])
        expect(collectModuleMcps(list)).not.toBe(collectModuleMcps(list))
    })
    it('모듈이 없으면 mcp 는 빈 배열', () => {
        expect(collectModuleMcps([])).toEqual([])
    })
    it('mcp 는 비어 있는 항목이 있으면 원본처럼 TypeError', () => {
        expect(() => collectModuleMcps([null as unknown as RisuModule])).toThrow(TypeError)
    })
    it('결과는 새 배열이다', () => {
        const only = [mod('a', { lorebook: [lore('1')] })]
        expect(collectModuleLorebooks(only)).not.toBe(only[0].lorebook)
    })
})

describe('applyModuleToCharacter', () => {
    function char(): character {
        return { type: 'character', globalLore: [lore('old')], customscript: [rx('old')], triggerscript: [] } as unknown as character
    }
    it('복제한 로어북, 정규식, 트리거를 캐릭터 뒤에 덧붙인다', () => {
        const m = mod('a', {
            lorebook: [lore('n')],
            regex: [rx('n')],
            trigger: [{ comment: 't', type: 'manual', conditions: [], effect: [] }],
        })
        const c = char()
        expect(applyModuleToCharacter(m, c)).toBe(true)
        expect(c.globalLore.map(l => l.key)).toEqual(['old', 'n'])
        expect(c.customscript.map(r => r.comment)).toEqual(['old', 'n'])
        expect(c.triggerscript.length).toBe(1)
        expect(c.globalLore[1]).not.toBe(m.lorebook![0])
        expect(c.globalLore[1]).toEqual(m.lorebook![0])
    })
    it('모듈이 없거나 캐릭터가 없으면 거짓', () => {
        expect(applyModuleToCharacter(null, char())).toBe(false)
        expect(applyModuleToCharacter(mod('a'), null)).toBe(false)
        expect(applyModuleToCharacter(mod('a'), undefined)).toBe(false)
    })
    it('그룹이면 아무것도 하지 않고 거짓', () => {
        const g = { type: 'group', globalLore: [] } as unknown as groupChat
        expect(applyModuleToCharacter(mod('a', { lorebook: [lore('n')] }), g)).toBe(false)
        expect(g.globalLore).toEqual([])
    })
    it('덧붙일 것이 없는 모듈도 참', () => {
        expect(applyModuleToCharacter(mod('a'), char())).toBe(true)
    })
})

describe('computeModuleDisplayState', () => {
    it('아이콘 숨김은 모듈 하나라도 켜면 참, 배경 임베딩은 앞뒤에 줄바꿈을 붙여 잇는다', () => {
        const r = computeModuleDisplayState([
            mod('a', { hideIcon: true, backgroundEmbedding: 'B1' }),
            null,
            mod('b', { backgroundEmbedding: 'B2' }),
        ], undefined)
        expect(r).toEqual({ hideIcon: true, backgroundEmbedding: '\nB1\n\nB2\n' })
    })
    it('캐릭터의 hideChatIcon 이 참이면 참', () => {
        expect(computeModuleDisplayState([mod('a')], true).hideIcon).toBe(true)
    })
    it('아무것도 없으면 거짓과 빈 문자열', () => {
        expect(computeModuleDisplayState([], undefined)).toEqual({ hideIcon: false, backgroundEmbedding: '' })
        expect(computeModuleDisplayState([mod('a')], false)).toEqual({ hideIcon: false, backgroundEmbedding: '' })
    })
})

describe('moduleListKey', () => {
    it('id 를 - 로 잇는다', () => {
        expect(moduleListKey([mod('a'), mod('b')])).toBe('a-b')
        expect(moduleListKey([])).toBe('')
    })
})
