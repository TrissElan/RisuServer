import { describe, expect, test, vi } from 'vitest'
import { createLuaRuntime } from './runtime'
import { createRecordingFactory, createTestDeps, createTestEnv } from './lua.testkit'

// 원본: reference/src/ts/process/scriptings.test.ts (vi.mock 하던 것은 가짜 환경으로 넣는다)
function setup(depsOptions: Parameters<typeof createTestDeps>[0] = {}, envOverrides = {}, characters: unknown[] = []) {
  const deps = createTestDeps(depsOptions)
  const runtime = createLuaRuntime(deps)
  const t = createTestEnv(envOverrides, characters)
  return { deps, runtime, ...t }
}

// 원본: reference/src/ts/process/scriptings.test.ts:63-81
test('does not stop generation when setStateChanged is a no-op', async () => {
  const { runtime, env } = setup()
  const result = await runtime.runScripted(
    `
      function onStart(id)
        return setStateChanged(id, "unchanged", "value")
      end
    `,
    {
      char: {} as never,
      chat: { message: [] } as never,
      setVar: () => false,
      getVar: () => 'null',
      mode: 'start',
    },
    env
  )

  expect(result.stopSending).toBe(false)
  expect(result.res).toBeNull()
})

// 원본: reference/src/ts/process/scriptings.test.ts:83-92
test('keeps explicit false as the generation stop signal', async () => {
  const { runtime, env } = setup()
  const result = await runtime.runScripted('function onStart() return false end', {
    char: {} as never,
    chat: { message: [] } as never,
    mode: 'start',
  }, env)

  expect(result.res).toBe(false)
  expect(result.stopSending).toBe(true)
})

// 원본: reference/src/ts/process/scriptings.test.ts:94-117
test.each(['editDisplay', 'editInput', 'editOutput', 'editRequest'])('skips %s without listeners after initializing the script once', async (mode) => {
  const { runtime, env } = setup()
  const getVar = vi.fn(() => 'initialized')
  const code = `
    getChatVar('', 'initialization')
    json.decode = function() error('Unexpected listener dispatch') end
    json.encode = function() error('Unexpected listener dispatch') end
  `
  const data = mode === 'editRequest' ? [{ content: 'hello', role: 'user' as const }] : 'hello'

  for (let index = 0; index < 2; index++) {
    const result = await runtime.runScripted(code, {
      char: {} as never,
      chat: { message: [] } as never,
      data,
      getVar,
      meta: {},
      mode,
    }, env)

    expect(result.res).toBe(data)
    expect(result.stopSending).toBe(false)
  }
  expect(getVar).toHaveBeenCalledExactlyOnceWith('initialization')
})

// 원본: reference/src/ts/process/scriptings.test.ts:119-134
test.each(['editDisplay', 'editInput', 'editOutput', 'editRequest'])('executes registered %s listeners', async (mode) => {
  const { runtime, env } = setup()
  const result = await runtime.runScripted(`
    local event = '${mode}'
    listenEdit(event, function(id, value, meta)
      return value .. meta.suffix
    end)
  `, {
    char: {} as never,
    chat: { message: [] } as never,
    data: 'hello',
    meta: { suffix: ' world' },
    mode,
  }, env)

  expect(result.res).toBe('hello world')
})

// 원본: reference/src/ts/process/scriptings.test.ts:136-152
test('clears listener registration when script replacement recreates the engine', async () => {
  const { runtime, env } = setup()
  const options = {
    char: {} as never,
    chat: { message: [] } as never,
    data: 'original',
    mode: 'editDisplay',
  }
  const registered = await runtime.runScripted(`
    listenEdit('editDisplay', function() return 'edited' end)
  `, options, env)
  expect(registered.res).toBe('edited')

  const unregistered = await runtime.runScripted(`
    json.decode = function() error('Stale listener registration') end
  `, options, env)
  expect(unregistered.res).toBe('original')
})

