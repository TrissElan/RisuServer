// 채팅 화면 사용 사례의 원본 교차 확인: 원본 DefaultChatScreen.svelte 를 parity 의 DOM 에 mount 해 실제 단추를 누른 결과와,
// src/app/chat 의 사용 사례를 부른 결과를 견준다. 대표 흐름: 보내기, 이어 쓰기, 다시 만들기, 되돌리기, 멈추기, 메시지를 고친 뒤 보내기, 오류.
//
// 비교하는 것: 끝난 뒤 DB 의 메시지(역할, 글, 시각), sendChat 이 불린 기록(인자, 그때의 메시지 수), doingChat 의 변화 순서, 입력칸의 글, 뜬 오류 알림.
// 원본 쪽은 mount 한 컴포넌트의 실제 단추와 입력칸을 쓴다(자식 컴포넌트는 표시만 그리는 대역. helpers/viewOriginal.ts). 다시 만들기·되돌리기는 원본이 자식 Chats 에 넘기는 onReroll·unReroll 로 누른다.
// 가짜로 바꾸는 것은 AI 요청(sendChat), 명령·트리거·정규식 스크립트(입력 처리), 알림창, 소리 장치뿐이다. 두 쪽이 같은 가짜 AI(src/app/chat/chat.testkit.ts 의 createFakeAi)를 쓴다.
// 비교 대상은 화면 핸들러(보내기 앞뒤의 일)이다. sendChat 자체와 AI 에 보낸 요청이 원본과 같은지는 parity/chat*.test.ts 가 견준다.
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { createChatTestEnv, createFakeAi, deferred } from '../src/app/chat/chat.testkit'
import type { ChatTestEnv, FakeAi } from '../src/app/chat/chat.testkit'
import { chatChar, msg } from './fixtures/chatCases'
import { MemoryAssetStore } from './helpers/assetStore'
import { CHAT_FIXED_NOW, fixWorld, plain, quietly } from './helpers/chatWorld'
import { installOriginalAssetStore, prepareOriginalDb } from './helpers/originalDb'
import { loadOriginalWithStubChildren, mountOriginal } from './helpers/viewOriginal'
import type { MountedOriginal } from './helpers/viewOriginal'

// 원본 tokenizer.ts 의 await import('@mlc-ai/web-tokenizers') 는 vitest 에서 Tokenizer 없는 모듈이 돌아온다(chat.test.ts 와 같은 대응).
vi.mock('@mlc-ai/web-tokenizers', async () => {
  const { loadRealWebTokenizers } = await import('./helpers/tokenizerLibs')
  const { Tokenizer } = await loadRealWebTokenizers()
  return { Tokenizer, default: { Tokenizer } }
})

type Step =
  | { act: 'type', text: string }
  | { act: 'send' }
  // 입력칸에서 Enter(sendWithEnter 가 켜져 있으면 보내기). 처리 중에도 원본은 이 길로 send() 를 부른다.
  | { act: 'enter' }
  | { act: 'continue' }
  | { act: 'reroll' }
  | { act: 'unreroll' }
  | { act: 'abort' }
  // 메시지 번호 idx 의 글을 고친다(편집 입력칸을 쓰고 끝낸다)
  | { act: 'edit', idx: number, text: string }
  // 가짜 AI 가 붙잡고 있던 응답을 놓는다
  | { act: 'release' }

interface Scenario {
  name: string
  chars: any[]
  db?: Record<string, any>
  answers?: string[]
  // 가짜 AI 가 응답하기 전에 붙잡고 있는다(release 단계로 놓는다)
  hold?: boolean
  fail?: string
  steps: Step[]
}

interface Outcome {
  messages: { role: string, data: string, time: number | undefined }[]
  calls: { index: number, continue: boolean, abortedAtCall: boolean, messagesBefore: number }[]
  abortReasonName: (string | null)[]
  doing: boolean[]
  input: string
  errors: string[]
  fixedPrompt: unknown
}

