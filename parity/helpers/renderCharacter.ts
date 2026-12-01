// 캐릭터가 있는 본문 렌더 교차 확인 도우미(원본 ParseMarkdown, parseOnboardingHTML 과 이 프로젝트의 createRenderer 를 같은 DB 로 돌린다).
// 이 파일을 쓰는 테스트는 첫 줄에 `// @vitest-environment jsdom` 을 둔다.
// 가짜로 바꾸는 것은 바깥 세계뿐이다: 에셋 저장소(MemoryAssetStore), 브라우저 저장소(localforage 의 IndexedDB 흉내), URL.createObjectURL(jsdom 에 없음), console.error 기록, 이 프로젝트 Lua 런타임의 logger 기록.
// 비교 대상인 원본 함수(ParseMarkdown, parseOnboardingHTML, resetAssetsCache 의 $effect, getFileSrc, getInlayAssetBlob, processScriptFull 등)는 바꾸지 않는다.
//
// runDisplayScripts 연결 방식: 이 프로젝트의 createRegexScriptProcessor(src/engine/regex/scripts.ts)를 같은 DB 복사본으로 연결한다.
// runLuaEditTrigger 는 이 파일이 만든 진짜 Lua 런타임(createLuaRuntime, 오류를 기록하는 logger)에, runDisplayTrigger 는 진짜 트리거 실행(createTriggerRunner)에 잇는다. 둘 다 같은 DB 복사본(state.plain)을 읽는다.
//  - 원본 runLuaEditTrigger(reference/src/ts/process/scriptings.ts:1478-1519): 캐릭터의 triggerscript 와 getModuleTriggers() 중 첫 효과가 triggerlua 인 것만 Lua 로 돌려 글을 바꾼다. 오류는 삼키고 원래 글을 돌려준다.
//  - 원본 processScriptFull(reference/src/ts/process/scripts.ts:99-121): editdisplay 이고 현재 캐릭터가 그룹이 아니면 runTrigger(현재 캐릭터, 'display', ...) 를 불러 displayData 를 바꾼다(인자의 캐릭터와 상관없이 선택된 캐릭터 0 을 돈다).
//  - 원본 runTrigger(reference/src/ts/process/triggers.ts:1058-1090): 트리거는 캐릭터의 triggerscript 와 getModuleTriggers() 를 잇는다. 표시 모드의 허용 효과는 displayAllowList(1023-1027)뿐이고, 변수는 scriptstate 를 먼저 읽고 없으면 tempVars(1185-1214)를 쓴다.
//    v2GetDisplayState/v2SetDisplayState 는 2361-2375. 끝에서 {displayData: arg.displayData} 를 돌려준다(2832).
//  - 모듈 CBS(moduleenabled, moduleassetlist, lorebook)는 renderHarness.ts 의 CBS 문맥이 renderModules.ts 의 함수로 모듈을 구한다(원본 reference/src/ts/cbs.ts:320-332, 1614-1643).
//  - 원본 Lua 는 /lua/json.lua 를 fetch 로 읽으므로(scriptings.ts:1230-1245) 전역 fetch 를 reference/public/lua 에서 답하게 감싼다. 원본 Lua 팩토리는 jsdom 에서 첫 생성이 실패하므로 document·location 을 숨긴 채 한 번 예열한다.
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { flushSync } from 'svelte'
import localforage from 'localforage'
import { vi } from 'vitest'
import { calcString } from '../../src/engine/cbs/calc'
import { getChatVar, getGlobalChatVar, setChatVar } from '../../src/engine/cbs/chatVar'
import { createWasmoonFactoryProvider } from '../../src/adapters/lua/wasmoonFactory'
import { createLuaLibraryFiles } from '../../src/adapters/lua/luaLibraryFiles'
import { createLuaRuntime } from '../../src/engine/lua/runtime'
import type { LuaCallEnv } from '../../src/engine/lua/types'
import { parseChatML } from '../../src/engine/prompt/chatML'
import { createTriggerRunner } from '../../src/engine/trigger/runTrigger'
import type { TriggerContext } from '../../src/engine/trigger/types'
import { createBlankChar, findCharacterbyId } from '../../src/domain/characterLookup'
import { createRegexScriptProcessor } from '../../src/engine/regex/scripts'
import type { RegexScriptContext } from '../../src/engine/regex/types'
import type { RenderContext } from '../../src/engine/render/types'
import { MemoryAssetStore } from './assetStore'
import { parityIds } from './ids'
import { withoutBrowserGlobals } from './luaUi'
import { installOriginalAssetStore } from './originalDb'
import { bindedPersona, projectGetModuleAssets, projectGetModuleLorebooks, projectGetModuleRegexScripts, projectGetModules, projectGetModuleTriggers } from './renderModules'
import type { Pair, RenderHarness, RenderMode } from './renderHarness'
import { clearOriginalInlayStore, installIdbLikeStorage } from './storeHarness'

