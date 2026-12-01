// 채팅 보내기 교차 확인의 원본 쪽. reference/src/ts/process/index.svelte.ts 의 sendChat 을 그대로 실행한다.
// sendChat 과 그 안에서 불리는 원본 처리 함수(CBS, 로어북, 정규식, 토크나이저, 프롬프트 조립, AI 요청, 기억, 트리거, Lua)는 가짜로 바꾸지 않는다.
// 가짜로 바꾸는 것: 전역 fetch(바깥 서버), 시각, 식별자, 난수, 알림·입력창(alert.ts 의 함수), 서버 로그인 확인.
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { vi } from 'vitest'
import { get } from 'svelte/store'
import { installNet } from './llmCoreNet'
import { MemoryAssetStore } from './assetStore'
import { clearOriginalVectorStore } from './memoryWorld'
import { prepareOriginalDb } from './originalDb'
import { tokenizerFetch } from './tokenizerLibs'
import { withoutBrowserGlobals } from './luaUi'
import { changeLog, CHAT_FIXED_NOW, fixWorld, installBrowserAudioFake, installNotificationFake, makeAbort, makeDialogFake, plain, quietly, settleWait, wrapResponders } from './chatWorld'
import type { AudioEvent, ChatOutcome, ChatScenario } from './chatWorld'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')

// 원본이 fetch('/lua/json.lua') 로 읽는 Lua 보조 파일. 바깥 서버 요청이 아니라 reference/public/lua 의 파일이다.
async function luaFileFetch(input: any): Promise<Response> {
  const url = typeof input === 'string' ? input : String(input?.url ?? input)
  const name = url.slice('/lua/'.length)
  return new Response(new Uint8Array(readFileSync(path.join(root, 'reference', 'public', 'lua', name))), { status: 200 })
}

// 토크나이저 데이터 파일(fetch('/token/...'))과 Lua 보조 파일(fetch('/lua/...'))은 바깥 서버 요청이 아니다.
export function tokenizerFileFetch(url: string): ((input: any, init?: any) => Promise<Response>) | null {
  if (url.startsWith('/token/')) return tokenizerFetch
  if (url.startsWith('/lua/')) return luaFileFetch
  return null
}

// 원본 scriptings.ts 는 첫 runScripted 에서 Lua 팩토리를 만든다(모듈 전역). wasmoon 이 happy-dom 의 document 로 경로를 만들다 실패하므로 첫 팩토리를 만드는 동안만 숨기고 예열한다.
let luaWarm = false
async function warmOriginalLua(): Promise<void> {
  if (luaWarm) return
  luaWarm = true
  const scriptings: any = await import('src/ts/process/scriptings')
  // 이때의 fetch 는 setup 의 가짜(wasm 파일을 프로젝트 루트에서 준다)이고, /lua/ 파일만 reference/public/lua 에서 준다.
  const base = globalThis.fetch
  globalThis.fetch = (async (input: any, init?: any) => {
    const url = typeof input === 'string' ? input : String(input?.url ?? input)
    return url.startsWith('/lua/') ? luaFileFetch(input) : base(input, init)
  }) as any
  try {
    await withoutBrowserGlobals(async () => {
      await scriptings.runScripted('x=1', { mode: 'parity_warmup' })
    })
  } finally {
    globalThis.fetch = base
  }
}

// 원본 alert.ts 의 함수를 같은 가짜로 바꾼다(원본 알림창은 화면이 답을 넣는데 화면이 없다).
export async function installOriginalDialogFake(answers: string[]) {
  const alertMod: any = await import('src/ts/alert')
  const fake = makeDialogFake(answers)
  const spies = Object.entries(fake.methods).map(([name, impl]) => vi.spyOn(alertMod, name).mockImplementation(impl as any))
  return { fake, restore: () => spies.forEach((s) => s.mockRestore()) }
}

