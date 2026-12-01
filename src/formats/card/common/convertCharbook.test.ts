import { describe, expect, it } from 'vitest'
import { convertCharbook } from './convertCharbook'
import type { CharacterBook, charBookEntry } from './types'
import type { loreBook, loreSettings } from '../../../domain/lorebook'

const baseSettings: loreSettings = { tokenBudget: 1, scanDepth: 2, recursiveScanning: false }

function entry(over: Partial<charBookEntry> = {}): charBookEntry {
    return {
        keys: ['k1', 'k2'],
        content: 'X',
        extensions: {},
        enabled: true,
        insertion_order: 5,
        ...over,
    }
}

function run(entries: charBookEntry[], book: Partial<CharacterBook> = {}, lorebook: loreBook[] = []) {
    const charbook: CharacterBook = { extensions: {}, entries, ...book }
    const result = convertCharbook({ lorebook, charbook, loresettings: baseSettings, loreExt: 'before' })
    return { result, charbook }
}

describe('convertCharbook 로어북 설정', () => {
    it('recursive_scanning, scan_depth, token_budget 이 모두 있으면 설정을 바꾼다', () => {
        const { result } = run([], {
            recursive_scanning: true, scan_depth: 7, token_budget: 300,
            extensions: { risu_fullWordMatching: true },
        })
        expect(result.loresettings).toEqual({
            tokenBudget: 300, scanDepth: 7, recursiveScanning: true, fullWordMatching: true,
        })
    })

    it('risu_fullWordMatching 이 없으면 fullWordMatching 은 false 다', () => {
        const { result } = run([], { recursive_scanning: false, scan_depth: 0, token_budget: 0 })
        // 0 과 false 는 null/undefined 가 아니므로 값으로 인정한다
        expect(result.loresettings).toEqual({
            tokenBudget: 0, scanDepth: 0, recursiveScanning: false, fullWordMatching: false,
        })
    })

    it('셋 중 하나라도 없으면 받은 설정을 그대로 돌려준다', () => {
        for (const book of [
            { scan_depth: 1, token_budget: 1 },
            { recursive_scanning: true, token_budget: 1 },
            { recursive_scanning: true, scan_depth: 1 },
            { recursive_scanning: null as any, scan_depth: 1, token_budget: 1 },
        ] as Partial<CharacterBook>[]) {
            const { result } = run([], book)
            expect(result.loresettings).toBe(baseSettings)
        }
    })

    it('loreExt 는 항상 charbook.extensions 로 바뀐다', () => {
        const ext = { a: 1 }
        const { result } = run([], { extensions: ext })
        expect(result.loreExt).toBe(ext)
    })

    it('받은 lorebook 배열에 덧붙이고 같은 배열을 돌려준다', () => {
        const existing = { key: 'old' } as loreBook
        const lorebook = [existing]
        const { result } = run([entry()], {}, lorebook)
        expect(result.lorebook).toBe(lorebook)
        expect(lorebook.length).toBe(2)
        expect(lorebook[0]).toBe(existing)
    })
})

describe('convertCharbook 항목 변환', () => {
    it('기본 필드 대응', () => {
        const { result } = run([entry({
            keys: ['a', 'b'], secondary_keys: ['c', 'd'], insertion_order: 9,
            name: 'N', comment: 'C', constant: true, selective: true, case_sensitive: true,
            use_regex: false, mode: 'folder', folder: 'F',
            extensions: { risu_activationPercent: 40, risu_loreCache: { key: 'k', data: ['d'] }, other: 1 },
        })])
        expect(result.lorebook[0]).toStrictEqual({
            key: 'a, b',
            secondkey: 'c, d',
            insertorder: 9,
            comment: 'N',
            content: 'X',
            mode: 'folder',
            alwaysActive: true,
            selective: true,
            extentions: {
                risu_activationPercent: 40, risu_loreCache: { key: 'k', data: ['d'] }, other: 1,
                risu_case_sensitive: true,
            },
            activationPercent: 40,
            loreCache: { key: 'k', data: ['d'] },
            useRegex: false,
            folder: 'F',
        })
    })

    it('값이 없을 때의 기본값', () => {
        const { result } = run([entry({ extensions: undefined as any })])
        expect(result.lorebook[0]).toStrictEqual({
            key: 'k1, k2',
            secondkey: '',
            insertorder: 5,
            comment: '',
            content: 'X',
            mode: 'normal',
            alwaysActive: false,
            selective: false,
            extentions: { risu_case_sensitive: undefined },
            activationPercent: undefined,
            loreCache: null,
            useRegex: false,
            folder: undefined,
        })
    })

    it('comment 는 name 이 없을 때만 쓴다', () => {
        const { result } = run([entry({ comment: 'C' }), entry({ name: '', comment: 'C' })])
        expect(result.lorebook[0].comment).toBe('C')
        // name 이 빈 문자열이어도 null/undefined 가 아니므로 name 을 쓴다
        expect(result.lorebook[1].comment).toBe('')
    })

    it('use_regex 는 첫 키가 / 로 시작하지 않으면 false 로 바뀐다', () => {
        const { result, charbook } = run([
            entry({ use_regex: true, keys: ['abc'] }),
            entry({ use_regex: true, keys: ['/abc/'] }),
            entry({ use_regex: true, keys: [] }),
            entry({ use_regex: undefined, keys: ['/x/'] }),
        ])
        expect(result.lorebook.map(l => l.useRegex)).toEqual([false, true, false, false])
        // 원본처럼 받은 항목도 고친다
        expect(charbook.entries[0].use_regex).toBe(false)
        expect(charbook.entries[1].use_regex).toBe(true)
    })
})

