// 원본 scriptings.ts(runScripted, runLuaEditTrigger, runLuaInteractionTrigger)를 실제로 실행하는 쪽.
// 가짜로 바꾸는 것은 바깥 세계(네트워크, 저장, 그리기)와 이 영역이 아닌 다른 영역(토크나이저, CBS, 로어북)의 함수뿐이다.
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { vi } from 'vitest'
import { executeSteps, createFakeRules, buildCaseDb } from '../fixtures/luaCases'
import type { CallLog, CaseOutcome, LuaCase } from '../fixtures/luaCases'
import { toPlain } from './compare'
import { prepareOriginalDb } from './originalDb'
import { alertHistory, answers, installAlertFake, unanswered } from './ui'
import { inputDefaults, installSelectAnswerFake, leftoverSelectAnswers, queueSelectAnswer, resetLuaUi, withoutBrowserGlobals } from './luaUi'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')

export const originalCalls: CallLog = []
let prepared = false
let recording = false
let scriptings: any

// 원본 fetch('/lua/json.lua') 를 reference/public/lua 에서 준다(setup 의 parityFetch 는 프로젝트 루트에서 찾아 404 를 준다).
function installLuaFetch(): void {
  const base = globalThis.fetch
  vi.stubGlobal('fetch', async (input: any, init?: any) => {
    const url = typeof input === 'string' ? input : String(input?.url ?? input)
    if (url.startsWith('/lua/')) {
      const name = url.slice('/lua/'.length)
      return new Response(new Uint8Array(readFileSync(path.join(root, 'reference', 'public', 'lua', name))), { status: 200 })
    }
    return base(input, init)
  })
}

export async function prepareOriginalLua(): Promise<void> {
  if (prepared) return
  prepared = true
  await installAlertFake()
  await installSelectAnswerFake()
  installLuaFetch()
  vi.spyOn(console, 'log').mockImplementation(() => undefined)

  const rules = createFakeRules(originalCalls)
  const requestMod: any = await import('src/ts/process/request/request')
  vi.spyOn(requestMod, 'requestChatData').mockImplementation((arg: any, mode: any) => rules.requestChatData(arg, mode))
  const tokenizerMod: any = await import('src/ts/tokenizer')
  vi.spyOn(tokenizerMod, 'tokenize').mockImplementation((s: string) => rules.tokenize(s))
  const stableMod: any = await import('src/ts/process/stableDiff')
  vi.spyOn(stableMod, 'generateAIImage').mockImplementation((prompt: any, char: any, neg: any, type: any, options: any) => rules.generateAIImage(prompt, char, neg, type, options))
  const inlayMod: any = await import('src/ts/process/files/inlays')
  vi.spyOn(inlayMod, 'writeInlayImage').mockImplementation(async (img: any, arg: any) => rules.writeInlay(String(img?.src ?? ''), arg))
  vi.spyOn(inlayMod, 'getInlayAsset').mockImplementation((id: string) => rules.getInlayAsset(id))
  const apiMod: any = await import('src/ts/globalApi.svelte')
  vi.spyOn(apiMod, 'fetchNative').mockImplementation(async (url: string, init: any) => {
    // 원본 호출은 fetchNative(url, {method: "GET"})(scriptings.ts:396-398). 이 프로젝트의 http.get 은 GET 고정이다.
    if (JSON.stringify(init) !== JSON.stringify({ method: 'GET' })) {
      throw new Error('원본 fetchNative 의 인자가 {method: "GET"} 이 아니다: ' + JSON.stringify(init))
    }
    const r = await rules.fetch(url)
    return { status: r.status, text: async () => r.text }
  })
  vi.spyOn(apiMod, 'readImage').mockImplementation((p: string) => rules.readImage(p))
  const hypaMod: any = await import('src/ts/process/memory/hypamemory')
  vi.spyOn(hypaMod, 'HypaProcesser').mockImplementation(function (this: any) {
    const idx = rules.createIndex()
    this.addText = idx.addText
    this.similaritySearch = idx.similaritySearch
  } as any)
  const parserMod: any = await import('src/ts/parser/parser.svelte')
  vi.spyOn(parserMod, 'risuChatParser').mockImplementation((text: string, arg: any) => rules.parse(text, arg?.chara?.name))
  const loreMod: any = await import('src/ts/process/lorebook.svelte')
  vi.spyOn(loreMod, 'loadLoreBookV3Prompt').mockImplementation(() => rules.loadLore())

  // ReloadGUIPointer, ReloadChatPointer 의 증가를 기록한다.
  const stores: any = await import('src/ts/stores.svelte')
  let lastGui: number | undefined
  stores.ReloadGUIPointer.subscribe((v: number) => {
    if (lastGui !== undefined && recording && v > lastGui) originalCalls.push(['reloadDisplay'])
    lastGui = v
  })
  let lastChat: Record<number, number> = {}
  stores.ReloadChatPointer.subscribe((v: Record<number, number>) => {
    if (recording) {
      for (const k of Object.keys(v)) {
        if ((v[k as any] ?? 0) > (lastChat[k as any] ?? 0)) originalCalls.push(['reloadChat', Number(k)])
      }
    }
    lastChat = { ...v }
  })

  scriptings = await import('src/ts/process/scriptings')
  // 원본은 첫 runScripted 에서 팩토리를 만든다. 숨긴 채로 예열한다.
  await prepareOriginalDb({})
  await withoutBrowserGlobals(async () => {
    await scriptings.runScripted('x=1', { mode: 'parity_warmup' })
  })
}

