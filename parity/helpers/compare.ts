// 비교 도우미. 값의 모양을 보존한 채 복사하고(키 있음/없음 구별), 다른 곳의 경로를 알려 준다.

export function toPlain(v: any, seen: WeakMap<object, any> = new WeakMap()): any {
  if (v === null || typeof v !== 'object') return v
  if (v instanceof Uint8Array) return new Uint8Array(v)
  if (v instanceof ArrayBuffer) return new Uint8Array(v.slice(0))
  if (ArrayBuffer.isView(v)) return new Uint8Array(v.buffer.slice(v.byteOffset, v.byteOffset + v.byteLength))
  if (v instanceof Date) return new Date(v.getTime())
  if (seen.has(v)) return seen.get(v)
  if (Array.isArray(v)) {
    const out: any[] = []
    seen.set(v, out)
    for (let i = 0; i < v.length; i++) out.push(toPlain(v[i], seen))
    return out
  }
  if (v instanceof Map) {
    const out: any = { __map: [] }
    seen.set(v, out)
    for (const [k, val] of v) out.__map.push([toPlain(k, seen), toPlain(val, seen)])
    return out
  }
  if (v instanceof Set) {
    const out: any = { __set: [] }
    seen.set(v, out)
    for (const val of v) out.__set.push(toPlain(val, seen))
    return out
  }
  const out: any = {}
  seen.set(v, out)
  for (const k of Object.keys(v)) out[k] = toPlain(v[k], seen)
  return out
}

function shape(v: any): string {
  if (v === null) return 'null'
  if (v === undefined) return 'undefined'
  if (v instanceof Uint8Array) return `Uint8Array(len=${v.length})`
  if (Array.isArray(v)) return `array(len=${v.length})`
  if (typeof v === 'object') return `object(keys=${Object.keys(v).length})`
  if (typeof v === 'string') return `string(len=${v.length}, ${JSON.stringify(v.length > 60 ? v.slice(0, 60) + '...' : v)})`
  return `${typeof v}(${String(v)})`
}

export interface DiffEntry {
  path: string
  a: string
  b: string
}

export function diffPaths(a: any, b: any, base = '', out: DiffEntry[] = []): DiffEntry[] {
  const here = base === '' ? '(root)' : base
  if (a instanceof Uint8Array || b instanceof Uint8Array) {
    if (!(a instanceof Uint8Array && b instanceof Uint8Array) || a.length !== b.length) {
      out.push({ path: here, a: shape(a), b: shape(b) })
      return out
    }
    for (let i = 0; i < a.length; i++) {
      if (a[i] !== b[i]) {
        out.push({ path: here, a: `${shape(a)} first diff at ${i}: ${a[i]}`, b: `${shape(b)} first diff at ${i}: ${b[i]}` })
        return out
      }
    }
    return out
  }
  const aObj = a !== null && typeof a === 'object'
  const bObj = b !== null && typeof b === 'object'
  if (aObj && bObj) {
    if (Array.isArray(a) !== Array.isArray(b)) {
      out.push({ path: here, a: shape(a), b: shape(b) })
      return out
    }
    if (a instanceof Date && b instanceof Date) {
      if (a.getTime() !== b.getTime()) out.push({ path: here, a: shape(a), b: shape(b) })
      return out
    }
    if (Array.isArray(a)) {
      if (a.length !== b.length) out.push({ path: here + '.length', a: String(a.length), b: String(b.length) })
      const n = Math.min(a.length, b.length)
      for (let i = 0; i < n; i++) diffPaths(a[i], b[i], `${base}[${i}]`, out)
      return out
    }
    const keys = new Set([...Object.keys(a), ...Object.keys(b)])
    for (const k of keys) {
      const p = base === '' ? k : `${base}.${k}`
      const ha = Object.prototype.hasOwnProperty.call(a, k)
      const hb = Object.prototype.hasOwnProperty.call(b, k)
      if (ha !== hb) {
        out.push({ path: p, a: ha ? shape(a[k]) : '(키 없음)', b: hb ? shape(b[k]) : '(키 없음)' })
        continue
      }
      diffPaths(a[k], b[k], p, out)
    }
    return out
  }
  if (!Object.is(a, b)) out.push({ path: here, a: shape(a), b: shape(b) })
  return out
}

export interface OmitRule {
  path: string // 와일드카드 [*] 허용. 예: 'characters[*].chats[*].id'
  reason: string // 원본 근거 줄
}

function tokens(p: string): string[] {
  return p.match(/[^.[\]]+|\[\*\]|\[\d+\]/g) ?? []
}

function omitAt(node: any, toks: string[]): void {
  if (node === null || typeof node !== 'object' || toks.length === 0) return
  const [t, ...rest] = toks
  const key = t.startsWith('[') ? t.slice(1, -1) : t
  if (rest.length === 0) {
    if (key === '*') {
      if (Array.isArray(node)) node.length = 0
    } else if (Array.isArray(node)) {
      delete node[Number(key)]
    } else {
      delete node[key]
    }
    return
  }
  if (key === '*') {
    for (const child of Array.isArray(node) ? node : Object.values(node)) omitAt(child, rest)
  } else {
    omitAt(node[key], rest)
  }
}

export function omitPaths<T>(obj: T, rules: OmitRule[]): any {
  const copy = toPlain(obj)
  for (const r of rules) omitAt(copy, tokens(r.path))
  return copy
}

export function expectSame(a: any, b: any, label = ''): void {
  const d = diffPaths(toPlain(a), toPlain(b))
  if (d.length > 0) {
    const lines = d.slice(0, 40).map((e) => `  ${e.path}\n    A: ${e.a}\n    B: ${e.b}`)
    throw new Error(`${label} 다른 곳 ${d.length}개:\n${lines.join('\n')}${d.length > 40 ? '\n  ...' : ''}`)
  }
}

// 이 프로젝트 쪽 함수를 부른다. setup.ts(17-24줄)가 globalThis.Buffer 의 getter 를 늘 Node Buffer 를 돌려주게 만들어 두어서
// `saved !== node` 는 참이 되지 않으므로 아래 앞부분의 바꿈은 일어나지 않는다. finally 의 `g.Buffer = saved` 는 setter 만 불러
// __parityBufferSetAttempts 를 1 올릴 뿐 Buffer 를 바꾸지 않는다.
export async function runProject<T>(fn: () => T | Promise<T>): Promise<T> {
  const g = globalThis as any
  const saved = g.Buffer
  const node = g.__parityNodeBuffer
  if (node && saved !== node) g.Buffer = node
  try {
    return await fn()
  } finally {
    g.Buffer = saved
  }
}
