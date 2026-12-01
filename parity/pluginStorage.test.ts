// 플러그인 저장소 교차 확인.
// (1) PluginStorageStore: 원본 reference/src/ts/process/pluginStorageStore.ts 를 그대로 실행해 src/engine/plugin/storage/pluginStorageStore.ts 와 비교한다.
//     같은 시작 상태(저장소 객체, 값을 담는 곳)와 같은 호출 열에 대해 돌려준 값·던진 오류, 값을 담는 곳에 일어난 일(읽기·쓰기·지우기 순서), 저장소 객체(색인 포인터, 예전 형식 값), 남긴 로그, 진행 알림이 같은지 본다.
//     가짜로 바꾸는 것은 바깥 세계뿐이다: 값을 담는 곳(backend), 현재 시각(backend.now), 식별자(backend.newId), 타이머(vi 가짜 타이머).
// (2) SafeLocalStorage, SafeLocalPluginStorage: 원본 reference/src/ts/plugins/pluginSafeClass.ts 와 src/engine/plugin/storage/safeLocalStorage.ts 비교.
//     원본은 브라우저의 localStorage 와 localforage('plugin') 를 쓴다. parity 환경에는 IndexedDB 가 없어 localforage 가 localStorage 드라이버를 쓰므로,
//     드라이버가 값을 글자로 바꾸는 자리만 IndexedDB 처럼 구조화 복제로 바꾼다(helpers/toolsIdbLike.ts, 바깥 세계 가짜).
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  PluginStorageStore as ProjectStore,
  type PluginStorageOptions,
} from '../src/engine/plugin/storage/pluginStorageStore'
import { SafeLocalPluginStorage as ProjectSafePlugin, SafeLocalStorage as ProjectSafeLocal } from '../src/engine/plugin/storage/safeLocalStorage'
import { MemoryBlobStore } from '../src/engine/plugin/storage/memoryBlobStore.testkit'
import { installStructuredCloneStorage } from './helpers/toolsIdbLike'
import { tapConsole } from './helpers/pluginCommon'

const originalMod = await import('src/ts/process/pluginStorageStore')
const originalSafe = await import('src/ts/plugins/pluginSafeClass')

// ---------------------------------------------------------------- 값을 담는 곳과 시각을 흉내 내는 세계

class World {
  now = 1_700_000_000_000
  seq = 0
  items = new Map<string, unknown>()
  ops: string[] = []
  failSets = 0
  failReads = new Set<string>()
  progress: (string | null)[] = []
  migrated = 0
  db: { pluginCustomStorage?: Record<string, any> } = {}
  backend = {
    get: async (id: string) => {
      this.ops.push(`get ${id}`)
      if (this.failReads.has(id)) throw new Error(`read failed ${id}`)
      return this.items.has(id) ? structuredClone(this.items.get(id)) : null
    },
    set: async (id: string, value: unknown) => {
      this.ops.push(`set ${id}`)
      if (this.failSets > 0) {
        this.failSets--
        return false
      }
      this.items.set(id, structuredClone(value))
      return true
    },
    remove: async (ids: string[]) => {
      this.ops.push(`remove ${ids.join(',')}`)
      for (const id of ids) this.items.delete(id)
    },
    newId: () => `id${++this.seq}`,
    now: () => this.now,
  }
  getStorage = () => this.db.pluginCustomStorage
  ensureStorage = () => (this.db.pluginCustomStorage ??= {})
  constructor(preset: { storage?: Record<string, any>; items?: Record<string, unknown> } = {}) {
    if (preset.storage) this.db.pluginCustomStorage = structuredClone(preset.storage)
    for (const [k, v] of Object.entries(preset.items ?? {})) this.items.set(k, structuredClone(v))
  }
  options(extra: Partial<PluginStorageOptions>): Partial<PluginStorageOptions> {
    return {
      ...extra,
      onProgress: (m) => void this.progress.push(m),
      onLegacyMigrated: () => void this.migrated++,
    }
  }
}

