// 트리거 교차 확인의 원본 쪽. 원본 runTrigger, processMultiCommand 를 그대로 실행한다.
// 바깥 세계(알림창, AI 요청, 이미지 생성, 유사도 검색, 읽어 주기, 보내기, 난수)만 가짜로 바꾼다.
import { vi } from 'vitest'
import { createBlankChar } from '../../src/domain/characterLookup'
import { alertHistory, answers, installAlertFake, queueAnswer } from './ui'
import { prepareOriginalDb } from './originalDb'
import { makeSequence, makeStream, nextModuleSerial, plainJson, rec, stateOf } from './trigger'
import type { LlmFake, Outcome, TriggerScenario } from './trigger'

const ALERT_TYPES = ['normal', 'error', 'markdown', 'input', 'select']

// 'select' 알림에 답을 넣는다. ui.ts 는 'select' 에 답하지 않는다(원본 alertSelect 는 type 이 'none' 이 될 때까지 기다린다).
let selectQueue: string[] = []
let selectUnanswered: string[] = []
let selectInstalled = false
async function installSelectFake(): Promise<void> {
  if (selectInstalled) return
  selectInstalled = true
  const { alertStore } = await import('src/ts/stores.svelte')
  alertStore.subscribe((v: any) => {
    if (v.type !== 'select') return
    queueMicrotask(() => {
      if (selectQueue.length === 0) {
        selectUnanswered.push(v.msg)
        alertStore.set({ type: 'none', msg: '' } as any)
        return
      }
      alertStore.set({ type: 'none', msg: selectQueue.shift() as string } as any)
    })
  })
}

// 사례의 시작 DB 덮어쓰기. 캐릭터는 createBlankChar 위에 사례가 정한 것을 얹는다.
export function buildDbOverrides(s: TriggerScenario, serial: number): Record<string, any> {
  const char: any = createBlankChar(() => 'trigger-chaid')
  char.name = 'Tchar'
  Object.assign(char, structuredClone(s.char ?? {}))
  Object.assign(char.chats[0], structuredClone(s.chat ?? {}))
  // aiModel 은 토크나이저가 네트워크 없이 도는 gpt4o(tiktoken)로 둔다(parity/tokenizer.test.ts 의 DEFAULTS 와 같다). 원본 tokenize 를 양쪽이 같이 쓴다.
  const overrides: Record<string, any> = { characters: [char], aiModel: 'gpt4o', customTokenizer: 'tik', useTokenizerCaching: false, ...structuredClone(s.db ?? {}) }
  if (overrides.modules) {
    for (const m of overrides.modules) m.id = `${m.id}-${serial}`
  }
  if (s.enabledModules) overrides.enabledModules = s.enabledModules.map((id) => `${id}-${serial}`)
  return overrides
}

export interface Prepared {
  // 실행 전 DB 의 복사본(이 프로젝트 쪽이 이것으로 시작한다)
  startDb: any
}

export async function prepareOriginal(s: TriggerScenario): Promise<Prepared> {
  await installAlertFake()
  await installSelectFake()
  const overrides = buildDbOverrides(s, nextModuleSerial())
  await prepareOriginalDb(overrides)
  const stores = await import('src/ts/stores.svelte')
  stores.selectedCharID.set(0)
  stores.CurrentTriggerIdStore.set((s.triggerIdBefore ?? null) as any)
  const dbm = await import('src/ts/storage/database.svelte')
  return { startDb: plainJson(dbm.getDatabase({ snapshot: true })) }
}

function llmResponse(r: LlmFake): any {
  if (r.type === 'streaming') return { type: 'streaming', result: makeStream(r.chunks) }
  return r
}

