import type { character, groupChat } from '../../../domain/character'
import { describe, expect, test } from 'vitest'
import { pickHashRand } from '../../../shared/random'
import { CharacterHandler } from './characters'
import { luaTrigger, makeChar, makeGroup, makeHarness, makeLorebook, makeRegex, reply, replyText } from './risuaccess.testkit'

// 기대값은 reference/src/ts/process/mcp/risuaccess/characters.ts 를 따라가 구했다(글 문구, 필드 이름 바꾸기, 100개 제한 등).

function setup(characters: (character | groupChat)[] = [makeChar('c1', 'Alice')], answers?: boolean[]) {
  const h = makeHarness({ characters }, answers)
  return { ...h, handler: new CharacterHandler(h.deps) }
}

const GROUP_ERR = reply('Error: The id pointed to a group chat, not a character.')

describe('lookup', () => {
  test('finds by chaId or by name; empty id uses the selected character', async () => {
    const { handler, select, db } = setup([makeChar('c1', 'Alice'), makeChar('c2', 'Bob')])
    expect(await handler.handle('risu-get-character-info', { id: 'c2', fields: ['name'] })).toEqual(reply({ name: 'Bob' }))
    expect(await handler.handle('risu-get-character-info', { id: 'Alice', fields: ['id'] })).toEqual(reply({ id: 'c1' }))
    select(db.characters[1])
    expect(await handler.handle('risu-get-character-info', { id: '', fields: ['name'] })).toEqual(reply({ name: 'Bob' }))
  })

  test('not found, nothing selected, group chat', async () => {
    const { handler } = setup([makeChar('c1', 'Alice'), makeGroup('g1', 'Grp')])
    expect(await handler.handle('risu-get-character-info', { id: 'zzz', fields: [] })).toEqual(reply('Error: Character with ID zzz not found.'))
    expect(await handler.handle('risu-get-character-info', { id: '', fields: [] })).toEqual(reply('Error: Character with ID  not found.'))
    expect(await handler.handle('risu-get-character-info', { id: 'g1', fields: [] })).toEqual(GROUP_ERR)
  })

  test('every character tool answers not-found / group errors before asking the user', async () => {
    const { handler, prompts } = setup([makeGroup('g1', 'Grp')])
    const tools = [
      'risu-get-character-info', 'risu-list-character-lorebooks', 'risu-get-character-lorebook', 'risu-set-character-info',
      'risu-set-character-lorebook', 'risu-delete-character-lorebook', 'risu-get-character-regex-scripts',
      'risu-set-character-regex-scripts', 'risu-delete-character-regex-scripts', 'risu-get-character-additional-assets',
      'risu-get-character-lua-script', 'risu-set-character-lua-script', 'risu-delete-character-additional-assets',
    ]
    for (const t of tools) {
      expect(await handler.handle(t, { id: 'nope', fields: [], names: [], data: {} })).toEqual(reply('Error: Character with ID nope not found.'))
      expect(await handler.handle(t, { id: 'g1', fields: [], names: [], data: {} })).toEqual(GROUP_ERR)
    }
    expect(prompts).toEqual([])
  })
})

describe('risu-get-character-info', () => {
  test('maps the public names to the stored fields', async () => {
    const c = makeChar('c1', 'Alice', { firstMessage: 'hi', desc: 'D', replaceGlobalNote: 'N', alternateGreetings: ['a', 'b'], backgroundHTML: '<p>' })
    const { handler } = setup([c])
    expect(await handler.handle('risu-get-character-info', {
      id: 'c1', fields: ['alternateGreetings', 'backgroundEmbedding', 'description', 'greeting', 'id', 'name', 'replaceGlobalNote'],
    })).toEqual(reply({ alternateGreetings: ['a', 'b'], backgroundEmbedding: '<p>', description: 'D', greeting: 'hi', id: 'c1', name: 'Alice', replaceGlobalNote: 'N' }))
  })

  test('unknown field is an error (stored field names are not accepted)', async () => {
    const { handler } = setup()
    expect(await handler.handle('risu-get-character-info', { id: 'c1', fields: ['name', 'desc'] }))
      .toEqual(reply("Error: Field desc does not exist on character c1 or it isn't allowed to be accessed."))
  })

  test('empty field list gives an empty object; missing fields makes the client report a TypeError text', async () => {
    const { handler } = setup()
    expect(await handler.handle('risu-get-character-info', { id: 'c1', fields: [] })).toEqual(reply({}))
    await expect(handler.handle('risu-get-character-info', { id: 'c1' })).rejects.toThrow()
  })
})