// 단계 사이에 주는 시간. 원본 보내기는 sleep(10) 뒤에 sendChat 을 부른다(실제 타이머).
const PAUSE_MS = 40
const pause = () => new Promise<void>((resolve) => setTimeout(resolve, PAUSE_MS))

const g = globalThis as Record<string, unknown>
let Original: unknown

beforeAll(async () => {
  await installOriginalAssetStore(new MemoryAssetStore())
  // 자식은 모두 대역으로 바꾼다(Chats 의 대역이 받은 props 로 다시 만들기·되돌리기를 누른다)
  Original = (await loadOriginalWithStubChildren('lib/ChatScreens/DefaultChatScreen.svelte', [])).component
})

let mounted: MountedOriginal | null = null
afterEach(() => {
  mounted?.destroy()
  mounted = null
})

function chatSummary(messages: any[]): Outcome['messages'] {
  return messages.map((m) => ({ role: m.role, data: m.data, time: m.time }))
}

function dedupe(values: boolean[]): boolean[] {
  return values.filter((v, i) => i === 0 || v !== values[i - 1])
}

// ---- 원본 쪽 ----
async function runOriginal(sc: Scenario): Promise<Outcome> {
  const indexMod: any = await import('src/ts/process/index.svelte')
  const stores: any = await import('src/ts/stores.svelte')
  const dbMod: any = await import('src/ts/storage/database.svelte')
  const commandMod: any = await import('src/ts/process/command')
  const triggersMod: any = await import('src/ts/process/triggers')
  const scriptsMod: any = await import('src/ts/process/scripts')
  const alertMod: any = await import('src/ts/alert')

  await prepareOriginalDb({ ...structuredClone(sc.db ?? {}), characters: structuredClone(sc.chars) })
  stores.selectedCharID.set(0)
  indexMod.doingChat.set(false)
  const errors: string[] = []
  const gate = deferred()
  const restoreWorld = fixWorld(CHAT_FIXED_NOW)
  const db = () => dbMod.getDatabase()
  const messages = () => db().characters[0].chats[0].message
  const ai: FakeAi = createFakeAi({ messages, setDoing: (v) => indexMod.doingChat.set(v), now: () => Date.now() })
  ai.plan.answers.push(...(sc.answers ?? []))
  if (sc.hold) ai.plan.hold = gate.promise
  if (sc.fail) ai.plan.fail = new Error(sc.fail)
  const doing: boolean[] = []
  const unsub = indexMod.doingChat.subscribe((v: boolean) => doing.push(v))
  const spies = [
    vi.spyOn(indexMod, 'sendChat').mockImplementation(ai.sendChat as any),
    vi.spyOn(commandMod, 'processMultiCommand').mockImplementation((async () => false) as any),
    vi.spyOn(triggersMod, 'runTrigger').mockImplementation((async () => null) as any),
    vi.spyOn(scriptsMod, 'processScript').mockImplementation((async (_c: unknown, data: string) => data) as any),
    vi.spyOn(alertMod, 'alertError').mockImplementation(((e: unknown) => { errors.push(e instanceof Error ? e.message : String(e)) }) as any),
  ]
  try {
    mounted = await mountOriginal(Original, {})
    const host = mounted.host
    const textarea = () => host.querySelector('textarea') as HTMLTextAreaElement
    const stub = (name: string) => (host.querySelector(`[data-parity-stub="${name}"]`) as any)?.__parityProps
    await quietly(async () => {
      for (const step of sc.steps) {
        switch (step.act) {
          case 'type': {
            const ta = textarea()
            ta.value = step.text
            ta.dispatchEvent(new Event('input', { bubbles: true }))
            break
          }
          case 'send':
            ;(host.querySelector('button.button-icon-send') as HTMLElement).click()
            break
          case 'enter':
            textarea().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
            break
          case 'abort':
            ;(host.querySelector('button[aria-labelledby="cancel"]') as HTMLElement).click()
            break
          case 'reroll':
            stub('Chats').onReroll()
            break
          case 'unreroll':
            stub('Chats').unReroll()
            break
          case 'continue': {
            const menuButton = host.querySelector('button.rounded-r-md') as HTMLElement
            menuButton.click()
            await mounted!.settle()
            const item = [...host.querySelectorAll('div.cursor-pointer')].find((d) => d.textContent?.trim() === 'Continue Response' || /continue/i.test(d.textContent ?? '')) as HTMLElement
            item.click()
            break
          }
          case 'edit':
            // Chat.svelte 의 edit(): 메시지 글을 입력칸의 글로 바꾼다(편집 화면의 입력칸이 하는 일)
            messages()[step.idx].data = step.text
            break
          case 'release':
            gate.resolve()
            break
        }
        await mounted!.settle()
        await pause()
      }
      await pause()
    })
    const outcome: Outcome = {
      messages: chatSummary(plain(messages())),
      calls: ai.calls.map(({ index, continue: c, abortedAtCall, messagesBefore }) => ({ index, continue: c, abortedAtCall, messagesBefore })),
      abortReasonName: ai.calls.map((c) => (c.abortReason === null ? null : c.abortReason.split(':')[0])),
      doing: dedupe(doing),
      input: textarea().value,
      errors,
      fixedPrompt: null,
    }
    return outcome
  } finally {
    unsub()
    for (const s of spies) s.mockRestore()
    restoreWorld()
  }
}

