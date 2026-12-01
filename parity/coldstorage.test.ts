// 채팅 보관 교차 확인: 원본(reference/src/ts/process/coldstorage.svelte.ts, coldstorageData.ts)을 실제로 실행해
// 이 프로젝트(src/engine/coldstorage)와 비교한다. 같은 시작 상태와 같은 호출에 대해
// (1) 돌려준 값과 던진 오류, (2) 캐릭터·채팅 데이터에 남은 표시(필드 이름과 값), (3) 저장소에 든 것(키 목록과 풀어서 다시 읽은 내용),
// (4) 뜬 알림과 순서, (5) 로그에 남긴 오류, (6) 저장 인코더 다시 만들기 요청이 같은지 본다.
// 가짜로 바꾸는 것은 바깥 세계뿐이다: 서버 저장소(원본의 realStorage = NodeStorage, helpers/storeNode.ts), 알림창(helpers/ui.ts), 현재 시각(Date 만), 식별자(crypto.randomUUID).
// 원본은 isNodeServer 참(parity/setup.ts)이라 Node 서버판 갈래가 돈다. 계정 갈래(Risu 계정 동기화)와 Tauri·OPFS 갈래는 비교하지 않는다(AGENTS.md).
// 플러그인 저장소(PluginStorageStore)는 이 영역이 아니다. 원본은 진짜 PluginStorageStore 가 비어 있는 상태로 돌고, 이 프로젝트는 아무것도 하지 않는 가짜를 넘긴다.
import { gunzipSync } from 'fflate'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createBlankChar } from '../src/domain/characterLookup'
import { cleanColdStorage as projectClean } from '../src/engine/coldstorage/clean'
import { makeColdData as projectMakeColdData, preLoadChat as projectPreLoadChat } from '../src/engine/coldstorage/archive'
import * as projectData from '../src/engine/coldstorage/data'
import { collectColdStorageBackupPayloads as projectCollect, confirmIncompleteColdStorageOperation as projectConfirm } from '../src/engine/coldstorage/keys'
import { languageFor } from '../src/shared/lang'
import { createColdStorageStore } from '../src/engine/coldstorage/store'
import type { ColdPluginStorage, ColdStorageDeps } from '../src/engine/coldstorage/types'
import type { UserDialog } from '../src/ports/userDialog'
import { parityIds } from './helpers/ids'
import { prepareOriginalDb } from './helpers/originalDb'
import { FakeNodeStorage, decodeColdItems, nodeStorageAsBlobStore } from './helpers/storeNode'
import { alertHistory, installAlertFake, queueAnswer } from './helpers/ui'

const api = await import('src/ts/globalApi.svelte')
const cs = await import('src/ts/process/coldstorage.svelte')
const csd = await import('src/ts/process/coldstorageData')
const dbm = await import('src/ts/storage/database.svelte')

const NOW = 1_800_000_000_000
const DAY = 86_400_000

// ---------------------------------------------------------------- 공통 틀
type Settled<T> = { ok: T } | { err: string }
async function settle<T>(fn: () => Promise<T>): Promise<Settled<T>> {
  try {
    return { ok: await fn() }
  } catch (e) {
    return { err: (typeof e === 'string' ? 'string:' : 'error:') + (e instanceof Error ? e.message : String(e)) }
  }
}

const fmtArg = (x: unknown): string => (typeof x === 'string' ? x : x instanceof Error ? 'Error:' + x.message : JSON.stringify(x))
const fmtArgs = (a: unknown[]) => a.map(fmtArg).join(' | ')
// 로그는 비교에 쓰는 것만 거른다. 날짜 글자는 원본이 지역 형식(toLocaleDateString), 이 프로젝트가 ISO 라서 맞춘다(보고서 deviations).
const KEEP_LOG = /^(Cleaning cold storage|Character .* has not been interacted)/
// 'Cleaning cold storage' 로그의 목록들은 저장소가 항목을 끝난 순서대로 돌려줘서(압축이 비동기) 순서를 무시한다.
const normLog = (s: string) =>
  s
    .replace(/since .*?, moving/, 'since <date>, moving')
    .replace(/\[[^\]]*\]/g, (m) => {
      try {
        return JSON.stringify((JSON.parse(m) as string[]).slice().sort())
      } catch {
        return m
      }
    })

interface AlertRec {
  type: string
  msg: string
}

interface Api {
  makeColdData(): Promise<void>
  preLoadChat(ci: number, chi: number): Promise<void>
  cleanColdStorage(): Promise<void>
  collect(which: 'live' | 'copy'): Promise<unknown>
  confirm(keys: string[], op: 'backup' | 'restore'): Promise<boolean>
  get(key: string): Promise<unknown>
  set(key: string, value: unknown): Promise<boolean>
  list(): Promise<unknown>
  remove(keys: string[]): Promise<void>
}

interface Env {
  api: Api
  storage: FakeNodeStorage
  // 실행 뒤 모은다
  finish(): Promise<{ characters: unknown; store: unknown; alerts: AlertRec[]; errors: string[]; logs: string[]; reload: boolean }>
  startCapture(): void
}

interface Fixture {
  characters: any[]
  coldstorage?: boolean
  pluginCustomStorage?: Record<string, unknown>
}