type Op =
  | { op: 'set'; key: string; value?: unknown; raw?: () => unknown }
  | { op: 'get'; key: string }
  | { op: 'remove'; key: string }
  | { op: 'clear' }
  | { op: 'keys' }
  | { op: 'flush' }
  | { op: 'reload' }
  | { op: 'advance'; ms: number }
  | { op: 'clock'; ms: number }
  | { op: 'migrate' }
  | { op: 'needs' }
  | { op: 'refIds'; storage: 'current' | 'none' | 'other' }
  | { op: 'protected' }
  | { op: 'failSets'; n: number }
  | { op: 'failRead'; id: string }
  | { op: 'storage'; replace: Record<string, any> | null }
  | { op: 'par'; ops: Op[] }

interface StoreLike {
  load(): Promise<void>
  needsMigration(): boolean
  migrate(onProgress: (m: string | null) => void): Promise<void>
  getItem(key: string): Promise<any>
  setItem(key: string, value: any): Promise<void>
  removeItem(key: string): Promise<void>
  clear(): Promise<void>
  keys(): Promise<string[]>
  flush(): Promise<void>
  referencedIds(storage: any): Promise<string[]>
  protectedIds(): string[]
}

interface Scenario {
  label: string
  preset?: { storage?: Record<string, any>; items?: Record<string, unknown> }
  options?: Partial<PluginStorageOptions>
  ops: Op[]
  // 원본이 이 사례에서 남겨야 하는 로그가 있어야 하는 경우(헛되이 같아지는 것을 막는다)
  logs?: RegExp
  // 원본이 오류를 던지는 차례가 있어야 하는 경우
  throws?: boolean
}

interface Result {
  results: unknown[]
  items: [string, unknown][]
  storage: unknown
  ops: string[]
  progress: (string | null)[]
  migrated: number
  logs: string[]
}

async function perform(world: World, make: () => StoreLike, ops: Op[]): Promise<unknown[]> {
  let store = make()
  const out: unknown[] = []
  const settle = async (fn: () => Promise<unknown> | unknown) => {
    try {
      return { ok: await fn() }
    } catch (e: any) {
      return { err: e instanceof Error ? e.message : String(e) }
    }
  }
  const run = async (o: Op): Promise<unknown> => {
    switch (o.op) {
      case 'set': return settle(() => store.setItem(o.key, o.raw ? o.raw() : o.value))
      case 'get': return settle(() => store.getItem(o.key))
      case 'remove': return settle(() => store.removeItem(o.key))
      case 'clear': return settle(() => store.clear())
      case 'keys': return settle(() => store.keys())
      case 'flush': return settle(() => store.flush())
      case 'reload':
        store = make()
        return settle(() => store.load())
      case 'advance': return settle(async () => { await vi.advanceTimersByTimeAsync(o.ms) })
      case 'clock': return settle(() => { world.now += o.ms })
      case 'migrate': return settle(() => store.migrate((m) => world.progress.push('migrate:' + m)))
      case 'needs': return settle(() => store.needsMigration())
      case 'refIds': return settle(() => store.referencedIds(o.storage === 'current' ? world.db.pluginCustomStorage : o.storage === 'none' ? undefined : { _coldpluginIndex: 'missing-pointer' }))
      case 'protected': return settle(() => store.protectedIds())
      case 'failSets': return settle(() => { world.failSets = o.n })
      case 'failRead': return settle(() => { world.failReads.add(o.id) })
      case 'storage': return settle(() => { world.db.pluginCustomStorage = o.replace === null ? undefined : structuredClone(o.replace) })
      case 'par': return Promise.all(o.ops.map((x) => run(x)))
    }
  }
  for (const o of ops) out.push(await run(o))
  return out
}

function snapshot(world: World, results: unknown[], logs: string[]): Result {
  return {
    results,
    items: [...world.items.entries()],
    storage: world.db.pluginCustomStorage === undefined ? undefined : structuredClone(world.db.pluginCustomStorage),
    ops: world.ops,
    progress: world.progress,
    migrated: world.migrated,
    logs,
  }
}

const fmt = (a: unknown[]) => a.map((x) => (x instanceof Error ? 'Error:' + x.message : typeof x === 'string' ? x : JSON.stringify(x))).join(' ')

