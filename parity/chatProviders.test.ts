// 채팅 보내기 교차 확인 7: 모델 계열마다 채팅 전체(sendChat → requestChatData → 공급자)를 원본과 비교한다.
// 모델 id 와 설정 키는 원본 reference/src/ts/model/modellist.ts 와 reference/src/ts/process/request/request.ts 에서 찾았다.
// 비교하는 것: 바깥으로 나간 요청(주소, 머리, 본문), 저장된 메시지와 DB, 플러그인 공급자가 받은 인자. 방법은 parity/chat.test.ts 와 같다.
import { describe, expect, it, vi } from 'vitest'
import { chatChar, basicHistory, oaiBody } from './fixtures/chatCases'
import { debugOutcome } from './helpers/chatDebug'
import { runOriginalChat } from './helpers/chatOriginal'
import { runProjectChat } from './helpers/chatProject'
import { describeChatOutcome } from './helpers/chatWorld'
import type { ChatOutcome, ChatScenario } from './helpers/chatWorld'
import { jsonRes } from './helpers/llmCoreNet'

vi.mock('@mlc-ai/web-tokenizers', async () => {
  const { loadRealWebTokenizers } = await import('./helpers/tokenizerLibs')
  const { Tokenizer } = await loadRealWebTokenizers()
  return { Tokenizer, default: { Tokenizer } }
})

const origModels: any = await import('src/ts/model/modellist')

async function same(sc: ChatScenario, guard?: (o: ChatOutcome) => void): Promise<ChatOutcome> {
  const original = await runOriginalChat(sc)
  debugOutcome(sc.name, original)
  const project = await runProjectChat(sc)
  expect(describeChatOutcome(project)).toEqual(describeChatOutcome(original))
  guard?.(original)
  return original
}

function one(model: string, db: Record<string, any>, responses: ChatScenario['responses'], extra: Partial<ChatScenario> = {}): ChatScenario {
  const char = chatChar('Alice')
  char.chats[0].message = basicHistory()
  return { name: model, model, db: { characters: [char], requestRetrys: 0, ...db }, responses, ...extra }
}

const lastMsg = (o: ChatOutcome) => o.db.characters[0].chats[0].message.at(-1)
const oaiJson = (text: string) => jsonRes(oaiBody(text))

describe('Ooba(Oobabooga)', () => {
  const DB = { textgenWebUIBlockingURL: 'http://ooba.local:5000/api/v1/generate' }
  it('성공', async () => {
    await same(one('ooba', DB, [jsonRes({ choices: [{ text: 'ooba says hi' }] })]), (o) => {
      expect(o.requests[0].url).toContain('/v1/completions')
      expect(o.result).toBe(true)
      expect(lastMsg(o).data).toBe('ooba says hi')
    })
  })
  it('오류 응답', async () => {
    await same(one('ooba', DB, [jsonRes({ error: 'x' }, 500)]), (o) => {
      expect(o.result).toBe(false)
    })
  })
})

describe('NovelAI', () => {
  const DB = { novelai: { token: 'NAI-TOKEN' } }
  it('novelai_kayra 성공', async () => {
    await same(one('novelai_kayra', DB, [jsonRes({ output: 'nai says hi' })]), (o) => {
      expect(o.requests.length).toBe(1)
      expect(o.result).toBe(true)
      expect(lastMsg(o).data).toContain('nai says hi')
    })
  })
  it('오류 응답', async () => {
    await same(one('novelai_kayra', DB, [jsonRes({ message: 'no' }, 401)]), (o) => {
      expect(o.result).toBe(false)
    })
  })
})

describe('Ollama', () => {
  const DB = { ollamaURL: 'http://ollama.local:11434', ollamaModel: 'llama-x', ollamaModelSource: 'ollama', ollamaThinkingMode: 'default' }
  const reply = (content: string) => ({ model: 'llama-x', created_at: '2025-01-01T00:00:00Z', message: { role: 'assistant', content }, done: true })
  it('hosted 성공', async () => {
    await same(one('ollama-hosted', DB, [jsonRes(reply('ollama says hi'))]), (o) => {
      expect(o.requests.length).toBe(1)
      expect(o.requests[0].url).toContain('ollama.local')
      expect(lastMsg(o).data).toBe('ollama says hi')
    })
  })
  it('hosted 오류 응답', async () => {
    // 원본은 ollama 오류 응답을 예외로 던진다(parity/llmCoreProviders.test.ts 'hosted 오류 응답은 예외로 던져진다')
    await same(one('ollama-hosted', DB, [jsonRes({ error: 'down' }, 500)]), (o) => {
      expect(o.result).toBeUndefined()
      expect(o.thrown).toBeTruthy()
    })
  })
})

describe('OpenRouter', () => {
  const DB = { openrouterKey: 'OR-KEY', openrouterRequestModel: 'anthropic/claude-x' }
  it('성공', async () => {
    await same(one('openrouter', DB, [oaiJson('router says hi')]), (o) => {
      expect(o.requests[0].url).toContain('openrouter.ai')
      expect(lastMsg(o).data).toBe('router says hi')
    })
  })
  it('오류 응답', async () => {
    await same(one('openrouter', DB, [jsonRes({ error: { message: 'bad' } }, 400)]), (o) => {
      expect(o.result).toBe(false)
    })
  })
})

