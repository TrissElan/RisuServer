// 채팅 보내기 교차 확인 3: 기억(hypaV3), 모델 계열(Claude, Gemini), 멀티모달, 감정 고르기, 그림 만들기 약속.
// 방법과 가짜 바깥 세계는 parity/chat.test.ts 와 같다.
import { describe, expect, it, vi } from 'vitest'
import { chatChar, basicHistory, msg, oaiBody, replicate } from './fixtures/chatCases'
import { debugOutcome } from './helpers/chatDebug'
import { runOriginalChat } from './helpers/chatOriginal'
import { runProjectChat } from './helpers/chatProject'
import { describeChatOutcome } from './helpers/chatWorld'
import type { ChatOutcome, ChatScenario } from './helpers/chatWorld'
import { jsonRes, sseRes } from './helpers/llmCoreNet'
import { smartResponder } from './helpers/chatNet'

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

// 오래된 메시지가 많아 한도를 넘는 긴 채팅
function manyMessages(n = 30): any[] {
  const out: any[] = []
  for (let i = 0; i < n; i++) out.push(msg(i % 2 === 0 ? 'char' : 'user', `message number ${i} ${'lorem ipsum dolor '.repeat(8)}`))
  out.push(msg('user', 'what now?'))
  return out
}

describe('기억', () => {
  // 임베딩 모델은 사용자 지정(custom)만 남는다(AGENTS.md 바꾸는 기능 > 임베딩 모델). 양쪽에 같은 custom 설정을 준다.
  const memoryDb = {
    maxContext: 1500,
    hypaModel: 'custom',
    hypaCustomSettings: { url: 'https://embed.example/v1', key: 'EKEY', model: 'emb-1' },
    supaMemoryKey: 'sk-mem',
    subModel: 'gpt4o',
  }

  it('hypaMemoryV3', async () => {
    await same(one({ messages: manyMessages(40), char: { supaMemory: true }, db: { ...memoryDb, maxContext: 1200, supaModelType: 'subModel', hypaV3: true }, responses: replicate(60, smartResponder('V3 reply')) }), (o) => {
      expect(o.requests.length).toBeGreaterThan(1)
      expect(roomOf(o).hypaV3Data).toBeTruthy()
    })
  })

  it('hypaMemoryV3 가 이미 만들어 둔 요약 위에서 이어 간다', async () => {
    const first = one({ messages: manyMessages(40), char: { supaMemory: true }, db: { ...memoryDb, maxContext: 1200, supaModelType: 'subModel', hypaV3: true }, responses: replicate(60, smartResponder('V3 reply')) })
    const o1 = await runOriginalChat(first)
    const second = one({ messages: manyMessages(46), char: { supaMemory: true }, db: { ...memoryDb, maxContext: 1200, supaModelType: 'subModel', hypaV3: true }, responses: replicate(60, smartResponder('V3 reply 2')) })
    second.db.characters[0].chats[0].hypaV3Data = roomOf(o1).hypaV3Data
    await same(second, (o) => {
      expect(o.result).toBe(true)
    })
  })

  it('hypaMemoryV3 의 요약 요청이 실패한다', async () => {
    await same(one({ messages: manyMessages(40), char: { supaMemory: true }, db: { ...memoryDb, maxContext: 1200, supaModelType: 'subModel', hypaV3: true }, responses: [jsonRes({ error: { message: 'down' } }, 500), jsonRes({ error: { message: 'down' } }, 500), jsonRes({ error: { message: 'down' } }, 500)] }), (o) => {
      expect(o.requests.length).toBeGreaterThan(0)
    })
  })
})

describe('모델 계열', () => {
  const claudeText = (t: string) => jsonRes({ content: [{ type: 'text', text: t }], role: 'assistant', type: 'message' })
  const claudeSse = (...parts: string[]) => sseRes([{ type: 'message_start', message: { id: 'm', content: [] } }, ...parts.map((p) => ({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: p } })), { type: 'message_stop' }])
  const geminiText = (t: string) => jsonRes({ candidates: [{ content: { parts: [{ text: t }] } }] })
  const geminiSse = (...parts: string[]) => sseRes(parts.map((p) => ({ candidates: [{ content: { parts: [{ text: p }] } }] })))

  it('Claude 응답(JSON)', async () => {
    await same(one({ model: 'claude-sonnet-4-5-20250929', db: { claudeAPIKey: 'sk-ant' }, responses: [claudeText('Claude says hi')] }), (o) => {
      expect(o.requests[0].url).toContain('anthropic.com')
      expect(lastMsg(o).data).toBe('Claude says hi')
    })
  })

  it('Claude 스트리밍', async () => {
    await same(one({ model: 'claude-sonnet-4-5-20250929', db: { claudeAPIKey: 'sk-ant', useStreaming: true }, responses: [claudeSse('Cla', 'ude ', 'streams')] }), (o) => {
      expect(lastMsg(o).data).toBe('Claude streams')
    })
  })

  it('Claude 요청 실패', async () => {
    await same(one({ model: 'claude-sonnet-4-5-20250929', db: { claudeAPIKey: 'sk-ant' }, responses: [jsonRes({ error: { message: 'overloaded' } }, 529)] }), (o) => {
      expect(o.result).toBe(false)
    })
  })

  it('Gemini 응답(JSON)', async () => {
    await same(one({ model: 'gemini-flash-latest', db: { google: { accessToken: 'GKEY', projectId: 'p' } }, responses: [geminiText('Gemini says hi')] }), (o) => {
      expect(o.requests[0].url).toContain('generativelanguage')
      expect(lastMsg(o).data).toBe('Gemini says hi')
    })
  })

  it('Gemini 스트리밍', async () => {
    await same(one({ model: 'gemini-flash-latest', db: { google: { accessToken: 'GKEY', projectId: 'p' }, useStreaming: true }, responses: [geminiSse('Gem', 'ini ', 'streams')] }), (o) => {
      expect(lastMsg(o).data).toBe('Gemini streams')
    })
  })

  it('Gemini 요청 실패', async () => {
    await same(one({ model: 'gemini-flash-latest', db: { google: { accessToken: 'GKEY', projectId: 'p' } }, responses: [jsonRes({ error: { message: 'bad key' } }, 400)] }), (o) => {
      expect(o.result).toBe(false)
    })
  })
})

