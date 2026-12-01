// 트리거 교차 확인의 이 프로젝트 쪽. 원본 실행 직전 DB 의 복사본으로 TriggerContext 를 만들어 createTriggerRunner 로 실행한다.
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { calcString } from '../../src/engine/cbs/calc'
import { getChatVar, getGlobalChatVar, setChatVar } from '../../src/engine/cbs/chatVar'
import { createCbsParser } from '../../src/engine/cbs/parser'
import type { CbsContext } from '../../src/engine/cbs/types'
import { loadLoreBookV3Prompt } from '../../src/engine/lorebook/activation'
import { parseChatML } from '../../src/engine/prompt/chatML'
import { createTriggerRunner } from '../../src/engine/trigger/runTrigger'
import type { TriggerContext } from '../../src/engine/trigger/types'
import type { LuaCallEnv } from '../../src/engine/lua/types'
import { findCharacterbyId } from '../../src/domain/characterLookup'
import { makeSequence, makeStream, plainJson, rec, stateOf } from './trigger'
import type { LlmFake, Outcome, TriggerScenario } from './trigger'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')

const ALERT_FIXED_NOW = Date.UTC(2024, 0, 15, 23, 5, 9)

// 원본: reference/src/ts/process/modules.ts:379-432 (getModules, getModuleByIds). 페르소나 내장 모듈은 쓰지 않는 사례만 있다.
function projectGetModules(db: any): any[] {
  const char = db.characters[0]
  const chat = char?.chats?.[char.chatPage]
  let ids: string[] = db.enabledModules ?? []
  if (chat) ids = ids.concat(chat.modules ?? [])
  if (char && char.modules) ids = ids.concat(char.modules)
  if (db.moduleIntergration) ids = ids.concat(db.moduleIntergration.split(',').map((x: string) => x.trim()))
  const idSet = new Set(ids)
  const found = (db.modules ?? []).filter((m: any) => idSet.has(m.id) || (m.namespace && idSet.has(m.namespace)))
  const seen: string[] = []
  const out: any[] = []
  for (const m of found) {
    if (seen.includes(m.id)) continue
    seen.push(m.id)
    out.push(m)
  }
  return out
}

function llmResponse(r: LlmFake): any {
  if (r.type === 'streaming') return { type: 'streaming', result: makeStream(r.chunks) }
  return r
}

