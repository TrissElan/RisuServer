import { describe, expect, test } from 'vitest'
import { createLuaRuntime } from '../runtime'
import { createTestDeps, createTestEnv } from '../lua.testkit'

// 원본: reference/src/ts/process/scriptings.ts:786-895
function setup(characters: unknown[], overrides = {}) {
  const deps = createTestDeps()
  const runtime = createLuaRuntime(deps)
  const t = createTestEnv(overrides, characters)
  const run = (code: string, arg: Record<string, unknown> = {}) =>
    runtime.runScripted(code, { char: characters[0] as never, chat: { message: [] } as never, mode: 'start', ...arg }, t.env)
  return { deps, runtime, run, ...t }
}

const lore = (comment: string, content: string) => ({ comment, content, key: '', alwaysActive: false })
const wrap = (body: string) => `onStart = async(function(id) ${body} end)`

describe('getLoreBooksMain', () => {
  test('로컬, 전역, 모듈 세 곳에서 찾고 CBS 에는 선택된 캐릭터를 넘긴다', async () => {
    const seen: unknown[] = []
    const chara = {
      type: 'character', chatPage: 1, globalLore: [lore('k', 'G'), lore('other', 'no')],
      chats: [{ localLore: [lore('k', 'wrong page')] }, { localLore: [lore('k', 'L')] }],
    }
    const { run } = setup([chara], {
      getModuleLorebooks: () => [lore('k', 'M')],
      parseCbs: (text: string, arg: { chara?: unknown }) => { seen.push(arg?.chara); return `[${text}]` },
    })
    const r = await run(`function onStart(id) return getLoreBooksMain('bad', 'k') end`)
    expect(JSON.parse(r.res).map((b: { content: string }) => b.content)).toEqual(['[L]', '[G]', '[M]'])
    expect(seen).toEqual([chara, chara, chara])
  })

  test('chatPage 에 채팅이 없으면 로컬은 빈 목록', async () => {
    const { run } = setup([{ type: 'character', chatPage: 3, globalLore: [lore('k', 'G')], chats: [] }])
    const r = await run(`function onStart(id) return getLoreBooksMain(id, 'k') end`)
    expect(JSON.parse(r.res).length).toBe(1)
  })

  test('캐릭터가 아니면 nil', async () => {
    const { run } = setup([{ type: 'group', chatPage: 0, chats: [] }])
    const r = await run(`function onStart(id) return getLoreBooksMain(id, 'k') end`)
    expect(r.res ?? null).toBeNull()
  })

  test('Lua 의 getLoreBooks 는 표로 돌려준다', async () => {
    const { run } = setup([{ type: 'character', chatPage: 0, globalLore: [lore('k', 'G')], chats: [{ localLore: [] }] }])
    const r = await run(`function onStart(id) return getLoreBooks(id, 'k')[1].content end`)
    expect(r.res).toBe('cbs(G)+chara')
  })
})