describe('Cohere', () => {
  const DB = { cohereAPIKey: 'COHERE-KEY' }
  it('성공', async () => {
    await same(one('cohere-command-r', DB, [jsonRes({ text: 'cohere says hi' })]), (o) => {
      expect(o.requests[0].url).toBe('https://api.cohere.com/v1/chat')
      expect(lastMsg(o).data).toBe('cohere says hi')
    })
  })
  it('오류 응답', async () => {
    await same(one('cohere-command-r', DB, [jsonRes({ message: 'bad' }, 400)]), (o) => {
      expect(o.result).toBe(false)
    })
  })
})

describe('Mistral', () => {
  const DB = { mistralKey: 'MISTRAL-KEY' }
  it('성공', async () => {
    await same(one('mistral-small-latest', DB, [oaiJson('mistral says hi')]), (o) => {
      expect(o.requests[0].url).toContain('mistral.ai')
      expect(lastMsg(o).data).toBe('mistral says hi')
    })
  })
  it('오류 응답', async () => {
    await same(one('mistral-small-latest', DB, [jsonRes({ message: 'bad' }, 401)]), (o) => {
      expect(o.result).toBe(false)
    })
  })
})

describe('DeepSeek', () => {
  // 원본: reference/src/ts/model/modellist.ts 의 deepseek-* 는 keyIdentifier 'deepseek' 이고 키는 db.OaiCompAPIKeys.deepseek 에서 읽는다(request/openAI/requests.ts:552-553).
  const DB = { OaiCompAPIKeys: { deepseek: 'DS-KEY' } }
  for (const model of ['deepseek-chat', 'deepseek-reasoner']) {
    it(model + ' 성공', async () => {
      await same(one(model, DB, [oaiJson('deepseek says hi')]), (o) => {
        expect(o.requests[0].url).toContain('api.deepseek.com')
        expect(o.requests[0].headers.authorization).toBe('Bearer DS-KEY')
        expect(lastMsg(o).data).toBe('deepseek says hi')
      })
    })
  }
  it('오류 응답', async () => {
    await same(one('deepseek-chat', DB, [jsonRes({ error: { message: 'bad' } }, 401)]), (o) => {
      expect(o.result).toBe(false)
    })
  })
})

describe('플러그인이 등록한 공급자', () => {
  // 원본: reference/src/ts/process/request/request.ts:863-935. 모델이 'custom' 이면 db.currentPluginProvider 의 이름으로, 'pluginmodel:::이름' 이면 그 이름으로 pluginV2.providers 에서 찾는다.
  const F = origModels.LLMFormat
  const info = { id: 'pluginmodel:::demo', name: 'Demo', shortName: 'Demo', fullName: 'Demo', internalID: 'demo', provider: 0, format: F.Plugin, flags: [], parameters: ['temperature', 'top_p'], tokenizer: 0 }
  const summary = (a: any) => ({ roles: (a.prompt_chat ?? []).map((m: any) => m.role), last: a.prompt_chat?.at(-1)?.content, mode: a.mode, max: a.max_tokens, temperature: a.temperature })

  it('model 이 custom 이고 db.currentPluginProvider 로 고른다', async () => {
    await same(
      one('custom', { currentPluginProvider: 'plug' }, [], {
        providers: (log) => ({
          plug: async (a: any) => {
            log.push(summary(a))
            return { success: true, content: 'plugin says hi' }
          },
        }),
      }),
      (o) => {
        expect(o.requests.length).toBe(0)
        expect(o.pluginLog?.length).toBe(1)
        expect(o.result).toBe(true)
        expect(lastMsg(o).data).toBe('plugin says hi')
      },
    )
  })

  it('공급자가 실패를 돌려준다', async () => {
    await same(
      one('custom', { currentPluginProvider: 'plug' }, [], { providers: () => ({ plug: async () => ({ success: false, content: 'plugin broke' }) }) }),
      (o) => {
        expect(o.result).toBe(false)
      },
    )
  })

  it('공급자가 예외를 던진다', async () => {
    await same(
      one('custom', { currentPluginProvider: 'plug' }, [], {
        providers: () => ({
          plug: async () => {
            throw new Error('boom')
          },
        }),
      }),
      (o) => {
        expect(o.result).toBe(false)
      },
    )
  })

  it('등록하지 않은 공급자 이름', async () => {
    await same(one('custom', { currentPluginProvider: 'missing' }, []), (o) => {
      expect(o.result).toBe(false)
    })
  })

  it('pluginmodel::: 모델 id', async () => {
    await same(
      one('pluginmodel:::demo', {}, [], {
        pluginModels: [info],
        providers: (log) => ({
          demo: async (a: any) => {
            log.push(summary(a))
            return { success: true, content: 'v3 plugin says hi' }
          },
        }),
      }),
      (o) => {
        expect(o.pluginLog?.length).toBe(1)
        expect(lastMsg(o).data).toBe('v3 plugin says hi')
      },
    )
  })

  it('스트림으로 돌려주는 공급자(스트리밍을 켠 채팅)', async () => {
    await same(
      one('custom', { currentPluginProvider: 'plug', useStreaming: true }, [], {
        providers: () => ({
          plug: async () => ({
            success: true,
            content: new ReadableStream<string>({
              start(c) {
                c.enqueue('str')
                c.enqueue('eam')
                c.close()
              },
            }),
          }),
        }),
        settleMs: 300,
      }),
      (o) => {
        expect(lastMsg(o).data).toBe('stream')
      },
    )
  })
})