async function runOriginal(s: Scenario): Promise<Result> {
  const world = new World(s.preset)
  const tap = tapConsole()
  try {
    const make = () =>
      new originalMod.PluginStorageStore(world.backend, world.getStorage, world.ensureStorage, world.options(s.options ?? {})) as unknown as StoreLike
    const results = await perform(world, make, s.ops)
    await vi.advanceTimersByTimeAsync(60_000)
    return snapshot(world, results, tap.lines.filter((l) => l.level !== 'log').map((l) => `${l.level} ${l.text}`))
  } finally {
    tap.restore()
  }
}

async function runProject(s: Scenario): Promise<Result> {
  const world = new World(s.preset)
  const logs: string[] = []
  const env = {
    logger: {
      debug: () => {},
      info: () => {},
      warn: (...a: unknown[]) => void logs.push('warn ' + fmt(a)),
      error: (...a: unknown[]) => void logs.push('error ' + fmt(a)),
    },
    setTimer: (cb: () => void, delay: number) => {
      const t = setTimeout(cb, delay)
      return () => clearTimeout(t)
    },
  }
  const make = () => new ProjectStore(world.backend, world.getStorage, world.ensureStorage, env, world.options(s.options ?? {})) as unknown as StoreLike
  const results = await perform(world, make, s.ops)
  await vi.advanceTimersByTimeAsync(60_000)
  return snapshot(world, results, logs)
}

beforeAll(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
})
afterAll(() => {
  vi.useRealTimers()
})

const small: Partial<PluginStorageOptions> = { largeThreshold: 40, alwaysSmallSize: 8, indexBudget: 120, flushDelay: 1000, maxFlushDelay: 15000 }
const BIG = 'x'.repeat(60)
const DAY = 24 * 60 * 60 * 1000