export async function runOriginal(c: LuaCase, startTime: number): Promise<CaseOutcome> {
  await prepareOriginalLua()
  const stores: any = await import('src/ts/stores.svelte')
  resetLuaUi()
  originalCalls.length = 0
  const mark = alertHistory.length
  // ui.ts 의 unanswered 는 파일 전체에서 이어지므로 이 사례 몫만 잘라 담는다.
  const unansweredMark = unanswered.length
  const db: any = await prepareOriginalDb(toPlain(buildCaseDb(c)))
  stores.selectedCharID.set(c.sel ?? 0)
  // $effect.root 의 모듈 갱신(moduleUpdate)이 먼저 돌게 한 뒤 기록을 시작한다.
  await new Promise((r) => setTimeout(r, 0))
  for (const a of c.answers ?? []) answers.push(a)
  for (const a of c.selectAnswers ?? []) queueSelectAnswer(a)

  recording = true
  let steps: any[]
  try {
    steps = await executeSteps(
      c,
      db,
      originalCalls,
      {
        runScripted: (code, arg) => scriptings.runScripted(code, arg),
        runLuaEditTrigger: (char, mode, content, meta) => scriptings.runLuaEditTrigger(char, mode, content, meta),
        runLuaInteractionTrigger: (type, char, key, meta) => scriptings.runLuaInteractionTrigger(type, char, key, meta),
      },
      startTime,
    )
  } finally {
    recording = false
  }
  const alerts = alertHistory
    .slice(mark)
    .filter((a) => ['error', 'normal', 'ask', 'input', 'select'].includes(a.type))
    .map((a) => ({ type: a.type, msg: a.msg }))
  // 이 사례 몫의 '답 없음'은 outcome 에 담아 비교하므로 ui.ts 목록에서 덜어 낸다(setup.ts 가 남은 것을 오류로 본다).
  const unansweredHere = unanswered.splice(unansweredMark)
  return {
    steps,
    characters: toPlain(db.characters),
    alerts,
    inputDefaults: [...inputDefaults],
    leftoverAnswers: answers.length,
    leftoverSelect: leftoverSelectAnswers(),
    unanswered: unansweredHere,
    calls: toPlain(originalCalls),
  }
}
