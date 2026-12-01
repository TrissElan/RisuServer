// 플러그인 안전 검사·변환기·권한 캐시 교차 확인.
// 원본: reference/src/ts/plugins/pluginSafety.ts (checkCodeSafety), apiV3/transpiler.ts (pluginCodeTranspiler), apiV3/pluginPermissionCache.ts
// 이 프로젝트: src/engine/plugin/safety/codeSafety.ts, safety/transpiler.ts, permission/permissionCache.ts
// 원본 함수를 그대로 실행한다. 가짜로 바꾸는 것은 없다(원본은 happy-dom 의 localStorage 에 검사 결과를 캐시한다).
import { beforeEach, describe, expect, it } from 'vitest'
import { createCodeSafetyChecker } from '../src/engine/plugin/safety/codeSafety'
import { pluginCodeTranspiler as projectTranspiler } from '../src/engine/plugin/safety/transpiler'
import * as projectCache from '../src/engine/plugin/permission/permissionCache'

const original = await import('src/ts/plugins/pluginSafety')
const originalTranspiler = await import('src/ts/plugins/apiV3/transpiler')
const originalCache = await import('src/ts/plugins/apiV3/pluginPermissionCache')
const { hasher } = await import('src/ts/parser/parser.svelte')

// ---------------------------------------------------------------- 안전 검사

// 원본이 규칙에 걸려 막는 구문(errors 에 규칙 글이 있거나 해석 오류). 끝의 안내 한 줄(errorInVerification)은 모든 결과에 붙는다.
const BLOCKED: [string, string][] = [
  ['eval 호출', 'eval("1+1")'],
  ['eval 에 변수', 'const s = "x"; eval(s)'],
  ['함수 안의 eval', 'function f(){ return eval("a") }'],
  ['화살표 안의 eval', 'const f = () => eval("a")'],
  ['중첩 eval', 'eval(eval("1"))'],
  ['eval 두 번', 'eval("a"); eval("b")'],
  ['옵셔널 eval 호출', 'eval?.("a")'],
  ['템플릿 안의 eval', 'const s = `${eval("1")}`'],
  ['클래스 메서드 안의 eval', 'class A { m(){ eval("x") } }'],
  ['async 안의 eval', '(async()=>{ await eval("1") })()'],
  ['sessionStorage 읽기', 'sessionStorage.getItem("a")'],
  ['sessionStorage 쓰기', 'sessionStorage.setItem("a","b")'],
  ['sessionStorage 변수에 담기', 'const s = sessionStorage'],
  ['sessionStorage 인자로', 'foo(sessionStorage)'],
  ['sessionStorage 구조분해', 'const { getItem } = sessionStorage'],
  ['cookieStore 읽기', 'cookieStore.get("a")'],
  ['cookieStore 변수', 'let c = cookieStore'],
  ['cookieStore 와 sessionStorage', 'cookieStore.set("a","b"); sessionStorage.clear()'],
  ['eval 과 sessionStorage', 'eval("1"); sessionStorage.length'],
  ['문법 오류: 닫히지 않은 괄호', 'foo('],
  ['문법 오류: 잘못된 토큰', 'const = 1'],
  ['문법 오류: 타입스크립트 구문', 'const a: number = 1'],
  ['문법 오류: await 위치', 'function f(){ await x }'],
  ['문법 오류: 빈 괄호 화살표', '() =>'],
]

