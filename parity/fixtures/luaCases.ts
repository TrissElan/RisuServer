// Lua 교차 확인의 입력 데이터와, 양쪽에 같은 답을 주는 가짜 규칙.
// 모두 이 파일에서 만든 순수 데이터다(example/ 내용은 쓰지 않는다).
import { vi } from 'vitest'
import { toPlain } from '../helpers/compare'

export type CallLog = any[][]

// 고정 시각(밀리초). 사례마다 61초씩 옮겨 요청 횟수 제한 창이 새로 열리게 한다.
export const FIXED_NOW = Date.UTC(2026, 0, 1, 0, 0, 0)
export const CASE_STEP_MS = 61000

export interface LuaStep {
  fn?: 'run' | 'edit' | 'button' | 'form' | 'parallel'
  // parallel: 안의 run 단계들을 순서대로 동기적으로 시작해 모두 기다린다. 결과는 한 칸에 배열로 담는다.
  parallel?: LuaStep[]
  // run: runScripted 에 넘기는 코드. 끝 줄 끝에 `-- case <이름>` 이 붙는다.
  code?: string
  mode?: string
  data?: any
  meta?: any
  lowLevel?: boolean
  // arg.char: undefined 면 선택된 캐릭터, null 이면 넘기지 않음, 숫자면 그 번째 캐릭터
  argChar?: number | null
  // arg.chat: undefined 면 넘기지 않음, 숫자면 그 번째 캐릭터의 현재 채팅
  argChat?: number
  // getVar/setVar 를 직접 넘긴다
  customVars?: boolean
  // edit 트리거: 모드 이름과 내용. button/form: 키
  editMode?: string
  content?: any
  triggerKey?: string
  // 이 단계 앞에서 시각을 더 옮긴다(밀리초)
  advance?: number
}

export interface LuaModuleDef {
  code?: string
  lowLevel: boolean
  lorebook?: any[]
  // true 면 lua 가 아닌 트리거를 넣는다
  nonLua?: boolean
}

export interface LuaCase {
  name: string
  steps: LuaStep[]
  // 선택된 캐릭터 번호(기본 0)
  sel?: number
  answers?: string[]
  selectAnswers?: string[]
  // 선택된 캐릭터의 triggerscript(lua 코드 목록)
  charCode?: string[]
  // 선택된 캐릭터의 triggerscript 에 lowLevelAccess 를 이 값으로 미리 넣는다
  charTriggerLowLevel?: boolean
  charLowLevel?: boolean
  modules?: LuaModuleDef[]
  setup?: (db: any) => void
}

export function suffix(name: string): string {
  return ` -- case ${name}`
}

export function luaTrigger(code: string): any {
  return { comment: '', type: 'manual', conditions: [], effect: [{ type: 'triggerlua', code }] }
}

function message(role: 'user' | 'char', data: string, time?: number, chatId?: string): any {
  const m: any = { role, data }
  if (time !== undefined) m.time = time
  if (chatId !== undefined) m.chatId = chatId
  return m
}

function makeChat(name: string, messages: any[], extra: any = {}): any {
  return {
    message: messages,
    note: 'note of ' + name,
    name,
    localLore: [
      { key: 'lk', comment: 'local1', content: 'local {{x}}', mode: 'normal', insertorder: 10, alwaysActive: false, secondkey: '', selective: false },
    ],
    scriptstate: { $seed: 'seedvalue' },
    id: 'chat-id-' + name,
    isStreaming: false,
    activeStreamingDisplayOptimizationMode: undefined,
    ...extra,
  }
}

