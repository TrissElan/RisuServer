import { describe, expect, test } from 'vitest'
import { createLuaRuntime } from '../runtime'
import { createTestDeps, createTestEnv } from '../lua.testkit'

// 원본: reference/src/ts/process/scriptings.ts:413-495,680-784
function setup(characters: unknown[], overrides = {}) {
  const deps = createTestDeps()
  const runtime = createLuaRuntime(deps)
  const t = createTestEnv(overrides, characters)
  const run = (code: string, arg: Record<string, unknown> = {}) =>
    runtime.runScripted(code, { char: characters[0] as never, chat: { message: [] } as never, mode: 'start', ...arg }, t.env)
  return { deps, runtime, run, ...t }
}

const person = () => ({ type: 'character', name: 'N', desc: 'D', firstMessage: 'F', backgroundHTML: 'B', image: '', chats: [], chatPage: 0 })

describe('getName / setName', () => {
  test('getName 은 권한 없이도 선택된 캐릭터 이름을 돌려준다', async () => {
    const { run } = setup([person()])
    const r = await run(`function onStart(id) return getName('nokey') end`)
    expect(r.res).toBe('N')
  })

  test('setName: 권한이 있으면 바꾸고 바꾼 뒤 한 번 알린다', async () => {
    const chars = [person()]
    const { run, mutated } = setup(chars)
    await run(`function onStart(id) setName(id, 'X') end`)
    expect(chars[0].name).toBe('X')
    expect(mutated).toEqual(['character'])
  })

  test('setName: 권한이 없으면 아무것도 하지 않고 알리지 않는다', async () => {
    const chars = [person()]
    const { run, mutated } = setup(chars)
    await run(`function onStart(id) setName('bad', 'X') end`)
    expect(chars[0].name).toBe('N')
    expect(mutated).toEqual([])
  })

  test("setName: 문자열이 아니면 'Invalid data type' 을 던지고 알리지 않는다", async () => {
    const chars = [person()]
    const { run, mutated } = setup(chars)
    const r = await run(`function onStart(id) local ok, err = pcall(setName, id, 5) return { ok = ok, err = tostring(err) } end`)
    expect(r.res.ok).toBe(false)
    expect(r.res.err).toContain('Invalid data type')
    expect(chars[0].name).toBe('N')
    expect(mutated).toEqual([])
  })
})

describe('getDescription / setDescription', () => {
  test('getDescription: 권한이 있으면 desc, 없으면 nil', async () => {
    const { run } = setup([person()])
    const r = await run(`function onStart(id) return { a = getDescription(id), b = getDescription('bad') } end`)
    expect(r.res.a).toBe('D')
    expect(r.res.b ?? null).toBeNull()
  })

  test("getDescription: 그룹이면 'Character is a group' 을 던진다", async () => {
    const { run } = setup([{ ...person(), type: 'group' }])
    const r = await run(`function onStart(id) local ok, err = pcall(getDescription, id) return { ok = ok, err = tostring(err) } end`)
    expect(r.res.ok).toBe(false)
    expect(r.res.err).toContain('Character is a group')
  })

  test('setDescription: 문자열 data 로 만든 엔진에서는 바뀐다', async () => {
    const chars = [person()]
    const { run, mutated } = setup(chars)
    await run(`function onStart(id) setDescription(id, 'new') end`, { data: 'text' })
    expect(chars[0].desc).toBe('new')
    expect(mutated).toEqual(['character'])
  })

  test("setDescription: 배열 data(editRequest)로 만든 엔진에서는 'Invalid data type'", async () => {
    const chars = [person()]
    const { run, mutated } = setup(chars)
    const r = await run(`
      function onStart(id) local ok, err = pcall(setDescription, id, 'new') return { ok = ok, err = tostring(err) } end
    `, { data: [{ role: 'user', content: 'a' }] })
    expect(r.res.ok).toBe(false)
    expect(r.res.err).toContain('Invalid data type')
    expect(chars[0].desc).toBe('D')
    expect(mutated).toEqual([])
  })

  test('setDescription: 같은 코드의 두 번째 호출도 첫 호출의 data 를 쓴다', async () => {
    const chars = [person()]
    const { run } = setup(chars)
    const code = `function onStart(id) local ok = pcall(setDescription, id, 'again') return ok end`
    const first = await run(code, { data: 'text' })
    expect(first.res).toBe(true)
    expect(chars[0].desc).toBe('again')
    chars[0].desc = 'D'
    const second = await run(code, { data: [{ role: 'user', content: 'a' }] })
    expect(second.res).toBe(true)
    expect(chars[0].desc).toBe('again')
  })

  test("setDescription: 그룹이면 'Character is a group'", async () => {
    const { run } = setup([{ ...person(), type: 'group' }])
    const r = await run(`function onStart(id) local ok, err = pcall(setDescription, id, 'x') return { ok = ok, err = tostring(err) } end`, { data: 'text' })
    expect(r.res.ok).toBe(false)
    expect(r.res.err).toContain('Character is a group')
  })

  test('setDescription: 권한이 없으면 아무것도 하지 않는다', async () => {
    const chars = [person()]
    const { run, mutated } = setup(chars)
    await run(`function onStart(id) setDescription('bad', 'x') end`, { data: 'text' })
    expect(chars[0].desc).toBe('D')
    expect(mutated).toEqual([])
  })
})