// 원본: reference/src/ts/process/scriptings.test.ts:154-177
test('tracks a listener registered after initialization', async () => {
  const { runtime, env } = setup()
  let register: () => void = () => { throw new Error('Missing registration callback') }
  const code = `
    getChatVar('', function()
      listenEdit('editDisplay', function(id, value) return value .. ' edited' end)
    end)
  `
  const options = {
    char: {} as never,
    chat: { message: [] } as never,
    data: 'original',
    getVar: vi.fn((callback: unknown) => {
      register = callback as () => void
      return ''
    }),
    mode: 'editDisplay',
  }

  const before = await runtime.runScripted(code, options, env)
  expect(before.res).toBe('original')
  register()
  const after = await runtime.runScripted(code, options, env)
  expect(after.res).toBe('original edited')
})

// 원본: reference/src/ts/process/scriptings.test.ts:179-214
test('setFullChat preserves message metadata on an identity round-trip', async () => {
  const { runtime, env } = setup()
  const message = [
    {
      role: 'user',
      data: 'hello',
      chatId: 'id-user',
      time: 100,
      name: 'alice',
      otherUser: true,
    },
    {
      role: 'char',
      data: 'hi',
      chatId: 'id-char',
      time: 200,
      saying: 'char-a',
      generationInfo: { generationId: 'gen-1', model: 'model-x' },
      promptInfo: { promptText: [] },
    },
  ]

  const result = await runtime.runScripted(
    `
      function onStart(id)
        setFullChat(id, getFullChat(id))
      end
    `,
    {
      char: {} as never,
      chat: { message: structuredClone(message) } as never,
      mode: 'start',
    },
    env
  )

  expect(result.chat.message).toEqual(message)
})

// 원본: reference/src/ts/process/scriptings.test.ts:216-245
test('setFullChat matches messages by chatId and only overwrites role and data', async () => {
  const { runtime, env } = setup()
  const result = await runtime.runScripted(
    `
      function onStart(id)
        local chat = getFullChat(id)
        chat[1].data = "edited"
        chat[2].role = "user"
        chat[2].time = 999
        table.insert(chat, 1, { role = "char", data = "prepended" })
        setFullChat(id, chat)
      end
    `,
    {
      char: {} as never,
      chat: {
        message: [
          { role: 'user', data: 'first', chatId: 'id-1', time: 1 },
          { role: 'char', data: 'second', chatId: 'id-2', time: 2, generationInfo: { generationId: 'gen-2' } },
        ],
      } as never,
      mode: 'start',
    },
    env
  )

  expect(result.chat.message).toEqual([
    { role: 'char', data: 'prepended' },
    { role: 'user', data: 'edited', chatId: 'id-1', time: 1 },
    { role: 'user', data: 'second', chatId: 'id-2', time: 2, generationInfo: { generationId: 'gen-2' } },
  ])
})

// 원본: reference/src/ts/process/scriptings.test.ts:247-274
test('setFullChat drops messages that are no longer present and does not alias duplicated chatIds', async () => {
  const { runtime, env } = setup()
  const result = await runtime.runScripted(
    `
      function onStart(id)
        local chat = getFullChat(id)
        table.remove(chat, 1)
        table.insert(chat, { role = chat[1].role, data = "copy", chatId = chat[1].chatId })
        setFullChat(id, chat)
      end
    `,
    {
      char: {} as never,
      chat: {
        message: [
          { role: 'user', data: 'first', chatId: 'id-1', time: 1 },
          { role: 'char', data: 'second', chatId: 'id-2', time: 2 },
        ],
      } as never,
      mode: 'start',
    },
    env
  )

  expect(result.chat.message).toEqual([
    { role: 'char', data: 'second', chatId: 'id-2', time: 2 },
    { role: 'char', data: 'copy' },
  ])
  expect(result.chat.message[0]).not.toBe(result.chat.message[1])
})

