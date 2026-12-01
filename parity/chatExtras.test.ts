// 채팅 보내기 교차 확인 8: 그룹 채팅 섞기, 프리셋 체인, 플러그인 채팅 출력 리스너, 감정 고르기(임베딩), 읽어 주기(TTS), 채팅이 끝났을 때의 브라우저 알림.
// 방법과 가짜 바깥 세계는 parity/chat.test.ts 와 같다. 소리 장치와 브라우저 Notification 은 바깥 세계라 양쪽에 같은 기록용 가짜를 준다(parity/helpers/chatWorld.ts).
import { createRequire } from 'node:module'
import { describe, expect, it, vi } from 'vitest'
import { chatChar, basicHistory, chatGroup, msg, oaiBody, replicate } from './fixtures/chatCases'
import { debugOutcome } from './helpers/chatDebug'
import { runOriginalChat } from './helpers/chatOriginal'
import { runProjectChat } from './helpers/chatProject'
import { CHAT_FIXED_NOW, describeChatOutcome, fixWorld } from './helpers/chatWorld'
import type { ChatOutcome, ChatScenario } from './helpers/chatWorld'
import { jsonRes } from './helpers/llmCoreNet'
import type { Responder } from './helpers/llmCoreNet'
import { smartResponder } from './helpers/chatNet'

vi.mock('@mlc-ai/web-tokenizers', async () => {
  const { loadRealWebTokenizers } = await import('./helpers/tokenizerLibs')
  const { Tokenizer } = await loadRealWebTokenizers()
  return { Tokenizer, default: { Tokenizer } }
})

const origDb: any = await import('src/ts/storage/database.svelte')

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
  char?: Record<string, any>
  messages?: any[]
  db?: Record<string, any>
  responses?: ChatScenario['responses']
  extra?: Partial<ChatScenario>
}

function one(o: Over = {}): ChatScenario {
  const char = chatChar('Alice', o.char)
  char.chats[0].message = o.messages ?? basicHistory()
  return {
    name: o.name ?? 'one',
    model: 'gpt4o',
    db: { characters: [char], openAIKey: 'KEY', requestRetrys: 0, ...o.db },
    responses: o.responses ?? [oaiJson('Fine, thanks')],
    ...o.extra,
  }
}

const roomOf = (o: ChatOutcome) => o.db.characters[0].chats[0]
const lastMsg = (o: ChatOutcome) => roomOf(o).message.at(-1)