describe('멀티모달', () => {
  // 1x1 PNG
  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
  const inlays = { 'inlay-img-1': { name: 'a.png', ext: 'png', type: 'image' as const, data: png, width: 1024, height: 512 } }

  it('사용자 메시지의 이미지 인레이는 이미지 입력을 받는 모델에 붙는다', async () => {
    await same(one({ messages: [msg('char', 'Hello'), msg('user', 'look {{inlay::inlay-img-1}} at this')], extra: { inlays } }), (o) => {
      expect(String(o.requests[0].body)).toContain('image_url')
    })
  })

  it('오디오 인레이', async () => {
    const audio = { 'inlay-aud-1': { name: 'a.wav', ext: 'wav', type: 'audio' as const, data: 'data:audio/wav;base64,UklGRg==' } }
    await same(one({ messages: [msg('char', 'Hello'), msg('user', 'listen {{inlay::inlay-aud-1}}')], extra: { inlays: audio } }))
  })

  // claude-sonnet-4-5-20250929 는 reference/src/ts/model/providers/anthropic.ts:120-130 에서 hasImageInput 을 가진다.
  it('Claude(그림 입력을 받는 모델)에도 이미지 인레이가 붙는다', async () => {
    await same(one({ model: 'claude-sonnet-4-5-20250929', db: { claudeAPIKey: 'sk-ant' }, messages: [msg('char', 'Hello'), msg('user', 'look {{inlay::inlay-img-1}} at this')], responses: [jsonRes({ content: [{ type: 'text', text: 'ok' }], role: 'assistant', type: 'message' })], extra: { inlays } }), (o) => {
      // 원본이 낸 요청 본문의 마지막 사용자 메시지에 그림 항목이 base64 로 들어 있다
      const body = JSON.parse(String(o.requests[0].body))
      const last = body.messages[body.messages.length - 1]
      expect(last.role).toBe('user')
      expect(last.content[0]).toEqual({ type: 'image', source: { type: 'base64', media_type: 'image/png', data: png.split(',')[1] } })
    })
  })

  // 원본은 그림 입력이 없는 모델에 그림 인레이가 오면 브라우저 안 이미지 캡션 모델을 쓴다(reference/src/ts/process/index.svelte.ts:957-959). 서버판은 그 기능을 뺐으므로 원본과 다르게 간다(AGENTS.md 제외하는 기능).
  // 모델: gpt35. reference/src/ts/model/providers/openai.ts:851-859 에서 형식이 OpenAICompatible 이고 flags 에 hasImageInput 이 없다.
  it('그림 입력이 없는 모델(gpt35)에 그림 인레이가 오면 요청 없이 지원하지 않는 기능 오류로 끝난다', async () => {
    const o = await runProjectChat(one({ model: 'gpt35', messages: [msg('char', 'Hello'), msg('user', 'look {{inlay::inlay-img-1}} at this')], extra: { inlays } }))
    expect(o.requests).toHaveLength(0)
    expect(o.result).toBeUndefined()
    // src/engine/inlay/messageInlays.ts:63 의 UnsupportedFeatureError 문구
    expect(o.thrown).toContain('UnsupportedFeatureError')
    expect(o.thrown).toContain('지원하지 않는 기능: 그림을 받지 못하는 모델에 그림 인레이를 보내면')
    expect(o.dialog).toEqual([])
  })
})

describe('그 밖', () => {
  it('igpPrompt 가 있으면 마지막 메시지에 덧붙는다', async () => {
    await same(one({ db: { igpPrompt: 'IGP {{char}}' } }))
  })

  it('감정 고르기(viewScreen emotion, 보조 모델)', async () => {
    await same(
      one({
        char: { viewScreen: 'emotion', emotionImages: [['happy', 'img-happy'], ['sad', 'img-sad']] },
        db: { emotionProcesser: 'submodel', subModel: 'gpt4o' },
        responses: [oaiJson('Great to see you!'), oaiJson('happy')],
      }),
      (o) => {
        expect(o.requests.length).toBe(2)
      },
    )
  })

  it('편향(bias)이 있으면 토크나이저로 바꿔 요청에 싣는다', async () => {
    await same(one({ db: { bias: [['hello', 20]] }, char: { bias: [['world', -10]] } }), (o) => {
      expect(String(o.requests[0].body)).toContain('logit_bias')
    })
  })
})