// 원본이 막지 않는(규칙에 안 걸리는) 구문. 일부는 안전한 이름으로 바뀐다.
const PASSING: [string, string][] = [
  ['빈 코드', ''],
  ['단순 선언', 'const a = 1;'],
  ['함수', 'function add(a, b){ return a + b }'],
  ['화살표', 'const f = (x) => x * 2'],
  ['클래스', 'class A { constructor(){ this.a = 1 } get x(){ return this.a } }'],
  ['async await', '(async () => { await Risuai.log("hi") })()'],
  ['템플릿 문자열', 'const t = `a${1+1}b`'],
  ['구조분해', 'const {a, b: [c, d]} = {a: 1, b: [2, 3]}'],
  ['스프레드', 'const x = [...[1,2], ...[3]]'],
  ['for of', 'for (const x of [1,2]) { console.log(x) }'],
  ['try catch', 'try { throw new Error("x") } catch (e) { console.log(e.message) }'],
  ['window 접근', 'window.foo = 1'],
  ['globalThis 접근', 'globalThis.bar = 2'],
  ['self, top, parent, frames', 'self.a; top.b; parent.c; frames.d'],
  ['global 접근', 'global.x = 1'],
  ['localStorage', 'localStorage.setItem("a", "b")'],
  ['indexedDB', 'indexedDB.open("x")'],
  ['document', 'document.getElementById("a")'],
  ['new Function', 'const f = new Function("return 1")'],
  ['Function 호출', 'Function("return 1")()'],
  ['prototype, constructor', 'A.prototype.m = function(){}; a.constructor'],
  ['ownerDocument', 'el.ownerDocument.body'],
  ['window.eval 은 멤버 호출이라 통과', 'window.eval("1")'],
  ['(0, eval) 은 순서식 호출이라 통과', '(0, eval)("1")'],
  ['eval 을 식별자로만 쓰기', 'const e = eval'],
  ['문자열 속의 eval', 'const s = "eval(1) sessionStorage cookieStore"'],
  ['주석 속의 eval', '// eval("a")\n/* sessionStorage */ const a = 1'],
  ['속성 이름이 sessionStorage 인 객체 키', 'const o = { sessionStorage: 1 }; o.sessionStorage'],
  ['label 과 switch', 'a: for(;;){ switch(1){ case 1: break a } }'],
  ['제너레이터', 'function* g(){ yield 1 }'],
  ['정규식과 BigInt', 'const r = /a+/gi; const b = 10n ** 2n'],
  ['Promise 사용', 'const p = Promise.resolve(1)'],
  ['옵셔널 체이닝과 ??', 'const v = a?.b ?? c'],
]

describe('checkCodeSafety: 원본과 같은 결과', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('막는 구문 목록은 원본이 실제로 막는 것이다', async () => {
    expect(BLOCKED.length).toBeGreaterThanOrEqual(20)
    for (const [label, code] of BLOCKED) {
      localStorage.clear()
      const r = await original.checkCodeSafety(code)
      const ruleHits = r.errors.filter((e: any) => e.userAlertKey !== 'errorInVerification' || e.message.startsWith('Error during code verification'))
      expect(ruleHits.length, `원본이 막지 않았다: ${label}`).toBeGreaterThan(0)
      expect(r.isSafe, label).toBe(false)
    }
  })

  it('통과시키는 구문 목록은 원본이 실제로 통과시키는 것이다: 안내 한 줄만 붙는다', async () => {
    expect(PASSING.length).toBeGreaterThanOrEqual(20)
    for (const [label, code] of PASSING) {
      localStorage.clear()
      const r = await original.checkCodeSafety(code)
      expect(r.errors, `원본이 막았다: ${label}`).toEqual([
        { message: 'Code passed safety checks but may still be unsafe due to limitations in static analysis.', userAlertKey: 'errorInVerification' },
      ])
    }
  })

  for (const [label, code] of [...BLOCKED, ...PASSING]) {
    it(`결과 전체가 같다: ${label}`, async () => {
      localStorage.clear()
      const expected = await original.checkCodeSafety(code)
      const actual = await createCodeSafetyChecker()(code)
      expect(actual).toEqual(expected)
      expect(actual.modifiedCode).toBe(expected.modifiedCode)
    })
  }

  it('같은 코드를 다시 검사하면 같은 결과가 나온다(원본은 localStorage 캐시, 이 프로젝트는 검사기 안의 캐시)', async () => {
    const code = 'window.a = eval("1"); document.x'
    localStorage.clear()
    const first = await original.checkCodeSafety(code)
    const second = await original.checkCodeSafety(code)
    expect(second).toEqual(first)
    const check = createCodeSafetyChecker()
    const p1 = await check(code)
    const p2 = await check(code)
    expect(p1).toEqual(first)
    expect(p2).toEqual(second)
    // 꺼낼 때마다 새 객체가 나온다(둘 다 JSON 글자에서 꺼낸다)
    expect(p2).not.toBe(p1)
    expect(second).not.toBe(first)
  })

  it('원본이 캐시에 쓴 값은 이 프로젝트가 돌려주는 결과와 같다(키: safety-<해시>)', async () => {
    const code = 'self.a = 1; sessionStorage.x'
    localStorage.clear()
    const result = await original.checkCodeSafety(code)
    const key = `safety-${await hasher(new TextEncoder().encode(code))}`
    expect(JSON.parse(localStorage.getItem(key) as string)).toEqual(result)
    expect(await createCodeSafetyChecker()(code)).toEqual(result)
  })

  it('문법 오류는 캐시에 남기지 않는다(원본)', async () => {
    const code = 'foo('
    localStorage.clear()
    await original.checkCodeSafety(code)
    const key = `safety-${await hasher(new TextEncoder().encode(code))}`
    expect(localStorage.getItem(key)).toBeNull()
  })

  it('버전이 다른 캐시는 버리고 다시 검사한다(원본)', async () => {
    const code = 'const a = 1'
    const key = `safety-${await hasher(new TextEncoder().encode(code))}`
    localStorage.setItem(key, JSON.stringify({ isSafe: true, errors: [], checkerVersion: 2, modifiedCode: 'OLD' }))
    const r = await original.checkCodeSafety(code)
    expect(r.checkerVersion).toBe(3)
    expect(r.modifiedCode).toBe('const a = 1;\n')
    expect(r).toEqual(await createCodeSafetyChecker()(code))
  })

  it('깨진 캐시 글은 버리고 다시 검사한다(원본)', async () => {
    const code = 'const a = 1'
    const key = `safety-${await hasher(new TextEncoder().encode(code))}`
    localStorage.setItem(key, '{not json')
    const r = await original.checkCodeSafety(code)
    expect(r).toEqual(await createCodeSafetyChecker()(code))
  })
})

