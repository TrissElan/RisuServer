import { describe, expect, it } from 'vitest'
import type { character } from '../../domain/character'
import type { loreBook } from '../../domain/lorebook'
import {
    LOREBOOK_EXPORT_FILE_NAME,
    buildLorebookExportFile,
    getLorebookTarget,
    importLorebookFile,
} from './importExport'

// 기대값은 원본 reference/src/ts/process/lorebook.svelte.ts:673-771 과 732-750 을 따라 손으로 구했다.

const enc = (s: string) => new TextEncoder().encode(s)
const lore = (k: string): loreBook => ({ key: k, secondkey: '', insertorder: 1, comment: '', content: 'c' + k, mode: 'normal', alwaysActive: false, selective: false })

function char(): character {
    return {
        type: 'character',
        globalLore: [lore('g')],
        chatPage: 1,
        chats: [
            { message: [], note: '', name: 'c0', localLore: [lore('l0')] },
            { message: [], note: '', name: 'c1', localLore: [lore('l1')] },
        ],
    } as unknown as character
}

describe('getLorebookTarget', () => {
    it('global 은 전역, local 은 chatPage 번째 채팅의 로컬', () => {
        const c = char()
        expect(getLorebookTarget(c, 'global')).toBe(c.globalLore)
        expect(getLorebookTarget(c, 'local')).toBe(c.chats[1].localLore)
    })
    it('sglobal 은 원본처럼 TypeError', () => {
        expect(() => getLorebookTarget(char(), 'sglobal')).toThrow(TypeError)
    })
})

describe('importLorebookFile', () => {
    it('type 이 risu 이고 data 가 있으면 항목을 그대로 덧붙인다', () => {
        const target = [lore('a')]
        const r = importLorebookFile(target, enc(JSON.stringify({ type: 'risu', ver: 1, data: [lore('b'), lore('c')] })))
        expect(r).toEqual({})
        expect(target.map(l => l.key)).toEqual(['a', 'b', 'c'])
    })
    it('entries 가 있으면 외부 로어북을 바꿔 덧붙인다', () => {
        const target: loreBook[] = []
        importLorebookFile(target, enc(JSON.stringify({
            entries: {
                '0': { key: ['k1', 'k2'], content: 'hello', order: 7, constant: true, comment: 'cm' },
            },
        })))
        expect(target).toEqual([{
            key: 'k1, k2',
            insertorder: 7,
            comment: 'cm',
            content: 'hello',
            mode: 'normal',
            alwaysActive: true,
            secondkey: '',
            selective: false,
        }])
    })
    it('risu 인데 data 가 없고 entries 도 없으면 아무것도 하지 않고 오류도 없다', () => {
        const target = [lore('a')]
        expect(importLorebookFile(target, enc(JSON.stringify({ type: 'risu' })))).toEqual({})
        expect(importLorebookFile(target, enc(JSON.stringify({ foo: 1 })))).toEqual({})
        expect(target.length).toBe(1)
    })
    it('type 이 risu 가 아니면 data 가 있어도 entries 만 본다', () => {
        const target: loreBook[] = []
        importLorebookFile(target, enc(JSON.stringify({ type: 'other', data: [lore('x')] })))
        expect(target).toEqual([])
    })
    it('파일이 없으면 아무것도 하지 않는다', () => {
        const target = [lore('a')]
        expect(importLorebookFile(target, undefined)).toEqual({})
        expect(target.length).toBe(1)
    })
    it('JSON 이 아니면 오류를 돌려준다', () => {
        const target = [lore('a')]
        const r = importLorebookFile(target, enc('{bad'))
        expect(r.error).toBeInstanceOf(SyntaxError)
        expect(target.length).toBe(1)
    })
})

describe('buildLorebookExportFile', () => {
    it('global 은 type risu, ver 1, 전역 로어북을 내보낸다', () => {
        const c = char()
        const r = buildLorebookExportFile(c, 'global')
        expect('data' in r).toBe(true)
        if ('data' in r) {
            expect(new TextDecoder().decode(r.data)).toBe(JSON.stringify({ type: 'risu', ver: 1, data: c.globalLore }))
        }
        expect(LOREBOOK_EXPORT_FILE_NAME).toBe('lorebook_export.json')
    })
    it('local 은 chatPage 번째 채팅의 로컬 로어북을 내보낸다', () => {
        const c = char()
        const r = buildLorebookExportFile(c, 'local')
        if (!('data' in r)) throw new Error('data 가 있어야 한다')
        expect(JSON.parse(new TextDecoder().decode(r.data)).data).toEqual([lore('l1')])
    })
    it('sglobal 은 원본처럼 목록을 고르다 난 TypeError 를 error 로 돌려준다', () => {
        const r = buildLorebookExportFile(char(), 'sglobal')
        expect('error' in r).toBe(true)
        if ('error' in r) expect(r.error).toBeInstanceOf(TypeError)
    })
})