describe('접근 키(원본 scriptings.ts:1102-1111, 1221-1222)', () => {
  // 원본 테스트 154-177 의 수법: 첫 호출 때 Lua 함수를 getVar 로 받아 두었다가 JS 가 나중에 부른다
  const leakCode = (body: string, mode: string) => `
    getChatVar('', function(a, b) ${body} end)
    ${mode === 'editDisplay'
      ? `listenEdit('editDisplay', function(id, value) saved = saved or id; return value end)`
      : `function onStart(id) saved = saved or id end`}
  `

  test('editDisplay 모드에서 setChat 은 무시되고 setChatVar 는 된다', async () => {
    const { runtime, env } = setup()
    const setVar = vi.fn(() => true)
    const chat = { message: [{ role: 'user', data: 'orig' }] }
    await runtime.runScripted(`
      listenEdit('editDisplay', function(id, value)
        setChat(id, 0, 'changed')
        setChatVar(id, 'k', 'v')
        return value
      end)
    `, { char: {} as never, chat: chat as never, data: 'x', setVar, mode: 'editDisplay' }, env)
    expect(chat.message[0].data).toBe('orig')
    expect(setVar).toHaveBeenCalledWith('k', 'v')
  })

  test('editDisplay 키는 지워지지 않아 옛 키로 setChatVar 가 된다', async () => {
    const { runtime, env, deps } = setup()
    let callback: (a: string, b: string) => void = () => { throw new Error('no callback') }
    const setVar = vi.fn(() => true)
    const code = leakCode(`setChatVar(saved, a, b)`, 'editDisplay')
    const options = {
      char: {} as never, chat: { message: [] } as never, data: 'd', setVar, mode: 'editDisplay',
      getVar: vi.fn((cb: unknown) => { callback = cb as never; return '' }),
    }
    await runtime.runScripted(code, options, env)
    await runtime.runScripted(code, options, env)
    callback('leak', '1')
    expect(setVar).toHaveBeenCalledWith('leak', '1')
  })

  test('start 모드의 옛 키로 setChat 은 무시된다', async () => {
    const { runtime, env } = setup()
    let callback: (a: number, b: string) => void = () => { throw new Error('no callback') }
    const code = leakCode(`setChat(saved, a, b)`, 'start')
    const chat = { message: [{ role: 'user', data: 'orig' }] }
    const options = {
      char: {} as never, chat: chat as never, mode: 'start',
      getVar: vi.fn((cb: unknown) => { callback = cb as never; return '' }),
    }
    await runtime.runScripted(code, options, env)
    await runtime.runScripted(code, options, env)
    callback(0, 'leak')
    expect(chat.message[0].data).toBe('orig')
  })

  test('권한 없는 키로 부르면 safe 함수들이 무시되고 async 함수는 Promise 를 돌려준다', async () => {
    const { runtime, env, alerts, reloads, mutated } = setup()
    const setVar = vi.fn(() => true)
    const chat = { message: [{ role: 'user', data: 'orig' }] }
    const result = await runtime.runScripted(`
      onStart = async(function(id)
        local bad = 'bad-key'
        setChat(bad, 0, 'x')
        setChatRole(bad, 0, 'char')
        addChat(bad, 'user', 'y')
        insertChat(bad, 0, 'user', 'y')
        removeChat(bad, 0)
        cutChat(bad, 0, 0)
        setFullChat(bad, {})
        setChatVar(bad, 'k', 'v')
        stopChat(bad)
        alertError(bad, 'm')
        alertNormal(bad, 'm')
        reloadDisplay(bad)
        reloadChat(bad, 1)
        local a = alertInput(bad, 'm')
        local b = alertSelect(bad, {'a'})
        local c = alertConfirm(bad, 'm')
        local t = getTokens(bad, 'abc'):await()
        local good = getTokens(id, 'abc'):await()
        return { a = a, b = b, c = c, t = t, good = good, sleepBad = sleep(bad, 1) }
      end)
    `, { char: {} as never, chat: chat as never, setVar, mode: 'start' }, env)
    expect(chat.message).toEqual([{ role: 'user', data: 'orig' }])
    expect(setVar).not.toHaveBeenCalled()
    expect(result.stopSending).toBe(false)
    expect(alerts).toEqual([])
    expect(reloads).toEqual({ display: 0, chat: [] })
    expect(mutated).toEqual([])
    expect(result.res.t).toBeUndefined()
    expect(result.res.good).toBe(3)
  })
})