const SCENARIOS: Scenario[] = [
  {
    label: '작은 값 넣고 꺼내기, 덮어쓰기, 지우기, 목록',
    ops: [
      { op: 'set', key: 'a', value: 1 }, { op: 'set', key: 'b', value: 'two' }, { op: 'get', key: 'a' }, { op: 'get', key: 'zzz' },
      { op: 'keys' }, { op: 'set', key: 'a', value: { n: [1, 2, { x: null }] } }, { op: 'get', key: 'a' }, { op: 'remove', key: 'b' },
      { op: 'remove', key: 'never' }, { op: 'keys' }, { op: 'flush' }, { op: 'reload' }, { op: 'get', key: 'a' }, { op: 'keys' },
    ],
  },
  {
    label: '값의 종류: null, undefined, 함수, NaN, 큰 수, 중첩, 빈 글자',
    ops: [
      { op: 'set', key: 'n', value: null }, { op: 'set', key: 'u', value: undefined }, { op: 'set', key: 'f', raw: () => () => 1 },
      { op: 'set', key: 'nan', value: NaN }, { op: 'set', key: 'inf', value: Infinity }, { op: 'set', key: 'e', value: '' },
      { op: 'set', key: 'o', value: { a: undefined, b: [undefined, () => 1], c: new Date(0) } }, { op: 'set', key: 'bool', value: false },
      { op: 'get', key: 'n' }, { op: 'get', key: 'u' }, { op: 'get', key: 'f' }, { op: 'get', key: 'nan' }, { op: 'get', key: 'inf' },
      { op: 'get', key: 'e' }, { op: 'get', key: 'o' }, { op: 'get', key: 'bool' }, { op: 'flush' }, { op: 'reload' },
      { op: 'get', key: 'o' }, { op: 'keys' },
    ],
  },
  {
    label: 'JSON 으로 못 바꾸는 값(BigInt, 순환)은 던진다',
    ops: [
      { op: 'set', key: 'b', raw: () => 10n }, { op: 'set', key: 'c', raw: () => { const o: any = {}; o.self = o; return o } },
      { op: 'set', key: 'ok', value: 1 }, { op: 'keys' },
    ],
    throws: true,
  },
  {
    label: '큰 값은 따로 담고 색인은 가리키기만 한다. 다시 불러와도 읽힌다',
    options: small,
    ops: [
      { op: 'set', key: 'big', value: BIG }, { op: 'get', key: 'big' }, { op: 'set', key: 'obj', value: { a: BIG, b: [1, 2] } },
      { op: 'flush' }, { op: 'reload' }, { op: 'get', key: 'big' }, { op: 'get', key: 'obj' }, { op: 'keys' }, { op: 'protected' }, { op: 'refIds', storage: 'current' },
    ],
  },
  {
    label: '큰 값을 작은 값으로 덮으면 앞의 항목은 휴지통에 간다. 유예가 지나 다시 불러오면 지운다',
    options: small,
    ops: [
      { op: 'set', key: 'big', value: BIG }, { op: 'flush' }, { op: 'set', key: 'big', value: 1 }, { op: 'flush' }, { op: 'protected' },
      { op: 'reload' }, { op: 'protected' }, { op: 'clock', ms: DAY + 1 }, { op: 'reload' }, { op: 'protected' }, { op: 'flush' }, { op: 'reload' }, { op: 'keys' },
    ],
  },
  {
    label: '색인 용량을 넘으면 새 값이 큰 값이 된다(알맞은 크기 경계)',
    options: small,
    ops: [
      { op: 'set', key: 'k1', value: 'a'.repeat(30) }, { op: 'set', key: 'k2', value: 'b'.repeat(30) }, { op: 'set', key: 'k3', value: 'c'.repeat(30) },
      { op: 'set', key: 'k4', value: 'd'.repeat(30) }, { op: 'set', key: 'tiny', value: 'z' }, { op: 'set', key: 'k1', value: 'e'.repeat(30) },
      { op: 'flush' }, { op: 'protected' }, { op: 'refIds', storage: 'current' }, { op: 'reload' }, { op: 'get', key: 'k4' }, { op: 'get', key: 'tiny' },
    ],
  },
  {
    label: '미룬 저장: 지연 시간 전에는 쓰지 않고 지나면 쓴다',
    options: { flushDelay: 500, maxFlushDelay: 2000 },
    ops: [
      { op: 'set', key: 'a', value: 1 }, { op: 'advance', ms: 499 }, { op: 'set', key: 'b', value: 2 }, { op: 'advance', ms: 1 }, { op: 'advance', ms: 5000 },
      { op: 'set', key: 'c', value: 3 }, { op: 'flush' }, { op: 'advance', ms: 5000 },
    ],
  },
  {
    label: '미룬 저장: 색인이 커지면 지연이 늘어난다(작은 값 750KB 이상)',
    ops: [
      { op: 'set', key: 'a', value: 'a'.repeat(250_000) }, { op: 'set', key: 'b', value: 'b'.repeat(250_000) }, { op: 'set', key: 'c', value: 'c'.repeat(250_000) },
      { op: 'advance', ms: 999 }, { op: 'flush' }, { op: 'set', key: 'd', value: 1 }, { op: 'advance', ms: 1999 }, { op: 'advance', ms: 1 }, { op: 'advance', ms: 20_000 },
    ],
  },
  {
    label: '예전 형식: 저장소에 값이 그대로 들어 있다(읽기, 목록, 옮기기)',
    preset: { storage: { a: 1, b: { x: [1, 2] }, c: 'text', d: null } },
    ops: [
      { op: 'needs' }, { op: 'keys' }, { op: 'get', key: 'a' }, { op: 'get', key: 'b' }, { op: 'get', key: 'zz' }, { op: 'migrate' }, { op: 'needs' },
      { op: 'keys' }, { op: 'get', key: 'b' }, { op: 'flush' }, { op: 'reload' }, { op: 'get', key: 'c' }, { op: 'keys' },
    ],
  },
  {
    label: '예전 형식: 값을 쓰면 그 키의 예전 값은 가려진다',
    preset: { storage: { a: 1, b: 2 } },
    ops: [{ op: 'set', key: 'a', value: 'new' }, { op: 'get', key: 'a' }, { op: 'remove', key: 'b' }, { op: 'keys' }, { op: 'flush' }, { op: 'keys' }, { op: 'reload' }, { op: 'keys' }],
  },
  {
    label: '예전 형식: 큰 값은 따로 담는다',
    options: small,
    preset: { storage: { big: BIG, small: 1 } },
    ops: [{ op: 'migrate' }, { op: 'get', key: 'big' }, { op: 'protected' }, { op: 'reload' }, { op: 'get', key: 'big' }],
  },
  {
    label: '예전 형식: 큰 값을 쓰다 실패하면 저장소에 그대로 둔다',
    options: small,
    preset: { storage: { big: BIG, small: 1 } },
    ops: [{ op: 'failSets', n: 1 }, { op: 'migrate' }, { op: 'get', key: 'big' }, { op: 'keys' }, { op: 'flush' }],
    logs: /write failed/,
  },
  {
    label: '예전 형식: _coldplugin 지도(키마다 값 id)',
    options: small,
    preset: { storage: { _coldplugin: { s: 'old-s', l: 'old-l', n: 'old-n', gone: 'old-gone' }, other: 5 }, items: { 'old-s': 'short', 'old-l': { text: BIG }, 'old-n': null } },
    ops: [{ op: 'needs' }, { op: 'keys' }, { op: 'get', key: 's' }, { op: 'get', key: 'l' }, { op: 'get', key: 'gone' }, { op: 'migrate' }, { op: 'protected' }, { op: 'keys' }, { op: 'flush' }, { op: 'reload' }, { op: 'get', key: 'l' }, { op: 'clock', ms: DAY + 1 }, { op: 'reload' }, { op: 'protected' }],
  },
  {
    label: '예전 형식: 지도의 키가 저장소 값과 겹치면 지도 쪽은 버린다',
    preset: { storage: { _coldplugin: { a: 'old-a', b: 'old-b' }, a: 'inline-a' }, items: { 'old-a': 'from-map-a', 'old-b': 'from-map-b' } },
    ops: [{ op: 'get', key: 'a' }, { op: 'get', key: 'b' }, { op: 'keys' }, { op: 'flush' }, { op: 'keys' }],
  },
  {
    label: '예전 형식: 지도의 값을 읽다 실패하면 다음에 다시 읽는다',
    preset: { storage: { _coldplugin: { ok: 'old-ok', bad: 'old-bad' } }, items: { 'old-ok': 1, 'old-bad': 2 } },
    ops: [{ op: 'failRead', id: 'old-bad' }, { op: 'migrate' }, { op: 'get', key: 'ok' }, { op: 'get', key: 'bad' }, { op: 'keys' }, { op: 'flush' }],
    logs: /Failed to read legacy plugin storage item bad/,
  },
  {
    label: '예전 형식: 지도 항목이 9개 이상이면 8개씩 읽는다',
    preset: {
      storage: { _coldplugin: Object.fromEntries(Array.from({ length: 11 }, (_, i) => [`k${i}`, `old${i}`])) },
      items: Object.fromEntries(Array.from({ length: 11 }, (_, i) => [`old${i}`, i])),
    },
    ops: [{ op: 'migrate' }, { op: 'keys' }, { op: 'get', key: 'k10' }],
  },
  {
    label: '예전 형식이 아닌 경우: 저장소가 없거나 값이 비어 있으면 옮길 것이 없다',
    ops: [{ op: 'needs' }, { op: 'storage', replace: {} }, { op: 'needs' }, { op: 'storage', replace: { _coldplugin: { a: 1 }, x: undefined } }, { op: 'needs' }, { op: 'storage', replace: { _coldpluginIndex: 'zz' } }, { op: 'needs' }],
  },
  {
    label: '색인이 가리키는 항목이 없으면 불러오기가 실패한다(빈 색인으로 덮지 않는다)',
    preset: { storage: { _coldpluginIndex: 'missing' } },
    ops: [{ op: 'get', key: 'a' }, { op: 'set', key: 'a', value: 1 }, { op: 'keys' }, { op: 'flush' }],
    throws: true,
  },
  {
    label: '색인이 아닌 값을 가리키면 불러오기가 실패한다',
    preset: { storage: { _coldpluginIndex: 'notindex' }, items: { notindex: { hello: 1 } } },
    ops: [{ op: 'get', key: 'a' }],
    throws: true,
  },
  {
    label: '저장소가 바깥에서 바뀌면(복원) 다시 불러온다: 경고',
    ops: [
      { op: 'set', key: 'a', value: 1 }, { op: 'flush' }, { op: 'storage', replace: {} }, { op: 'get', key: 'a' }, { op: 'set', key: 'b', value: 2 }, { op: 'keys' },
    ],
    logs: /changed outside the store/,
  },
  {
    label: '색인 쓰기가 실패하면 던지고 다음 저장에서 다시 쓴다',
    ops: [{ op: 'set', key: 'a', value: 1 }, { op: 'failSets', n: 1 }, { op: 'flush' }, { op: 'advance', ms: 20_000 }, { op: 'flush' }, { op: 'reload' }, { op: 'get', key: 'a' }],
    throws: true,
  },
  {
    label: '큰 값 쓰기가 실패하면 던지고 항목은 휴지통에 간다',
    options: small,
    ops: [{ op: 'failSets', n: 1 }, { op: 'set', key: 'big', value: BIG }, { op: 'get', key: 'big' }, { op: 'keys' }, { op: 'flush' }, { op: 'protected' }],
    throws: true,
  },
  {
    label: '같은 키에 큰 값을 연달아 쓰면 앞의 것은 휴지통에 간다',
    options: small,
    ops: [{ op: 'par', ops: [{ op: 'set', key: 'big', value: BIG }, { op: 'set', key: 'big', value: BIG + 'y' }] }, { op: 'get', key: 'big' }, { op: 'flush' }, { op: 'protected' }, { op: 'keys' }],
  },
  {
    label: '큰 값을 쓰는 동안 지우면 쓰던 것은 휴지통에 간다',
    options: small,
    ops: [{ op: 'par', ops: [{ op: 'set', key: 'big', value: BIG }, { op: 'remove', key: 'big' }] }, { op: 'get', key: 'big' }, { op: 'flush' }, { op: 'protected' }, { op: 'keys' }],
  },
  {
    label: '큰 값을 쓰는 동안 읽으면 메모리에서 읽는다. 쓰는 동안 목록에 들어 있다',
    options: small,
    ops: [{ op: 'par', ops: [{ op: 'set', key: 'big', value: BIG }, { op: 'get', key: 'big' }, { op: 'keys' }, { op: 'protected' }] }],
  },
  {
    label: '전부 지우기: 큰 값, 쓰는 중인 값, 예전 값',
    options: small,
    preset: { storage: { old: 1 } },
    ops: [
      { op: 'set', key: 'a', value: 1 }, { op: 'set', key: 'big', value: BIG }, { op: 'par', ops: [{ op: 'set', key: 'big2', value: BIG + '2' }, { op: 'clear' }] },
      { op: 'keys' }, { op: 'get', key: 'old' }, { op: 'flush' }, { op: 'protected' }, { op: 'reload' }, { op: 'keys' },
    ],
  },
  {
    label: '참조 id: 저장소가 없을 때, 현재 저장소일 때, 알 수 없는 색인일 때',
    options: small,
    ops: [
      { op: 'refIds', storage: 'none' }, { op: 'set', key: 'big', value: BIG }, { op: 'refIds', storage: 'current' }, { op: 'flush' }, { op: 'refIds', storage: 'current' },
      { op: 'refIds', storage: 'other' }, { op: 'set', key: 'x', value: 1 }, { op: 'refIds', storage: 'current' }, { op: 'reload' }, { op: 'refIds', storage: 'current' },
    ],
  },
  {
    label: '색인은 쓸 때마다 새 항목이고 앞 색인은 휴지통에 간다. 한 시간 지나면 지운다',
    ops: [
      { op: 'set', key: 'a', value: 1 }, { op: 'flush' }, { op: 'set', key: 'a', value: 2 }, { op: 'flush' }, { op: 'set', key: 'a', value: 3 }, { op: 'flush' },
      { op: 'protected' }, { op: 'clock', ms: 60 * 60 * 1000 }, { op: 'reload' }, { op: 'protected' }, { op: 'flush' }, { op: 'reload' }, { op: 'get', key: 'a' },
    ],
  },
  {
    label: '불러오기 전에 flush 하면 아무 일도 없다',
    ops: [{ op: 'flush' }, { op: 'protected' }, { op: 'get', key: 'a' }, { op: 'flush' }],
  },
  {
    label: '예전 형식 값을 지우면 같은 이름의 예전 지도 항목도 지운다',
    preset: { storage: { _coldplugin: { m: 'old-m' }, i: 1 }, items: { 'old-m': 'mval' } },
    ops: [{ op: 'remove', key: 'm' }, { op: 'remove', key: 'i' }, { op: 'keys' }, { op: 'flush' }],
  },
]

