import fc from 'fast-check'
import { describe, expect, test } from 'vitest'
import { pickHashRand } from '../../../shared/random'
import { ModuleHandler } from './modules'
import { luaTrigger, makeHarness, makeLorebook, makeModule, makeRegex, reply, replyText } from './risuaccess.testkit'

// 첫 부분(목록, 필드, 로어북, 정규식, Lua 읽기, 없는 모듈)은
// reference/src/ts/process/mcp/risuaccess/tests/modules.test.ts 를 옮긴 것이다.
// 원본 시험의 toMatchSnapshot 자리에는 reference/.../tests/__snapshots__/modules.test.ts.snap 의 글을 그대로 적었다.

function setup(modules = [] as ReturnType<typeof makeModule>[], enabled: string[] = [], answers?: boolean[]) {
  const h = makeHarness({ modules, enabledModules: enabled }, answers)
  return { ...h, handler: new ModuleHandler(h.deps) }
}

test('lists installed modules with pagination', async () => {
  const modules = Array(10).fill(0).map((_, i) => makeModule(String(i)))
  const { handler, db } = setup(modules, [modules[0].id, modules[2].id])

  expect(await handler.handle('risu-list-modules', { count: 3 })).toEqual(reply(
    '[{"id":"0","name":"0","description":"0Description","enabled":true},{"id":"1","name":"1","description":"1Description","enabled":false},{"id":"2","name":"2","description":"2Description","enabled":true}]'))
  expect(await handler.handle('risu-list-modules', { count: 3, offset: 3 })).toEqual(reply(
    '[{"id":"3","name":"3","description":"3Description","enabled":false},{"id":"4","name":"4","description":"4Description","enabled":false},{"id":"5","name":"5","description":"5Description","enabled":false}]'))
  expect(await handler.handle('risu-list-modules', { count: 3, offset: 10 })).toEqual(reply('[]'))

  db.modules = []
  db.enabledModules = []
  expect(await handler.handle('risu-list-modules', {})).toEqual(reply([]))
})

test('list excludes MCP modules and clamps count/offset', async () => {
  const modules = Array(5).fill(0).map((_, i) => makeModule(String(i)))
  modules[1].mcp = { url: 'http://x' }
  const { handler } = setup(modules)
  const ids = (r: any) => JSON.parse(replyText(r)).map((m: any) => m.id)
  expect(ids(await handler.handle('risu-list-modules', {}))).toEqual(['0', '2', '3', '4'])
  // count < 1 은 1, offset < 0 은 0
  expect(ids(await handler.handle('risu-list-modules', { count: 0, offset: -5 }))).toEqual(['0'])
  expect(ids(await handler.handle('risu-list-modules', { count: -3, offset: 1 }))).toEqual(['2'])
  const many = Array(150).fill(0).map((_, i) => makeModule(String(i)))
  const s2 = setup(many)
  expect(ids(await s2.handler.handle('risu-list-modules', { count: 1000 })).length).toBe(100)
})

test('retrieves bgEmbedding, toggles, description, id, enabled, low level access, name fields of a module', async () => {
  const modules = Array(10).fill(0).map((_, i) => makeModule(String(i)))
  const { handler, db } = setup(modules, [modules[0].id, modules[2].id, modules[4].id])

  await fc.assert(
    fc.asyncProperty(
      fc.subarray(['backgroundEmbedding', 'customModuleToggle', 'description', 'enabled', 'id', 'lowLevelAccess', 'name']),
      fc.integer({ max: 9, min: 0 }),
      async (fieldsArg, targetIndex) => {
        const target = db.modules[targetIndex]
        const fields = fieldsArg.length > 0 ? fieldsArg : ['name', 'description', 'id', 'enabled']
        const expected = Object.fromEntries(
          fields.map((field) => {
            if (field === 'enabled') return ['enabled', db.enabledModules.includes(target.id)]
            return [field, (target as any)[field]]
          })
        )
        expect(await handler.handle('risu-get-module-info', { fields: fieldsArg, id: target.id })).toEqual(reply(expected))
      }
    )
  )
})

test('get-module-info skips fields that are not allowed or unset', async () => {
  const m = makeModule('A')
  delete m.backgroundEmbedding
  const { handler } = setup([m])
  expect(await handler.handle('risu-get-module-info', { id: 'A', fields: ['cjs', 'backgroundEmbedding', 'name'] })).toEqual(reply({ name: 'A' }))
})