// ---- 이 프로젝트 쪽 ----
async function runProject(sc: Scenario): Promise<Outcome & { env: ChatTestEnv, abortReason: (string | null)[] }> {
  const prepared: any = JSON.parse(JSON.stringify(await prepareOriginalDb({ ...structuredClone(sc.db ?? {}), characters: structuredClone(sc.chars) })))
  const env = createChatTestEnv({ db: prepared, characters: prepared.characters })
  env.t.clock.value = CHAT_FIXED_NOW
  env.session.stores.selectedCharID.set(0)
  env.ai.plan.answers.push(...(sc.answers ?? []))
  const gate = deferred()
  if (sc.hold) env.ai.plan.hold = gate.promise
  if (sc.fail) env.ai.plan.fail = new Error(sc.fail)
  const doing: boolean[] = [env.session.stores.doingChat.get()]
  const store = env.session.stores.doingChat
  const realSet = store.set.bind(store)
  store.set = (v: boolean) => { realSet(v); doing.push(v) }
  const running: Promise<void>[] = []
  await quietly(async () => {
    for (const step of sc.steps) {
      switch (step.act) {
        case 'type':
          env.use.ctx.screen().messageInput.set(step.text)
          break
        case 'send':
          running.push(env.use.send())
          break
        case 'enter':
          running.push(env.use.send())
          break
        case 'abort':
          // 원본은 doingChat 이 켜져 있을 때만 취소 단추가 있다
          if (env.session.stores.doingChat.get()) env.use.abortChat()
          break
        case 'reroll':
          running.push(env.use.reroll())
          break
        case 'unreroll':
          running.push(env.use.unReroll())
          break
        case 'continue':
          running.push(env.use.continueFromMenu())
          break
        case 'edit':
          env.use.editMessage(step.idx, step.text)
          break
        case 'release':
          gate.resolve()
          break
      }
      await pause()
    }
    await Promise.all(running)
    await pause()
  })
  return {
    env,
    messages: chatSummary(plain(env.messages())),
    calls: env.ai.calls.map(({ index, continue: c, abortedAtCall, messagesBefore }) => ({ index, continue: c, abortedAtCall, messagesBefore })),
    abortReasonName: env.ai.calls.map((c) => (c.abortReason === null ? null : c.abortReason.split(':')[0])),
    abortReason: env.ai.calls.map((c) => c.abortReason),
    doing: dedupe(doing),
    input: env.use.ctx.screen().messageInput.get(),
    errors: env.errors,
    fixedPrompt: null,
  }
}