describe('PluginStorageStore: 원본과 같은 동작', () => {
  for (const s of SCENARIOS) {
    it(s.label, async () => {
      const expected = await runOriginal(s)
      const actual = await runProject(s)
      expect(actual).toEqual(expected)
      if (s.logs) expect(expected.logs.join('\n'), '원본이 남겨야 하는 로그').toMatch(s.logs)
      if (s.throws) expect(JSON.stringify(expected.results), '원본이 오류를 던져야 한다').toMatch(/"err"/)
    })
  }

  it('원본이 둘 다 남기는 기본 옵션 값: 같은 기본값을 쓴다', async () => {
    const { defaultPluginStorageOptions: dp } = await import('../src/engine/plugin/storage/pluginStorageStore')
    expect(dp).toEqual(originalMod.defaultPluginStorageOptions)
    const { PLUGIN_STORAGE_INDEX_KEY, PLUGIN_STORAGE_LEGACY_MAP_KEY, isPluginStorageIndex } = await import('../src/engine/plugin/storage/pluginStorageStore')
    expect(PLUGIN_STORAGE_INDEX_KEY).toBe(originalMod.PLUGIN_STORAGE_INDEX_KEY)
    expect(PLUGIN_STORAGE_LEGACY_MAP_KEY).toBe(originalMod.PLUGIN_STORAGE_LEGACY_MAP_KEY)
    for (const v of [null, undefined, 1, {}, { type: 'risu-plugin-storage-index' }, { type: 'risu-plugin-storage-index', entries: [], trash: [] }, { type: 'x', entries: [], trash: [] }]) {
      expect(isPluginStorageIndex(v)).toBe(originalMod.isPluginStorageIndex(v))
    }
  })
})