function makeCharacter(name: string, extra: any = {}): any {
  return {
    type: 'character',
    name,
    chaId: 'cha-' + name,
    image: name.toLowerCase() + '.png',
    desc: 'desc of ' + name,
    firstMessage: 'first of ' + name,
    chatPage: 0,
    chats: [
      makeChat(name + '-A', [
        message('char', 'first of ' + name, 1000, 'cid-0'),
        message('user', 'hello there', 2000, 'cid-1'),
        message('char', 'reply one', 3000, 'cid-2'),
        message('user', 'last user line'),
      ]),
      makeChat(name + '-B', [message('char', 'other chat', 5, 'cid-b0')]),
    ],
    globalLore: [
      { key: 'gk', comment: 'lore1', content: 'global {{y}}', mode: 'normal', insertorder: 100, alwaysActive: true, secondkey: '', selective: false },
      { key: 'gk2', comment: 'lore2', content: 'second', mode: 'normal', insertorder: 100, alwaysActive: false, secondkey: '', selective: false },
    ],
    defaultVariables: 'dv1=one\ndv2=two',
    triggerscript: [],
    lowLevelAccess: false,
    backgroundHTML: '<b>bg of ' + name + '</b>',
    modules: [],
    ...extra,
  }
}

// 새 객체를 돌려준다(사례마다 고쳐 쓴다).
export function baseDb(): any {
  const group: any = {
    type: 'group',
    name: 'Team',
    chaId: 'cha-team',
    image: 'team.png',
    characters: [],
    chatPage: 0,
    chats: [makeChat('Team-A', [message('char', 'team first', 10, 'cid-g0'), message('user', 'team user', 20, 'cid-g1')])],
    globalLore: [],
    triggerscript: [],
    firstMessage: 'team hello',
    backgroundHTML: '',
    modules: [],
    lowLevelAccess: false,
    defaultVariables: '',
  }
  return {
    characters: [
      makeCharacter('Alice'),
      makeCharacter('Bob', { image: 'noinlay.png', lowLevelAccess: true, desc: 'bob desc' }),
      group,
    ],
    maxContext: 100,
    username: 'Tester',
    userIcon: 'persona.png',
    personaPrompt: 'persona of {{user}}',
    globalChatVariables: { g1: 'gv1' },
    templateDefaultVariables: 'tv=tdef',
    modules: [],
    enabledModules: [],
  }
}

// 사례의 사양대로 db 를 만든다. 양쪽에 각각 새로 만들어 쓴다.
export function buildCaseDb(c: LuaCase): any {
  const db = baseDb()
  const sel = c.sel ?? 0
  const ch = db.characters[sel]
  if (c.charCode) {
    ch.triggerscript = c.charCode.map((code, i) => {
      const t = luaTrigger(code + suffix(`${c.name}-c${i}`))
      if (c.charTriggerLowLevel !== undefined) t.lowLevelAccess = c.charTriggerLowLevel
      return t
    })
  }
  if (c.charLowLevel !== undefined) ch.lowLevelAccess = c.charLowLevel
  if (c.modules) {
    db.modules = c.modules.map((m, i) => ({
      id: `mod-${c.name}-${i}`,
      name: `mod ${i}`,
      description: '',
      lowLevelAccess: m.lowLevel,
      trigger: m.nonLua
        ? [{ comment: '', type: 'manual', conditions: [], effect: [{ type: 'systemprompt', location: 'start', value: 'x' }] }]
        : m.code !== undefined
          ? [luaTrigger(m.code + suffix(`${c.name}-m${i}`))]
          : undefined,
      lorebook: m.lorebook,
    }))
    db.enabledModules = db.modules.map((m: any) => m.id)
  }
  c.setup?.(db)
  return db
}

// 단계의 인자를 db 로 만든다. 양쪽이 같은 함수를 쓴다.
export function buildRunArg(db: any, c: LuaCase, s: LuaStep, log: CallLog): any {
  const sel = c.sel ?? 0
  const arg: any = {}
  if (s.argChar === undefined) arg.char = db.characters[sel]
  else if (s.argChar !== null) arg.char = db.characters[s.argChar]
  if (s.argChat !== undefined) {
    const ch = db.characters[s.argChat]
    arg.chat = ch.chats[ch.chatPage]
  }
  if (s.data !== undefined) arg.data = toPlain(s.data)
  if (s.meta !== undefined) arg.meta = toPlain(s.meta)
  if (s.mode !== undefined) arg.mode = s.mode
  if (s.lowLevel !== undefined) arg.lowLevelAccess = s.lowLevel
  if (s.customVars) {
    arg.getVar = (key: string) => {
      log.push(['getVar', key])
      return 'cv:' + key
    }
    arg.setVar = (key: string, value: string) => {
      log.push(['setVar', key, value])
      return value === 'changed'
    }
  }
  return arg
}