describe('첫 메시지, 배경', () => {
  test('getCharacterFirstMessage 는 권한 없이 읽는다', async () => {
    const { run } = setup([person()])
    const r = await run(`function onStart(id) return getCharacterFirstMessage('bad') end`)
    expect(r.res).toBe('F')
  })

  test('setCharacterFirstMessage: 정상, 문자열 아님 false, 권한 없음 nil', async () => {
    const chars = [person()]
    const { run, mutated } = setup(chars)
    const r = await run(`
      function onStart(id)
        return { a = setCharacterFirstMessage(id, 'hi'), b = setCharacterFirstMessage(id, 3), c = setCharacterFirstMessage('bad', 'zz') }
      end
    `)
    expect(r.res.a).toBe(true)
    expect(r.res.b).toBe(false)
    expect(r.res.c ?? null).toBeNull()
    expect(chars[0].firstMessage).toBe('hi')
    expect(mutated).toEqual(['character'])
  })

  test('getBackgroundEmbedding: 권한이 있으면 값, 없으면 nil', async () => {
    const { run } = setup([person()])
    const r = await run(`function onStart(id) return { a = getBackgroundEmbedding(id), b = getBackgroundEmbedding('bad') } end`)
    expect(r.res.a).toBe('B')
    expect(r.res.b ?? null).toBeNull()
  })

  test('setBackgroundEmbedding: 정상, 문자열 아님 false, 권한 없음 nil', async () => {
    const chars = [person()]
    const { run, mutated } = setup(chars)
    const r = await run(`
      function onStart(id)
        return { a = setBackgroundEmbedding(id, '<b/>'), b = setBackgroundEmbedding(id, 1), c = setBackgroundEmbedding('bad', 'q') }
      end
    `)
    expect(r.res.a).toBe(true)
    expect(r.res.b).toBe(false)
    expect(r.res.c ?? null).toBeNull()
    expect(chars[0].backgroundHTML).toBe('<b/>')
    expect(mutated).toEqual(['character'])
  })
})

describe('페르소나', () => {
  test('getPersonaName, getPersonaDescription(선택된 캐릭터로 CBS)', async () => {
    const seen: unknown[] = []
    const chars = [person()]
    const { run } = setup(chars, {
      getUserName: () => 'U',
      getPersonaPrompt: () => 'persona',
      parseCbs: (text: string, arg: { chara?: unknown }) => { seen.push(arg?.chara); return 'cbs:' + text },
    })
    const r = await run(`function onStart(id) return { a = getPersonaName('bad'), b = getPersonaDescription('bad') } end`)
    expect(r.res.a).toBe('U')
    expect(r.res.b).toBe('cbs:persona')
    expect(seen).toEqual([chars[0]])
  })
})

describe('이미지', () => {
  const wrap = (body: string) => `onStart = async(function(id) ${body} end)`

  test('getCharacterImageMain: 성공', async () => {
    const calls: unknown[] = []
    const { run } = setup([{ ...person(), image: 'a/b/pic.png' }], {
      readImage: async (p: string) => { calls.push(['read', p]); return new Uint8Array([1]) },
      inlays: { writeFromSource: async () => '', get: async () => null, writeFromBytes: async (_b: Uint8Array, a: unknown) => { calls.push(['write', a]); return 'ID1' } },
    })
    const r = await run(wrap(`return getCharacterImageMain(id):await()`))
    expect(r.res).toBe('{{inlayed::ID1}}')
    expect(calls).toEqual([['read', 'a/b/pic.png'], ['write', { name: 'a/b/pic.png', ext: 'png', id: 'a/b/pic.png' }]])
  })

  test('getCharacterImageMain: 범위 밖, 그룹, image 없음은 빈 문자열', async () => {
    for (const [chars, sel] of [[[person()], 5], [[person()], -1], [[{ ...person(), type: 'group', image: 'x.png' }], 0], [[person()], 0]] as const) {
      const { run } = setup([...chars], { selectedCharID: sel })
      const r = await run(wrap(`return getCharacterImageMain(id):await()`), { char: {} })
      expect(r.res).toBe('')
    }
  })

  test('getCharacterImageMain: readImage 예외, 쓰기 결과 없음은 빈 문자열', async () => {
    const a = setup([{ ...person(), image: 'x.png' }], { readImage: async () => { throw new Error('no') } })
    expect((await a.run(wrap(`return getCharacterImageMain(id):await()`))).res).toBe('')
    expect(a.deps.logger.errors.length).toBe(1)
    const b = setup([{ ...person(), image: 'x.png' }], {
      inlays: { writeFromSource: async () => '', get: async () => null, writeFromBytes: async () => '' },
    })
    expect((await b.run(wrap(`return getCharacterImageMain(id):await()`))).res).toBe('')
  })

  test('getPersonaImageMain: 성공, 아이콘 없음, 예외', async () => {
    const calls: unknown[] = []
    const ok = setup([person()], {
      getUserIcon: () => 'icons/me.webp',
      inlays: { writeFromSource: async () => '', get: async () => null, writeFromBytes: async (_b: Uint8Array, a: unknown) => { calls.push(a); return 'P1' } },
    })
    expect((await ok.run(wrap(`return getPersonaImageMain(id):await()`))).res).toBe('{{inlayed::P1}}')
    expect(calls).toEqual([{ name: 'icons/me.webp', ext: 'webp', id: 'icons/me.webp' }])
    const none = setup([person()])
    expect((await none.run(wrap(`return getPersonaImageMain(id):await()`))).res).toBe('')
    const bad = setup([person()], { getUserIcon: () => 'a.png', readImage: async () => { throw new Error('x') } })
    expect((await bad.run(wrap(`return getPersonaImageMain(id):await()`))).res).toBe('')
  })
})