// ---------------------------------------------------------------- SafeLocalStorage, SafeLocalPluginStorage

describe('SafeLocalStorage: 원본과 같은 동작', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('넣기, 꺼내기, 지우기, 목록, 위치로 찾기, 개수, 비우기가 같다', async () => {
    const o = new originalSafe.SafeLocalStorage()
    const p = new ProjectSafeLocal(new MemoryBlobStore())
    // 원본은 localStorage 라서 같은 저장소의 다른 키(safe_plugin_ 이 아닌 것)도 있다. 이 접두어가 아닌 키는 목록에 나오지 않아야 한다.
    localStorage.setItem('unrelated', 'x')
    const steps: [string, (s: any) => any][] = [
      ['빈 목록', (s) => s.keys()],
      ['빈 개수', async (s) => (typeof s.length === 'function' ? s.length() : s.length)],
      ['빈 key(0)', (s) => s.key(0)],
      ['setItem a', (s) => s.setItem('a', '1')],
      ['setItem b(숫자)', (s) => s.setItem('b', 2 as any)],
      ['setItem c(빈 글자)', (s) => s.setItem('c', '')],
      ['setItem d(객체)', (s) => s.setItem('d', { x: 1 } as any)],
      ['setItem e(undefined)', (s) => s.setItem('e', undefined as any)],
      ['getItem a', (s) => s.getItem('a')],
      ['getItem b', (s) => s.getItem('b')],
      ['getItem c', (s) => s.getItem('c')],
      ['getItem d', (s) => s.getItem('d')],
      ['getItem e', (s) => s.getItem('e')],
      ['getItem 없음', (s) => s.getItem('none')],
      ['keys', (s) => s.keys()],
      ['key(0)', (s) => s.key(0)],
      ['key(2)', (s) => s.key(2)],
      ['key(99)', (s) => s.key(99)],
      ['key(-1)', (s) => s.key(-1)],
      ['length', async (s) => (typeof s.length === 'function' ? s.length() : s.length)],
      ['덮어쓰기', (s) => s.setItem('a', 'new')],
      ['getItem a', (s) => s.getItem('a')],
      ['removeItem b', (s) => s.removeItem('b')],
      ['removeItem 없음', (s) => s.removeItem('nope')],
      ['keys', (s) => s.keys()],
      ['한글 키와 값', (s) => s.setItem('키', '값 ✓')],
      ['getItem 한글', (s) => s.getItem('키')],
      ['keys 한글', (s) => s.keys()],
      ['clear', (s) => s.clear()],
      ['keys 비었다', (s) => s.keys()],
      ['length 0', async (s) => (typeof s.length === 'function' ? s.length() : s.length)],
    ]
    const originalLog: unknown[] = []
    const projectLog: unknown[] = []
    for (const [, fn] of steps) {
      originalLog.push(await fn(o))
      projectLog.push(await fn(p))
    }
    expect(projectLog).toEqual(originalLog)
    // 접두어가 다른 키는 건드리지 않는다
    expect(localStorage.getItem('unrelated')).toBe('x')
  })
})