export function runCode(c: LuaCase, s: LuaStep): string {
  return (s.code ?? '') + suffix(c.name)
}

// ---- 가짜 규칙: 양쪽이 같은 규칙을 쓴다. 호출은 log 에 순서대로 쌓는다. ----
export function createFakeRules(log: CallLog) {
  const clone = (v: any) => toPlain(v)
  return {
    // 마지막 메시지의 글로 갈래를 정한다
    async requestChatData(arg: any, mode: string): Promise<any> {
      log.push(['requestChatData', clone({ formated: arg.formated, bias: arg.bias, useStreaming: arg.useStreaming, forceStreaming: arg.forceStreaming, noMultiGen: arg.noMultiGen }), mode])
      const last: string = arg.formated?.[arg.formated.length - 1]?.content ?? ''
      if (last.startsWith('FAIL')) return { type: 'fail', result: 'failed:' + last }
      if (last.startsWith('MULTI')) return { type: 'multiline', result: [['user', 'u1'], ['char', 'c1']] }
      if (last.startsWith('STREAMERR')) {
        const stream = new ReadableStream({
          start(controller) {
            controller.enqueue({ '0': 'part' })
            controller.error(new Error('stream broke'))
          },
        })
        return { type: 'streaming', result: stream }
      }
      if (last.startsWith('STREAM')) {
        const stream = new ReadableStream({
          start(controller) {
            controller.enqueue({ '0': 'a' })
            controller.enqueue({ '1': 'ignored' })
            controller.enqueue({ '0': 'ab' })
            controller.close()
          },
        })
        return { type: 'streaming', result: stream }
      }
      return { type: 'success', result: 'ok:' + last }
    },
    async tokenize(text: string): Promise<number> {
      log.push(['tokenize', text])
      return text.length
    },
    async generateAIImage(prompt: string, char: any, neg: string, type: string, options: any): Promise<string | false> {
      log.push(['generateAIImage', prompt, char?.name, char?.type, neg, type, clone(options)])
      if (prompt.startsWith('FAILIMG')) return false
      return 'data:image/png;base64,GEN' + prompt.length
    },
    // src 가 blob: 이면 주소가 매번 다르므로 담지 않는다(원본의 Image.src, 이 프로젝트의 bytes 경로)
    async writeInlay(src: string | null, arg: any): Promise<string> {
      const shown = src !== null && !src.startsWith('blob:') ? src : null
      log.push(['writeInlayImage', shown, clone(arg)])
      if (arg?.name === 'noinlay.png' || arg?.name === 'persona-noinlay.png') return ''
      return 'inlay-' + (arg?.id ?? arg?.name ?? 'x')
    },
    async getInlayAsset(id: string): Promise<any> {
      log.push(['getInlayAsset', id])
      if (id.startsWith('none')) return null
      return { type: 'image/png', data: 'data:' + id, width: 1, height: 2 }
    },
    // 원본 fetchNative 자리. 돌려주는 모양은 {status, text()}
    async fetch(url: string): Promise<{ status: number; text: string }> {
      log.push(['fetchNative', url])
      if (url.includes('boom')) throw new Error('network down')
      if (url.includes('status404')) return { status: 404, text: 'not found' }
      return { status: 200, text: 'body:' + url }
    },
    async readImage(path: string): Promise<Uint8Array> {
      log.push(['readImage', path])
      if (path.startsWith('missing')) throw new Error('no such image')
      return new TextEncoder().encode('img:' + path)
    },
    createIndex() {
      let values: string[] = []
      return {
        async addText(v: string[]) {
          values = [...v]
          log.push(['hypa.addText', clone(v)])
        },
        async similaritySearch(q: string) {
          log.push(['hypa.similaritySearch', q])
          return values.filter((x) => x.includes(q)).concat(values.filter((x) => !x.includes(q)).reverse())
        },
      }
    },
    parse(text: string, charaName: string | undefined): string {
      log.push(['risuChatParser', text, charaName ?? null])
      return '[cbs:' + text + '|' + (charaName ?? '?') + ']'
    },
    async loadLore(): Promise<{ actives: { prompt: string; role: string }[] }> {
      log.push(['loadLoreBookV3Prompt'])
      return {
        actives: [
          { prompt: 'lore one', role: 'system' },
          { prompt: '   ', role: 'user' },
          { prompt: 'lore {{x}} two', role: 'assistant' },
          { prompt: 'a much longer lore entry that goes on', role: 'user' },
          { prompt: 'tail', role: 'system' },
        ],
      }
    },
  }
}