describe('convertCharbook 확장 필드를 데코레이터로 옮기기', () => {
    it('확률: useProbability 가 참이고 probability 가 100 이 아니면 @@probability', () => {
        const { result, charbook } = run([
            entry({ extensions: { useProbability: true, probability: 50 } }),
            entry({ extensions: { useProbability: true, probability: 100 } }),
            entry({ extensions: { useProbability: false, probability: 50 } }),
            entry({ extensions: { useProbability: true } }),
        ])
        expect(result.lorebook[0].content).toBe('@@probability 50\nX')
        expect(result.lorebook[0].extentions).toStrictEqual({ risu_case_sensitive: undefined })
        // 100 이거나 조건이 안 맞으면 그대로 두고 필드도 지우지 않는다
        expect(result.lorebook[1].content).toBe('X')
        expect(result.lorebook[1].extentions).toStrictEqual({ useProbability: true, probability: 100, risu_case_sensitive: undefined })
        expect(result.lorebook[2].content).toBe('X')
        expect(result.lorebook[3].content).toBe('X')
        // 원본처럼 받은 항목의 extensions 에서도 지워진다
        expect(charbook.entries[0].extensions).toEqual({})
    })

    it('깊이: position 4 + depth 숫자 + role 숫자면 @@depth, @@role', () => {
        const { result } = run([
            entry({ extensions: { position: 4, depth: 2, role: 0 } }),
            entry({ extensions: { position: 4, depth: 3, role: 1 } }),
            entry({ extensions: { position: 4, depth: 4, role: 2 } }),
            entry({ extensions: { position: 4, depth: 4, role: 5 } }),
            entry({ extensions: { position: 4, depth: '4', role: 1 } }),
            entry({ extensions: { position: 3, depth: 4, role: 1 } }),
            entry({ extensions: { position: 4, depth: 4 } }),
        ])
        const c = result.lorebook.map(l => l.content)
        expect(c[0]).toBe('@@depth 2\n@@role system\nX')
        expect(c[1]).toBe('@@depth 3\n@@role user\nX')
        expect(c[2]).toBe('@@depth 4\n@@role assistant\nX')
        // 범위를 벗어난 role 은 원본 그대로 'undefined' 문자열이 된다
        expect(c[3]).toBe('@@depth 4\n@@role undefined\nX')
        expect(c[4]).toBe('X')
        expect(c[5]).toBe('X')
        expect(c[6]).toBe('X')
        expect(result.lorebook[0].extentions).toStrictEqual({ risu_case_sensitive: undefined })
        expect(result.lorebook[4].extentions).toStrictEqual({ position: 4, depth: '4', role: 1, risu_case_sensitive: undefined })
    })

    it('selectiveLogic 1: selective 를 끄고 @@exclude_keys_all 한 줄', () => {
        const { result } = run([entry({ selective: true, secondary_keys: ['a', 'b'], extensions: { selectiveLogic: 1 } })])
        expect(result.lorebook[0].content).toBe('@@exclude_keys_all a,b\nX')
        expect(result.lorebook[0].selective).toBe(false)
        // selectiveLogic 필드는 지우지 않는다
        expect(result.lorebook[0].extentions).toStrictEqual({ selectiveLogic: 1, risu_case_sensitive: undefined })
    })

    it('selectiveLogic 2: 키마다 @@exclude_keys 를 앞에 붙인다(나중 키가 더 앞)', () => {
        const { result } = run([entry({ selective: true, secondary_keys: ['a', 'b'], extensions: { selectiveLogic: 2 } })])
        expect(result.lorebook[0].content).toBe('@@exclude_keys b\n@@exclude_keys a\nX')
        expect(result.lorebook[0].selective).toBe(false)
    })

    it('selectiveLogic 3: 키마다 @@additional_keys 를 앞에 붙인다', () => {
        const { result } = run([entry({ selective: true, secondary_keys: ['a', 'b'], extensions: { selectiveLogic: 3 } })])
        expect(result.lorebook[0].content).toBe('@@additional_keys b\n@@additional_keys a\nX')
        expect(result.lorebook[0].selective).toBe(false)
    })

    it('selectiveLogic 0 은 바꾸는 것이 없다', () => {
        const { result } = run([entry({ selective: true, secondary_keys: ['a'], extensions: { selectiveLogic: 0 } })])
        expect(result.lorebook[0].content).toBe('X')
        expect(result.lorebook[0].selective).toBe(true)
    })

    it('selectiveLogic 이 있어도 secondary_keys 가 없거나 비었거나 숫자가 아니면 건드리지 않는다', () => {
        const { result } = run([
            entry({ selective: true, extensions: { selectiveLogic: 1 } }),
            entry({ selective: true, secondary_keys: [], extensions: { selectiveLogic: 2 } }),
            entry({ selective: true, secondary_keys: ['a'], extensions: { selectiveLogic: '1' } }),
            entry({ selective: true, secondary_keys: ['a'], extensions: { selectiveLogic: 9 } }),
        ])
        expect(result.lorebook.map(l => l.content)).toEqual(['X', 'X', 'X', 'X'])
        expect(result.lorebook.map(l => l.selective)).toEqual([true, true, true, true])
    })

    it('delay: 0 보다 큰 숫자면 @@activate_only_after 를 붙이고 지운다', () => {
        const { result } = run([
            entry({ extensions: { delay: 3 } }),
            entry({ extensions: { delay: 0 } }),
            entry({ extensions: { delay: '3' } }),
            entry({ extensions: { delay: -1 } }),
        ])
        expect(result.lorebook[0].content).toBe('@@activate_only_after 3\nX')
        expect(result.lorebook[0].extentions).toStrictEqual({ risu_case_sensitive: undefined })
        expect(result.lorebook[1].content).toBe('X')
        expect(result.lorebook[1].extentions).toStrictEqual({ delay: 0, risu_case_sensitive: undefined })
        expect(result.lorebook[2].content).toBe('X')
        expect(result.lorebook[3].content).toBe('X')
    })

    it('match_whole_words: true 는 @@match_full_word, false 는 @@match_partial_word, 그 밖은 그대로', () => {
        const { result } = run([
            entry({ extensions: { match_whole_words: true } }),
            entry({ extensions: { match_whole_words: false } }),
            entry({ extensions: { match_whole_words: null } }),
            entry({ extensions: { match_whole_words: 'true' } }),
            entry({ extensions: {} }),
        ])
        expect(result.lorebook.map(l => l.content)).toEqual([
            '@@match_full_word\nX',
            '@@match_partial_word\nX',
            'X',
            'X',
            'X',
        ])
        expect(result.lorebook[0].extentions).toStrictEqual({ risu_case_sensitive: undefined })
        expect(result.lorebook[1].extentions).toStrictEqual({ risu_case_sensitive: undefined })
        expect(result.lorebook[2].extentions).toStrictEqual({ match_whole_words: null, risu_case_sensitive: undefined })
    })

    it('여러 규칙이 겹치면 나중에 적용된 줄이 더 앞에 온다', () => {
        const { result } = run([entry({
            secondary_keys: ['s'],
            extensions: {
                useProbability: true, probability: 50,
                position: 4, depth: 1, role: 1,
                selectiveLogic: 1,
                delay: 2,
                match_whole_words: true,
            },
        })])
        expect(result.lorebook[0].content).toBe(
            '@@match_full_word\n' +
            '@@activate_only_after 2\n' +
            '@@exclude_keys_all s\n' +
            '@@depth 1\n@@role user\n' +
            '@@probability 50\n' +
            'X',
        )
        expect(result.lorebook[0].extentions).toStrictEqual({ selectiveLogic: 1, risu_case_sensitive: undefined })
    })
})
