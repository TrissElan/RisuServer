import { describe, expect, it } from 'vitest'
import type { character } from '../../domain/character'
import type { loreBook } from '../../domain/lorebook'
import { runEffects } from './trigger.testkit'

// 기대값은 원본 reference/src/ts/process/triggers.ts:1979-2035, 2473-2608 을 읽고 손으로 구했다.
type Result = Awaited<ReturnType<typeof runEffects>>
const state = (r: Result, key: string) => r.result!.chat.scriptstate?.['$' + key]
const IDX = (index: string) => ({ indexType: 'value' as const, index })
const lore = (comment: string, content: string, extra: Partial<loreBook> = {}): loreBook => ({
    key: comment + '-key', secondkey: '', insertorder: 50, comment, content, mode: 'normal', alwaysActive: false, selective: false, ...extra,
})
const books = () => [lore('first', 'C1'), lore('second', 'C2', { insertorder: 0 }), lore('third', 'C3')]
const withBooks = (effects: Parameters<typeof runEffects>[0], globalLore: loreBook[] = books(), arg: Parameters<typeof runEffects>[1] = {}) =>
    runEffects(effects, { ...arg, charOverrides: { globalLore, ...arg.charOverrides } })
const dbLore = (r: Result) => (r.ctx.db.characters[0] as character).globalLore

describe('읽기', () => {
    it('v2GetLorebookCount, v2GetLorebookCountNew', async () => {
        const r = await withBooks([
            { type: 'v2GetLorebookCount', outputVar: 'a', indent: 0 },
            { type: 'v2GetLorebookCountNew', outputVar: 'b', indent: 0 },
        ])
        expect(state(r, 'a')).toBe('3')
        expect(state(r, 'b')).toBe('3')
    })
    it('globalLore 가 없으면 빈 배열로 본다', async () => {
        const r = await runEffects([{ type: 'v2GetLorebookCount', outputVar: 'a', indent: 0 }], { charOverrides: { globalLore: undefined } })
        expect(state(r, 'a')).toBe('0')
    })
    it('v2GetLorebookEntry: 항목의 [1] 은 객체에 없으므로 null, 범위 밖도 null, NaN 이면 0번', async () => {
        const entry = [{ 0: 'zero', 1: 'one' } as unknown as loreBook]
        const get = (i: string, list = books()) => withBooks([{ type: 'v2GetLorebookEntry', ...IDX(i), outputVar: 'o', indent: 0 }], list)
        expect(state(await get('0'), 'o')).toBe('null')
        expect(state(await get('9'), 'o')).toBe('null')
        expect(state(await get('0', entry), 'o')).toBe('one')
        expect(state(await get('abc', entry), 'o')).toBe('one')
    })
    it('v2GetLorebook: 첫 원소가 target 인 항목의 [1], 없으면 null', async () => {
        const entry = [{ 0: 'T', 1: 'val' } as unknown as loreBook]
        const get = (target: string, list: loreBook[]) => withBooks([{ type: 'v2GetLorebook', target, targetType: 'value', outputVar: 'o', indent: 0 }], list)
        expect(state(await get('T', entry), 'o')).toBe('val')
        expect(state(await get('first', books()), 'o')).toBe('null')
    })
    it('v2GetLorebookIndexViaName: 첫 원소가 name 인 항목의 번호, 없으면 -1', async () => {
        const entry = [lore('x', ''), { 0: 'N' } as unknown as loreBook]
        const get = (name: string, list: loreBook[]) => withBooks([{ type: 'v2GetLorebookIndexViaName', name, nameType: 'value', outputVar: 'o', indent: 0 }], list)
        expect(state(await get('N', entry), 'o')).toBe('1')
        expect(state(await get('first', books()), 'o')).toBe('-1')
    })
    it('v2GetAllLorebooks: content 가 있는 항목만 JSON 배열로', async () => {
        const list = [lore('a', 'A'), null as unknown as loreBook, { comment: 'nocontent' } as unknown as loreBook, lore('b', 'B')]
        const r = await withBooks([{ type: 'v2GetAllLorebooks', outputVar: 'o', indent: 0 }], list)
        expect(state(r, 'o')).toBe('["A","B"]')
    })
    it('v2GetLorebookByName: comment 를 대소문자 없이 정규식으로 찾아 번호 배열을 준다', async () => {
        const get = (name: string) => withBooks([{ type: 'v2GetLorebookByName', name, nameType: 'value', outputVar: 'o', indent: 0 }])
        expect(state(await get('^S'), 'o')).toBe('[1]')
        expect(state(await get('i'), 'o')).toBe('[0,2]')
        expect(state(await get('zzz'), 'o')).toBe('[]')
    })
    it('v2GetLorebookByName: 잘못된 정규식은 예외가 그대로 나간다', async () => {
        await expect(withBooks([{ type: 'v2GetLorebookByName', name: '(', nameType: 'value', outputVar: 'o', indent: 0 }])).rejects.toThrow()
    })
    it('v2GetLorebookByIndex: content, 범위 밖과 NaN 은 null', async () => {
        const get = (i: string) => withBooks([{ type: 'v2GetLorebookByIndex', ...IDX(i), outputVar: 'o', indent: 0 }])
        expect(state(await get('1'), 'o')).toBe('C2')
        expect(state(await get('3'), 'o')).toBe('null')
        expect(state(await get('-1'), 'o')).toBe('null')
        expect(state(await get('abc'), 'o')).toBe('null')
    })
})