// ---- 단계 실행: 양쪽이 같은 흐름을 쓰도록 이 함수 하나로 돌린다. ----
export interface StepOps {
  runScripted(code: string, arg: any): Promise<any>
  runLuaEditTrigger(char: any, mode: string, content: any, meta?: any): Promise<any>
  runLuaInteractionTrigger(type: 'button' | 'form', char: any, key: string, meta?: any): Promise<any>
}

export function messageOf(e: unknown): string {
  return e instanceof Error ? e.message : typeof e === 'string' ? e : `non-error: ${String(e)}`
}

export async function executeSteps(c: LuaCase, db: any, log: CallLog, ops: StepOps, startTime: number): Promise<any[]> {
  const out: any[] = []
  let t = startTime
  vi.setSystemTime(t)
  for (const s of c.steps) {
    if (s.advance) {
      t += s.advance
      vi.setSystemTime(t)
    }
    const fn = s.fn ?? 'run'
    const sel = c.sel ?? 0
    const char = s.argChar === undefined || s.argChar === null ? db.characters[sel] : db.characters[s.argChar]
    try {
      if (fn === 'parallel') {
        // 같은 시점에 시작한 여러 호출: map 이 각 호출의 동기 부분을 순서대로 시작한다(원본 runScripted 의 양보 횟수 차이를 드러낸다).
        const results = await Promise.all(
          (s.parallel ?? []).map(async (sub) => {
            try {
              const r = await ops.runScripted(runCode(c, sub), buildRunArg(db, c, sub, log))
              return { ok: true, stopSending: r.stopSending, chat: toPlain(r.chat), res: toPlain(r.res), hasRes: r.res !== undefined }
            } catch (e) {
              return { ok: false, error: messageOf(e) }
            }
          }),
        )
        out.push({ ok: true, parallel: results })
      } else if (fn === 'run') {
        const r = await ops.runScripted(runCode(c, s), buildRunArg(db, c, s, log))
        out.push({ ok: true, stopSending: r.stopSending, chat: toPlain(r.chat), res: toPlain(r.res), hasRes: r.res !== undefined })
      } else if (fn === 'edit') {
        const r = await ops.runLuaEditTrigger(char, s.editMode as string, toPlain(s.content), s.meta === undefined ? undefined : toPlain(s.meta))
        out.push({ ok: true, value: toPlain(r) })
      } else {
        const r = await ops.runLuaInteractionTrigger(fn, char, s.triggerKey ?? '', s.meta === undefined ? undefined : toPlain(s.meta))
        out.push({ ok: true, result: r === undefined ? undefined : { stopSending: r.stopSending, chat: toPlain(r.chat), res: toPlain(r.res) }, hasResult: r !== undefined })
      }
    } catch (e) {
      out.push({ ok: false, error: messageOf(e) })
    }
  }
  return out
}

export interface CaseOutcome {
  steps: any[]
  characters: any
  alerts: { type: string; msg: string }[]
  inputDefaults: string[]
  leftoverAnswers: number
  leftoverSelect: number
  // 답이 준비되지 않아 답 없이 끝난 알림('<종류>: <알림 문자열>')
  unanswered: string[]
  calls: CallLog
}