describe('그룹 채팅 섞기(orderByOrder 꺼짐, 마지막 말에 이름이 없다)', () => {
  // 원본: reference/src/ts/process/group.ts:52-90. 이름이 불린 멤버가 없으면 lodash shuffle 의 순서와 talkness 난수로 말할 멤버와 순서가 정해진다.
  function group(talks: number[]): ChatScenario {
    const members = ['Bob', 'Cara', 'Dan', 'Eve'].map((n) => chatChar(n, { desc: n + ' desc' }))
    const g = chatGroup('Team', members, { orderByOrder: false, characterTalks: talks, characterActive: talks.map(() => true) })
    g.chats[0].message = [msg('char', 'Hello everyone', { saying: members[0].chaId }), msg('user', 'What are your thoughts?')]
    return {
      name: 'group shuffle',
      model: 'gpt4o',
      db: { characters: [g, ...members], openAIKey: 'KEY', requestRetrys: 0 },
      responses: replicate(8, oaiJson('Member answers')),
    }
  }
  const said = (o: ChatOutcome) => o.db.characters[0].chats[0].message.map((m: any) => m.saying ?? m.role)

  // 확인한 사실: 같은 사례를 원본만 세 번 돌리면 말하는 순서가 달라진다. 원인은 lodash 가 모듈을 불러올 때 진짜 Math.random 을 붙잡아 두고 쓰기 때문이다
  // (lodash/_baseRandom.js 의 nativeRandom). 아래 첫 사례가 그것을 직접 보인다: 같은 난수열로 고정해도 Math.random 은 같은 값을 내지만 lodash 의 shuffle 은 다른 순서를 낸다.
  // 이 파일을 불러오기 전에 parity/setup.ts 가 원본 모듈 그래프를 불러온다(추정: 그 안에서 lodash 가 먼저 불러와진다). parity/setup.ts 는 이 작업 범위 밖이라 고치지 않았다.
  it('lodash 의 shuffle 은 사례마다 고정하는 난수에 닿지 않는다(그래서 원본의 말하는 순서를 고정할 수 없다)', async () => {
    const { default: shuffle } = await import('lodash/shuffle')
    const draw = () => {
      const restore = fixWorld(CHAT_FIXED_NOW)
      try {
        return { fixed: [Math.random(), Math.random()], shuffled: shuffle(Array.from({ length: 30 }, (_, i) => i)) }
      } finally {
        restore()
      }
    }
    const first = draw()
    const second = draw()
    expect(second.fixed).toEqual(first.fixed)
    expect(second.shuffled).not.toEqual(first.shuffled)
  })

  // 위 진단대로 처음부터 불러져 있던 lodash 는 고정한 난수에 닿지 않는다. 그래서 아래는 채팅 경로의 원본 sendChat 을
  // 새로 불러온 lodash/shuffle 위에서 돌린다(parity/pureFunctions.test.ts 의 방법을 채팅 경로에 적용).
  const nodeRequire = createRequire(import.meta.url)
  async function runOriginalFreshLodash(sc: ChatScenario): Promise<ChatOutcome> {
    for (const k of Object.keys(nodeRequire.cache)) {
      if (k.replace(/\\/g, '/').includes('/node_modules/lodash/')) delete nodeRequire.cache[k]
    }
    const fresh = nodeRequire('lodash/shuffle')
    vi.doMock('lodash/shuffle', () => ({ default: fresh, __esModule: true }))
    // @ts-expect-error 쿼리가 붙은 모듈 경로
    vi.doMock('src/ts/process/group', () => import('src/ts/process/group?parityFreshLodash'))
    // @ts-expect-error 쿼리가 붙은 모듈 경로
    vi.doMock('src/ts/process/index.svelte', () => import('src/ts/process/index.svelte?parityFreshLodash'))
    try {
      return await runOriginalChat(sc)
    } finally {
      vi.doUnmock('src/ts/process/index.svelte')
      vi.doUnmock('src/ts/process/group')
      vi.doUnmock('lodash/shuffle')
    }
  }
  // 확인한 사실: 이 방법으로 원본만 세 번 돌리면 말하는 순서가 세 번 모두 같다(Bob, Cara, Eve, Dan 순으로 말한다). 그래서 아래 두 사례는 비교할 수 있다.
  it('새로 불러온 lodash 위에서는 원본의 말하는 순서가 세 번 모두 같다', async () => {
    const orders: string[][] = []
    for (let i = 0; i < 3; i++) orders.push(said(await runOriginalFreshLodash(group([1, 1, 1, 1]))))
    expect(orders[1]).toEqual(orders[0])
    expect(orders[2]).toEqual(orders[0])
  })

  async function sameFresh(sc: ChatScenario, guard?: (o: ChatOutcome) => void): Promise<void> {
    const original = await runOriginalFreshLodash(sc)
    debugOutcome(sc.name, original)
    const project = await runProjectChat(sc)
    expect(describeChatOutcome(project)).toEqual(describeChatOutcome(original))
    guard?.(original)
  }

  it('말하기 정도가 모두 1 이면 섞인 순서대로 모두 말한다', async () => {
    await sameFresh(group([1, 1, 1, 1]), (o) => {
      expect(o.requests.length).toBe(4)
    })
  })

  it('말하기 정도가 0.5 이면 난수로 말할 멤버가 정해진다', async () => {
    await sameFresh(group([0.5, 0.5, 0.5, 0.5]), (o) => {
      expect(o.requests.length).toBeGreaterThan(0)
    })
  })

  // 섞기가 결과에 영향을 주지 않는 경우는 비교할 수 있다: 말할 멤버가 한 명뿐이면 섞어도 같다.
  it('말할 수 있는 멤버가 한 명뿐이면 섞기와 상관없이 같다', async () => {
    await same(group([0, 1, 0, 0]), (o) => {
      expect(o.requests.length).toBe(1)
      expect(said(o).at(-1)).toBe('chat-chaid-Cara')
    })
  })
})