describe('lorebooks', () => {
  const withLore = (n: number) => setup([makeChar('c1', 'Alice', { globalLore: Array(n).fill(0).map((_, i) => makeLorebook(String(i))) })])

  test('list: pagination and clamping', async () => {
    const { handler } = withLore(5)
    const names = async (args: object) => JSON.parse(replyText(await handler.handle('risu-list-character-lorebooks', { id: 'c1', ...args }))).map((e: any) => e.name)
    expect(await names({})).toEqual(['0', '1', '2', '3', '4'])
    expect(await names({ count: 2, offset: 1 })).toEqual(['1', '2'])
    expect(await names({ count: 0, offset: -9 })).toEqual(['0'])
    expect(await handler.handle('risu-list-character-lorebooks', { id: 'c1', count: 2 })).toEqual(reply([
      { alwaysActive: false, keys: '0Key', name: '0' }, { alwaysActive: false, keys: '1Key', name: '1' },
    ]))
    const big = withLore(150)
    expect(JSON.parse(replyText(await big.handler.handle('risu-list-character-lorebooks', { id: 'c1', count: 500 }))).length).toBe(100)
  })

  test('unnamed entries get the hashed display name', async () => {
    const e = { ...makeLorebook(''), content: 'xyz' }
    const { handler } = setup([makeChar('c1', 'Alice', { globalLore: [e] })])
    const name = 'Unnamed ' + pickHashRand(5515, 'xyz')
    expect(JSON.parse(replyText(await handler.handle('risu-list-character-lorebooks', { id: 'c1' })))[0].name).toBe(name)
    expect(JSON.parse(replyText(await handler.handle('risu-get-character-lorebook', { id: 'c1', names: [name] })))[0].content).toBe('xyz')
  })

  test('get: by names, error when none match', async () => {
    const { handler } = withLore(3)
    expect(await handler.handle('risu-get-character-lorebook', { id: 'c1', names: ['0', '2', '99'] })).toEqual(reply([
      { alwaysActive: false, content: '0Content', keys: '0Key', name: '0' },
      { alwaysActive: false, content: '2Content', keys: '2Key', name: '2' },
    ]))
    expect(await handler.handle('risu-get-character-lorebook', { id: 'c1', names: ['x', 'y'] })).toEqual(reply('Error: Lorebook entries with names "x, y" not found.'))
  })

  test('set: adds new, updates existing, asks first with the original wording', async () => {
    const { handler, db, prompts } = setup([makeChar('c1', 'Alice', { globalLore: [] })])
    expect(await handler.handle('risu-set-character-lorebook', { id: 'c1', name: 'n', content: 'c', keys: ['a', 'b'] }))
      .toEqual(reply('Successfully added lorebook entry "n" to character Alice'))
    expect(prompts).toEqual(['risu-set-character-lorebook wants to "add/modify character (Alice) global lorebook (n)". Allow?'])
    expect((db.characters[0] as any).globalLore).toEqual([{ key: 'a,b', content: 'c', comment: 'n', alwaysActive: false, secondkey: '', selective: false, insertorder: 100, mode: 'normal' }])
    expect(await handler.handle('risu-set-character-lorebook', { id: 'c1', name: 'n', newName: 'm', alwaysActive: true, content: 'z' }))
      .toEqual(reply('Successfully updated lorebook entry "n" for character Alice'))
    expect((db.characters[0] as any).globalLore[0]).toMatchObject({ comment: 'm', content: 'z', key: '', alwaysActive: true })
    // 이름이 비어 있는 캐릭터는 메시지에 chaId 가 쓰인다
    ;(db.characters[0] as any).name = ''
    expect(await handler.handle('risu-set-character-lorebook', { id: 'c1', name: 'new2' })).toEqual(reply('Successfully added lorebook entry "new2" to character c1'))
  })

  test('delete: removes, errs when missing, asks first', async () => {
    const { handler, db, prompts } = setup([makeChar('c1', 'Alice', { globalLore: [makeLorebook('a'), makeLorebook('b')] })])
    expect(await handler.handle('risu-delete-character-lorebook', { id: 'c1', name: 'a' })).toEqual(reply('Successfully deleted lorebook entry "a" from character Alice'))
    expect(prompts).toEqual(['risu-delete-character-lorebook wants to "delete character (Alice) global lorebook (a)". Allow?'])
    expect((db.characters[0] as any).globalLore.map((l: any) => l.comment)).toEqual(['b'])
    expect(await handler.handle('risu-delete-character-lorebook', { id: 'c1', name: 'a' })).toEqual(reply('Error: Lorebook entry with name "a" not found.'))
  })
})