test('stopChat: 엔진을 만든 호출만 결과의 stopSending 을 바꾼다', async () => {
  const { runtime, env } = setup()
  const code = 'function onStart(id) stopChat(id) end'
  const options = { char: {} as never, chat: { message: [] } as never, mode: 'start' }
  const first = await runtime.runScripted(code, options, env)
  const second = await runtime.runScripted(code, options, env)
  expect(first.stopSending).toBe(true)
  expect(second.stopSending).toBe(false)
})

test('문법 오류: 처음에는 reject, 같은 코드로 다시 부르면 reject 하지 않고 res 가 없다', async () => {
  const { runtime, env } = setup()
  const options = { char: {} as never, chat: { message: [] } as never, mode: 'start' }
  await expect(runtime.runScripted('function (', options, env)).rejects.toBeDefined()
  const again = await runtime.runScripted('function (', options, env)
  expect(again.res).toBeUndefined()
})

test('실행 오류: onStart 의 error 는 reject 하지 않고 res 가 undefined, logger.error 에 남는다', async () => {
  const { runtime, env, deps } = setup()
  const result = await runtime.runScripted(`function onStart(id) error('boom') end`, { char: {} as never, chat: { message: [] } as never, mode: 'start' }, env)
  expect(result.res).toBeUndefined()
  expect(result.stopSending).toBe(false)
  expect(deps.logger.errors.length).toBe(1)
})

test('모르는 모드 이름은 같은 이름의 전역 함수를 부른다', async () => {
  const { runtime, env } = setup()
  const result = await runtime.runScripted(`function myMode(id) return 'x' .. id end`, { char: {} as never, chat: { message: [] } as never, mode: 'myMode' }, env)
  expect(result.res).toMatch(/^xtest-key-\d+$/)
})

test('onButtonClick 은 (id, data), onFormSubmit 은 (id, data, meta JSON 문자열)', async () => {
  const { runtime, env } = setup()
  const button = await runtime.runScripted(`function onButtonClick(id, data) return data end`, { char: {} as never, chat: { message: [] } as never, data: 'btn', mode: 'onButtonClick' }, env)
  expect(button.res).toBe('btn')
  const form = await runtime.runScripted(`function onFormSubmit(id, data, meta) return data .. '|' .. meta end`, { char: {} as never, chat: { message: [] } as never, data: 'd', meta: { a: 1 }, mode: 'onFormSubmit' }, env)
  expect(form.res).toBe('d|{"a":1}')
})

test('input, output 모드는 onInput, onOutput 을 부른다', async () => {
  const { runtime, env } = setup()
  const input = await runtime.runScripted(`function onInput(id) return 'in' end`, { char: {} as never, chat: { message: [] } as never, mode: 'input' }, env)
  const output = await runtime.runScripted(`function onOutput(id) return 'out' end`, { char: {} as never, chat: { message: [] } as never, mode: 'output' }, env)
  expect(input.res).toBe('in')
  expect(output.res).toBe('out')
})

test('mode 를 주지 않으면 manual 이고, char 를 주지 않으면 선택된 캐릭터의 채팅을 쓴다', async () => {
  const chat = { message: [{ role: 'user', data: 'sel' }] }
  const { runtime, env } = setup({}, {}, [{ type: 'character', chatPage: 0, chats: [chat] }])
  const result = await runtime.runScripted(`function manual(id) return getChatData(id, 0) end`, {}, env)
  expect(result.res).toBe('sel')
  expect(result.chat).toBe(chat)
})