describe('데이터베이스 바뀜 알림 횟수(원본의 reloadKeys 올리기)', () => {
  // 원본: reference/src/ts/process/index.svelte.ts:1615,1654,1660,1719,1750,1858 의 `reloadKeys += 1` 마다 이 프로젝트의 notifyDatabaseChanged 가 한 번씩 불린다.
  // 기대값은 원본이 실제로 올린 reloadKeys 의 늘어난 양이다.
  async function counted(sc: ChatScenario): Promise<{ original: ChatOutcome; project: Awaited<ReturnType<typeof runProjectChat>>; increase: number }> {
    const original = await runOriginalChat(sc)
    debugOutcome(sc.name, original)
    const project = await runProjectChat(sc)
    expect(describeChatOutcome(project)).toEqual(describeChatOutcome(original))
    const index = sc.index ?? 0
    const increase = original.db.characters[index].reloadKeys - 0
    return { original, project, increase }
  }

  it('응답이 오는 보통 채팅', async () => {
    const { project, increase } = await counted(one({ char: { reloadKeys: 0 } }))
    expect(increase).toBeGreaterThan(0)
    expect(project.databaseChangedCalls).toBe(increase)
  })

  it('스트리밍(SSE) 채팅', async () => {
    const sse: Responder = () => new Response(['Fi', 'ne'].map((p) => `data: ${JSON.stringify({ choices: [{ index: 0, delta: { content: p } }] })}\n\n`).join('') + 'data: [DONE]\n\n', { status: 200, headers: { 'content-type': 'text/event-stream' } })
    const { project, increase } = await counted(one({ char: { reloadKeys: 0 }, db: { useStreaming: true }, responses: [sse], extra: { settleMs: 300 } }))
    expect(increase).toBeGreaterThan(0)
    expect(project.databaseChangedCalls).toBe(increase)
  })
})

describe('프리셋 체인', () => {
  const preset = (name: string, over: Record<string, any>): any => ({ ...structuredClone(origDb.presetTemplate), name, aiModel: 'gpt4o', apiType: 'gpt4o', ...over })
  // 원본 changeToPreset 은 바꾸기 전에 지금 설정을 지금 칸(botPresetsId)에 저장한다(saveCurrentPreset). 그래서 지금 칸(0번)은 고르는 프리셋과 따로 둔다.
  const presets = [preset('Current', {}), preset('PresetA', { mainPrompt: 'MAIN-A {{char}}', temperature: 30 }), preset('PresetB', { mainPrompt: 'MAIN-B {{char}}', temperature: 90 })]

  it('이름 둘 중 난수로 하나를 골라 그 프리셋으로 요청이 만들어진다', async () => {
    for (const chain of ['PresetA, PresetB', 'PresetB,PresetA']) {
      await same(one({ db: { presetChain: chain, botPresets: structuredClone(presets), botPresetsId: 0 } }), (o) => {
        const body = String(o.requests[0].body)
        expect(/MAIN-[AB] Alice/.test(body)).toBe(true)
        expect(body.includes('MAIN-A') !== body.includes('MAIN-B')).toBe(true)
      })
    }
  })

  it('찾을 수 없는 프리셋 이름이면 알림만 띄우고 현재 설정으로 진행한다', async () => {
    await same(one({ db: { presetChain: 'Nope', botPresets: structuredClone(presets), botPresetsId: 0 } }), (o) => {
      expect(JSON.stringify(o.dialog)).toContain('Cannot find preset: Nope')
      expect(o.requests.length).toBe(1)
    })
  })

  it('프리셋 하나뿐인 체인', async () => {
    await same(one({ db: { presetChain: 'PresetB', botPresets: structuredClone(presets), botPresetsId: 0 } }), (o) => {
      expect(String(o.requests[0].body)).toContain('MAIN-B Alice')
    })
  })
})

