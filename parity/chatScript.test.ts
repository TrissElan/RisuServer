// 채팅 보내기 교차 확인 5: Lua 스크립트, 스트리밍이 끊기는 경우와 중단, 선택된 캐릭터가 첫 번째가 아닌 경우, 인자 변형.
// 방법과 가짜 바깥 세계는 parity/chat.test.ts 와 같다.
import { describe, expect, it, vi } from 'vitest'
import { chatChar, basicHistory, msg, oaiBody } from './fixtures/chatCases'
import { debugOutcome } from './helpers/chatDebug'
import { runOriginalChat } from './helpers/chatOriginal'
import { runProjectChat } from './helpers/chatProject'
import { describeChatOutcome } from './helpers/chatWorld'
import type { ChatOutcome, ChatScenario } from './helpers/chatWorld'
import { chunkedRes, jsonRes, sseRes } from './helpers/llmCoreNet'

vi.mock('@mlc-ai/web-tokenizers', async () => {
  const { loadRealWebTokenizers } = await import('./helpers/tokenizerLibs')
  const { Tokenizer } = await loadRealWebTokenizers()
  return { Tokenizer, default: { Tokenizer } }
})

async function same(sc: ChatScenario, guard?: (o: ChatOutcome) => void): Promise<ChatOutcome> {
  const original = await runOriginalChat(sc)
  debugOutcome(sc.name, original)
  const project = await runProjectChat(sc)
  expect(describeChatOutcome(project)).toEqual(describeChatOutcome(original))
  guard?.(original)
  return original
}

const oaiJson = (text: string) => jsonRes(oaiBody(text))
const delta = (p: string) => ({ choices: [{ index: 0, delta: { content: p } }] })
const sseChunk = (p: string) => `data: ${JSON.stringify(delta(p))}\n\n`

interface Over {
  name?: string
  model?: string
  char?: Record<string, any>
  messages?: any[]
  db?: Record<string, any>
  responses?: ChatScenario['responses']
  arg?: ChatScenario['arg']
  extra?: Partial<ChatScenario>
}

function one(o: Over = {}): ChatScenario {
  const char = chatChar('Alice', o.char)
  char.chats[0].message = o.messages ?? basicHistory()
  return {
    name: o.name ?? 'one',
    model: o.model ?? 'gpt4o',
    db: { characters: [char], openAIKey: 'KEY', requestRetrys: 0, ...o.db },
    responses: o.responses ?? [oaiJson('Fine, thanks')],
    arg: o.arg,
    ...o.extra,
  }
}

const roomOf = (o: ChatOutcome) => o.db.characters[0].chats[0]
const lastMsg = (o: ChatOutcome) => {
  const m = roomOf(o).message
  return m[m.length - 1]
}

describe('Lua 스크립트', () => {
  const luaCode = [
    'function editInput(triggerId, data) return data .. " [lua-in]" end',
    'function editOutput(triggerId, data) return data .. " [lua-out]" end',
    'function editRequest(triggerId, data) return data end',
    'function onStart(triggerId) setChatVar(triggerId, "luaStarted", "yes") end',
    'function onOutput(triggerId) setChatVar(triggerId, "luaOut", "done") end',
  ].join('\n')
  const luaTrigger = (): any => ({ comment: 'lua', type: 'start', conditions: [], effect: [{ type: 'triggerlua', code: luaCode }] })

  it('editInput, editOutput, onStart, onOutput 이 걸린다', async () => {
    await same(one({ char: { triggerscript: [luaTrigger()] } }), (o) => {
      expect(o.result).toBe(true)
      expect(JSON.stringify(roomOf(o).scriptstate)).toContain('luaStarted')
    })
  })

  it('Lua 가 던지는 오류는 삼켜진다', async () => {
    const bad = { comment: 'bad', type: 'start', conditions: [], effect: [{ type: 'triggerlua', code: 'function onStart(id) error("boom") end function editInput(id, d) return d .. "!" end' }] }
    await same(one({ char: { triggerscript: [bad] } }), (o) => {
      expect(o.requests.length).toBe(1)
    })
  })
})