// 인레이 저장소에 미리 넣는 것. kind 'blob' 은 원본이 쓰는 Blob(IndexedDB 에 그대로 들어간다), 'string' 은 옛 base64 글자, 'null' 은 데이터가 없는 것.
export type InlaySeed = {
  type: 'image' | 'video' | 'audio' | 'signature'
  ext: string
  name?: string
  data: { kind: 'blob'; mime: string; text: string } | { kind: 'string'; value: string } | { kind: 'null' } | { kind: 'json'; value: unknown }
}

export interface WorldSpec {
  // db 의 렌더 설정(hideAllImages, assetWidth, legacyMediaFindings, assetMaxDifference 등)
  settings?: Record<string, any>
  // 캐릭터 0 에 얹는 필드(createBlankChar 위에 얹는다)
  char?: Record<string, any>
  // 그룹(캐릭터 1)에 얹는 필드
  group?: Record<string, any>
  // db.modules. id 는 사례마다 다른 순번이 붙는다(원본 getModules 가 같은 id 목록이면 이전 결과를 돌려주는 캐시를 가지고 있어서)
  modules?: any[]
  enabledModules?: string[]
  // db 의 그 밖의 필드(userIcon, personas, presetRegex, username 등)
  db?: Record<string, any>
  inlays?: Record<string, InlaySeed>
  // 이 세계에서 원본이 낸 console.error 를 consoleErrors 대신 isolatedConsoleErrors 에 모은다(원본이 Error 가 아닌 값을 내는 L5 세계용)
  isolateConsoleErrors?: boolean
}

export interface CallRecord {
  // 마지막 원본 호출(ParseMarkdown·parseOnboardingHTML) 동안 원본이 낸 console.error 의 인자들
  origConsoleErrors: unknown[][]
  // 마지막 이 프로젝트 호출 동안 이 프로젝트 Lua 런타임의 logger.error 가 받은 인자들
  projLuaErrors: unknown[][]
}

// 인자 종류: ParseMarkdown 의 charArg 에 무엇을 넘기는가
export type ArgKind =
  | 'object' // 캐릭터 0 을 객체로
  | 'id' // 캐릭터 0 의 chaId 문자열(findCharacterbyId)
  | 'unknownId' // DB 에 없는 chaId(이름이 Unknown Character 인 빈 캐릭터)
  | 'simple' // 캐릭터 0 의 에셋·감정·스크립트를 담은 simpleCharacterArgument
  | 'simpleOther' // 에셋이 다른 simpleCharacterArgument
  | 'other' // DB 에 없는 다른 캐릭터 객체(에셋이 다르다)
  | 'group' // 그룹(캐릭터 1)
  | 'none' // null

export const CHAR_ID = 'chaid-render-0'
export const OTHER_CHAR_ID = 'chaid-render-other'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')

const clone = <T>(v: T): T => (v === undefined ? v : JSON.parse(JSON.stringify(v)))