describe('플러그인 채팅 출력 리스너', () => {
  it('리스너가 메시지 사본을 고치고 인자를 기록한다(채팅 DB 는 바뀌지 않는다)', async () => {
    await same(
      one({
        extra: {
          chatOutputListener: (log) => async (arg: any) => {
            log.push({ characterIndex: arg.characterIndex, chatIndex: arg.chatIndex, messageIndex: arg.messageIndex, charName: arg.char.name, count: arg.chat.message.length, last: arg.chat.message.at(-1).data })
            arg.chat.message[arg.messageIndex].data = 'CHANGED BY LISTENER'
            log.push({ afterEdit: arg.chat.message.at(-1).data })
          },
        },
      }),
      (o) => {
        expect(o.pluginLog?.length).toBe(2)
        expect((o.pluginLog as any[])[0].last).toBe('Fine, thanks')
        expect(lastMsg(o).data).toBe('Fine, thanks')
      },
    )
  })

  it('리스너가 예외를 던져도 채팅은 끝난다', async () => {
    await same(
      one({
        extra: {
          chatOutputListener: (log) => () => {
            log.push('called')
            throw new Error('listener failed')
          },
        },
      }),
      (o) => {
        expect(o.pluginLog).toEqual(['called'])
        expect(o.result).toBe(true)
      },
    )
  })

  it('스트리밍 채팅에서도 끝난 뒤 한 번 불린다', async () => {
    const sse: Responder = () => new Response(['Fi', 'ne'].map((p) => `data: ${JSON.stringify({ choices: [{ index: 0, delta: { content: p } }] })}\n\n`).join('') + 'data: [DONE]\n\n', { status: 200, headers: { 'content-type': 'text/event-stream' } })
    await same(
      one({
        db: { useStreaming: true },
        responses: [sse],
        extra: { chatOutputListener: (log) => (arg: any) => void log.push({ messageIndex: arg.messageIndex, last: arg.chat.message.at(-1).data }), settleMs: 300 },
      }),
      (o) => {
        expect(o.pluginLog?.length).toBe(1)
        expect(lastMsg(o).data).toBe('Fine')
      },
    )
  })
})

describe('감정 고르기(임베딩)', () => {
  // 임베딩 모델은 사용자 지정(custom)만 남는다(AGENTS.md 바꾸는 기능). 양쪽 모두 같은 가짜 임베딩 서버(smartResponder)가 답한다.
  const DB = { emotionProcesser: 'embedding', hypaModel: 'custom', hypaCustomSettings: { url: 'https://embed.example/v1', key: 'EKEY', model: 'emb-1' } }
  const emotionChar = { viewScreen: 'emotion', emotionImages: [['happy', 'img-happy'], ['sad', 'img-sad'], ['angry', 'img-angry']] }

  it('응답 글과 가장 가까운 감정을 CharEmotion 에 더한다', async () => {
    await same(one({ char: emotionChar, db: DB, responses: replicate(6, smartResponder('Great to see you!')) }), (o) => {
      expect(o.requests.some((r) => r.url.endsWith('/embeddings'))).toBe(true)
      const chaId = 'chat-chaid-Alice'
      expect(o.emotion[chaId].length).toBe(1)
    })
  })

  it('앞서 고른 감정이 있으면 감점이 붙는다', async () => {
    await same(one({ char: emotionChar, db: DB, responses: replicate(6, smartResponder('Great to see you!')), messages: [msg('char', 'Hello'), msg('user', 'again')] }))
  })
})