test('같은 모드의 동시 두 호출은 차례대로, 다른 모드는 겹쳐 돈다', async () => {
  const { runtime, env } = setup()
  const events: string[] = []
  const setVar = (k: string, v: string) => { events.push(`${k}:${v}`) }
  const code = `
    onStart = async(function(id)
      setChatVar(id, 'start', 'begin')
      sleep(id, 40):await()
      setChatVar(id, 'start', 'end')
    end)
    function onInput(id)
      setChatVar(id, 'input', 'run')
    end
  `
  const base = { char: {} as never, chat: { message: [] } as never, setVar }
  await Promise.all([
    runtime.runScripted(code, { ...base, mode: 'start' }, env),
    runtime.runScripted(code, { ...base, mode: 'start' }, env),
  ])
  expect(events).toEqual(['start:begin', 'start:end', 'start:begin', 'start:end'])

  events.length = 0
  await Promise.all([
    runtime.runScripted(code, { ...base, mode: 'start' }, env),
    (async () => {
      await new Promise((r) => setTimeout(r, 10))
      await runtime.runScripted(code, { ...base, mode: 'input' }, env)
    })(),
  ])
  expect(events).toEqual(['start:begin', 'input:run', 'start:end'])
})

test('처음 두 호출이 동시에 와도 createFactory 는 한 번', async () => {
  const rec = createRecordingFactory()
  const { runtime, env } = setup({ factories: rec.provider })
  const base = { char: {} as never, chat: { message: [] } as never }
  await Promise.all([
    runtime.runScripted('', { ...base, mode: 'start' }, env),
    runtime.runScripted('', { ...base, mode: 'input' }, env),
  ])
  expect(rec.created).toBe(1)
  expect(rec.mounted.map((m) => m.path)).toEqual(['json.lua'])
})

test('라이브러리가 3번 모두 null 이면 빈 json.lua 가 mount 되고 json 을 쓰는 함수는 오류가 난다', async () => {
  const rec = createRecordingFactory()
  const read = vi.fn(async () => null)
  const { runtime, env, deps } = setup({ factories: rec.provider, read })
  const result = await runtime.runScripted(`function onStart(id) return getChat(id, 0) end`, { char: {} as never, chat: { message: [] } as never, mode: 'start' }, env)
  expect(read).toHaveBeenCalledTimes(3)
  expect(rec.mounted).toEqual([{ path: 'json.lua', content: '' }])
  expect(result.res).toBeUndefined()
  expect(deps.logger.errors.length).toBe(1)
})

test('라이브러리 읽기가 예외를 던져도 3번 시도하고 삼킨다', async () => {
  const rec = createRecordingFactory()
  let n = 0
  const read = vi.fn(async () => { n++; if (n < 3) throw new Error('x'); return 'return {}' })
  const { runtime, env } = setup({ factories: rec.provider, read })
  await runtime.runScripted('', { char: {} as never, chat: { message: [] } as never, mode: 'start' }, env)
  expect(read).toHaveBeenCalledTimes(3)
  expect(rec.mounted).toEqual([{ path: 'json.lua', content: 'return {}' }])
})

test('코드가 바뀌면 이전 엔진을 닫고, 같으면 그대로 쓴다', async () => {
  const rec = createRecordingFactory()
  const { runtime, env, deps } = setup({ factories: rec.provider })
  const options = { char: {} as never, chat: { message: [] } as never, mode: 'start' }
  await runtime.runScripted('a = 1', options, env)
  await runtime.runScripted('a = 1', options, env)
  expect(rec.engines.length).toBe(1)
  await runtime.runScripted('a = 2', options, env)
  expect(rec.engines.length).toBe(2)
  expect(rec.engines[0].closed).toBe(true)
  expect(rec.engines[1].closed).toBe(false)
  expect(deps.logger.infos.filter((a) => a[0] === 'Creating new Lua engine for mode:').length).toBe(2)
})

