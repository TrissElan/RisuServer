// 이 프로젝트의 Lua 실행(src/engine/lua)을 원본과 같은 사례·같은 가짜 규칙으로 실행하는 쪽.
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createWasmoonFactoryProvider } from '../../src/adapters/lua/wasmoonFactory'
import { createLuaLibraryFiles } from '../../src/adapters/lua/luaLibraryFiles'
import { createLuaRuntime } from '../../src/engine/lua/runtime'
import type { LuaRuntime } from '../../src/engine/lua/runtime'
import type { LuaCallEnv } from '../../src/engine/lua/types'
import { getChatVar, getGlobalChatVar, setChatVar } from '../../src/engine/cbs/chatVar'
import { buildCaseDb, createFakeRules, executeSteps } from '../fixtures/luaCases'
import type { CallLog, CaseOutcome, LuaCase } from '../fixtures/luaCases'
import { toPlain } from './compare'
import { parityIds } from './ids'
import { withoutBrowserGlobals } from './luaUi'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')

export async function createProjectLua(): Promise<LuaRuntime> {
  const quiet = { debug: () => undefined, info: () => undefined, warn: () => undefined, error: () => undefined }
  const runtime = createLuaRuntime({
    factories: createWasmoonFactoryProvider(),
    libraries: createLuaLibraryFiles(path.join(root, 'resources', 'lua')),
    ids: { uuid: () => parityIds.next() },
    clock: { now: () => Date.now() },
    logger: quiet as any,
    sleep: (ms) => new Promise<void>((r) => { setTimeout(r, ms) }),
  })
  // 원본과 같게 숨긴 채로 첫 팩토리를 만들고 예열한다.
  await withoutBrowserGlobals(async () => {
    await runtime.runScripted('x=1', { mode: 'parity_warmup' }, makeEnv({ characters: [], maxContext: 100, modules: [], enabledModules: [] }, 0, [], { answers: [], select: [], alerts: [], inputDefaults: [], unanswered: [] }))
  })
  return runtime
}

interface PromptState {
  answers: string[]
  select: string[]
  alerts: { type: string; msg: string }[]
  inputDefaults: string[]
  // 선택창에 줄 답이 없어 답 없이 끝난 것(원본 쪽 unanswered 와 같은 모양 'select: <알림 문자열>')
  unanswered: string[]
}

// 원본 modules.ts:379-386,403-432,435-479 의 동작(켜진 모듈 id 로 모음, 같은 id 는 한 번만)
function projectModules(db: any, selectedCharID: number): any[] {
  const ch = db.characters[selectedCharID]
  let ids: string[] = db.enabledModules ?? []
  const chat = ch?.chats?.[ch.chatPage]
  if (chat) ids = ids.concat(chat.modules ?? [])
  if (ch && ch.modules) ids = ids.concat(ch.modules)
  const idSet = new Set(ids)
  const seen: string[] = []
  const out: any[] = []
  for (const m of db.modules.filter((m: any) => idSet.has(m.id) || (m.namespace && idSet.has(m.namespace)))) {
    if (seen.includes(m.id)) continue
    seen.push(m.id)
    out.push(m)
  }
  return out
}