describe('쓰기', () => {
    it('v2ModifyLorebook: 첫 원소가 target 인 항목의 [1] 을 바꾸고 DB 에 복사본을 넣는다', async () => {
        const entry = { 0: 'T', 1: 'old' } as unknown as loreBook
        const r = await withBooks([{ type: 'v2ModifyLorebook', target: 'T', targetType: 'value', value: 'NEW', valueType: 'value', indent: 0 }], [entry])
        expect((dbLore(r)[0] as unknown as Record<number, string>)[1]).toBe('NEW')
    })
    it('v2ModifyLorebook: 맞는 항목이 없으면 바뀌지 않는다', async () => {
        const r = await withBooks([{ type: 'v2ModifyLorebook', target: 'first', targetType: 'value', value: 'NEW', valueType: 'value', indent: 0 }])
        expect(dbLore(r)).toEqual(books())
    })
    it('v2SetLorebookActivation: [2] 에 값을 쓰고, 범위 밖이면 TypeError', async () => {
        const r = await withBooks([{ type: 'v2SetLorebookActivation', ...IDX('1'), value: true, indent: 0 }])
        expect((dbLore(r)[1] as unknown as Record<number, unknown>)[2]).toBe(true)
        expect((dbLore(r)[0] as unknown as Record<number, unknown>)[2]).toBeUndefined()
        await expect(withBooks([{ type: 'v2SetLorebookActivation', ...IDX('9'), value: true, indent: 0 }])).rejects.toThrow(TypeError)
    })
    it('v2CreateLorebook: 원본의 필드, 순서, 기본값으로 끝에 넣는다', async () => {
        const create = (insertOrder: string) => withBooks([{
            type: 'v2CreateLorebook', name: 'NAME', nameType: 'value', key: 'KEY', keyType: 'value', content: 'CONTENT', contentType: 'value',
            insertOrder, insertOrderType: 'value', indent: 0,
        }])
        const r = await create('7')
        const added = dbLore(r)[3]
        expect(dbLore(r).length).toBe(4)
        expect(added).toEqual({ key: 'KEY', comment: 'NAME', content: 'CONTENT', mode: 'normal', insertorder: 7, alwaysActive: false, secondkey: '', selective: false })
        expect(Object.keys(added)).toEqual(['key', 'comment', 'content', 'mode', 'insertorder', 'alwaysActive', 'secondkey', 'selective'])
        expect(dbLore(await create('abc'))[3].insertorder).toBe(100)
    })
    it('일반 모드에서는 DB 에 복사본을 넣고, displayMode 에서는 같은 배열을 넣는다', async () => {
        const effect = { type: 'v2DeleteLorebookByIndex', ...IDX('0'), indent: 0 } as const
        const normal = await withBooks([effect])
        expect(dbLore(normal)).not.toBe(normal.char.globalLore)
        const list = books()
        const shown = await withBooks([effect], list, { arg: { displayMode: true, tempVars: {} } })
        expect(dbLore(shown)).toBe(list)
        expect(list.map((b) => b.comment)).toEqual(['second', 'third'])
    })
    it('v2ModifyLorebookByIndex: {{slot}} 를 현재 값으로 바꾼다', async () => {
        const r = await withBooks([{
            type: 'v2ModifyLorebookByIndex', ...IDX('1'),
            name: '{{slot}}!', nameType: 'value', key: '{{slot}}+k', keyType: 'value', content: '<{{slot}}>', contentType: 'value',
            insertOrder: '{{slot}}5', insertOrderType: 'value', indent: 0,
        }])
        // 두 번째 항목: comment 'second', key 'second-key', content 'C2', insertorder 0 (0 이면 100 으로 본다)
        expect(dbLore(r)[1]).toMatchObject({ comment: 'second!', key: 'second-key+k', content: '<C2>', insertorder: 1005 })
    })
    it('v2ModifyLorebookByIndex: 숫자가 아닌 insertOrder 는 반영하지 않고, 범위 밖은 아무것도 안 한다', async () => {
        const base = { type: 'v2ModifyLorebookByIndex', name: 'n', nameType: 'value', key: 'k', keyType: 'value', content: 'c', contentType: 'value', insertOrderType: 'value', indent: 0 } as const
        const r = await withBooks([{ ...base, ...IDX('0'), insertOrder: 'abc' }])
        expect(dbLore(r)[0]).toMatchObject({ comment: 'n', key: 'k', content: 'c', insertorder: 50 })
        const out = await withBooks([{ ...base, ...IDX('9'), insertOrder: '1' }])
        expect(dbLore(out)).toEqual(books())
    })
    it('v2DeleteLorebookByIndex: 그 번호를 지운다, 범위 밖은 아무것도 안 한다', async () => {
        const r = await withBooks([{ type: 'v2DeleteLorebookByIndex', ...IDX('1'), indent: 0 }])
        expect(dbLore(r).map((b) => b.comment)).toEqual(['first', 'third'])
        const out = await withBooks([{ type: 'v2DeleteLorebookByIndex', ...IDX('3'), indent: 0 }])
        expect(dbLore(out)).toEqual(books())
    })
    it('v2SetLorebookAlwaysActive', async () => {
        const r = await withBooks([{ type: 'v2SetLorebookAlwaysActive', ...IDX('2'), value: true, indent: 0 }])
        expect(dbLore(r).map((b) => b.alwaysActive)).toEqual([false, false, true])
        const out = await withBooks([{ type: 'v2SetLorebookAlwaysActive', ...IDX('-1'), value: true, indent: 0 }])
        expect(dbLore(out).map((b) => b.alwaysActive)).toEqual([false, false, false])
    })
    it('쓰기 효과 뒤 DB 캐릭터는 복사본이다(일반 모드)', async () => {
        const r = await withBooks([{ type: 'v2SetLorebookAlwaysActive', ...IDX('0'), value: true, indent: 0 }])
        expect(r.ctx.db.characters[0]).not.toBe(r.char)
    })
})