describe('chatApi, uiApi, utilApi 정상 사례', () => {
  test('읽기 함수들', async () => {
    const { runtime, env } = setup({}, {}, [{ type: 'character', firstMessage: 'first', chatPage: 0, chats: [] }])
    const chat = {
      note: 'note!',
      message: [
        { role: 'user', data: 'hello', chatId: 'a', time: 5 },
        { role: 'char', data: 'hi' },
      ],
    }
    const result = await runtime.runScripted(`
      onStart = async(function(id)
        local r = {}
        r.len = getChatLength(id)
        r.data0 = getChatData(id, 0)
        r.role1 = getChatRole(id, 1)
        r.roleMissing = getChatRole(id, 9)
        r.dataMissing = getChatData(id, 9)
        r.main = getChatMain(id, 0)
        r.nullMain = getChatMain(id, 9)
        r.last = getChatMain(id, -1)
        r.recent = getRecentChatsMain(id, 1)
        r.recentNaN = getRecentChatsMain(id, nil)
        r.full = getFullChatMain(id)
        r.note = getAuthorsNote(id)
        r.lastChar = getCharacterLastMessage(id)
        r.lastUser = getUserLastMessage(id)
        r.global = getGlobalVar(id, 'g')
        r.cbs = cbs('x')
        r.hash = hash(id, 'abc'):await()
        r.tokens = getTokens(id, 'abcd'):await()
        r.slept = sleep(id, 1):await()
        r.confirm = alertConfirm(id, 'q'):await()
        r.input = alertInput(id, 'q', 'd'):await()
        r.select = alertSelect(id, {'a', 'b'}):await()
        r.fullTable = getFullChat(id)
        r.chatTable = getChat(id, 1)
        r.recentTable = getRecentChats(id, 5)
        return r
      end)
    `, { char: {} as never, chat: chat as never, mode: 'start' }, env)
    const r = result.res
    expect(r.len).toBe(2)
    expect(r.data0).toBe('hello')
    expect(r.role1).toBe('char')
    expect(r.roleMissing).toBe('')
    expect(r.dataMissing).toBe('')
    expect(r.main).toBe('{"role":"user","data":"hello","time":5,"chatId":"a"}')
    expect(r.nullMain).toBe('null')
    expect(r.last).toBe('{"role":"char","data":"hi","time":0}')
    expect(r.recent).toBe('[{"role":"char","data":"hi","time":0}]')
    expect(r.recentNaN).toBe('[]')
    expect(r.full).toBe('[{"role":"user","data":"hello","time":5,"chatId":"a"},{"role":"char","data":"hi","time":0}]')
    expect(r.note).toBe('note!')
    expect(r.lastChar).toBe('hi')
    expect(r.lastUser).toBe('hello')
    expect(r.global).toBe('global:g')
    expect(r.cbs).toBe('cbs(x)+chara')
    // SHA-256('abc') 의 알려진 값
    expect(r.hash).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
    expect(r.tokens).toBe(4)
    expect(r.slept).toBe(true)
    expect(r.confirm).toBe(true)
    expect(r.input).toBe('input-result')
    expect(r.select).toBe('1')
    expect(r.chatTable.data).toBe('hi')
    expect(r.fullTable.length ?? Object.keys(r.fullTable).length).toBe(2)
    expect(r.recentTable.length ?? Object.keys(r.recentTable).length).toBe(2)
  })

  test('getCharacterLastMessage 는 캐릭터 메시지가 없으면 첫 메시지, getUserLastMessage 는 빈 문자열', async () => {
    const { runtime, env } = setup({}, {}, [{ type: 'character', firstMessage: 'first', chatPage: 0, chats: [] }])
    const result = await runtime.runScripted(`
      function onStart(id) return { a = getCharacterLastMessage(id), b = getUserLastMessage(id) } end
    `, { char: {} as never, chat: { message: [] } as never, mode: 'start' }, env)
    expect(result.res.a).toBe('first')
    expect(result.res.b).toBe('')
  })

  test('쓰기 함수들', async () => {
    const { runtime, env, mutated } = setup()
    const chat = { message: [{ role: 'user', data: 'a', chatId: 'x' }, { role: 'char', data: 'b' }, { role: 'char', data: 'c' }] }
    await runtime.runScripted(`
      function onStart(id)
        setChat(id, 0, 'A')
        setChatRole(id, 1, 'user')
        setChatRole(id, 2, 'whatever')
        addChat(id, 'user', 'd')
        addChat(id, 'x', nil)
        insertChat(id, 0, 'char', 'first')
        removeChat(id, 1)
      end
    `, { char: {} as never, chat: chat as never, mode: 'start' }, env)
    expect(chat.message).toEqual([
      { role: 'char', data: 'first' },
      { role: 'user', data: 'b' },
      { role: 'char', data: 'c' },
      { role: 'user', data: 'd' },
      { role: 'char', data: '' },
    ])
    expect(mutated.length).toBe(7)
    expect(new Set(mutated)).toEqual(new Set(['chat']))
  })

  test('cutChat 은 새 배열로 바꾼다', async () => {
    const { runtime, env } = setup()
    const chat = { message: [{ role: 'user', data: '1' }, { role: 'user', data: '2' }, { role: 'user', data: '3' }] }
    const before = chat.message
    const result = await runtime.runScripted(`function onStart(id) cutChat(id, 1, 3) end`, { char: {} as never, chat: chat as never, mode: 'start' }, env)
    expect(result.chat.message).toEqual([{ role: 'user', data: '2' }, { role: 'user', data: '3' }])
    expect(result.chat.message).not.toBe(before)
  })

  test('변수, 알림, 화면 갱신, 로그', async () => {
    const { runtime, env, alerts, reloads, deps } = setup()
    const setVar = vi.fn((k: string) => k === 'changed')
    const getVar = vi.fn((k: string) => `v:${k}`)
    const result = await runtime.runScripted(`
      function onStart(id)
        alertError(id, 'e')
        alertNormal(id, 'n')
        reloadDisplay(id)
        reloadChat(id, 3)
        log({ a = 1 })
        setChatVar(id, 'k', 'v')
        return { got = getChatVar(id, 'z'), changed = setChatVarChanged(id, 'changed', 'v'), unchanged = setChatVarChanged(id, 'other', 'v') }
      end
    `, { char: {} as never, chat: { message: [] } as never, setVar, getVar, mode: 'start' }, env)
    expect(alerts).toEqual([{ kind: 'error', args: ['e'] }, { kind: 'normal', args: ['n'] }])
    expect(reloads).toEqual({ display: 1, chat: [3] })
    expect(deps.logger.infos).toContainEqual([{ a: 1 }])
    expect(setVar).toHaveBeenCalledWith('k', 'v')
    expect(result.res.got).toBe('v:z')
    expect(result.res.changed).toBe(true)
    expect(result.res.unchanged).toBeUndefined()
  })

  test('chat 이 없으면 채팅 함수가 TypeError 를 낸다(오류로 삼켜지고 res 가 없다)', async () => {
    const { runtime, env, deps } = setup()
    const result = await runtime.runScripted(`function onStart(id) return getChatLength(id) end`, { char: {} as never, mode: 'start' }, env)
    expect(result.res).toBeUndefined()
    expect(deps.logger.errors.length).toBe(1)
  })
})