describe('regex scripts', () => {
  test('get lists all (empty when none)', async () => {
    const { handler } = setup([makeChar('c1', 'Alice', { customscript: [makeRegex('r')] })])
    expect(await handler.handle('risu-get-character-regex-scripts', { id: 'c1' })).toEqual(reply([{ comment: 'r', in: 'rIn', out: 'rOut', type: 'editdisplay', flag: '', ableFlag: true }]))
    const e = setup([makeChar('c2', 'B', { customscript: undefined as any })])
    expect(await e.handler.handle('risu-get-character-regex-scripts', { id: 'c2' })).toEqual(reply([]))
  })

  test('set: adds with defaults (also when the list is missing), updates given fields only', async () => {
    const { handler, db, prompts } = setup([makeChar('c1', 'Alice', { customscript: undefined as any })])
    expect(await handler.handle('risu-set-character-regex-scripts', { id: 'c1', name: 'r' })).toEqual(reply('Successfully added regex script "r" to character Alice'))
    expect(prompts).toEqual(['risu-set-character-regex-scripts wants to "add/modify character (Alice) regex script (r)". Allow?'])
    expect((db.characters[0] as any).customscript).toEqual([{ comment: 'r', in: '', out: '', type: 'editdisplay', flag: '', ableFlag: true }])
    expect(await handler.handle('risu-set-character-regex-scripts', { id: 'c1', name: 'r', newName: 'q', in: 'i', out: 'o', type: 'editoutput', flag: 'g', ableFlag: false }))
      .toEqual(reply('Successfully updated regex script "r" for character Alice'))
    expect((db.characters[0] as any).customscript[0]).toEqual({ comment: 'q', in: 'i', out: 'o', type: 'editoutput', flag: 'g', ableFlag: false })
    await handler.handle('risu-set-character-regex-scripts', { id: 'c1', name: 'q', in: 'j' })
    expect((db.characters[0] as any).customscript[0]).toEqual({ comment: 'q', in: 'j', out: 'o', type: 'editoutput', flag: 'g', ableFlag: false })
  })

  test('delete: removes, errs when missing', async () => {
    const { handler, db, prompts } = setup([makeChar('c1', 'Alice', { customscript: [makeRegex('r')] })])
    expect(await handler.handle('risu-delete-character-regex-scripts', { id: 'c1', name: 'r' })).toEqual(reply('Successfully deleted regex script "r" from character Alice'))
    expect(prompts).toEqual(['risu-delete-character-regex-scripts wants to "delete character (Alice) regex script (r)". Allow?'])
    expect((db.characters[0] as any).customscript).toEqual([])
    expect(await handler.handle('risu-delete-character-regex-scripts', { id: 'c1', name: 'r' })).toEqual(reply('Error: Regex script with name "r" not found.'))
  })
})

describe('additional assets', () => {
  test('get: name falls back to a hashed name', async () => {
    const { handler } = setup([makeChar('c1', 'Alice', { additionalAssets: [['n', 'p1', 'png'], ['', 'p2', 'jpg']] })])
    expect(await handler.handle('risu-get-character-additional-assets', { id: 'c1' })).toEqual(reply([
      { name: 'n', path: 'p1', ext: 'png' }, { name: 'Unnamed ' + pickHashRand(5515, 'p2jpg'), path: 'p2', ext: 'jpg' },
    ]))
    const e = setup([makeChar('c2', 'B')])
    expect(await e.handler.handle('risu-get-character-additional-assets', { id: 'c2' })).toEqual(reply([]))
  })

  test('delete: removes, errs when missing, asks first', async () => {
    const { handler, db, prompts } = setup([makeChar('c1', 'Alice', { additionalAssets: [['a', 'p', 'png'], ['b', 'q', 'png']] })])
    expect(await handler.handle('risu-delete-character-additional-assets', { id: 'c1', assetName: 'a' }))
      .toEqual(reply('Successfully deleted additional asset "a" from character Alice'))
    expect(prompts).toEqual(['risu-delete-character-additional-assets wants to "delete character (Alice) additional asset (a)". Allow?'])
    expect(db.characters[0] && (db.characters[0] as any).additionalAssets).toEqual([['b', 'q', 'png']])
    expect(await handler.handle('risu-delete-character-additional-assets', { id: 'c1', assetName: 'a' }))
      .toEqual(reply('Error: Additional asset with name "a" not found.'))
  })
})

describe('lua script', () => {
  test('get: first trigger lua with non-blank code; errors otherwise', async () => {
    const { handler } = setup([
      makeChar('c1', 'A', { triggerscript: luaTrigger('print(1)') as any }),
      makeChar('c2', 'B', { triggerscript: [] }),
      makeChar('c3', 'C', { triggerscript: luaTrigger(' ') as any }),
    ])
    expect(await handler.handle('risu-get-character-lua-script', { id: 'c1' })).toEqual(reply('print(1)'))
    for (const id of ['c2', 'c3']) {
      expect(await handler.handle('risu-get-character-lua-script', { id })).toEqual(reply('Error: This character does not contain a Lua trigger as the first trigger.'))
    }
  })

  test('set: writes the code, errs when the first trigger is not lua, asks first', async () => {
    const { handler, db, prompts } = setup([makeChar('c1', 'A', { triggerscript: luaTrigger('old') as any }), makeChar('c2', 'B', { triggerscript: [] })])
    expect(await handler.handle('risu-set-character-lua-script', { id: 'c1', code: 'new' })).toEqual(reply('Successfully updated Lua script for character A'))
    expect(prompts).toEqual(['risu-set-character-lua-script wants to "modify character (A) lua script". Allow?'])
    expect((db.characters[0] as any).triggerscript[0].effect[0].code).toBe('new')
    expect(await handler.handle('risu-set-character-lua-script', { id: 'c2', code: 'x' })).toEqual(reply('Error: User must first change the first trigger type to Lua manually.'))
  })
})

