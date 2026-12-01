import { describe, expect, test } from 'vitest'
import { ChatHandler } from './chats'
import { makeChar, makeGroup, makeHarness, reply, replyText } from './risuaccess.testkit'

// 기대값은 reference/src/ts/process/mcp/risuaccess/chats.ts:42-82 를 따라가 구했다.
// (응답 글 안에 다시 {type:'text', text} 목록을 JSON 으로 넣는 모양도 원본 그대로다.)
function setup() {
  const c = makeChar('c1', 'Alice')
  c.chats = [
    { message: [], note: '', name: 'old', localLore: [] },
    {
      message: [
        { role: 'char', data: 'm0' }, { role: 'user', data: 'm1' }, { role: 'char', data: 'm2' },
        { role: 'user', data: 'm3' }, { role: 'char', data: 'm4' },
      ],
      note: '', name: 'cur', localLore: [],
    },
  ]
  c.chatPage = 1
  const h = makeHarness({ characters: [c, makeGroup('g1', 'Grp')] })
  return { ...h, c, handler: new ChatHandler(h.deps) }
}

const lines = (r: any) => JSON.parse(replyText(r)).map((e: any) => e.text)

describe('risu-get-chat-history', () => {
  test('newest first, role names, current chat page', async () => {
    const { handler } = setup()
    expect(lines(await handler.handle('risu-get-chat-history', { id: 'c1' }))).toEqual(['Alice: m4', 'User: m3', 'Alice: m2', 'User: m1', 'Alice: m0'])
    expect(await handler.handle('risu-get-chat-history', { id: 'c1', count: 1 })).toEqual(reply([{ type: 'text', text: 'Alice: m4' }]))
  })

  test('count and offset, clamped', async () => {
    const { handler } = setup()
    expect(lines(await handler.handle('risu-get-chat-history', { id: 'c1', count: 2, offset: 1 }))).toEqual(['User: m3', 'Alice: m2'])
    expect(lines(await handler.handle('risu-get-chat-history', { id: 'c1', count: 0, offset: -4 }))).toEqual(['Alice: m4'])
    expect(lines(await handler.handle('risu-get-chat-history', { id: 'c1', offset: 9 }))).toEqual([])
  })

  test('default count is 20, maximum 100', async () => {
    const { handler, c } = setup()
    c.chats[1].message = Array(130).fill(0).map((_, i) => ({ role: 'user' as const, data: String(i) }))
    expect(lines(await handler.handle('risu-get-chat-history', { id: 'c1' })).length).toBe(20)
    expect(lines(await handler.handle('risu-get-chat-history', { id: 'c1', count: 1000 })).length).toBe(100)
  })

  test('selected character, not found, group chat; the original message list is not reversed in place', async () => {
    const { handler, select, c } = setup()
    select(c)
    expect(lines(await handler.handle('risu-get-chat-history', { id: '', count: 1 }))).toEqual(['Alice: m4'])
    expect(c.chats[1].message[0].data).toBe('m0')
    expect(await handler.handle('risu-get-chat-history', { id: 'zzz' })).toEqual(reply('Error: Character with ID zzz not found.'))
    expect(await handler.handle('risu-get-chat-history', { id: 'g1' })).toEqual(reply('Error: The id pointed to a group chat, not a character.'))
  })

  test('unknown tool name returns null', async () => {
    expect(await setup().handler.handle('risu-nope', {})).toBeNull()
  })
})