function makeEnv(db: any, selectedCharID: number, log: CallLog, st: PromptState): LuaCallEnv {
  const rules = createFakeRules(log)
  const ctx = { db, selectedCharID }
  const env: LuaCallEnv = {
    db,
    selectedCharID,
    dialog: {
      alertError: (msg) => {
        st.alerts.push({ type: 'error', msg })
      },
      alertNormal: (msg) => {
        st.alerts.push({ type: 'normal', msg })
      },
      alertInput: async (msg, _datalist, defaultValue) => {
        st.alerts.push({ type: 'input', msg })
        st.inputDefaults.push(defaultValue ?? '')
        // 원본 쪽 가짜(parity/helpers/ui.ts)와 같게: 답이 없으면 unanswered 에 적고 ''로 닫는다.
        if (st.answers.length === 0) {
          st.unanswered.push(`input: ${msg}`)
          return ''
        }
        return st.answers.shift() as string
      },
      // 원본: reference/src/ts/alert.ts:130-140. 알림 저장소에 넣는 문자열(message)을 기록하고, 답이 없으면 원본 쪽 unanswered 와 같은 모양으로 기록한 뒤 ''를 돌려준다.
      alertSelect: async (msg, display) => {
        const message = display !== undefined ? `__DISPLAY__${display}||${msg.join('||')}` : msg.join('||')
        st.alerts.push({ type: 'select', msg: message })
        if (st.select.length === 0) {
          st.unanswered.push(`select: ${message}`)
          return ''
        }
        return st.select.shift() as string
      },
      alertConfirm: async (msg) => {
        st.alerts.push({ type: 'ask', msg })
        if (st.answers.length === 0) {
          st.unanswered.push(`ask: ${msg}`)
          return false
        }
        return (st.answers.shift() as string) === 'yes'
      },
    
      setAlert: () => { throw new Error('테스트에서 부르지 않는 알림: setAlert') },
      waitAlert: () => { throw new Error('테스트에서 부르지 않는 알림: waitAlert') },
      alertNormalWait: () => { throw new Error('테스트에서 부르지 않는 알림: alertNormalWait') },
      alertAddCharacter: () => { throw new Error('테스트에서 부르지 않는 알림: alertAddCharacter') },
      alertChatOptions: () => { throw new Error('테스트에서 부르지 않는 알림: alertChatOptions') },
      alertErrorWait: () => { throw new Error('테스트에서 부르지 않는 알림: alertErrorWait') },
      alertMd: () => { throw new Error('테스트에서 부르지 않는 알림: alertMd') },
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
    // 원본 쪽 가짜(parity/helpers/luaOriginal.ts:53-60)와 같은 규칙: 두 번째 인자가 {method: "GET"} 이 아니면 오류
    http: {
      fetchNative: async (url, init) => {
        if (JSON.stringify(init) !== JSON.stringify({ method: 'GET' })) {
          throw new Error('이 프로젝트 쪽 fetchNative 의 인자가 {method: "GET"} 이 아니다: ' + JSON.stringify(init))
        }
        const r = await rules.fetch(url)
        return { status: r.status, text: async () => r.text } as unknown as Response
      },
    },
    parseCbs: ((text: string, arg?: any) => rules.parse(text, arg?.chara?.name)) as any,
    tokenize: (text) => rules.tokenize(text),
    defaultGetVar: (key) => getChatVar(ctx, key),
    defaultSetVar: (key, value) => setChatVar(ctx, key, value),
    getGlobalChatVar: (key) => getGlobalChatVar(ctx, key),
    // 원본 util.ts:126-151 (페르소나 묶기 없음)
    getUserName: () => db.username ?? 'User',
    getUserIcon: () => db.userIcon ?? '',
    getPersonaPrompt: () => db.personaPrompt ?? '',
    getModuleTriggers: () => {
      let triggers: any[] = []
      for (const m of projectModules(db, selectedCharID)) {
        if (m.trigger) {
          triggers = triggers.concat(
            m.trigger.map((t: any) => {
              t.lowLevelAccess = m.lowLevelAccess
              return t
            }),
          )
        }
      }
      return triggers
    },
    getModuleLorebooks: () => {
      let books: any[] = []
      for (const m of projectModules(db, selectedCharID)) {
        if (m.lorebook) books = books.concat(m.lorebook)
      }
      return books
    },
    loadLorebookPrompt: () => rules.loadLore(),
    requestChatData: ((arg: any, mode: any) => rules.requestChatData(arg, mode)) as any,
    generateAIImage: ((prompt: any, char: any, neg: any, type: any, options: any) => rules.generateAIImage(prompt, char, neg, type, options)) as any,
    inlays: {
      writeFromSource: (src, arg) => rules.writeInlay(src, arg),
      writeFromBytes: (_data, arg) => rules.writeInlay(null, arg),
      get: (id) => rules.getInlayAsset(id),
    },
    readImage: (p) => rules.readImage(p),
    createSimilarityIndex: async (values) => {
      const idx = rules.createIndex()
      await idx.addText(values)
      return { similaritySearch: idx.similaritySearch }
    },
    screen: {
      reloadGui: () => {
        log.push(['reloadDisplay'])
      },
      reloadChatAt: (index) => {
        log.push(['reloadChat', index])
      },
    },
  }
  return env
}

export async function runProject(runtime: LuaRuntime, c: LuaCase, startTime: number): Promise<CaseOutcome> {
  const calls: CallLog = []
  const db = toPlain(buildCaseDb(c))
  const st: PromptState = { answers: [...(c.answers ?? [])], select: [...(c.selectAnswers ?? [])], alerts: [], inputDefaults: [], unanswered: [] }
  const sel = c.sel ?? 0
  const env = makeEnv(db, sel, calls, st)
  const steps = await executeSteps(
    c,
    db,
    calls,
    {
      runScripted: (code, arg) => runtime.runScripted(code, arg, env),
      runLuaEditTrigger: (char, mode, content, meta) => runtime.runLuaEditTrigger(char, mode, content, meta, env),
      runLuaInteractionTrigger: (type, char, key, meta) => runtime.runLuaInteractionTrigger(type, char, key, meta, env),
    },
    startTime,
  )
  return {
    steps,
    characters: toPlain(db.characters),
    alerts: st.alerts,
    inputDefaults: st.inputDefaults,
    leftoverAnswers: st.answers.length,
    leftoverSelect: st.select.length,
    unanswered: st.unanswered,
    calls: toPlain(calls),
  }
}