describe('set-character-info', () => {
  test('writes the mapped fields, asks first', async () => {
    const { handler, db, prompts } = setup()
    const r = await handler.handle('risu-set-character-info', {
      id: 'c1', data: { name: 'Zed', greeting: 'g', description: 'd', replaceGlobalNote: 'n', alternateGreetings: ['x'], backgroundEmbedding: 'b' },
    })
    expect(r).toEqual(reply('Successfully updated character Zed'))
    expect(prompts).toEqual(['risu-set-character-info wants to "modify character (Alice) information". Allow?'])
    const c = db.characters[0] as any
    expect([c.name, c.firstMessage, c.desc, c.replaceGlobalNote, c.alternateGreetings, c.backgroundHTML]).toEqual(['Zed', 'g', 'd', 'n', ['x'], 'b'])
  })

  test('a field that is not allowed stops the update; fields before it are already written (original order)', async () => {
    const { handler, db } = setup()
    expect(await handler.handle('risu-set-character-info', { id: 'c1', data: { name: 'Zed', id: 'x', desc: 'no' } }))
      .toEqual(reply("Error: Field id does not exist on character c1 or it isn't allowed to be modified."))
    const c = db.characters[0] as any
    expect([c.name, c.chaId, c.desc]).toEqual(['Zed', 'c1', ''])
  })

  test('denied access changes nothing', async () => {
    const { handler, db } = setup([makeChar('c1', 'Alice')], [false])
    expect(await handler.handle('risu-set-character-info', { id: 'c1', data: { name: 'Zed' } })).toEqual(reply('Access denied by user.'))
    expect((db.characters[0] as any).name).toBe('Alice')
  })
})

describe('denied access for the other write tools', () => {
  test('nothing changes and each says so', async () => {
    const { handler, db, prompts } = setup([makeChar('c1', 'A', {
      globalLore: [makeLorebook('x')], customscript: [makeRegex('r')], additionalAssets: [['a', 'p', 'png']], triggerscript: luaTrigger('old') as any,
    })], [false])
    const calls: [string, any][] = [
      ['risu-set-character-lorebook', { id: 'c1', name: 'x', content: 'n' }],
      ['risu-delete-character-lorebook', { id: 'c1', name: 'x' }],
      ['risu-set-character-regex-scripts', { id: 'c1', name: 'r', in: 'n' }],
      ['risu-delete-character-regex-scripts', { id: 'c1', name: 'r' }],
      ['risu-delete-character-additional-assets', { id: 'c1', assetName: 'a' }],
      ['risu-set-character-lua-script', { id: 'c1', code: 'n' }],
    ]
    for (const [t, a] of calls) expect(await handler.handle(t, a)).toEqual(reply('Access denied by user.'))
    expect(prompts.length).toBe(6)
    const c = db.characters[0] as any
    expect(c.globalLore).toEqual([makeLorebook('x')])
    expect(c.customscript).toEqual([makeRegex('r')])
    expect(c.additionalAssets).toEqual([['a', 'p', 'png']])
    expect(c.triggerscript[0].effect[0].code).toBe('old')
  })
})

describe('risu-list-characters', () => {
  test('lists id, name (or "Unnamed") and type with pagination', async () => {
    const { handler } = setup([makeChar('c1', 'Alice'), makeChar('c2', ''), makeGroup('g1', 'Grp')])
    expect(await handler.handle('risu-list-characters', {})).toEqual(reply([
      { id: 'c1', name: 'Alice', type: 'character' }, { id: 'c2', name: 'Unnamed', type: 'character' }, { id: 'g1', name: 'Grp', type: 'group' },
    ]))
    expect(await handler.handle('risu-list-characters', { count: 1, offset: 2 })).toEqual(reply([{ id: 'g1', name: 'Grp', type: 'group' }]))
    expect(await handler.handle('risu-list-characters', { count: 0, offset: -3 })).toEqual(reply([{ id: 'c1', name: 'Alice', type: 'character' }]))
  })
})

test('unknown tool name returns null', async () => {
  expect(await setup().handler.handle('risu-nope', {})).toBeNull()
})
