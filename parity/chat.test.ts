// 채팅 보내기 교차 확인: 원본의 sendChat(reference/src/ts/process/index.svelte.ts)을 그대로 실행해 이 프로젝트의 sendChat(src/engine/chat)과 비교한다.
// 비교하는 것: 바깥으로 나간 AI 요청(주소, 메서드, 머리, 본문 글 - JSON 은 글 그대로라서 값과 키 순서 둘 다), 요청 횟수와 순서, sendChat 이 돌려준 값,
// 끝난 뒤 DB 전체(채팅의 메시지 내용·역할·생성 정보·프롬프트 정보, 저장된 기억·변수), 단계 표시(chatProcessStage)의 값 순서, doingChat 의 변화, 뜬 알림과 순서.
// 가짜로 바꾸는 것은 바깥 세계뿐이다(parity/helpers/chatWorld.ts 머리말). 비교 대상인 원본 sendChat 과 그 안의 원본 처리 함수는 바꾸지 않는다.
// 모든 사례는 원본 쪽 결과에 대해서도 의도한 일이 실제로 일어났는지 확인한다(양쪽이 같은 오류로 끝나 우연히 같아지는 것을 막는다).
import { describe, expect, it, vi } from 'vitest'
import { chatChar, basicHistory, msg, oaiBody } from './fixtures/chatCases'
import { runOriginalChat } from './helpers/chatOriginal'
import { runProjectChat } from './helpers/chatProject'
import { debugOutcome } from './helpers/chatDebug'
import { describeChatOutcome } from './helpers/chatWorld'
import type { ChatOutcome, ChatScenario } from './helpers/chatWorld'
import { jsonRes, sseRes, textRes } from './helpers/llmCoreNet'

// 원본 tokenizer.ts 의 await import('@mlc-ai/web-tokenizers') 는 vitest 에서 Tokenizer 없는 모듈이 돌아온다. 같은 진짜 라이브러리 파일을 Node 에서 평가하게만 바꾼다.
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
const oaiSse = (...parts: string[]) => sseRes([...parts.map((p) => ({ choices: [{ index: 0, delta: { content: p } }] })), '[DONE]'])
const oaiErr = (message: string, status = 400) => jsonRes({ error: { message } }, status)

interface Over {
  name?: string
  model?: string
  char?: Record<string, any>
  messages?: any[]
  db?: Record<string, any>
  responses?: ChatScenario['responses']
  arg?: ChatScenario['arg']
  extra?: Partial<ChatScenario>
  chars?: any[]
}

// 캐릭터 하나(Alice)와 채팅 하나로 된 사례
function one(o: Over = {}): ChatScenario {
  const char = chatChar('Alice', o.char)
  char.chats[0].message = o.messages ?? basicHistory()
  return {
    name: o.name ?? 'one',
    model: o.model ?? 'gpt4o',
    db: { characters: [char, ...(o.chars ?? [])], openAIKey: 'KEY', requestRetrys: 0, ...o.db },
    responses: o.responses ?? [oaiJson('Fine, thanks')],
    arg: o.arg,
    ...o.extra,
  }
}

const lastMsg = (o: ChatOutcome) => {
  const m = o.db.characters[0].chats[0].message
  return m[m.length - 1]
}

describe('기본 채팅', () => {
  it('기본 프리셋의 1:1 채팅(응답은 JSON)', async () => {
    await same(one(), (o) => {
      expect(o.result).toBe(true)
      expect(o.requests.length).toBe(1)
      expect(lastMsg(o).data).toBe('Fine, thanks')
    })
  })

  it('스트리밍 응답(SSE)', async () => {
    await same(one({ db: { useStreaming: true }, responses: [oaiSse('Fi', 'ne, ', 'thanks')] }), (o) => {
      expect(o.result).toBe(true)
      expect(lastMsg(o).data).toBe('Fine, thanks')
    })
  })

  for (const mode of ['off', 'balanced', 'strong']) {
    it(`스트리밍 화면 최적화 ${mode}`, async () => {
      await same(one({ db: { useStreaming: true, streamingDisplayOptimizationMode: mode }, responses: [oaiSse('Fi', 'ne, ', 'thanks')], extra: { settleMs: 300 } }), (o) => {
        expect(lastMsg(o).data).toBe('Fine, thanks')
      })
    })
  }

  it('채팅이 비어 있으면 첫 메시지를 쓴다', async () => {
    await same(one({ messages: [] }), (o) => {
      expect(o.requests.length).toBe(1)
    })
  })
})