async function same(sc: Scenario, guard?: (o: Outcome) => void): Promise<Outcome> {
  const original = await runOriginal(sc)
  mounted?.destroy()
  mounted = null
  const { env: _env, abortReason: _reason, ...project } = await runProject(sc)
  expect(project).toEqual(original)
  guard?.(original)
  return original
}

const alice = (messages: any[] = []) => {
  const c = chatChar('Alice')
  c.chats[0].message = messages
  return c
}

describe('보내기', () => {
  it('입력한 글을 보내면 사용자 메시지가 들어가고 답이 붙는다', async () => {
    await same({ name: 'send', chars: [alice([msg('char', 'Hello there')])], answers: ['Fine'], steps: [{ act: 'type', text: 'Hi' }, { act: 'send' }] }, (o) => {
      expect(o.messages.map((m) => m.data)).toEqual(['Hello there', 'Hi', 'Fine'])
      expect(o.calls).toHaveLength(1)
      expect(o.input).toBe('')
    })
  })

  it('입력이 비어 있고 useSayNothing 이 켜져 있으면 *says nothing* 을 넣는다', async () => {
    await same({ name: 'saynothing', chars: [alice([msg('char', 'Hello there')])], db: { useSayNothing: true }, answers: ['x'], steps: [{ act: 'send' }] }, (o) => {
      expect(o.messages.map((m) => m.data)).toEqual(['Hello there', '*says nothing*', 'x'])
    })
  })

  it('입력이 비어 있고 useSayNothing 이 꺼져 있으면 메시지를 더하지 않는다', async () => {
    await same({ name: 'empty', chars: [alice([msg('char', 'Hello there')])], db: { useSayNothing: false }, answers: ['x'], steps: [{ act: 'send' }] }, (o) => {
      expect(o.messages.map((m) => m.data)).toEqual(['Hello there', 'x'])
    })
  })

  it('응답이 올 때까지 doingChat 이 켜져 있다가 끝나면 꺼진다', async () => {
    await same({ name: 'hold', chars: [alice()], hold: true, answers: ['late'], steps: [{ act: 'type', text: 'Hi' }, { act: 'send' }, { act: 'release' }] }, (o) => {
      expect(o.doing).toEqual([false, true, false])
      expect(o.messages.map((m) => m.data)).toEqual(['Hi', 'late'])
    })
  })

  it('처리 중에 Enter 로 또 보내려 해도 한 번만 보낸다', async () => {
    await same({ name: 'twice', chars: [alice()], db: { sendWithEnter: true }, hold: true, answers: ['one'], steps: [{ act: 'type', text: 'Hi' }, { act: 'enter' }, { act: 'enter' }, { act: 'release' }] }, (o) => {
      expect(o.calls).toHaveLength(1)
    })
  })

  it('sendChat 이 오류를 던지면 오류 알림을 띄우고 doingChat 을 끈다', async () => {
    await same({ name: 'fail', chars: [alice()], fail: 'boom', steps: [{ act: 'type', text: 'Hi' }, { act: 'send' }] }, (o) => {
      expect(o.errors).toEqual(['boom'])
      expect(o.doing.at(-1)).toBe(false)
    })
  })
})