test('lists lorebooks of a module with pagination', async () => {
  const module = { ...makeModule('A'), lorebook: Array(10).fill(0).map((_, i) => makeLorebook(String(i))) }
  const { handler } = setup([module])

  expect(await handler.handle('risu-list-module-lorebooks', { count: 3, id: 'A' })).toEqual(reply(
    '[{"alwaysActive":false,"keys":"0Key","name":"0"},{"alwaysActive":false,"keys":"1Key","name":"1"},{"alwaysActive":false,"keys":"2Key","name":"2"}]'))
  expect(await handler.handle('risu-list-module-lorebooks', { count: 3, offset: 3, id: 'A' })).toEqual(reply(
    '[{"alwaysActive":false,"keys":"3Key","name":"3"},{"alwaysActive":false,"keys":"4Key","name":"4"},{"alwaysActive":false,"keys":"5Key","name":"5"}]'))
  expect(await handler.handle('risu-list-module-lorebooks', { count: 3, offset: 10, id: 'A' })).toEqual(reply('[]'))

  module.lorebook = []
  expect(await handler.handle('risu-list-module-lorebooks', { id: 'A' })).toEqual(reply([]))
})

test('unnamed lorebook and regex get a hashed display name', async () => {
  const lore = { ...makeLorebook(''), content: 'hello' }
  const rx = { ...makeRegex(''), in: 'a', out: 'b' }
  const { handler } = setup([{ ...makeModule('A'), lorebook: [lore], regex: [rx] }])
  const loreName = 'Unnamed ' + pickHashRand(5515, 'hello')
  const rxName = 'Unnamed ' + pickHashRand(5515, 'ab')
  expect(JSON.parse(replyText(await handler.handle('risu-list-module-lorebooks', { id: 'A' })))[0].name).toBe(loreName)
  expect(JSON.parse(replyText(await handler.handle('risu-get-module-regex-scripts', { id: 'A' })))[0].comment).toBe(rxName)
  expect(JSON.parse(replyText(await handler.handle('risu-get-module-lorebook', { id: 'A', names: [loreName] })))[0].content).toBe('hello')
})

test('retrieves fields of a lorebook', async () => {
  const module = { ...makeModule('A'), lorebook: Array(3).fill(0).map((_, i) => makeLorebook(String(i))) }
  const { handler } = setup([module])
  expect(await handler.handle('risu-get-module-lorebook', { id: 'A', names: ['0', '2', '99'] })).toEqual(reply(
    '[{"alwaysActive":false,"content":"0Content","keys":"0Key","name":"0"},{"alwaysActive":false,"content":"2Content","keys":"2Key","name":"2"}]'))
  expect(await handler.handle('risu-get-module-lorebook', { id: 'A', names: ['x', 'y'] })).toEqual(
    reply('Error: Lorebook entries with names "x, y" not found.'))
})

test('lists all regex scripts of a module', async () => {
  const module = { ...makeModule('A'), regex: Array(10).fill(0).map((_, i) => makeRegex(String(i))) }
  const { handler } = setup([module])
  const expected = JSON.stringify(Array(10).fill(0).map((_, i) => ({ comment: String(i), in: `${i}In`, out: `${i}Out`, type: 'editdisplay', flag: '', ableFlag: true })))
  expect(await handler.handle('risu-get-module-regex-scripts', { id: 'A' })).toEqual(reply(expected))
  module.regex = []
  expect(await handler.handle('risu-get-module-regex-scripts', { id: 'A' })).toEqual(reply([]))
})

test('retrieves a module Lua script', async () => {
  const { handler } = setup([{ ...makeModule('A'), trigger: luaTrigger('print("hello")') }])
  expect(await handler.handle('risu-get-module-lua-script', { id: 'A' })).toEqual(reply('print("hello")'))
})

test('errs retrieving a module Lua script if it is not using one (or the code is blank)', async () => {
  const { handler } = setup([makeModule('A'), { ...makeModule('B'), trigger: luaTrigger('  \n ') }])
  expect(await handler.handle('risu-get-module-lua-script', { id: 'A' })).toEqual(reply('Error: This module does not contain a Lua trigger.'))
  expect(await handler.handle('risu-get-module-lua-script', { id: 'B' })).toEqual(reply('Error: This module does not contain a Lua trigger.'))
})

test('errs if module not found (also for MCP modules)', async () => {
  const mcp = { ...makeModule('M'), mcp: { url: 'http://x' } }
  const { handler, prompts } = setup([mcp])
  const subjects = [
    'risu-get-module-info', 'risu-set-module-info', 'risu-list-module-lorebooks', 'risu-get-module-lorebook',
    'risu-set-module-lorebook', 'risu-delete-module-lorebook', 'risu-get-module-regex-scripts', 'risu-set-module-regex-script',
    'risu-delete-module-regex-script', 'risu-get-module-lua-script', 'risu-set-module-lua-script',
  ] as const
  for (const id of ['zzz', 'M']) {
    const errors = await Promise.all(subjects.map((tool) => handler.handle(tool, { id })))
    expect(errors.map((r) => (r![0] as any).text)).toEqual(subjects.map(() => `Error: Module with ID ${id} not found.`))
  }
  // 없는 대상이면 확인창은 뜨지 않는다
  expect(prompts).toEqual([])
})