interface Scenario {
  fixture: () => Fixture
  // 처음부터 저장소에 넣어 둘 항목(양쪽 자기 set 으로 넣는다)
  seed?: [string, unknown][]
  // 저장소에 직접 넣는 바이트(압축이 아닌 것 등)
  raw?: [string, Uint8Array][]
  failSet?: boolean
  failGet?: boolean
  answers?: ('yes' | 'no')[]
  run: (env: Api) => Promise<unknown>
}

function cloneJson<T>(v: T): T {
  return JSON.parse(JSON.stringify(v))
}

let capturedErrors: string[] = []
let capturedLogs: string[] = []
beforeEach(async () => {
  await installAlertFake()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
  parityIds.reset()
  vi.spyOn(globalThis.crypto, 'randomUUID').mockImplementation((() => parityIds.next()) as any)
  api.requiresFullEncoderReload.state = false
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

function pickDb(snapshot: any) {
  return cloneJson({ characters: snapshot.characters, coldstorage: snapshot.coldstorage, pluginCustomStorage: snapshot.pluginCustomStorage, plugins: snapshot.plugins })
}

async function buildOriginal(sc: Scenario): Promise<{ env: Env; start: any }> {
  const storage = new FakeNodeStorage()
  api.forageStorage.realStorage = storage as any
  api.forageStorage.isAccount = false
  const fx = sc.fixture()
  await prepareOriginalDb({
    characters: fx.characters,
    coldstorage: fx.coldstorage ?? true,
    pluginCustomStorage: fx.pluginCustomStorage ?? {},
    plugins: [],
  })
  const start = pickDb(dbm.getDatabase({ snapshot: true }))
  const live = () => dbm.getDatabase()
  const a: Api = {
    makeColdData: () => cs.makeColdData(),
    preLoadChat: (ci, chi) => cs.preLoadChat(ci, chi),
    cleanColdStorage: () => cs.cleanColdStorage(),
    async collect(which) {
      const r = which === 'live' ? await cs.collectColdStorageBackupPayloads() : await cs.collectColdStorageBackupPayloads(cloneJson(pickDb(dbm.getDatabase({ snapshot: true }))) as any)
      return normPayloads(r)
    },
    confirm: (keys, op) => cs.confirmIncompleteColdStorageOperation(live() as any, keys, op),
    get: (k) => cs.getColdStorageItem(k),
    set: (k, v) => cs.setColdStorageItem(k, v),
    list: () => cs.listColdStorageItems(),
    remove: (keys) => cs.removeColdStorageItems(keys),
  }
  let mark = 0
  const errSpy = { calls: [] as string[] }
  const logSpy = { calls: [] as string[] }
  const env: Env = {
    api: a,
    storage,
    startCapture() {
      mark = alertHistory.length
      errSpy.calls.length = 0
      logSpy.calls.length = 0
      vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => void errSpy.calls.push(fmtArgs(args)))
      vi.spyOn(console, 'log').mockImplementation((...args: unknown[]) => void logSpy.calls.push(fmtArgs(args)))
      api.requiresFullEncoderReload.state = false
    },
    async finish() {
      const alerts = alertHistory
        .slice(mark)
        // 확인창에 답을 넣으려고 화면이 넣는 type 'none', msg 'yes' 는 알림이 아니다(helpers/ui.ts)
        .filter((x) => ['wait', 'none', 'error', 'ask'].includes(x.type) && !(x.type === 'none' && x.msg !== ''))
        .map((x) => ({ type: x.type, msg: x.msg }))
      return {
        characters: cloneJson(dbm.getDatabase({ snapshot: true }).characters),
        store: decodeColdItems(storage.map),
        alerts,
        errors: [...errSpy.calls],
        logs: logSpy.calls.filter((l) => KEEP_LOG.test(l)).map(normLog),
        reload: api.requiresFullEncoderReload.state,
      }
    },
  }
  return { env, start }
}

function normPayloads(r: any) {
  return {
    payloads: r.payloads.map((p: any) => ({ key: p.key, backupName: p.backupName, value: p.value, encoded: new TextDecoder().decode(p.encoded) })),
    missingKeys: r.missingKeys,
    invalidKeys: r.invalidKeys,
  }
}

const noPlugin: ColdPluginStorage & { flushed: number } = {
  flushed: 0,
  async load() {},
  needsMigration: () => false,
  async migrate() {},
  async flush() {
    noPlugin.flushed++
  },
  async referencedIds() {
    return []
  },
  protectedIds: () => [],
}

function buildProject(sc: Scenario, start: any): Env {
  const storage = new FakeNodeStorage()
  const blobStore = nodeStorageAsBlobStore(storage)
  const clock = { now: () => NOW }
  const errors: string[] = []
  const logs: string[] = []
  let capture = false
  const logger = {
    debug() {},
    info: (...a: unknown[]) => void (capture && logs.push(fmtArgs(a))),
    warn() {},
    error: (...a: unknown[]) => void (capture && errors.push(fmtArgs(a))),
  }
  const store = createColdStorageStore({ blobStore, clock, logger })
  const alerts: AlertRec[] = []
  const answers = [...(sc.answers ?? [])]
  const dialog = {
    alertWait: (m: string) => void alerts.push({ type: 'wait', msg: m }),
    alertClear: () => void alerts.push({ type: 'none', msg: '' }),
    alertError: (m: string) => void alerts.push({ type: 'error', msg: String(m) }),
    alertConfirm: async (m: string) => {
      alerts.push({ type: 'ask', msg: m })
      return answers.shift() === 'yes'
    },
  } as unknown as UserDialog
  const db = cloneJson(start)
  let reload = false
  const deps: ColdStorageDeps = {
    store,
    clock,
    ids: { uuid: () => parityIds.next() },
    dialog,
    logger,
    getLanguage: () => languageFor('en'),
    pluginStorage: noPlugin,
    requestFullEncoderReload: () => {
      reload = true
    },
    liveDb: db,
  }
  const a: Api = {
    makeColdData: () => projectMakeColdData(deps, db),
    preLoadChat: (ci, chi) => projectPreLoadChat(deps, db, ci, chi),
    cleanColdStorage: () => projectClean(deps, db),
    async collect(which) {
      return normPayloads(await projectCollect(deps, which === 'live' ? db : cloneJson(db)))
    },
    confirm: (keys, op) => projectConfirm(deps, db, keys, op),
    get: (k) => store.get(k),
    set: (k, v) => store.set(k, v),
    list: () => store.list(),
    remove: (keys) => store.remove(keys),
  }
  return {
    api: a,
    storage,
    startCapture() {
      capture = true
      alerts.length = 0
      errors.length = 0
      logs.length = 0
      reload = false
    },
    async finish() {
      return {
        characters: cloneJson(db.characters),
        store: decodeColdItems(storage.map),
        alerts: [...alerts],
        errors: [...errors],
        logs: logs.filter((l) => KEEP_LOG.test(l)).map(normLog),
        reload,
      }
    },
  }
}

function sortErrorRuns(alerts: AlertRec[]): AlertRec[] {
  const out: AlertRec[] = []
  let run: AlertRec[] = []
  const flush = () => {
    out.push(...run.sort((x, y) => (x.msg < y.msg ? -1 : x.msg > y.msg ? 1 : 0)))
    run = []
  }
  for (const a of alerts) {
    if (a.type === 'error') run.push(a)
    else {
      flush()
      out.push(a)
    }
  }
  flush()
  return out
}

// 저장소 목록은 항목이 끝난 순서대로 들어 있어 순서를 무시한다.
function normRet(r: Settled<unknown>): unknown {
  if ('ok' in r && r.ok && typeof r.ok === 'object' && Array.isArray((r.ok as any).items)) {
    return { ok: { ...(r.ok as object), items: [...(r.ok as any).items].sort() } }
  }
  return r
}

// 같은 시나리오를 원본과 이 프로젝트에서 따로 돌려 모든 결과를 비교한다.
async function both(sc: Scenario) {
  const { env: o, start } = await buildOriginal(sc)
  const seedInto = async (env: Env) => {
    for (const [k, v] of sc.seed ?? []) {
      expect(await env.api.set(k, v)).toBe(true)
    }
    for (const [k, v] of sc.raw ?? []) env.storage.map.set('coldstorage/' + k, v)
    env.storage.failSet = sc.failSet ?? false
    env.storage.failGet = sc.failGet ?? false
  }
  await seedInto(o)
  for (const a of sc.answers ?? []) queueAnswer(a)
  o.startCapture()
  parityIds.reset()
  const oRet = await settle(() => sc.run(o.api))
  const oEnd = await o.finish()
  vi.restoreAllMocks()
  vi.spyOn(globalThis.crypto, 'randomUUID').mockImplementation((() => parityIds.next()) as any)

  const p = buildProject(sc, start)
  await seedInto(p)
  p.startCapture()
  parityIds.reset()
  const pRet = await settle(() => sc.run(p.api))
  const pEnd = await p.finish()

  // 원본 alertError(alert.ts:31-32)는 알림창에 넣기 전에 같은 글을 console.error 로도 찍는다. 그것은 알림 구현의 일이라 알림으로 뜬 글과 같은 로그 줄은 뺀다.
  const oErrors = oEnd.errors.filter((e) => !oEnd.alerts.some((a) => a.type === 'error' && a.msg === e))
  // 여러 항목을 동시에 처리하면(5개씩, fflate 의 비동기 압축) 끝나는 순서가 매번 같지 않다. 로그 줄과 연달아 나온 오류 알림은 순서를 무시하고 비교한다.
  expect(normRet(pRet)).toEqual(normRet(oRet))
  expect(pEnd.characters).toEqual(oEnd.characters)
  expect(pEnd.store).toEqual(oEnd.store)
  expect(sortErrorRuns(pEnd.alerts)).toEqual(sortErrorRuns(oEnd.alerts))
  expect([...pEnd.errors].sort()).toEqual([...oErrors].sort())
  expect(pEnd.logs).toEqual(oEnd.logs)
  expect(pEnd.reload).toBe(oEnd.reload)
  return { ret: oRet, end: oEnd, start }
}

// ---------------------------------------------------------------- 시작 데이터
function mkChar(name: string, over: Record<string, unknown> = {}): any {
  const c: any = createBlankChar(() => 'cha-' + name)
  c.name = name
  c.chats = [] as any[]
  return Object.assign(c, over)
}

function mkChat(name: string, times: (number | undefined)[], extra: Record<string, unknown> = {}): any {
  return {
    name,
    message: times.map((t, i) => ({ role: i % 2 ? 'user' : 'char', data: `${name}-m${i}`, ...(t !== undefined ? { time: t } : {}) })),
    note: '',
    localLore: [{ key: 'k-' + name, secondkey: '', insertorder: 100, comment: '', content: 'lore ' + name, mode: 'normal', alwaysActive: false, selective: false }],
    fmIndex: -1,
    hypaV2Data: { chunks: [{ text: 'chunk ' + name, targetId: 't1' }], mainChunks: [], lastMainChunkID: 3 },
    hypaV3Data: { summaries: [{ text: 'sum ' + name, chatMemos: ['m1'], isImportant: false }] },
    scriptstate: { counter: 7 },
    ...extra,
  }
}

const HEADER = projectData.coldStorageHeader

function fullFixture(): Fixture {
  const old = NOW - 30 * DAY
  const recent = NOW - 1 * DAY
  return {
    characters: [
      // 0: 오래된 캐릭터. 캐릭터째 보관한다. 이미 보관된 채팅의 키를 coldStoragedChats 에 모은다.
      mkChar('Old', {
        lastInteraction: NOW - 20 * DAY,
        chatPage: 1,
        chats: [mkChat('o0', [old, old, old, old, old]), mkChat('o1', [old], { message: [{ role: 'char', data: HEADER + 'pre-cold-1', time: old }] }), mkChat('o2', [old, old])],
      }),
      // 1: 최근 캐릭터. 채팅마다 조건이 다르다.
      mkChar('Recent', {
        lastInteraction: recent,
        chats: [
          mkChat('r-old5', [old, old, old, old, old]), // 보관
          mkChat('r-mixed', [old, old, old, recent, old]), // 최근 메시지가 있어 보관하지 않음
          mkChat('r-small', [old, old, old]), // 4개 미만
          mkChat('r-cold', [old], { message: [{ role: 'char', data: HEADER + 'pre-cold-2', time: old }] }), // 이미 보관됨
          mkChat('r-notime', [undefined, undefined, undefined, undefined]), // 시간 없음 -> 0 으로 본다
          mkChat('r-lastdate', [old, old, old, old], { lastDate: recent }), // lastDate 가 최근
          mkChat('r-zero', [0, 0, 0, 0, 0]), // time 0 은 건너뛴다
        ],
      }),
      // 2: lastInteraction 없음(지금으로 본다)
      mkChar('NoInteraction', { chats: [mkChat('n-old', [old, old, old, old])] }),
      // 3: 이미 보관된 캐릭터
      mkChar('AlreadyCold', { coldstorage: 'char-cold-key', coldStoragedChats: ['x1'], lastInteraction: old, chats: [mkChat('a0', [old, old, old, old])] }),
      // 4~6: 경계와 일괄 처리(5개씩 묶는다)
      mkChar('Edge1', { lastInteraction: NOW - 10 * DAY - 1, chats: [mkChat('e1', [old])] }), // 10일보다 1 오래됨: 보관
      mkChar('Edge2', { lastInteraction: NOW - 10 * DAY, chats: [mkChat('e2', [old])] }), // 정확히 10일: 보관하지 않음
      mkChar('Edge3', { lastInteraction: NOW - 10 * DAY + 1, chats: [mkChat('e3', [old])] }),
      mkChar('Batch7', { lastInteraction: old, chats: [mkChat('b7', [old])] }),
    ],
  }
}

// ---------------------------------------------------------------- 보관(makeColdData)
describe('makeColdData', () => {
  it('설정이 꺼져 있으면 아무것도 하지 않는다', async () => {
    const r = await both({ fixture: () => ({ ...fullFixture(), coldstorage: false }), run: (a) => a.makeColdData() })
    expect(r.end.store).toEqual({})
    expect(r.end.alerts).toEqual([])
    expect(r.end.reload).toBe(false)
  })

  it('캐릭터와 채팅을 보관한다(알림, 표시, 저장소, 다시 만들기 요청)', async () => {
    const r = await both({ fixture: fullFixture, run: (a) => a.makeColdData() })
    expect(r.end.reload).toBe(true)
    // 원본이 실제로 보관을 했는지(비교가 비어 있지 않은지)
    const chars: any[] = r.end.characters as any[]
    expect(chars[0].coldstorage).toBeTypeOf('string')
    expect(chars[0].coldStoragedChats).toEqual(['pre-cold-1'])
    expect(chars[1].chats[0].message[0].data.startsWith(HEADER)).toBe(true)
    expect(Object.keys(r.end.store as object).length).toBeGreaterThanOrEqual(5)
    // 알림: 캐릭터 단계(8개 -> 5개, 3개), 채팅 단계, 마지막 지우기
    expect(r.end.alerts.map((a) => a.type)).toContain('wait')
    expect(r.end.alerts.at(-1)).toEqual({ type: 'none', msg: '' })
  })

  it('쓰기가 실패하면 원본 데이터를 그대로 둔다(캐릭터 로그, 채팅 알림)', async () => {
    const r = await both({ fixture: fullFixture, failSet: true, run: (a) => a.makeColdData() })
    expect(r.end.reload).toBe(false)
    expect(r.end.store).toEqual({})
    expect(r.end.alerts.some((a) => a.type === 'error')).toBe(true)
    expect(r.end.errors.length).toBeGreaterThan(0)
  })

  it('쓴 것을 읽지 못하면(검증 실패) 원본 데이터를 그대로 둔다', async () => {
    const r = await both({ fixture: fullFixture, failGet: true, run: (a) => a.makeColdData() })
    expect(r.end.reload).toBe(false)
    expect(r.end.alerts.some((a) => a.type === 'error')).toBe(true)
  })

  it('캐릭터가 없으면 알림 없이 끝난다', async () => {
    await both({ fixture: () => ({ characters: [] }), run: (a) => a.makeColdData() })
  })

  it('두 번 부르면 두 번째는 바뀌는 것이 없다', async () => {
    await both({
      fixture: fullFixture,
      run: async (a) => {
        await a.makeColdData()
        await a.makeColdData()
      },
    })
  })
})

// ---------------------------------------------------------------- 불러오기(preLoadChat)
describe('preLoadChat', () => {
  const coldFixture = (): Fixture => ({
    characters: [
      mkChar('P', {
        chats: [
          mkChat('arr', [1], { message: [{ role: 'char', data: HEADER + 'k-arr', time: 1 }] }),
          mkChat('obj', [1], { message: [{ role: 'char', data: HEADER + 'k-obj', time: 1 }] }),
          mkChat('partial', [1], { message: [{ role: 'char', data: HEADER + 'k-part', time: 1 }] }),
          mkChat('missing', [1], { message: [{ role: 'char', data: HEADER + 'k-gone', time: 1 }] }),
          mkChat('corrupt', [1], { message: [{ role: 'char', data: HEADER + 'k-bad', time: 1 }] }),
          mkChat('charonly', [1], { message: [{ role: 'char', data: HEADER + 'k-char', time: 1 }] }),
          mkChat('nullval', [1], { message: [{ role: 'char', data: HEADER + 'k-null', time: 1 }] }),
          mkChat('plain', [1, 2, 3]),
        ],
      }),
    ],
  })
  const seed: [string, unknown][] = [
    ['k-arr', [{ role: 'user', data: 'a', time: 5 }, { role: 'char', data: 'b' }]],
    ['k-obj', { message: [{ role: 'user', data: 'o', time: 9 }], hypaV2Data: { chunks: [], mainChunks: [], lastMainChunkID: 9 }, hypaV3Data: { summaries: [] }, scriptstate: { z: 1 }, localLore: [{ key: 'q' }] }],
    ['k-part', { message: [{ role: 'user', data: 'only message' }] }],
    ['k-char', { character: { name: 'not a chat' } }],
    ['k-null', null],
  ]
  const raw: [string, Uint8Array][] = [['k-bad', new Uint8Array([1, 2, 3, 4, 5])]]

  for (let i = 0; i < 8; i++) {
    const names = ['배열로 보관된 채팅', '객체로 보관된 채팅', '일부 필드만 있는 보관', '저장소에 없는 보관 표시', '깨진 보관 데이터', 'message 가 없는 보관 데이터(캐릭터용)', 'null 이 보관된 키', '보관되지 않은 채팅']
    it(names[i], async () => {
      const r = await both({ fixture: coldFixture, seed, raw, run: (a) => a.preLoadChat(0, i) })
      const chat = (r.end.characters as any[])[0].chats[i]
      if (i === 7) expect(chat.message).toHaveLength(3)
      else expect(chat.message[0].data.startsWith(HEADER)).toBe(false)
      if (i === 3 || i === 4 || i === 5 || i === 6) {
        expect(chat.message[0].data).toMatch(/^\[Cold storage data could not be loaded\. Key: k-/)
        expect(r.end.errors.length).toBe(1)
      }
    })
  }

  it('없는 캐릭터·채팅 번호는 아무것도 하지 않는다', async () => {
    await both({
      fixture: coldFixture,
      seed,
      raw,
      run: async (a) => {
        await a.preLoadChat(5, 0)
        await a.preLoadChat(0, 99)
        await a.preLoadChat(-1, -1)
      },
    })
  })

  it('보관 -> 불러오기 왕복', async () => {
    const r = await both({
      fixture: fullFixture,
      run: async (a) => {
        await a.makeColdData()
        for (let i = 0; i < 7; i++) await a.preLoadChat(1, i)
      },
    })
    expect((r.end.characters as any[])[1].chats[0].message[0].data).toBe('r-old5-m0')
  })

  it('보관된 캐릭터의 채팅(한 개짜리 껍데기)은 그대로 둔다', async () => {
    await both({
      fixture: fullFixture,
      run: async (a) => {
        await a.makeColdData()
        await a.preLoadChat(0, 0)
        await a.preLoadChat(3, 0)
      },
    })
  })
})

// ---------------------------------------------------------------- 저장소 한 건 읽고 쓰기
describe('저장소 항목(get, set, list, remove)', () => {
  const empty = (): Fixture => ({ characters: [] })

  it('없는 키는 null', async () => {
    await both({ fixture: empty, run: async (a) => ({ get: await a.get('nope'), list: await a.list() }) })
  })

  const values: [string, unknown][] = [
    ['객체', { message: [1, 2, 3], nested: { a: 'b' } }],
    ['배열', [{ role: 'user', data: 'x' }]],
    ['글', 'hello 안녕'],
    ['숫자', 42],
    ['참', true],
    ['거짓', false],
    ['null', null],
    ['빈 객체', {}],
    ['빈 글', ''],
    ['긴 글', 'abc'.repeat(50000)],
    ['undefined(JSON 이 없는 값은 null 로 저장한다)', undefined],
  ]
  for (const [label, v] of values) {
    it(`쓰고 읽기: ${label}`, async () => {
      await both({
        fixture: empty,
        run: async (a) => {
          const ok = await a.set('key1', v)
          return { ok, back: await a.get('key1'), list: await a.list() }
        },
      })
    })
  }

  it('덮어쓰기와 여러 키 목록', async () => {
    await both({
      fixture: empty,
      run: async (a) => {
        await a.set('b', 1)
        await a.set('a', 2)
        await a.set('b', 3)
        return { b: await a.get('b'), a: await a.get('a'), list: await a.list() }
      },
    })
  })

  it('저장소가 쓰기를 거부하면 false 와 오류 로그', async () => {
    const r = await both({ fixture: empty, failSet: true, run: async (a) => a.set('k', { x: 1 }) })
    expect(r.ret).toEqual({ ok: false })
    expect(r.end.errors).toEqual(['Cold storage node write failed: | Error:set failed'])
  })

  it('JSON 으로 바꿀 수 없는 값은 false 와 오류 로그(원본 compressColdStorageValue)', async () => {
    const circular: any = {}
    circular.self = circular
    const r = await both({ fixture: empty, run: async (a) => a.set('k', circular) })
    expect(r.ret).toEqual({ ok: false })
    expect(r.end.errors).toHaveLength(1)
    expect(r.end.errors[0].startsWith('Cold storage compression failed:')).toBe(true)
  })

  it('저장소가 읽기를 거부하면 null', async () => {
    await both({ fixture: empty, seed: [['k', { a: 1 }]], failGet: true, run: async (a) => a.get('k') })
  })

  it('압축이 아닌 바이트는 null', async () => {
    await both({ fixture: empty, raw: [['k', new Uint8Array([1, 2, 3])]], run: async (a) => a.get('k') })
  })

  it('빈 바이트는 null', async () => {
    await both({ fixture: empty, raw: [['k', new Uint8Array(0)]], run: async (a) => a.get('k') })
  })

  it('압축은 풀리지만 JSON 이 아니면 null', async () => {
    const { gzipSync } = await import('fflate')
    await both({ fixture: empty, raw: [['k', gzipSync(new TextEncoder().encode('not json {'))]], run: async (a) => a.get('k') })
  })

  it('목록은 coldstorage/ 로 시작하는 키만, 접두사를 떼고 돌려준다', async () => {
    const r = await both({
      fixture: empty,
      seed: [['one', 1], ['two', 2]],
      run: async (a) => a.list(),
    })
    expect((r.ret as any).ok.items.sort()).toEqual(['one', 'two'])
  })

  it('지우기: 여러 키, 없는 키, 빈 배열', async () => {
    await both({
      fixture: empty,
      seed: [['a', 1], ['b', 2], ['c', 3]],
      run: async (a) => {
        await a.remove(['a', 'nope'])
        await a.remove([])
        return await a.list()
      },
    })
  })

  it('저장되는 바이트: 머리의 시각 4바이트만 빼고 같다. 이 프로젝트는 시계의 시각을 적는다', async () => {
    const { env: o } = await buildOriginal({ fixture: empty, run: async () => null })
    await o.api.set('k', { message: [{ role: 'user', data: 'x'.repeat(200) }] })
    const ob = new Uint8Array(o.storage.map.get('coldstorage/k')!)
    const p = buildProject({ fixture: empty, run: async () => null }, { characters: [] })
    await p.api.set('k', { message: [{ role: 'user', data: 'x'.repeat(200) }] })
    const pb = new Uint8Array(p.storage.map.get('coldstorage/k')!)
    // gzip 머리: 1f 8b 08 | 플래그 | 시각 4바이트 | ...
    expect([...pb.slice(0, 4)]).toEqual([...ob.slice(0, 4)])
    expect([...pb.slice(8)]).toEqual([...ob.slice(8)])
    expect(new DataView(pb.buffer, pb.byteOffset).getUint32(4, true)).toBe(Math.floor(NOW / 1000))
    expect(JSON.parse(new TextDecoder().decode(gunzipSync(pb)))).toEqual(JSON.parse(new TextDecoder().decode(gunzipSync(ob))))
  })
})

// ---------------------------------------------------------------- 정리(cleanColdStorage)
describe('cleanColdStorage', () => {
  const refFixture = (): Fixture => ({
    characters: [
      mkChar('C1', { coldstorage: 'used-char', coldStoragedChats: ['used-chat-a'], chats: [] }),
      mkChar('C2', { chats: [mkChat('x', [1], { message: [{ role: 'char', data: HEADER + 'used-chat-b', time: 1 }] }), mkChat('y', [1, 2])] }),
    ],
    pluginCustomStorage: { _coldplugin: { p1: 'used-plugin' } },
  })
  const seed: [string, unknown][] = [
    ['used-char', { character: {} }],
    ['used-chat-a', { message: [] }],
    ['used-chat-b', [1]],
    ['used-plugin', null],
    ['unused-1', { message: [] }],
    ['unused-2', 5],
  ]

  it('쓰이지 않는 항목만 지운다', async () => {
    const r = await both({ fixture: refFixture, seed, run: async (a) => (await a.cleanColdStorage(), a.list()) })
    expect((r.ret as any).ok.items.sort()).toEqual(['used-char', 'used-chat-a', 'used-chat-b', 'used-plugin'])
    expect(r.end.alerts).toEqual([{ type: 'none', msg: '' }])
    expect(r.end.logs).toHaveLength(1)
  })

  it('저장소가 비어 있어도 알림을 지운다', async () => {
    await both({ fixture: refFixture, run: (a) => a.cleanColdStorage() })
  })

  it('쓰이는 것이 없으면 전부 지운다', async () => {
    const r = await both({ fixture: () => ({ characters: [] }), seed, run: async (a) => (await a.cleanColdStorage(), a.list()) })
    expect((r.ret as any).ok.items).toEqual([])
  })

  it('보관 뒤 정리하면 보관 항목이 남는다', async () => {
    const r = await both({
      fixture: fullFixture,
      seed: [['stray', { message: [] }]],
      run: async (a) => {
        await a.makeColdData()
        await a.cleanColdStorage()
        return await a.list()
      },
    })
    expect((r.ret as any).ok.items).not.toContain('stray')
  })
})

// ---------------------------------------------------------------- 백업 모으기와 확인
describe('collectColdStorageBackupPayloads, confirmIncompleteColdStorageOperation', () => {
  const refFixture = (): Fixture => ({
    characters: [
      mkChar('Alice', { coldstorage: 'k-char', coldStoragedChats: ['k-chat1'], chats: [] }),
      mkChar('', { chaId: 'cha-noname', chats: [mkChat('x', [1], { message: [{ role: 'char', data: HEADER + 'k-missing', time: 1 }] })] }),
      mkChar('  Bob  ', { chats: [mkChat('y', [1], { message: [{ role: 'char', data: HEADER + 'k-invalid', time: 1 }] }), mkChat('z', [1], { message: [{ role: 'char', data: HEADER + 'k-falsy', time: 1 }] })] }),
    ],
    pluginCustomStorage: { _coldplugin: { p: 'k-legacy', q: 'k-legacy2' } },
  })
  const seed: [string, unknown][] = [
    ['k-char', { character: { name: 'Alice' } }],
    ['k-chat1', { message: [{ role: 'user', data: 'hi' }] }],
    ['k-invalid', 'a string'],
    ['k-falsy', 0],
    ['k-legacy', null],
    ['k-legacy2', { any: 'json' }],
  ]

  for (const which of ['live', 'copy'] as const) {
    it(`백업 모으기(${which})`, async () => {
      const r = await both({ fixture: refFixture, seed, run: (a) => a.collect(which) })
      const v: any = (r.ret as any).ok
      expect(v.missingKeys.sort()).toEqual(['k-falsy', 'k-missing'])
      expect(v.invalidKeys).toEqual(['k-invalid'])
      expect(v.payloads.map((p: any) => p.key).sort()).toEqual(['k-char', 'k-chat1', 'k-legacy', 'k-legacy2'])
    })
  }

  it('백업 모으기: 저장소가 읽기를 거부하면 전부 missing', async () => {
    await both({ fixture: refFixture, seed, failGet: true, run: (a) => a.collect('copy') })
  })

  it('백업 모으기: 보관된 것이 없으면 빈 결과', async () => {
    await both({ fixture: () => ({ characters: [mkChar('Plain', { chats: [mkChat('p', [1, 2])] })] }), run: (a) => a.collect('live') })
  })

  it('확인: 빠진 키가 없으면 묻지 않고 참', async () => {
    const r = await both({ fixture: refFixture, run: (a) => a.confirm([], 'backup') })
    expect(r.ret).toEqual({ ok: true })
    expect(r.end.alerts).toEqual([])
  })

  for (const op of ['backup', 'restore'] as const) {
    for (const ans of ['yes', 'no'] as const) {
      it(`확인(${op}, 답 ${ans}): 캐릭터 이름, 이름이 없는 캐릭터, 연결되지 않은 키, 중복 키`, async () => {
        const r = await both({
          fixture: refFixture,
          answers: [ans],
          run: (a) => a.confirm(['k-char', 'k-missing', 'k-missing', 'k-invalid', 'not-linked'], op),
        })
        expect(r.ret).toEqual({ ok: ans === 'yes' })
        expect(r.end.alerts).toHaveLength(1)
        expect(r.end.alerts[0].type).toBe('ask')
      })
    }
  }

  it('확인: 연결된 캐릭터가 없으면 이름 자리가 비어 있다', async () => {
    await both({ fixture: refFixture, answers: ['yes'], run: (a) => a.confirm(['zzz'], 'backup') })
  })
})

// ---------------------------------------------------------------- 순수 함수(coldstorageData.ts)
describe('coldstorageData 순수 함수', () => {
  it('coldStorageHeader', () => {
    expect(projectData.coldStorageHeader).toBe(csd.coldStorageHeader)
  })

  const UUID = '123e4567-e89b-12d3-a456-426614174000'
  const names = [UUID + '.json', 'coldstorage_' + UUID + '.json', 'coldstorage/' + UUID + '.json', 'coldstorageX' + UUID + '.json', UUID.toUpperCase() + '.json', UUID + '.JSON', UUID, 'x' + UUID + '.json', '', 'coldstorage_.json', UUID.slice(1) + '.json']
  for (const n of names) {
    it(`getColdStorageBackupKey ${JSON.stringify(n)}`, () => {
      expect(projectData.getColdStorageBackupKey(n)).toBe(csd.getColdStorageBackupKey(n))
    })
  }

  it('getColdStorageBackupName', () => {
    for (const k of ['a', '', UUID]) expect(projectData.getColdStorageBackupName(k)).toBe(csd.getColdStorageBackupName(k))
  })

  const datas: unknown[] = [[], [1], { character: 1 }, { message: [] }, { other: 1 }, {}, null, undefined, 0, 'x', true, { character: null }, Object.create(null)]
  datas.forEach((d, i) => {
    it(`isColdStorageBackupData, isValidColdStorageItem 사례 ${i}`, () => {
      expect(projectData.isColdStorageBackupData(d)).toBe(csd.isColdStorageBackupData(d))
      expect(projectData.isValidColdStorageItem(d, false)).toBe(csd.isValidColdStorageItem(d, false))
      expect(projectData.isValidColdStorageItem(d, true)).toBe(csd.isValidColdStorageItem(d, true))
    })
  })

  const dbs: any[] = [
    null,
    undefined,
    {},
    { pluginCustomStorage: {} },
    { pluginCustomStorage: { _coldplugin: null } },
    { pluginCustomStorage: { _coldplugin: 'x' } },
    { pluginCustomStorage: { _coldplugin: { a: 'k1', b: 5, c: 'k2' } } },
    { pluginCustomStorage: { _coldpluginIndex: 'idx' } },
    { pluginCustomStorage: { _coldpluginIndex: 7 } },
    { characters: [null, undefined, { coldstorage: 'c1', coldStoragedChats: ['a', 'b'], chats: [] }, { chats: [{ message: [{ data: HEADER + 'h1' }] }, { message: [] }, {}, { message: [{ data: 'plain' }] }] }, { name: ' N ', chaId: 'id', coldstorage: 'c1' }] },
    { characters: [{ coldstorage: 'dup', chats: [{ message: [{ data: HEADER + 'dup' }] }] }], pluginCustomStorage: { _coldplugin: { a: 'dup' }, _coldpluginIndex: 'dup' } },
  ]
  dbs.forEach((db, i) => {
    it(`listPluginStorageColdKeys, getPluginStorageIndexPointer, listColdDataKeysFromDb 사례 ${i}`, () => {
      expect(projectData.listPluginStorageColdKeys(db)).toEqual(csd.listPluginStorageColdKeys(db))
      expect(projectData.getPluginStorageIndexPointer(db)).toEqual(csd.getPluginStorageIndexPointer(db))
      expect(projectData.listColdDataKeysFromDb(db)).toEqual(csd.listColdDataKeysFromDb(db))
      for (const keys of [[], ['c1'], ['a', 'zzz'], ['h1', 'dup', 'c1', 'x']]) {
        expect(projectData.getColdStorageAffectedCharacters(db, keys)).toEqual(csd.getColdStorageAffectedCharacters(db, keys))
        expect(projectData.getColdStorageAffectedCharacters(db, new Set(keys))).toEqual(csd.getColdStorageAffectedCharacters(db, new Set(keys)))
      }
    })
  })

  const payloads: unknown[] = [
    null,
    1,
    { character: null },
    { character: 'x' },
    { character: { image: 'old', emotionImages: [['e', 'old'], ['f', 'keep']], additionalAssets: [['a', 'old', 'png']] } },
    { character: { type: 'group', image: 'old', additionalAssets: [['a', 'old']] } },
    { character: { image: undefined } },
    { message: [] },
    { character: { image: 'old' }, extra: 1 },
  ]
  payloads.forEach((d, i) => {
    it(`replaceColdStoragePayloadResources 사례 ${i}(원본 데이터는 바꾸지 않는다)`, () => {
      const rep = { old: 'new', other: 'o' }
      const a = structuredClone(d)
      const b = structuredClone(d)
      const ra = csd.replaceColdStoragePayloadResources(a, rep)
      const rb = projectData.replaceColdStoragePayloadResources(b, rep)
      expect(rb).toEqual(ra)
      expect(b).toEqual(a)
    })
  })
})