// ---------------------------------------------------------------- 타입스크립트 변환

const TS_SAMPLES: [string, string][] = [
  ['타입 표기', 'const a: number = 1; function f(x: string): string { return x }'],
  ['인터페이스', 'interface A { x: number }\nconst a: A = { x: 1 }'],
  ['타입 별칭과 제네릭', 'type T<U> = U[]\nfunction id<T>(x: T): T { return x }'],
  ['enum', 'enum Color { Red, Green = 5, Blue }\nconsole.log(Color.Blue)'],
  ['클래스 접근 제어자', 'class A { private x: number = 1; constructor(public y: string) {} }'],
  ['as 와 !', 'const a = (document.body as HTMLElement); const b = a!.x'],
  ['import type', 'import type { A } from "x"\nconst a = 1'],
  ['abstract 와 implements', 'abstract class B implements I { abstract m(): void }'],
  ['화살표 제네릭', 'const f = <T,>(x: T) => x'],
  ['선택 매개변수', 'function f(a?: number, ...r: string[]) {}'],
  ['async 와 Promise 타입', 'async function f(): Promise<void> { await Promise.resolve() }'],
  ['순수 자바스크립트', 'const a = 1\nRisuai.log("x")'],
  ['빈 코드', ''],
  ['문법 오류', 'const a: = 1'],
  ['닫히지 않은 중괄호', 'function f( { '],
]

describe('pluginCodeTranspiler: 원본과 같은 결과', () => {
  const settle = async (fn: () => Promise<string>) => {
    try {
      return { ok: await fn() }
    } catch (e: any) {
      return { err: e?.message ?? String(e) }
    }
  }
  for (const [label, code] of TS_SAMPLES) {
    it(label, async () => {
      const expected = await settle(() => originalTranspiler.pluginCodeTranspiler(code))
      const actual = await settle(() => projectTranspiler(code))
      expect(actual).toEqual(expected)
    })
  }

  it('목록에 변환되는 것과 오류가 나는 것이 모두 있다', async () => {
    let ok = 0
    let err = 0
    for (const [, code] of TS_SAMPLES) {
      const r = await settle(() => originalTranspiler.pluginCodeTranspiler(code))
      if ('ok' in r) ok++
      else err++
    }
    expect(ok).toBeGreaterThan(10)
    expect(err).toBeGreaterThanOrEqual(2)
  })
})