describe('읽어 주기(TTS)', () => {
  const audioRes = (type = 'audio/ogg'): Responder => () => new Response(new Uint8Array([1, 2, 3, 4]), { status: 200, headers: { 'content-type': type } })

  it('ttsAutoSpeech 가 꺼져 있으면 읽지 않는다', async () => {
    await same(one({ char: { ttsMode: 'webspeech', ttsSpeech: 'Bob' } }), (o) => {
      expect(o.audio).toEqual([])
    })
  })

  it('webspeech: 브라우저 음성으로 응답을 읽는다', async () => {
    await same(one({ char: { ttsMode: 'webspeech', ttsSpeech: 'Bob' }, db: { ttsAutoSpeech: true }, responses: [oaiJson('*smiles* "Hi there" he said')] }), (o) => {
      expect(o.audio).toEqual([{ kind: 'speak', text: 'smiles "Hi there" he said', voice: 'Bob' }])
    })
  })

  it('ttsReadOnlyQuoted: 따옴표 안만 읽는다', async () => {
    await same(one({ char: { ttsMode: 'webspeech', ttsSpeech: 'Alice', ttsReadOnlyQuoted: true }, db: { ttsAutoSpeech: true }, responses: [oaiJson('He said "Hi there" and left')] }), (o) => {
      expect(o.audio).toEqual([{ kind: 'speak', text: 'Hi there', voice: 'Alice' }])
    })
  })

  it('elevenlab: 바깥 서버에 요청을 보내고 받은 소리를 재생한다', async () => {
    await same(one({ char: { ttsMode: 'elevenlab', ttsSpeech: 'voice-1' }, db: { ttsAutoSpeech: true, elevenLabKey: 'el-key' }, responses: [oaiJson('Speak this'), audioRes()] }), (o) => {
      expect(o.requests.length).toBe(2)
      expect(o.requests[1].url).toBe('https://api.elevenlabs.io/v1/text-to-speech/voice-1')
      expect(o.requests[1].headers['xi-api-key']).toBe('el-key')
      expect(o.audio?.length).toBe(1)
    })
  })

  it('elevenlab: 오류 응답은 오류 알림으로 남고 채팅은 끝난다', async () => {
    await same(one({ char: { ttsMode: 'elevenlab', ttsSpeech: 'voice-1' }, db: { ttsAutoSpeech: true, elevenLabKey: 'el-key' }, responses: [oaiJson('Speak this'), jsonRes({ detail: 'bad key' }, 401)] }), (o) => {
      expect(o.result).toBe(true)
      expect(o.audio).toEqual([])
      expect(o.dialog.some((d) => d.fn === 'alertError')).toBe(true)
    })
  })

  it('openai 읽기(요청 기반 공급자)', async () => {
    await same(one({ char: { ttsMode: 'openai', oaiVoice: 'nova' }, db: { ttsAutoSpeech: true }, responses: [oaiJson('Speak this'), audioRes('audio/mpeg')] }), (o) => {
      expect(o.requests.length).toBe(2)
      expect(o.requests[1].url).toBe('https://api.openai.com/v1/audio/speech')
    })
  })
})

describe('채팅이 끝났을 때의 브라우저 알림', () => {
  it('db.notification 이 참이면 제목 Risuai 와 응답 글로 알림이 뜬다', async () => {
    await same(one({ db: { notification: true } }), (o) => {
      expect(o.notifications).toEqual([{ title: 'Risuai', body: 'Fine, thanks' }])
    })
  })

  it('db.notification 이 거짓이면 알림이 없다', async () => {
    await same(one({ db: { notification: false } }), (o) => {
      expect(o.notifications).toEqual([])
    })
  })

  it('요청이 실패하면 알림이 없다', async () => {
    await same(one({ db: { notification: true }, responses: [jsonRes({ error: { message: 'bad' } }, 400)] }), (o) => {
      expect(o.notifications).toEqual([])
    })
  })
})