describe('스트리밍이 끊기거나 중단되는 경우', () => {
  const streamDb = { useStreaming: true }

  it('조각 몇 개를 받은 뒤 연결이 끊긴다', async () => {
    await same(one({ db: streamDb, responses: [chunkedRes([sseChunk('Par'), sseChunk('tial ')], { breakAfter: true })] }), (o) => {
      expect(o.requests.length).toBe(1)
    })
  })

  it('스트리밍 응답을 받은 직후 중단한다', async () => {
    await same(one({ db: streamDb, responses: [sseRes([delta('One '), delta('two '), '[DONE]'])], extra: { abort: { afterRequest: 1 } } }))
  })

  it('이어 쓰기를 스트리밍으로', async () => {
    await same(one({ db: { ...streamDb, streamingDisplayOptimizationMode: 'strong' }, messages: [msg('user', 'Go on'), msg('char', 'Once upon')], arg: { continue: true }, responses: [sseRes([delta(' a time'), delta(' there'), '[DONE]'])], extra: { settleMs: 300 } }), (o) => {
      expect(lastMsg(o).data).toBe('Once upon a time there')
    })
  })

  it('escapeOutput 이면 스트리밍을 끄고 글을 이스케이프한다', async () => {
    await same(one({ db: streamDb, char: { escapeOutput: true }, responses: [oaiJson('Result with {{user}} braces')] }), (o) => {
      expect(o.requests.length).toBe(1)
    })
  })

  it('스트리밍을 켰는데 응답이 이벤트 스트림이 아니다', async () => {
    await same(one({ db: streamDb, responses: [oaiJson('not a stream')] }), (o) => {
      expect(o.result).toBe(false)
    })
  })

  it('출력 트리거와 스트리밍', async () => {
    const trig = { comment: 't', type: 'output', conditions: [], effect: [{ type: 'setvar', operator: '=', var: 'done', value: '1' }] }
    await same(one({ db: streamDb, char: { triggerscript: [trig] }, responses: [sseRes([delta('Hello '), delta('world'), '[DONE]'])] }), (o) => {
      expect(JSON.stringify(roomOf(o).scriptstate)).toContain('done')
    })
  })
})

describe('그 밖의 인자와 선택', () => {
  it('선택된 캐릭터가 두 번째다', async () => {
    const sc = one()
    const other = chatChar('Zed', { chats: [{ message: [msg('char', 'Zed greets'), msg('user', 'Hi Zed')], note: '', name: 'Chat 1', localLore: [], fmIndex: -1 }] })
    sc.db.characters = [sc.db.characters[0], other]
    sc.db.selectedCharID = 1
    await same(sc, (o) => {
      expect(o.db.characters[1].chats[0].message.length).toBe(3)
      expect(o.db.characters[0].chats[0].message.length).toBe(2)
    })
  })

  it('채팅 토큰 가산값(chatAdditonalTokens)을 직접 준다', async () => {
    await same(one({ arg: { chatAdditonalTokens: 12 } }))
  })

  it('채팅 쪽이 여러 개이고 두 번째 채팅 쪽이 선택됐다', async () => {
    const sc = one()
    const c = sc.db.characters[0]
    c.chats.push({ message: [msg('char', 'Second hello'), msg('user', 'Second room')], note: 'second note', name: 'Chat 2', localLore: [], fmIndex: -1 })
    c.chatPage = 1
    await same(sc, (o) => {
      expect(o.db.characters[0].chats[1].message.length).toBe(3)
    })
  })

  it('다른 첫 인사말(fmIndex)을 고른 채팅', async () => {
    const sc = one({ messages: [], char: { alternateGreetings: ['Alt one', 'Alt two'] } })
    sc.db.characters[0].chats[0].fmIndex = 1
    await same(sc)
  })

  it('요청이 두 번 실패한 뒤 성공한다(requestRetrys)', async () => {
    await same(one({ db: { requestRetrys: 2 }, responses: [jsonRes({ error: { message: 'bad' } }, 400), jsonRes({ error: { message: 'bad again' } }, 400), oaiJson('third time')] }), (o) => {
      expect(o.requests.length).toBe(3)
      expect(lastMsg(o).data).toBe('third time')
    })
  })
})