// ---------------------------------------------------------------- 권한 캐시

describe('플러그인 권한 캐시: 원본과 같은 동작', () => {
  it('getPluginPermissionKey 는 "<해시>_<권한>"', () => {
    for (const perm of ['fetchLogs', 'db', 'dbWrite', 'mainDom', 'replacer', 'provider', 'sendChat', 'inlay'] as const) {
      expect(projectCache.getPluginPermissionKey('H', perm)).toBe(originalCache.getPluginPermissionKey('H', perm))
    }
    expect(projectCache.getPluginPermissionKey('', 'db')).toBe(originalCache.getPluginPermissionKey('', 'db'))
  })

  it('세션 캐시: 권한별로 분리되고 해시가 바뀌면 무효가 된다', () => {
    const o = new originalCache.PluginPermissionSessionCache()
    const p = new projectCache.PluginPermissionSessionCache()
    const ops: [string, string, boolean | null][] = [
      ['h1', 'db', true], ['h1', 'dbWrite', null], ['h1', 'mainDom', false], ['h1', 'sendChat', null],
      ['h2', 'db', null], ['h1', 'db', false], ['h1', 'db', null], ['h2', 'db', true], ['h1', 'db', null],
    ]
    for (const [h, perm, set] of ops) {
      if (set !== null) {
        o.set(h, perm as any, set)
        p.set(h, perm as any, set)
      }
      expect(p.get(h, perm as any), `${h} ${perm}`).toBe(o.get(h, perm as any))
    }
  })

  for (const [label, grant] of [['허락', true], ['거절', false]] as const) {
    it(`runWithPluginPermission(${label}): 거절이면 본체를 부르지 않고 거절 값을 돌려준다`, async () => {
      const run = async (fn: typeof originalCache.runWithPluginPermission) => {
        const calls: string[] = []
        const r = await fn(async () => grant, async () => { calls.push('allowed'); return 'ok' }, 'denied')
        return { r, calls }
      }
      expect(await run(projectCache.runWithPluginPermission)).toEqual(await run(originalCache.runWithPluginPermission))
    })
  }

  it('runWithPluginPermission: 권한 확인이 던지면 그대로 던진다', async () => {
    const attempt = async (fn: typeof originalCache.runWithPluginPermission) => {
      try {
        return await fn(async () => { throw new Error('ask failed') }, async () => 'ok', 'denied')
      } catch (e: any) {
        return 'threw:' + e.message
      }
    }
    expect(await attempt(projectCache.runWithPluginPermission)).toBe(await attempt(originalCache.runWithPluginPermission))
  })

  it('runWithPluginPermission: 본체가 던지면 그대로 던진다', async () => {
    const attempt = async (fn: typeof originalCache.runWithPluginPermission) => {
      try {
        return await fn(async () => true, async () => { throw new Error('body failed') }, 'denied')
      } catch (e: any) {
        return 'threw:' + e.message
      }
    }
    expect(await attempt(projectCache.runWithPluginPermission)).toBe(await attempt(originalCache.runWithPluginPermission))
  })

  it('createPluginScriptHashGetter: 해시를 한 번만 구하고 글자를 UTF-8 로 넘긴다', async () => {
    const run = async (make: typeof originalCache.createPluginScriptHashGetter) => {
      const seen: string[] = []
      const get = make('플러그인 script ✓', async (data) => {
        seen.push(new TextDecoder().decode(data))
        return 'H' + seen.length
      })
      const before = seen.length
      const hashes = await Promise.all([get(), get(), get()])
      return { before, hashes, seen: [...seen], again: await get() }
    }
    expect(await run(projectCache.createPluginScriptHashGetter)).toEqual(await run(originalCache.createPluginScriptHashGetter))
  })
})