describe('이어 쓰기', () => {
  it('마지막이 캐릭터의 말이면 continue 로 보내 그 메시지 뒤에 이어 붙는다', async () => {
    await same({ name: 'continue', chars: [alice([msg('user', 'q'), msg('char', 'Once')])], db: { useSayNothing: false }, answers: [' upon'], steps: [{ act: 'continue' }] }, (o) => {
      expect(o.calls[0].continue).toBe(true)
      expect(o.messages.at(-1)?.data).toBe('Once upon')
    })
  })

  it('기본 설정(useSayNothing 켜짐)에서는 원본도 입력이 비어 있어 *says nothing* 을 먼저 넣고 이어 쓴다', async () => {
    await same({ name: 'continue-default', chars: [alice([msg('user', 'q'), msg('char', 'Once')])], answers: [' upon'], steps: [{ act: 'continue' }] }, (o) => {
      expect(o.messages.map((m) => m.data)).toEqual(['q', 'Once', '*says nothing* upon'])
    })
  })

  it('마지막이 사용자의 말이면 메뉴 항목이 아무 일도 하지 않는다', async () => {
    await same({ name: 'continue-guard', chars: [alice([msg('char', 'a'), msg('user', 'q')])], steps: [{ act: 'continue' }] }, (o) => {
      expect(o.calls).toHaveLength(0)
    })
  })
})

describe('다시 만들기와 되돌리기', () => {
  const history = () => [msg('char', 'Hello there'), msg('user', 'Hi'), msg('char', 'first')]

  it('다시 만들기는 마지막 답을 지우고 다시 보낸다', async () => {
    await same({ name: 'reroll', chars: [alice(history())], answers: ['second'], steps: [{ act: 'reroll' }] }, (o) => {
      expect(o.messages.map((m) => m.data)).toEqual(['Hello there', 'Hi', 'second'])
      expect(o.calls[0].messagesBefore).toBe(2)
    })
  })

  it('되돌리기는 지운 답을 되살리고, 다시 만들기는 그 다음 답을 요청 없이 쓴다', async () => {
    await same({ name: 'unreroll', chars: [alice(history())], answers: ['second'], steps: [{ act: 'reroll' }, { act: 'unreroll' }, { act: 'reroll' }] }, (o) => {
      expect(o.calls).toHaveLength(1)
      expect(o.messages.at(-1)?.data).toBe('second')
    })
  })

  it('되돌릴 것이 없으면 아무 일도 없다', async () => {
    await same({ name: 'unreroll-none', chars: [alice(history())], steps: [{ act: 'unreroll' }] }, (o) => {
      expect(o.messages.at(-1)?.data).toBe('first')
    })
  })

  it('다시 만들기를 두 번 연달아 하면 매번 새 답을 요청한다', async () => {
    await same({ name: 'reroll-twice', chars: [alice(history())], answers: ['second', 'third'], steps: [{ act: 'reroll' }, { act: 'reroll' }] }, (o) => {
      expect(o.calls).toHaveLength(2)
      expect(o.messages.at(-1)?.data).toBe('third')
    })
  })
})

describe('멈추기', () => {
  it('응답을 기다리는 중에 취소 단추를 누르면 중단 신호가 가고 답은 들어오지 않는다', async () => {
    const sc: Scenario = { name: 'abort', chars: [alice()], hold: true, answers: ['never'], steps: [{ act: 'type', text: 'Hi' }, { act: 'send' }, { act: 'abort' }] }
    await same(sc, (o) => {
      expect(o.abortReasonName).toEqual(['AbortError'])
      expect(o.messages.map((m) => m.data)).toEqual(['Hi'])
      expect(o.doing).toEqual([false, true, false])
    })
    // 중단 이유의 글은 AGENTS.md 연결할 때 지킬 것의 문구다(원본이 돌던 브라우저의 글)
    const project = await runProject(sc)
    expect(project.abortReason).toEqual(['AbortError:signal is aborted without reason'])
  })
})

describe('메시지를 고친 뒤 보내기', () => {
  it('고친 글이 AI 가 받는 채팅에 반영된다(보낼 때의 메시지 수와 DB 의 글)', async () => {
    await same({
      name: 'edit-then-send',
      chars: [alice([msg('char', 'Hello there'), msg('user', 'old')])],
      answers: ['ok'],
      steps: [{ act: 'edit', idx: 1, text: 'new' }, { act: 'type', text: 'next' }, { act: 'send' }],
    }, (o) => {
      expect(o.messages.map((m) => m.data)).toEqual(['Hello there', 'new', 'next', 'ok'])
    })
  })
})