describe('SafeLocalPluginStorage: 원본과 같은 동작', () => {
  beforeAll(async () => {
    await installStructuredCloneStorage()
  })
  beforeEach(async () => {
    localStorage.clear()
  })

  const JSONISH: [string, unknown][] = [
    ['숫자', 42],
    ['글자', 'hello 한글'],
    ['불리언', false],
    ['null', null],
    ['객체', { a: 1, b: [1, 2, { c: null }] }],
    ['배열', [1, 'two', [3]]],
    ['빈 글자', ''],
    ['0', 0],
  ]

  it('JSON 으로 표현되는 값은 같다', async () => {
    const o = new originalSafe.SafeLocalPluginStorage()
    const p = new ProjectSafePlugin(new MemoryBlobStore())
    await o.clear()
    const originalLog: unknown[] = []
    const projectLog: unknown[] = []
    const both = async (fn: (s: any) => any) => {
      originalLog.push(await fn(o))
      projectLog.push(await fn(p))
    }
    await both((s) => s.keys())
    for (const [label, value] of JSONISH) {
      await both((s) => s.setItem('k-' + label, value))
    }
    for (const [label] of JSONISH) {
      await both((s) => s.getItem('k-' + label))
    }
    await both((s) => s.getItem('missing'))
    await both((s) => s.keys())
    await both((s) => s.setItem('k-숫자', 'overwritten'))
    await both((s) => s.getItem('k-숫자'))
    await both((s) => s.removeItem('k-글자'))
    await both((s) => s.removeItem('missing'))
    await both((s) => s.keys())
    await both((s) => s.setItem('undef', undefined))
    await both((s) => s.getItem('undef'))
    await both((s) => s.clear())
    await both((s) => s.keys())
    expect(projectLog).toEqual(originalLog)
  })

  it('JSON 으로 표현되지 않는 값(Uint8Array, Date, Map, undefined 가 든 객체)도 같다', async () => {
    const o = new originalSafe.SafeLocalPluginStorage()
    const p = new ProjectSafePlugin(new MemoryBlobStore())
    await o.clear()
    const values: [string, () => unknown][] = [
      ['bytes', () => new Uint8Array([1, 2, 3])],
      ['date', () => new Date(1_700_000_000_000)],
      ['map', () => new Map([['a', 1]])],
      ['set', () => new Set([1, 2])],
      ['undef-in-object', () => ({ a: undefined, b: 1 })],
      ['nan', () => NaN],
      ['nested-bytes', () => ({ data: new Uint8Array([9, 8]), name: 'x' })],
    ]
    for (const [label, make] of values) {
      await o.setItem(label, make())
      await p.setItem(label, make())
      const expected = await o.getItem(label)
      const actual = await p.getItem(label)
      expect(actual, label).toEqual(expected)
      expect(Object.prototype.toString.call(actual), label).toBe(Object.prototype.toString.call(expected))
    }
  })
  // 알려진 차이: msgpackr 는 -0 을 정수 0 으로 적는다(src/engine/tools/mcp/toolCallStore.ts 도 같은 한계). 원본(IndexedDB 구조화 복제)은 -0 을 그대로 둔다.
  // 고쳐지면 이 시험이 실패로 바뀌어 알려 준다(it.fails).
  it.fails('-0 도 그대로 돌아온다(알려진 차이)', async () => {
    const o = new originalSafe.SafeLocalPluginStorage()
    const p = new ProjectSafePlugin(new MemoryBlobStore())
    await o.setItem('z', -0)
    await p.setItem('z', -0)
    expect(Object.is(await o.getItem('z'), -0)).toBe(true)
    expect(Object.is(await p.getItem('z'), -0)).toBe(true)
  })
})