export async function executeOriginal(s: TriggerScenario): Promise<Outcome> {
  const calls: Outcome['calls'] = []
  const screen: string[] = []
  const consoleLog: any[] = []
  const stores = await import('src/ts/stores.svelte')
  const dbm = await import('src/ts/storage/database.svelte')
  const trig = await import('src/ts/process/triggers')
  const cmd = await import('src/ts/process/command')

  selectQueue = [...(s.selects ?? [])]
  selectUnanswered = []
  answers.length = 0
  for (const a of s.inputs ?? []) queueAnswer(a)

  const spies: { mockRestore(): void }[] = []
  const seq = makeSequence(s.random)
  spies.push(vi.spyOn(Math, 'random').mockImplementation(seq))
  // processMultiCommand 의 디버그 출력(command.ts 가 직접 부른 console.log)과 Lua 런타임의 진행 출력(scriptings.ts), 로어북 판정의 진행 출력(lorebook.svelte.ts)은 뺀다. 이 프로젝트는 logger.debug 로 보내며 비교하지 않는다.
  spies.push(vi.spyOn(console, 'log').mockImplementation((...a: any[]) => {
    const caller = (new Error().stack ?? '').split('\n').slice(1).find((l) => !/triggerOriginal|tinyspy|@vitest|node_modules/.test(l)) ?? ''
    if (/process[\\/](command|scriptings|lorebook\.svelte)\.ts/.test(caller)) return
    consoleLog.push(plainJson(a))
  }))
  spies.push(vi.spyOn(console, 'error').mockImplementation(() => {}))

  const reqMod: any = await import('src/ts/process/request/request')
  if (s.llm) {
    let n = 0
    spies.push(vi.spyOn(reqMod, 'requestChatData').mockImplementation((async (arg: any, model: string) => {
      rec(calls, 'requestChatData', { formated: arg.formated, useStreaming: arg.useStreaming, model, bias: arg.bias, noMultiGen: arg.noMultiGen })
      return llmResponse(s.llm!({ formated: arg.formated, useStreaming: arg.useStreaming, model }, n++))
    }) as any))
  }
  if (s.imageSrc !== undefined) {
    const sd: any = await import('src/ts/process/stableDiff')
    spies.push(vi.spyOn(sd, 'generateAIImage').mockImplementation((async (prompt: string, char: any, neg: string, ret: string) => {
      rec(calls, 'generateAIImage', prompt, char.name, neg, ret)
      return s.imageSrc
    }) as any))
    const inl: any = await import('src/ts/process/files/inlays')
    spies.push(vi.spyOn(inl, 'writeInlayImage').mockImplementation((async (img: any) => {
      rec(calls, 'writeInlayImage', img.src)
      return 'inlay-id'
    }) as any))
  }
  if (s.similar) {
    const hypa: any = await import('src/ts/process/memory/hypamemory')
    let cand: string[] = []
    spies.push(vi.spyOn(hypa.HypaProcesser.prototype, 'addText').mockImplementation((async (texts: string[]) => {
      cand = [...texts]
    }) as any))
    spies.push(vi.spyOn(hypa.HypaProcesser.prototype, 'similaritySearch').mockImplementation((async (query: string) => {
      rec(calls, 'similaritySearch', cand, query)
      return s.similar!(cand, query)
    }) as any))
  }
  const tts: any = await import('src/ts/process/tts')
  spies.push(vi.spyOn(tts, 'sayTTS').mockImplementation((async (char: any, text: string) => {
    rec(calls, 'speak', char?.name, text)
  }) as any))
  const idx: any = await import('src/ts/process/index.svelte')
  spies.push(vi.spyOn(idx, 'sendChat').mockImplementation((async (n: number) => {
    rec(calls, 'sendChat', n)
  }) as any))

  // 화면 갱신 사건
  let guiFirst = true
  const unGui = stores.ReloadGUIPointer.subscribe(() => {
    if (guiFirst) { guiFirst = false; return }
    screen.push('gui')
  })
  let prevChat: Record<string, number> = {}
  const unChat = stores.ReloadChatPointer.subscribe((v: any) => {
    const now: Record<string, number> = { ...v }
    for (const k of Object.keys(now)) {
      if (now[k] > (prevChat[k] ?? 0)) screen.push('chat:' + k)
    }
    prevChat = now
  })

  const mark = alertHistory.length
  let returnKind: Outcome['returnKind'] = 'value'
  let value: any
  let error: string | undefined
  try {
    const db = dbm.getDatabase()
    const char: any = db.characters[0]
    let r: any
    if (s.command !== undefined) r = await cmd.processMultiCommand(s.command)
    else r = await trig.runTrigger(char, (s.mode ?? 'manual') as any, { chat: char.chats[0], ...structuredClone(s.arg ?? {}) } as any)
    if (r === null) returnKind = 'null'
    else if (r === undefined) returnKind = 'undefined'
    value = plainJson(r)
  } catch (e: any) {
    returnKind = 'throw'
    error = `${e?.name}: ${e?.message}`
  } finally {
    unGui()
    unChat()
    for (const sp of spies.reverse()) sp.mockRestore()
  }
  const triggerId = (await import('svelte/store')).get(stores.CurrentTriggerIdStore) as any
  // 이미지 가짜가 없는 사례는 원본 generateAIImage 가 그대로 돈다. 원본은 맨 앞에서 console.log(db.sdProvider) 를 하므로(stableDiff.ts:65) 그 한 줄은 뺀다.
  const sdProvider = plainJson([dbm.getDatabase().sdProvider])
  const consoleKept = s.imageSrc === undefined ? consoleLog.filter((c) => JSON.stringify(c) !== JSON.stringify(sdProvider)) : consoleLog
  return {
    returnKind,
    value,
    error,
    state: stateOf(dbm.getDatabase({ snapshot: true })),
    alerts: alertHistory.slice(mark).filter((a) => ALERT_TYPES.includes(a.type)).map((a) => ({ type: a.type, msg: a.msg })),
    calls,
    screen,
    triggerId,
    console: consoleKept,
    leftover: { inputs: answers.length, selects: selectQueue.length },
    selectUnanswered: [...selectUnanswered],
  }
}

// 원본 tokenize. 이 프로젝트 쪽 ctx.tokenize 에도 같은 것을 준다(바깥 함수).
export async function originalTokenize(): Promise<(text: string) => Promise<number>> {
  const t = await import('src/ts/tokenizer')
  return (text: string) => t.tokenize(text)
}