test('unknown tool name returns null', async () => {
  const { handler } = setup()
  expect(await handler.handle('risu-nope', {})).toBeNull()
})

describe('write tools', () => {
  test('set-module-info asks first, updates allowed fields and enabled list, ignores others', async () => {
    const { handler, db, prompts } = setup([makeModule('A')], ['B'])
    const r = await handler.handle('risu-set-module-info', {
      id: 'A', data: { name: 'N', enabled: true, lowLevelAccess: true, description: 'd', backgroundEmbedding: 'b', customModuleToggle: 't', id: 'hack', cjs: 'x' },
    })
    expect(prompts).toEqual(['risu-set-module-info wants to "modify module (A) information". Allow?'])
    expect(r).toEqual(reply('Successfully updated module N'))
    const m = db.modules[0]
    expect([m.name, m.id, m.cjs, m.lowLevelAccess, m.description, m.backgroundEmbedding, m.customModuleToggle]).toEqual(['N', 'A', undefined, true, 'd', 'b', 't'])
    expect(db.enabledModules).toEqual(['B', 'A'])
    await handler.handle('risu-set-module-info', { id: 'A', data: { enabled: false } })
    expect(db.enabledModules).toEqual(['B'])
  })

  test('set-module-info message falls back to id when the name is emptied', async () => {
    const { handler } = setup([makeModule('A')])
    expect(await handler.handle('risu-set-module-info', { id: 'A', data: { name: '' } })).toEqual(reply('Successfully updated module A'))
  })

  test('denied access changes nothing and says so', async () => {
    const modules = [{ ...makeModule('A'), lorebook: [makeLorebook('x')], regex: [makeRegex('r')], trigger: luaTrigger('old') }]
    const { handler, db, prompts } = setup(modules, [], [false])
    const calls: [string, any][] = [
      ['risu-set-module-info', { id: 'A', data: { name: 'Z' } }],
      ['risu-set-module-lorebook', { id: 'A', name: 'x', content: 'new' }],
      ['risu-delete-module-lorebook', { id: 'A', name: 'x' }],
      ['risu-set-module-regex-script', { id: 'A', name: 'r', in: 'new' }],
      ['risu-delete-module-regex-script', { id: 'A', name: 'r' }],
      ['risu-set-module-lua-script', { id: 'A', code: 'new' }],
    ]
    for (const [tool, args] of calls) {
      expect(await handler.handle(tool, args)).toEqual(reply('Access denied by user.'))
    }
    expect(prompts.length).toBe(6)
    expect(db.modules[0].name).toBe('A')
    expect(db.modules[0].lorebook).toEqual([makeLorebook('x')])
    expect(db.modules[0].regex).toEqual([makeRegex('r')])
    expect((db.modules[0].trigger![0].effect[0] as any).code).toBe('old')
  })

  test('set-module-lorebook adds a new entry (alwaysActive wins over keys) and updates an existing one', async () => {
    const { handler, db, prompts } = setup([{ ...makeModule('A'), lorebook: undefined }])
    expect(await handler.handle('risu-set-module-lorebook', { id: 'A', name: 'n1', content: 'c', keys: ['a', 'b'] }))
      .toEqual(reply('Successfully added lorebook entry "n1" to module A'))
    expect(prompts[0]).toBe('risu-set-module-lorebook wants to "add/modify module (A) lorebook (n1)". Allow?')
    expect(db.modules[0].lorebook).toEqual([{ key: 'a,b', content: 'c', comment: 'n1', alwaysActive: false, secondkey: '', selective: false, insertorder: 100, mode: 'normal' }])
    expect(await handler.handle('risu-set-module-lorebook', { id: 'A', name: 'n2', newName: 'shown', keys: ['k'], alwaysActive: true }))
      .toEqual(reply('Successfully added lorebook entry "shown" to module A'))
    expect(db.modules[0].lorebook![1]).toEqual({ key: '', content: '', comment: 'shown', alwaysActive: true, secondkey: '', selective: false, insertorder: 100, mode: 'normal' })

    expect(await handler.handle('risu-set-module-lorebook', { id: 'A', name: 'n1', content: 'c2', keys: ['z'], newName: 'n1b' }))
      .toEqual(reply('Successfully updated lorebook entry "n1" in module A'))
    expect(db.modules[0].lorebook![0]).toMatchObject({ content: 'c2', key: 'z', comment: 'n1b', alwaysActive: false })
    await handler.handle('risu-set-module-lorebook', { id: 'A', name: 'n1b', alwaysActive: true })
    expect(db.modules[0].lorebook![0]).toMatchObject({ key: '', alwaysActive: true })
    // keys 만 주면 alwaysActive 인자가 없어도 기존 값과 상관없이 keys 를 쓴다(원본: alwaysActive 인자만 본다)
    await handler.handle('risu-set-module-lorebook', { id: 'A', name: 'n1b', keys: ['q', 'w'] })
    expect(db.modules[0].lorebook![0].key).toBe('q,w')
  })

  test('delete-module-lorebook removes the entry, errs when missing', async () => {
    const { handler, db } = setup([{ ...makeModule('A'), lorebook: [makeLorebook('x'), makeLorebook('y')] }])
    expect(await handler.handle('risu-delete-module-lorebook', { id: 'A', name: 'x' })).toEqual(reply('Successfully deleted lorebook entry "x" from module A'))
    expect(db.modules[0].lorebook!.map((l) => l.comment)).toEqual(['y'])
    expect(await handler.handle('risu-delete-module-lorebook', { id: 'A', name: 'x' })).toEqual(reply('Error: Lorebook entry with name "x" not found.'))
  })

  test('set-module-regex-script adds with defaults and updates only the given fields', async () => {
    const { handler, db } = setup([{ ...makeModule('A'), regex: undefined }])
    expect(await handler.handle('risu-set-module-regex-script', { id: 'A', name: 'r' })).toEqual(reply('Successfully added regex script "r" to module A'))
    expect(db.modules[0].regex).toEqual([{ comment: 'r', in: '', out: '', type: 'editdisplay', flag: '', ableFlag: true }])
    expect(await handler.handle('risu-set-module-regex-script', { id: 'A', name: 'r', newName: 'r2', in: 'i', out: 'o', type: 'editinput', flag: 'gi', ableFlag: false }))
      .toEqual(reply('Successfully updated regex script "r" in module A'))
    expect(db.modules[0].regex).toEqual([{ comment: 'r2', in: 'i', out: 'o', type: 'editinput', flag: 'gi', ableFlag: false }])
    await handler.handle('risu-set-module-regex-script', { id: 'A', name: 'r2', out: 'o2' })
    expect(db.modules[0].regex![0]).toEqual({ comment: 'r2', in: 'i', out: 'o2', type: 'editinput', flag: 'gi', ableFlag: false })
  })

  test('delete-module-regex-script removes the script, errs when missing', async () => {
    const { handler, db } = setup([{ ...makeModule('A'), regex: [makeRegex('x')] }])
    expect(await handler.handle('risu-delete-module-regex-script', { id: 'A', name: 'x' })).toEqual(reply('Successfully deleted regex script "x" from module A'))
    expect(db.modules[0].regex).toEqual([])
    expect(await handler.handle('risu-delete-module-regex-script', { id: 'A', name: 'x' })).toEqual(reply('Error: Regex script with name "x" not found.'))
  })

  test('set-module-lua-script writes into the first Lua trigger, errs when there is none', async () => {
    const { handler, db } = setup([{ ...makeModule('A'), trigger: luaTrigger('old') }, makeModule('B')])
    expect(await handler.handle('risu-set-module-lua-script', { id: 'A', code: 'new' })).toEqual(reply('Successfully updated Lua script for module A'))
    expect((db.modules[0].trigger![0].effect[0] as any).code).toBe('new')
    expect(await handler.handle('risu-set-module-lua-script', { id: 'B', code: 'x' })).toEqual(reply('Error: User must first change the trigger type to Lua manually.'))
  })

  test('the confirm text uses only the first {{tool}} and {{action}} (String.replace) and keeps "$" patterns', async () => {
    const h = makeHarness({ modules: [makeModule('A')] })
    h.deps.getAccessPromptTemplate = () => '{{tool}}|{{tool}}|{{action}}|{{action}}'
    const handler = new ModuleHandler(h.deps)
    await handler.handle('risu-set-module-lua-script', { id: 'A', code: 'x' })
    expect(h.prompts).toEqual(['risu-set-module-lua-script|{{tool}}|modify module (A) lua script|{{action}}'])
    // 원본: 두 번째 replace 의 바꿀 글에 든 "$&" 같은 패턴이 해석된다
    await handler.handle('risu-set-module-lorebook', { id: 'A', name: '$&' })
    expect(h.prompts[1]).toBe('risu-set-module-lorebook|{{tool}}|add/modify module (A) lorebook ({{action}})|{{action}}')
  })
})