export async function executeProject(s: TriggerScenario, startDb: any, tokenize: (text: string) => Promise<number>): Promise<Outcome> {
  const db: any = JSON.parse(JSON.stringify(startDb))
  const calls: Outcome['calls'] = []
  const screen: string[] = []
  const alerts: Outcome['alerts'] = []
  const consoleLog: any[] = []
  const inputs = [...(s.inputs ?? [])]
  const selects = [...(s.selects ?? [])]
  const selectUnanswered: string[] = []
  const random = { random: makeSequence(s.random) }
  const triggerIdBox = { value: (s.triggerIdBefore ?? null) as string | null }
  const idStore = { get: () => triggerIdBox.value, set: (id: string | null) => { triggerIdBox.value = id } }
  const clientInfo = {
    screenWidth: 1280,
    screenHeight: 720,
    language: new Intl.DateTimeFormat().resolvedOptions().locale,
    timeZone: 'UTC',
  }

  const cbsCtx: CbsContext = {
    db,
    selectedCharID: 0,
    clock: { now: () => ALERT_FIXED_NOW },
    random,
    clientInfo,
    get currentTriggerId() { return idStore.get() },
    appVer: '2026.10.295',
    getUserName: () => db.username ?? 'User',
    getPersonaPrompt: () => '',
    getModules: () => projectGetModules(db),
    getModuleLorebooks: () => projectGetModules(db).flatMap((m) => m?.lorebook ?? []),
    getModelInfo: (model: string) => ({ id: model, format: 0, provider: 0, tokenizer: 0, flags: [] }),
    findCharacterById: (id: string) => findCharacterbyId(db, id, () => 'unknown-id'),
  } as CbsContext
  const parseCbs = createCbsParser(cbsCtx).risuChatParser
  const varCtx = { db, selectedCharID: 0 }
  let luaRuntime: import('../../src/engine/lua/runtime').LuaRuntime | undefined
  let luaKeyCount = 0

  const ctx: TriggerContext = {
    db,
    getSelectedCharIndex: () => 0,
    getModules: () => projectGetModules(db),
    parseCbs,
    tokenize,
    parseChatML: (text) => parseChatML({ chatParser: parseCbs }, text),
    calcString: (text) => calcString({ getChatVar: (k) => getChatVar(varCtx, k), getGlobalChatVar: (k) => getGlobalChatVar(varCtx, k) }, text),
    requestChatData: s.llm
      ? (() => {
          let n = 0
          return async (arg, model) => {
            rec(calls, 'requestChatData', { formated: arg.formated, useStreaming: arg.useStreaming, model, bias: arg.bias, noMultiGen: arg.noMultiGen })
            return llmResponse(s.llm!({ formated: arg.formated, useStreaming: arg.useStreaming, model }, n++))
          }
        })()
      : async () => { throw new Error('이 사례는 AI 요청 가짜가 없다') },
    generateAIImage: async (prompt, char, neg, ret) => {
      if (s.imageSrc === undefined) return ''
      rec(calls, 'generateAIImage', prompt, char.name, neg, ret)
      return s.imageSrc
    },
    writeInlayImage: async (src) => {
      rec(calls, 'writeInlayImage', src)
      return 'inlay-id'
    },
    createSimilarityIndex: async (candidates) => {
      const cand = [...candidates]
      return {
        similaritySearch: async (query) => {
          rec(calls, 'similaritySearch', cand, query)
          return s.similar ? s.similar(cand, query) : []
        },
      }
    },
    // 원본: reference/src/ts/process/scriptings.ts:53-63. src/engine/lua 의 진짜 런타임(wasmoon)을 RunLuaScript 모양으로 묶는다.
    runLua: async (code, arg) => {
      const { createLuaRuntime } = await import('../../src/engine/lua/runtime')
      const { createWasmoonFactoryProvider } = await import('../../src/adapters/lua/wasmoonFactory')
      const { createLuaLibraryFiles } = await import('../../src/adapters/lua/luaLibraryFiles')
      const quiet = { debug: () => undefined, info: () => undefined, warn: () => undefined, error: () => undefined }
      luaRuntime ??= createLuaRuntime({
        factories: createWasmoonFactoryProvider(),
        libraries: createLuaLibraryFiles(path.join(root, 'resources', 'lua')),
        ids: { uuid: () => `test-key-${++luaKeyCount}` },
        clock: { now: () => Date.now() },
        logger: quiet as any,
        sleep: (ms) => new Promise<void>((r) => { setTimeout(r, ms) }),
      })
      // 원본 Lua 는 트리거와 같은 알림 저장소, 같은 화면 갱신 저장소를 쓴다. 그래서 같은 가짜(아래 ctx.dialog, ctx.screen)를 잇는다.
      const env: LuaCallEnv = {
        db,
        selectedCharID: 0,
        dialog: ctx.dialog,
        http: { fetchNative: async () => ({ status: 200, text: async () => '' }) as unknown as Response },
        parseCbs,
        tokenize,
        defaultGetVar: (k) => getChatVar(varCtx, k),
        defaultSetVar: (k, v) => setChatVar(varCtx, k, v),
        getGlobalChatVar: (k) => getGlobalChatVar(varCtx, k),
        getUserName: () => 'user',
        getUserIcon: () => '',
        getPersonaPrompt: () => '',
        getModuleTriggers: () => projectGetModules(db).flatMap((m) => m?.trigger ?? []),
        getModuleLorebooks: () => cbsCtx.getModuleLorebooks(),
        loadLorebookPrompt: async () => ({ actives: [] }),
        requestChatData: async () => ({ type: 'success', result: '' }),
        generateAIImage: async () => false,
        inlays: {
          writeFromSource: async () => '',
          writeFromBytes: async () => '',
          get: async () => null,
        },
        readImage: async () => new Uint8Array(),
        createSimilarityIndex: async () => ({ similaritySearch: async () => [] }),
        screen: ctx.screen,
        onMutated: () => undefined,
      }
      return await luaRuntime.runScripted(code, arg, env)
    },
    speak: async (char, text) => { rec(calls, 'speak', char?.name, text) },
    sendChat: async (n) => { rec(calls, 'sendChat', n) },
    loadLorebookPrompt: async () => {
      const char: any = db.characters[0]
      const chat = char.chats[char.chatPage]
      return loadLoreBookV3Prompt({
        character: char,
        chat,
        db: { loreBookDepth: db.loreBookDepth, loreBookToken: db.loreBookToken, username: db.username },
        moduleLorebooks: cbsCtx.getModuleLorebooks(),
        findCharacterById: cbsCtx.findCharacterById,
        parseCbs,
        tokenize,
        getChatVar: (k) => getChatVar(varCtx, k),
        setChatVar: (k, v) => setChatVar(varCtx, k, v),
        random,
        clientInfo,
      })
    },
    dialog: {
      alertNormal: (msg) => { alerts.push({ type: 'normal', msg }) },
      alertError: (msg) => { alerts.push({ type: 'error', msg: msg as string }) },
      alertMd: (msg) => { alerts.push({ type: 'markdown', msg }) },
      alertInput: async (msg) => {
        alerts.push({ type: 'input', msg })
        return inputs.shift() ?? ''
      },
      // 원본: reference/src/ts/alert.ts:130-140. 알림 저장소에 넣는 문자열(message)을 기록하고, 답이 없으면 그 문자열을 '답 없음'에 넣고 ''를 돌려준다.
      alertSelect: async (msg, display) => {
        const message = display !== undefined ? `__DISPLAY__${display}||${msg.join('||')}` : msg.join('||')
        alerts.push({ type: 'select', msg: message })
        if (selects.length === 0) {
          selectUnanswered.push(message)
          return ''
        }
        return selects.shift() as string
      },
      // 원본 alertConfirm(alert.ts:195-205)은 'ask' 알림이라 기록하지 않고(원본 쪽 ALERT_TYPES 에 없다), 입력창과 같은 답 대기열에서 답을 꺼낸다.
      alertConfirm: async () => (inputs.shift() ?? '') === 'yes',
      setAlert: () => { throw new Error('테스트에서 부르지 않는 알림: setAlert') },
      waitAlert: () => { throw new Error('테스트에서 부르지 않는 알림: waitAlert') },
      alertNormalWait: () => { throw new Error('테스트에서 부르지 않는 알림: alertNormalWait') },
      alertAddCharacter: () => { throw new Error('테스트에서 부르지 않는 알림: alertAddCharacter') },
      alertChatOptions: () => { throw new Error('테스트에서 부르지 않는 알림: alertChatOptions') },
      alertErrorWait: () => { throw new Error('테스트에서 부르지 않는 알림: alertErrorWait') },
      doingAlert: () => { throw new Error('테스트에서 부르지 않는 알림: doingAlert') },
      alertToast: () => { throw new Error('테스트에서 부르지 않는 알림: alertToast') },
      alertWait: () => { throw new Error('테스트에서 부르지 않는 알림: alertWait') },
      alertClear: () => { throw new Error('테스트에서 부르지 않는 알림: alertClear') },
      alertSelectChar: () => { throw new Error('테스트에서 부르지 않는 알림: alertSelectChar') },
      alertPluginConfirm: () => { throw new Error('테스트에서 부르지 않는 알림: alertPluginConfirm') },
      alertCardExport: () => { throw new Error('테스트에서 부르지 않는 알림: alertCardExport') },
      alertTOS: () => { throw new Error('테스트에서 부르지 않는 알림: alertTOS') },
      alertModuleSelect: () => { throw new Error('테스트에서 부르지 않는 알림: alertModuleSelect') },
      alertRequestData: () => { throw new Error('테스트에서 부르지 않는 알림: alertRequestData') },
      showHypaV2Alert: () => { throw new Error('테스트에서 부르지 않는 알림: showHypaV2Alert') },
      alertRequestLogs: () => { throw new Error('테스트에서 부르지 않는 알림: alertRequestLogs') },
    },
    screen: {
      reloadGui: () => { screen.push('gui') },
      reloadChatAt: (index) => { screen.push('chat:' + index) },
    },
    triggerId: idStore,
    commitDatabase: () => {},
    random,
    clientInfo,
    logger: {
      debug: () => {},
      info: (...a) => { consoleLog.push(plainJson(a)) },
      warn: () => {},
      error: () => {},
    },
    sleep: (ms) => new Promise<void>((r) => setTimeout(r, ms)),
  }

  const runner = createTriggerRunner(ctx)
  let returnKind: Outcome['returnKind'] = 'value'
  let value: any
  let error: string | undefined
  try {
    const char: any = db.characters[0]
    let r: any
    if (s.command !== undefined) r = await runner.processMultiCommand(s.command)
    else r = await runner.runTrigger(char, (s.mode ?? 'manual') as any, { chat: char.chats[0], ...structuredClone(s.arg ?? {}) } as any)
    if (r === null) returnKind = 'null'
    else if (r === undefined) returnKind = 'undefined'
    value = plainJson(r)
  } catch (e: any) {
    returnKind = 'throw'
    error = `${e?.name}: ${e?.message}`
  }
  return {
    returnKind,
    value,
    error,
    state: stateOf(db),
    alerts,
    calls,
    screen,
    triggerId: triggerIdBox.value,
    console: consoleLog,
    leftover: { inputs: inputs.length, selects: selects.length },
    selectUnanswered,
  }
}