// 원본: reference/src/ts/process/scriptings.ts:272-281 (sleep. safe 키가 아니면 undefined, 맞으면 기다린 뒤 true)
describe('sleep 은 deps.sleep 으로 기다린다', () => {
  test('safe 키: 25 로 한 번 불리고 true 를 돌려준다', async () => {
    const waited: number[] = []
    const { runtime, env } = setup({ sleep: async (ms) => { waited.push(ms) } })
    const result = await runtime.runScripted(
      `onStart = async(function(id) return sleep(id, 25):await() end)`,
      { char: {} as never, chat: { message: [] } as never, mode: 'start' },
      env,
    )
    expect(result.res).toBe(true)
    expect(waited).toEqual([25])
  })

  test('editDisplay 키: nil 이고 deps.sleep 은 불리지 않는다', async () => {
    const waited: number[] = []
    const { runtime, env } = setup({ sleep: async (ms) => { waited.push(ms) } })
    const result = await runtime.runScripted(
      `listenEdit('editDisplay', function(id, value) local r = sleep(id, 25); return tostring(r) end)`,
      { char: {} as never, chat: { message: [] } as never, data: 'x', mode: 'editDisplay' },
      env,
    )
    expect(result.res).toBe('nil')
    expect(waited).toEqual([])
  })
})