describe('upsertLocalLoreBook', () => {
  const makeChar = () => ({ type: 'character', chatPage: 0, globalLore: [], chats: [{ localLore: [lore('same', 'old'), lore('keep', 'k')] }] })

  test('같은 이름을 빼고 새 항목을 뒤에 붙인다(키 순서 그대로)', async () => {
    const chara: any = makeChar()
    const { run, mutated } = setup([chara])
    await run(`function onStart(id) upsertLocalLoreBook(id, 'same', 'new', { alwaysActive = true, insertOrder = 7, key = 'a', secondKey = 'b', regex = true }) end`)
    const list = chara.chats[0].localLore
    expect(list.map((b: any) => b.comment)).toEqual(['keep', 'same'])
    expect(list[1]).toEqual({
      alwaysActive: true, comment: 'same', content: 'new', insertorder: 7, mode: 'normal', key: 'a', secondkey: 'b', selective: true, useRegex: true,
    })
    expect(Object.keys(list[1])).toEqual(['alwaysActive', 'comment', 'content', 'insertorder', 'mode', 'key', 'secondkey', 'selective', 'useRegex'])
    expect(mutated).toEqual(['character'])
  })

  test('기본값', async () => {
    const chara: any = makeChar()
    const { run } = setup([chara])
    await run(`function onStart(id) upsertLocalLoreBook(id, 'n', 'c', {}) end`)
    expect(chara.chats[0].localLore[2]).toEqual({
      alwaysActive: false, comment: 'n', content: 'c', insertorder: 100, mode: 'normal', key: '', secondkey: '', selective: false, useRegex: false,
    })
  })

  test('엔진을 만든 호출의 char 에 적용한다(두 번째 호출에 다른 char 를 넘겨도)', async () => {
    const first: any = makeChar()
    const second: any = makeChar()
    const { run } = setup([first])
    const code = `function onStart(id) upsertLocalLoreBook(id, 'x', 'c', {}) end`
    await run(code, { char: first })
    await run(code, { char: second })
    expect(first.chats[0].localLore.filter((b: any) => b.comment === 'x').length).toBe(1)
    expect(second.chats[0].localLore.length).toBe(2)
  })

  test('options 가 nil 이면 TypeError 로 실패하고 알리지 않는다', async () => {
    const chara: any = makeChar()
    const { run, mutated } = setup([chara])
    const r = await run(`function onStart(id) local ok, err = pcall(upsertLocalLoreBook, id, 'x', 'c', nil) return { ok = ok, err = tostring(err) } end`)
    expect(r.res.ok).toBe(false)
    expect(r.res.err).toMatch(/null|undefined|destructur|iterable/i)
    expect(chara.chats[0].localLore.length).toBe(2)
    expect(mutated).toEqual([])
  })

  test('권한이 없거나 캐릭터가 아니면 아무것도 하지 않는다', async () => {
    const chara: any = makeChar()
    const { run, mutated } = setup([chara])
    await run(`function onStart(id) upsertLocalLoreBook('bad', 'x', 'c', {}) end`)
    expect(chara.chats[0].localLore.length).toBe(2)
    const group: any = { type: 'group', chats: [], chatPage: 0 }
    const g = setup([group])
    await g.run(`function onStart(id) upsertLocalLoreBook(id, 'x', 'c', {}) end`)
    expect(mutated).toEqual([])
    expect(g.mutated).toEqual([])
  })
})

describe('loadLoreBooksMain', () => {
  const chara = { type: 'character', chatPage: 0, chats: [], globalLore: [] }
  const actives = [
    { prompt: 'aaaa', role: 'assistant' },
    { prompt: '   ', role: 'user' },
    { prompt: 'bb', role: 'system' },
    { prompt: 'cccccc', role: 'user' },
    { prompt: 'd', role: 'user' },
  ]
  const overrides = (extra = {}) => ({
    loadLorebookPrompt: async () => ({ actives }),
    parseCbs: (text: string) => text,
    ...extra,
  })

  test('권한이 없으면 nil', async () => {
    const { run } = setup([chara], overrides())
    const r = await run(wrap(`return loadLoreBooksMain(id, 0):await()`))
    expect(r.res ?? null).toBeNull()
  })

  test('assistant 는 char 로, 빈 prompt 는 건너뛰고, 토큰 한도에서 멈춘다', async () => {
    const t = setup([chara], overrides())
    t.db.maxContext = 8
    const r = await t.run(wrap(`return loadLoreBooksMain(id, 2):await()`), { lowLevelAccess: true })
    // 한도 6: aaaa(4) + bb(2) = 6, cccccc 에서 멈춘다(d 는 보지 않는다)
    expect(JSON.parse(r.res)).toEqual([{ data: 'aaaa', role: 'char' }, { data: 'bb', role: 'system' }])
  })

  test('reserve 가 한도보다 크면 빈 목록', async () => {
    const t = setup([chara], overrides())
    t.db.maxContext = 3
    const r = await t.run(wrap(`return loadLoreBooksMain(id, 10):await()`), { lowLevelAccess: true })
    expect(r.res).toBe('[]')
  })

  test('reserve 가 nil 이면 한도가 NaN 이라 모두 들어간다(Lua 의 loadLoreBooks)', async () => {
    const t = setup([chara], overrides())
    t.db.maxContext = 1
    const r = await t.run(wrap(`return loadLoreBooks(id)`), { lowLevelAccess: true })
    expect(r.res.length ?? Object.keys(r.res).length).toBe(4)
  })

  test('CBS 에는 선택된 캐릭터를 넘긴다', async () => {
    const seen: unknown[] = []
    const t = setup([chara], overrides({ parseCbs: (text: string, arg: { chara?: unknown }) => { seen.push(arg?.chara); return text } }))
    await t.run(wrap(`return loadLoreBooksMain(id, 0):await()`), { lowLevelAccess: true })
    expect(seen.length).toBe(5)
    expect(seen.every((c) => c === chara)).toBe(true)
  })

  test('캐릭터가 아니면 nil', async () => {
    const { run } = setup([{ type: 'group' }], overrides())
    const r = await run(wrap(`return loadLoreBooksMain(id, 0):await()`), { lowLevelAccess: true })
    expect(r.res ?? null).toBeNull()
  })
})