describe('프롬프트 만들기(기본 프리셋)', () => {
  it('캐릭터 필드 전부와 CBS', async () => {
    await same(
      one({
        char: {
          desc: 'Desc of {{char}} for {{user}}',
          personality: 'Calm {{char}}',
          scenario: 'In a {{getvar::place}} world',
          systemPrompt: 'SYS {{original}} END',
          exampleMessage: ['<START>', '{{user}}: ping', '{{char}}: pong', '<START>', '{{user}}: a', '{{char}}: b'].join('\n'),
          postHistoryInstructions: 'POST {{char}}',
          replaceGlobalNote: 'NOTE {{original}}',
          bias: [['bad', -50]],
        },
        db: { username: 'Triss', additionalPrompt: 'ADD', promptPreprocess: true, descriptionPrefix: 'PRE ', globalNote: 'GN', bias: [['foo', 10]], jailbreak: 'JB', jailbreakToggle: true },
      }),
      (o) => {
        expect(o.requests.length).toBe(1)
        expect(o.requests[0].body).toContain('SYS')
      },
    )
  })

  it('작가 노트, 페르소나 프롬프트, 채팅 변수', async () => {
    const sc = one({ db: { personaPrompt: 'PERSONA {{user}}', username: 'Triss' } })
    sc.db.characters[0].chats[0].note = 'AUTHOR NOTE {{char}}'
    sc.db.characters[0].chats[0].scriptstate = { place: 'moon' }
    await same(sc, (o) => {
      expect(o.requests[0].body).toContain('AUTHOR NOTE')
    })
  })

  it('메시지에 저작·생성 정보가 있고 이름이 붙는 경우(sendName)', async () => {
    await same(one({ db: { promptSettings: { assistantPrefill: 'PREFILL', postEndInnerFormat: '', sendChatAsSystem: false, sendName: true, utilOverride: false } } }), (o) => {
      expect(o.result).toBe(true)
    })
  })

  it('이어 쓰기(continue)', async () => {
    const messages = [msg('user', 'Tell me a story'), msg('char', 'Once upon a time')]
    await same(one({ messages, arg: { continue: true }, responses: [oaiJson(' there was a king.')] }), (o) => {
      expect(lastMsg(o).data).toBe('Once upon a time there was a king.')
    })
  })

  it('미리보기(preview)는 요청을 보내지 않는다', async () => {
    await same(one({ arg: { preview: true }, responses: [] }), (o) => {
      expect(o.requests.length).toBe(0)
      expect(o.previewFormated.length).toBeGreaterThan(0)
    })
  })

  it('프롬프트 미리보기(previewPrompt)', async () => {
    await same(one({ arg: { previewPrompt: true }, responses: [] }), (o) => {
      expect(o.requests.length).toBe(0)
      expect(o.previewBody).toContain('gpt-4o')
    })
  })

  it('요청 실패', async () => {
    await same(one({ responses: [oaiErr('quota exceeded', 429)] }), (o) => {
      expect(o.result).toBe(false)
      expect(o.dialog.some((d) => d.fn === 'alertError')).toBe(true)
    })
  })

  it('요청 실패 + inlayErrorResponse 는 오류를 메시지로 남긴다', async () => {
    await same(one({ db: { inlayErrorResponse: true }, responses: [oaiErr('quota exceeded', 429)] }), (o) => {
      expect(lastMsg(o).data).toContain('risuerror')
    })
  })

  it('시작 전에 이미 중단된 신호', async () => {
    await same(one({ extra: { abort: 'before' } }), (o) => {
      expect(o.result).toBe(false)
    })
  })

  it('요청에 응답을 받은 직후 중단', async () => {
    await same(one({ extra: { abort: { afterRequest: 1 } } }))
  })

  it('이미 처리 중이면 false', async () => {
    await same(one({ extra: { startDoing: true }, responses: [] }), (o) => {
      expect(o.result).toBe(false)
      expect(o.requests.length).toBe(0)
    })
  })

  it('자동 이어 쓰기: 문장부호로 끝나지 않으면 한 번 더', async () => {
    await same(one({ db: { autoContinueChat: true }, responses: [oaiJson('Fine, thanks and'), oaiJson(' more.')] }), (o) => {
      expect(o.requests.length).toBe(2)
    })
  })

  it('자동 이어 쓰기: 최소 토큰', async () => {
    await same(one({ db: { autoContinueMinTokens: 8 }, responses: [oaiJson('Hi.'), oaiJson(' And a long second part.')] }), (o) => {
      expect(o.requests.length).toBe(2)
    })
  })

  it('토큰 한도를 넘는 긴 채팅은 오래된 메시지부터 버린다', async () => {
    const messages: any[] = []
    for (let i = 0; i < 40; i++) messages.push(msg(i % 2 === 0 ? 'char' : 'user', `message number ${i} ${'blah '.repeat(30)}`))
    messages.push(msg('user', 'final question'))
    await same(one({ messages, db: { maxContext: 1200 } }), (o) => {
      expect(o.requests.length).toBe(1)
    })
  })

  it('한 메시지도 못 넣을 만큼 한도가 작다', async () => {
    await same(one({ db: { maxContext: 20 } }), (o) => {
      expect(o.result).toBe(false)
    })
  })
})