export interface CharacterWorld {
  readonly store: MemoryAssetStore
  // 원본 $effect 가 선택 변경 뒤 getModuleAssets 를 부른 횟수(0 이면 원본 $effect 가 돌지 않은 것이다)
  readonly effectRuns: number
  // 마지막 setWorld 가 만든 DB 복사본(이 프로젝트 쪽이 읽는다)
  readonly plain: any
  // 원본에서 새어 나온 console.error 호출(getFileSrc 가 바이트 없는 경로에서 내는 것 등)
  readonly consoleErrors: unknown[][]
  // isolateConsoleErrors 인 세계에서 원본이 낸 console.error 호출
  readonly isolatedConsoleErrors: unknown[][]
  // 마지막 parse·parseWith·onboarding 호출의 기록
  readonly lastCall: CallRecord
  setWorld(spec?: WorldSpec): Promise<void>
  parse(data: string, arg?: ArgKind, mode?: RenderMode, chatID?: number): Promise<Pair>
  // 원본 ParseMarkdown(data, null, mode) 만 부르는 쪽 외에, 직접 만든 인자(객체)를 양쪽에 넘긴다.
  parseWith(data: string, origArg: any, projArg: any, mode?: RenderMode, chatID?: number): Promise<Pair>
  onboarding(data: string): Promise<Pair>
  // 인자 종류에 해당하는 양쪽 인자
  argsOf(kind: ArgKind): Promise<{ orig: any; proj: any }>
  restore(): void
}