export async function runOriginalChat(sc: ChatScenario): Promise<ChatOutcome> {
  const indexMod: any = await import('src/ts/process/index.svelte')
  const stores: any = await import('src/ts/stores.svelte')
  const dbMod: any = await import('src/ts/storage/database.svelte')
  const nodeStorageMod: any = await import('src/ts/storage/nodeStorage')
  const modulesMod: any = await import('src/ts/process/modules')
  const pluginsMod: any = await import('src/ts/plugins/plugins.svelte')

  // 원본 modules.ts 의 모듈 전역 캐시(lastModules)가 앞선 사례에서 남지 않게 원본의 refreshModules 를 부른다.
  modulesMod.refreshModules()

  // 원본 strongBan 은 결과를 localStorage 에 저장해 다음 호출에 돌려준다. 사례마다 빈 저장소에서 시작한다.
  for (let i = localStorage.length - 1; i >= 0; i--) {
    const key = localStorage.key(i)
    if (key !== null && key.startsWith('strongBan_')) localStorage.removeItem(key)
  }
  await clearOriginalVectorStore()
  const db = await prepareOriginalDb({ ...structuredClone(sc.db), aiModel: sc.model })
  const inlayMod: any = await import('src/ts/process/files/inlays')
  for (const [id, asset] of Object.entries(sc.inlays ?? {})) await inlayMod.setInlayAsset(id, structuredClone(asset))
  const { controller, signal } = makeAbort(sc)
  if (JSON.stringify(sc.db).includes('triggerlua')) await warmOriginalLua()
  const net = installNet(wrapResponders(sc, controller), tokenizerFileFetch)
  const restoreWorld = fixWorld(CHAT_FIXED_NOW)
  const dialog = await installOriginalDialogFake(sc.answers ?? [])
  // 원본 NodeStorage.getProxyAuth 는 서버 로그인 확인이다. 바깥 세계의 인증이라 정해 둔 값을 돌려준다.
  const nodeStorageProto = nodeStorageMod.NodeStorage.prototype
  const savedProxyAuth = nodeStorageProto.getProxyAuth
  nodeStorageProto.getProxyAuth = async () => 'parity-proxy-auth'

  // 플러그인이 등록하는 공급자·채팅 출력 리스너를 원본 pluginV2 에 넣는다(끝나면 뺀다). 소리 장치와 브라우저 알림은 바깥 세계라 기록하는 가짜로 바꾼다.
  const pluginLog: unknown[] = []
  const providers = sc.providers?.(pluginLog) ?? {}
  const listener = sc.chatOutputListener?.(pluginLog)
  for (const [k, f] of Object.entries(providers)) pluginsMod.pluginV2.providers.set(k, f)
  if (listener) pluginsMod.pluginV2.chatOutput.add(listener)
  const audio: AudioEvent[] = []
  const notifications: { title: string; body: string | undefined }[] = []
  // 에셋 파일이 있으면 원본의 저장소(forageStorage)에 넣는다(끝나면 원래대로)
  const forageApi: any = sc.assetFiles ? await import('src/ts/globalApi.svelte') : null
  const savedRealStorage = forageApi?.forageStorage.realStorage
  const savedIsAccount = forageApi?.forageStorage.isAccount
  if (forageApi) {
    const store = new MemoryAssetStore()
    for (const [k, v] of Object.entries(sc.assetFiles!)) store.map.set(k, new Uint8Array(v))
    forageApi.forageStorage.realStorage = store.asForage()
    forageApi.forageStorage.isAccount = false
  }
  const v3Mod: any = sc.pluginModels ? await import('src/ts/plugins/apiV3/v3.svelte') : null
  const addedModels = (sc.pluginModels ?? []).map((m) => structuredClone(m))
  for (const m of addedModels) v3Mod.customV3ProviderMetaStore.push(m)
  const restoreAudio = installBrowserAudioFake(audio)
  const restoreNotification = installNotificationFake(notifications)

  stores.selectedCharID.set(sc.db.selectedCharID ?? 0)
  stores.CharEmotion.set({})
  indexMod.doingChat.set(sc.startDoing ?? false)
  indexMod.chatProcessStage.set(0)
  const stageLog = changeLog<number>(0)
  const doingLog = changeLog<boolean>(sc.startDoing ?? false)
  const unsubStage = indexMod.chatProcessStage.subscribe((v: number) => stageLog.push(v))
  const unsubDoing = indexMod.doingChat.subscribe((v: boolean) => doingLog.push(v))

  const out: ChatOutcome = {
    requests: net.requests,
    stages: stageLog.values,
    doing: doingLog.values,
    dialog: dialog.fake.calls,
    db: {},
    previewFormated: undefined,
    previewBody: undefined,
    emotion: undefined,
    leftoverAnswers: 0,
    pluginLog,
    notifications,
    audio,
  }
  try {
    await quietly(async () => {
      try {
        out.result = await indexMod.sendChat(sc.index ?? -1, { ...(sc.arg ?? {}), signal })
      } catch (e) {
        out.thrown = String(e)
        out.thrownStack = (e as any)?.stack
      }
      await settleWait(sc)
    })
  } finally {
    unsubStage()
    unsubDoing()
    for (const id of Object.keys(sc.inlays ?? {})) await inlayMod.removeInlayAsset(id)
    nodeStorageProto.getProxyAuth = savedProxyAuth
    for (const k of Object.keys(providers)) pluginsMod.pluginV2.providers.delete(k)
    if (listener) pluginsMod.pluginV2.chatOutput.delete(listener)
    if (forageApi) {
      forageApi.forageStorage.realStorage = savedRealStorage
      forageApi.forageStorage.isAccount = savedIsAccount
    }
    for (const m of addedModels) {
      const i = v3Mod.customV3ProviderMetaStore.indexOf(m)
      if (i >= 0) v3Mod.customV3ProviderMetaStore.splice(i, 1)
    }
    restoreAudio()
    restoreNotification()
    dialog.restore()
    restoreWorld()
    net.restore()
  }
  const finalDb = dbMod.getDatabase()
  out.db = plain(sc.watchDb ? Object.fromEntries(sc.watchDb.map((k) => [k, finalDb[k] ?? null])) : finalDb)
  // previewFormated, previewBody 는 원본의 모듈 전역이라 앞선 사례의 값이 남는다. 미리보기를 요청한 사례만 비교한다.
  out.previewFormated = sc.arg?.preview ? plain(indexMod.previewFormated) : undefined
  out.previewBody = sc.arg?.previewPrompt ? indexMod.previewBody : undefined
  out.emotion = plain(get(stores.CharEmotion))
  out.leftoverAnswers = dialog.fake.leftover()
  return out
}