export async function createCharacterWorld(h: RenderHarness): Promise<CharacterWorld> {
  const store = new MemoryAssetStore()
  await installOriginalAssetStore(store)
  await installIdbLikeStorage()
  const stores: any = await import('src/ts/stores.svelte')
  const dbm: any = await import('src/ts/storage/database.svelte')
  const modMod: any = await import('src/ts/process/modules')

  // ---- 바깥 세계 가짜 ----
  const counters = { orig: 0, proj: 0 }
  const g = globalThis as any
  const savedCreateObjectURL = g.URL.createObjectURL
  g.URL.createObjectURL = () => `blob:parity/${counters.orig++}`
  const consoleErrors: unknown[][] = []
  const isolatedConsoleErrors: unknown[][] = []
  const state: { plain: any; effectRuns: number; serial: number; isolate: boolean; phase: 'orig' | 'proj' | null; lastCall: CallRecord } = {
    plain: null,
    effectRuns: 0,
    serial: 0,
    isolate: false,
    phase: null,
    lastCall: { origConsoleErrors: [], projLuaErrors: [] },
  }
  const errSpy = vi.spyOn(console, 'error').mockImplementation((...a: unknown[]) => {
    if (state.phase === 'orig') state.lastCall.origConsoleErrors.push(a)
    ;(state.isolate ? isolatedConsoleErrors : consoleErrors).push(a)
  })
  const projLuaLogger = {
    debug: () => undefined,
    info: () => undefined,
    warn: () => undefined,
    error: (...a: unknown[]) => {
      if (state.phase === 'proj') state.lastCall.projLuaErrors.push(a)
    },
  }
  // 원본 fetch('/lua/json.lua')(scriptings.ts:1230-1245)를 reference/public/lua 에서 준다. 나머지 요청은 원래 fetch 로 넘긴다.
  const savedFetch = g.fetch
  g.fetch = async (input: any, init?: any) => {
    const url = typeof input === 'string' ? input : String(input?.url ?? input)
    if (url.startsWith('/lua/')) {
      const name = url.slice('/lua/'.length)
      return new Response(new Uint8Array(readFileSync(path.join(root, 'reference', 'public', 'lua', name))), { status: 200 })
    }
    return savedFetch(input, init)
  }
  const scriptings: any = await import('src/ts/process/scriptings')
  // 원본 Lua 팩토리는 첫 runScripted 에서 만들어진다. 숨긴 채로 예열한다(luaOriginal.ts 와 같은 방식).
  await withoutBrowserGlobals(async () => {
    await scriptings.runScripted('x=1', { mode: 'parity_warmup' })
  })
  const inlayDb = localforage.createInstance({ name: 'inlay', storeName: 'inlay' })

  // ---- 원본 util.ts 의 규칙을 이 프로젝트 쪽 DB 복사본에서 구한다(모듈 모으기는 renderModules.ts) ----
  // 원본: reference/src/ts/util.ts:135-142
  function projectGetUserIcon(db: any): string {
    const persona = bindedPersona(db)
    if (persona) return persona.icon
    return db.userIcon ?? ''
  }

  // 원본: reference/src/ts/globalApi.svelte.ts:176-195 (Node 서버 경로: 바이트가 없으면 Buffer.from(null) 이 던져 ''). 저장소 가짜는 원본과 같은 MemoryAssetStore 다.
  async function projectGetFileSrc(path: string): Promise<string> {
    const bytes = store.map.get(path)
    if (bytes === undefined) return ''
    return `data:image/png;base64,${Buffer.from(bytes).toString('base64')}`
  }

  const notUsed = (name: string) => (): never => {
    throw new Error(`이 사례에서 불리면 안 되는 ${name} 가 불렸다(사례 설계 오류)`)
  }
  const noDialog: any = new Proxy({}, { get: (_t, k) => notUsed(`dialog.${String(k)}`) })
  const screenCalls: string[] = []
  const screen = {
    reloadGui: () => void screenCalls.push('gui'),
    reloadChatAt: (index: number) => void screenCalls.push('chat:' + index),
  }
  const varCtx = {
    get db() {
      return state.plain
    },
    selectedCharID: 0,
  }

  // Lua(editDisplay 리스너)에 넘기는 호출 환경. 원본 scriptings.ts 가 읽는 전역을 같은 DB 복사본에서 구한다.
  const luaEnv: LuaCallEnv = {
    get db() {
      return state.plain
    },
    selectedCharID: 0,
    dialog: noDialog,
    http: { fetchNative: notUsed('http.fetchNative') as any },
    parseCbs: (...a: Parameters<RenderContext['parseCbs']>) => h.ctx.parseCbs(...a),
    tokenize: notUsed('tokenize') as any,
    defaultGetVar: (key) => getChatVar(varCtx, key),
    defaultSetVar: (key, value) => setChatVar(varCtx, key, value),
    getGlobalChatVar: (key) => getGlobalChatVar(varCtx, key),
    getUserName: () => state.plain.username ?? 'User',
    getUserIcon: () => projectGetUserIcon(state.plain),
    getPersonaPrompt: () => '',
    getModuleTriggers: () => projectGetModuleTriggers(state.plain),
    getModuleLorebooks: () => projectGetModuleLorebooks(state.plain),
    loadLorebookPrompt: notUsed('loadLorebookPrompt') as any,
    requestChatData: notUsed('requestChatData') as any,
    generateAIImage: notUsed('generateAIImage') as any,
    inlays: { writeFromSource: notUsed('inlays.writeFromSource'), writeFromBytes: notUsed('inlays.writeFromBytes'), get: notUsed('inlays.get') } as any,
    readImage: notUsed('readImage') as any,
    createSimilarityIndex: notUsed('createSimilarityIndex') as any,
    screen,
    onMutated: () => undefined,
  }

  // 이 프로젝트 Lua 런타임: createProjectLua(parity/helpers/luaProject.ts)와 같은 구성이고 logger 만 오류를 기록한다.
  const lua = createLuaRuntime({
    factories: createWasmoonFactoryProvider(),
    libraries: createLuaLibraryFiles(path.join(root, 'resources', 'lua')),
    ids: { uuid: () => parityIds.next() },
    clock: { now: () => Date.now() },
    logger: projLuaLogger as any,
    sleep: (ms) => new Promise<void>((r) => { setTimeout(r, ms) }),
  })
  const warmEnv: LuaCallEnv = { ...luaEnv, db: { characters: [], maxContext: 100, modules: [], enabledModules: [] } }
  await withoutBrowserGlobals(async () => {
    await lua.runScripted('x=1', { mode: 'parity_warmup' }, warmEnv)
  })

  // 표시 트리거(runTrigger 'display')의 호출 환경. 표시 모드에서 쓰지 않는 것은 불리면 오류를 던진다.
  const triggerIdBox = { value: null as string | null }
  const parseCbsOf = (...a: Parameters<RenderContext['parseCbs']>) => h.ctx.parseCbs(...a)
  const triggerCtx: TriggerContext = {
    get db() {
      return state.plain
    },
    getSelectedCharIndex: () => 0,
    getModules: () => projectGetModules(state.plain),
    parseCbs: parseCbsOf,
    tokenize: notUsed('tokenize') as any,
    parseChatML: (text) => parseChatML({ chatParser: parseCbsOf } as any, text),
    calcString: (text) => calcString({ getChatVar: (k) => getChatVar(varCtx, k), getGlobalChatVar: (k) => getGlobalChatVar(varCtx, k) }, text),
    requestChatData: notUsed('requestChatData') as any,
    generateAIImage: notUsed('generateAIImage') as any,
    writeInlayImage: notUsed('writeInlayImage') as any,
    createSimilarityIndex: notUsed('createSimilarityIndex') as any,
    runLua: notUsed('runLua') as any,
    speak: notUsed('speak') as any,
    sendChat: notUsed('sendChat') as any,
    loadLorebookPrompt: notUsed('loadLorebookPrompt') as any,
    dialog: noDialog,
    screen,
    triggerId: { get: () => triggerIdBox.value, set: (id) => void (triggerIdBox.value = id) },
    commitDatabase: () => undefined,
    random: { random: () => 0.5 },
    clientInfo: h.ctx.clientInfo,
    logger: h.ctx.logger,
    sleep: (ms) => new Promise<void>((r) => void setTimeout(r, ms)),
  }
  const triggerRunner = createTriggerRunner(triggerCtx)

  const processor = createRegexScriptProcessor()
  // 원본은 ReloadGUIPointer 가 바뀌면(모듈 갱신 modules.ts:585 등) 정규식 스크립트 캐시를 비운다(reference/src/ts/stores.svelte.ts:183-186). 같은 때에 이 프로젝트 쪽 캐시도 비운다.
  const unsubGui = stores.ReloadGUIPointer.subscribe(() => processor.resetScriptCache())
  const emotionBox: { value: Record<string, [string, string, number][]> } = { value: {} }
  const regexCtx: RegexScriptContext = {
    get database() {
      const db = state.plain
      return { presetRegex: db.presetRegex, dynamicAssets: db.dynamicAssets, dynamicAssetsEditDisplay: db.dynamicAssetsEditDisplay }
    },
    get currentCharacter() {
      return state.plain.characters[0]
    },
    get currentChat() {
      const c = state.plain.characters[0]
      return c.chats[c.chatPage]
    },
    getModuleRegexScripts: () => projectGetModuleRegexScripts(state.plain),
    getModuleAssets: () => projectGetModuleAssets(state.plain),
    emotions: { get: () => emotionBox.value, set: (v) => void (emotionBox.value = v) },
    overwriteMessageData: (chatID, data) => {
      const c = state.plain.characters[0]
      c.chats[c.chatPage].message[chatID].data = data
    },
    clock: { now: () => Date.now() },
    logger: h.ctx.logger,
    parseCbs: (...a: Parameters<RenderContext['parseCbs']>) => h.ctx.parseCbs(...a),
    runLuaEditTrigger: (char, mode, content, meta) => lua.runLuaEditTrigger(char as any, mode, content, meta, luaEnv),
    runDisplayTrigger: (char, arg) => triggerRunner.runTrigger(char, 'display', arg as any) as any,
    getScriptHandlers: () => [],
    createSimilarityIndex: async () => {
      throw new Error('이 사례는 유사도 검색을 쓰지 않는다(dynamicAssets 가 꺼져 있다)')
    },
  }

  const ctx: RenderContext = {
    get settings() {
      return h.ctx.settings
    },
    strings: h.ctx.strings,
    clientInfo: h.ctx.clientInfo,
    logger: h.ctx.logger,
    parseCbs: (...a: Parameters<RenderContext['parseCbs']>) => h.ctx.parseCbs(...a),
    // 못 찾았을 때 만드는 빈 캐릭터의 식별자: 원본은 uuid v4(setup.ts 가 parityIds 로 고정)라 같은 순서로 받게 한다(양쪽 모두 부르기 전에 parityIds.reset()).
    findCharacterById: (id: string) => findCharacterbyId(state.plain, id, () => parityIds.next()),
    get currentCharacter() {
      return state.plain.characters[0]
    },
    getUserIcon: () => projectGetUserIcon(state.plain),
    getModuleAssets: () => projectGetModuleAssets(state.plain),
    getFileSrc: projectGetFileSrc,
    inlays: {
      get: async (id: string) => {
        const a: any = await inlayDb.getItem(id)
        if (a === null) return null
        return { type: a.type, data: a.data }
      },
      createUrl: () => `blob:parity/${counters.proj++}`,
    },
    runDisplayScripts: (char, data, chatID, cbsConditions) => processor.processScriptFull(regexCtx, char, data, 'editdisplay', chatID, cbsConditions),
  }

  async function seedInlays(inlays: Record<string, InlaySeed>): Promise<void> {
    await clearOriginalInlayStore()
    for (const [id, a] of Object.entries(inlays)) {
      let data: unknown
      switch (a.data.kind) {
        case 'blob':
          data = new (g.Blob as typeof Blob)([new TextEncoder().encode(a.data.text)], { type: a.data.mime })
          break
        case 'string':
          data = a.data.value
          break
        case 'json':
          data = a.data.value
          break
        case 'null':
          data = null
          break
      }
      await inlayDb.setItem(id, { name: a.name ?? id, ext: a.ext, type: a.type, data })
    }
  }

  function makeGroup(extra: Record<string, any> | undefined): any {
    // 원본: reference/src/ts/characters.ts:24-52 (createNewGroup)
    return {
      type: 'group',
      name: 'Rgroup',
      firstMessage: '',
      chats: [{ message: [], note: '', name: 'Chat 1', localLore: [] }],
      chatFolders: [],
      chatPage: 0,
      viewScreen: 'none',
      globalLore: [],
      characters: [],
      autoMode: false,
      useCharacterLore: true,
      emotionImages: [],
      customscript: [],
      chaId: 'chaid-render-group',
      firstMsgIndex: -1,
      characterTalks: [],
      characterActive: [],
      realmId: '',
      ...clone(extra ?? {}),
    }
  }

  async function setWorld(spec: WorldSpec = {}): Promise<void> {
    state.isolate = spec.isolateConsoleErrors === true
    state.serial += 1
    const suffix = `-${state.serial}`
    const char: any = createBlankChar(() => CHAR_ID)
    char.name = 'Rchar'
    Object.assign(char, clone(spec.char ?? {}))
    if (Array.isArray(char.modules)) char.modules = char.modules.map((id: string) => id + suffix)
    const modules = (spec.modules ?? []).map((m) => ({ ...clone(m), id: m.id + suffix }))
    const enabledModules = (spec.enabledModules ?? []).map((id) => id + suffix)
    const dbExtra = clone(spec.db ?? {})
    const overrides = { characters: [char, makeGroup(spec.group)], modules, enabledModules, ...dbExtra, ...clone(spec.settings ?? {}) }
    // 원본 DB(DBState.db)를 채우고, 이 프로젝트 쪽 설정·CBS 도 같은 값으로 맞춘다.
    await h.setSettings(overrides)
    await seedInlays(spec.inlays ?? {})
    state.plain = clone(dbm.getDatabase())

    // 선택이 바뀌면 원본의 $effect 가 resetAssetsCache 를 부른다(reference/src/ts/parser/parser.svelte.ts:467-481).
    // 먼저 그룹을 고르고(아무것도 하지 않는다), 캐릭터 0 을 고른다. 원본 $effect 가 돌았는지는 getModuleAssets 를 부른 횟수로 본다(부르는 쪽 함수는 그대로 실행된다).
    const spy = vi.spyOn(modMod, 'getModuleAssets')
    stores.selectedCharID.set(1)
    flushSync()
    const before = spy.mock.calls.length
    stores.selectedCharID.set(0)
    flushSync()
    state.effectRuns = spy.mock.calls.length - before
    spy.mockRestore()
    if (state.effectRuns < 1) {
      throw new Error('캐릭터 선택이 바뀐 뒤 원본의 $effect 가 돌지 않았다(원본 resetAssetsCache 를 직접 부르지 않는다)')
    }
    // 이 프로젝트 쪽: 원본 $effect 와 같은 때에 같은 배열로 부른다. 그룹을 고를 때는 부르지 않는다(원본은 type 이 character 가 아니면 돌아간다).
    const c0 = state.plain.characters[0]
    h.renderer.resetAssetsCache(h.ctx.clientInfo.language, c0.additionalAssets ?? [], c0.emotionImages ?? [], projectGetModuleAssets(state.plain))
  }

  async function argsOf(kind: ArgKind): Promise<{ orig: any; proj: any }> {
    const origChars = dbm.getDatabase().characters
    const c0 = state.plain.characters[0]
    switch (kind) {
      case 'object':
        return { orig: origChars[0], proj: c0 }
      case 'id':
        return { orig: CHAR_ID, proj: CHAR_ID }
      case 'unknownId':
        return { orig: 'no-such-chaid', proj: 'no-such-chaid' }
      case 'simple': {
        const mk = () => ({
          type: 'simple',
          additionalAssets: clone(c0.additionalAssets),
          customscript: clone(c0.customscript),
          chaId: c0.chaId,
          virtualscript: c0.virtualscript,
          emotionImages: clone(c0.emotionImages),
          triggerscript: [],
        })
        return { orig: mk(), proj: mk() }
      }
      case 'simpleOther': {
        const mk = () => ({
          type: 'simple',
          additionalAssets: [['otherpic', 'assets/none-in-store.png', 'png'], ['smile', 'assets/none-in-store-2.png', 'png']],
          customscript: [],
          chaId: OTHER_CHAR_ID,
          emotionImages: [['happy', 'assets/none-in-store-3.png']],
          triggerscript: [],
        })
        return { orig: mk(), proj: mk() }
      }
      case 'other': {
        const mk = () => {
          const o: any = createBlankChar(() => OTHER_CHAR_ID)
          o.name = 'Rother'
          o.additionalAssets = [['otherpic', 'assets/none-in-store.png', 'png'], ['smile', 'assets/none-in-store-2.png', 'png']]
          o.emotionImages = [['happy', 'assets/none-in-store-3.png']]
          return o
        }
        return { orig: mk(), proj: mk() }
      }
      case 'group':
        return { orig: origChars[1], proj: state.plain.characters[1] }
      case 'none':
        return { orig: null, proj: null }
    }
  }

  async function parseWith(data: string, origArg: any, projArg: any, mode: RenderMode = 'normal', chatID?: number): Promise<Pair> {
    state.lastCall = { origConsoleErrors: [], projLuaErrors: [] }
    try {
      counters.orig = 0
      parityIds.reset()
      state.phase = 'orig'
      const orig = await h.original.ParseMarkdown(data, origArg, mode, chatID)
      counters.proj = 0
      parityIds.reset()
      state.phase = 'proj'
      const proj = await h.renderer.parseMarkdown(ctx, data, projArg, mode, chatID)
      return { orig, proj }
    } finally {
      state.phase = null
    }
  }

  return {
    store,
    get effectRuns() {
      return state.effectRuns
    },
    get plain() {
      return state.plain
    },
    consoleErrors,
    isolatedConsoleErrors,
    get lastCall() {
      return state.lastCall
    },
    setWorld,
    async parse(data, arg = 'object', mode = 'normal', chatID) {
      const a = await argsOf(arg)
      return parseWith(data, a.orig, a.proj, mode, chatID)
    },
    parseWith,
    async onboarding(data) {
      const origChar = dbm.getDatabase().characters[0]
      state.lastCall = { origConsoleErrors: [], projLuaErrors: [] }
      try {
        counters.orig = 0
        parityIds.reset()
        state.phase = 'orig'
        const orig = await h.original.parseOnboardingHTML(data, origChar)
        counters.proj = 0
        parityIds.reset()
        state.phase = 'proj'
        const proj = await h.renderer.parseOnboardingHTML(ctx, data, state.plain.characters[0])
        return { orig, proj }
      } finally {
        state.phase = null
      }
    },
    argsOf,
    restore() {
      errSpy.mockRestore()
      unsubGui()
      g.fetch = savedFetch
      if (savedCreateObjectURL === undefined) delete g.URL.createObjectURL
      else g.URL.createObjectURL = savedCreateObjectURL
    },
  }
}
