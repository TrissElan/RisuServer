// 언어 표 교차 확인: 원본(reference/src/lang/index.ts)의 changeLanguage 뒤 `language` 와 이 프로젝트의 languageFor 를 깊은 비교로 맞춘다.
// 원본은 safeStructuredClone 을 전역에서 찾으므로(reference/src/ts/polyfill.ts:41) 원본 polyfill 을 먼저 불러 전역을 채운다.
// 언어 표에는 글을 만들어 내는 함수(예: (n) => `...${n}`)가 들어 있다. 함수는 같은 객체가 아니므로 소스 글, 인자 개수, 몇 가지 인자로 부른 결과가 같은지로 비교한다.
import { describe, expect, it } from 'vitest'
import { languageFor } from '../src/shared/lang'

await import('src/ts/polyfill')
const orig = await import('src/lang')

const codes = ['cn', 'de', 'ko', 'vi', 'zh-Hant', 'es', 'en', 'ja', '']
const sampleArgs: any[][] = [[], ['abc'], ['abc', 'def'], [3, 4], ['a', 'b', 'c']]

function callSafely(fn: Function, args: any[]): string {
  try {
    return 'ok:' + JSON.stringify(fn(...args))
  } catch (e) {
    return 'err:' + String(e)
  }
}

// 다른 곳이 있으면 그 경로를 문자열로 돌려준다. 없으면 null.
function firstDifference(a: any, b: any, path = ''): string | null {
  if (typeof a === 'function' || typeof b === 'function') {
    if (typeof a !== typeof b) return `${path}: 함수 여부가 다름`
    if (a.length !== b.length) return `${path}: 인자 개수가 다름`
    if (String(a) !== String(b)) return `${path}: 함수 소스가 다름`
    for (const args of sampleArgs) {
      if (callSafely(a, args) !== callSafely(b, args)) return `${path}: 호출 결과가 다름 ${JSON.stringify(args)}`
    }
    return null
  }
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') {
    return Object.is(a, b) ? null : `${path}: ${JSON.stringify(a)} != ${JSON.stringify(b)}`
  }
  if (Array.isArray(a) !== Array.isArray(b)) return `${path}: 배열 여부가 다름`
  const ka = Object.keys(a)
  const kb = Object.keys(b)
  if (ka.length !== kb.length) return `${path}: 키 개수가 다름 ${ka.length} != ${kb.length}`
  for (let i = 0; i < ka.length; i++) {
    if (ka[i] !== kb[i]) return `${path}: 키 순서나 이름이 다름 ${ka[i]} != ${kb[i]}`
    const d = firstDifference(a[ka[i]], b[ka[i]], `${path}.${ka[i]}`)
    if (d) return d
  }
  return null
}

function countFunctions(a: any): number {
  if (typeof a === 'function') return 1
  if (a && typeof a === 'object') return Object.values(a).reduce((n: number, v) => n + countFunctions(v), 0)
  return 0
}

describe('언어 표 원본 교차 확인', () => {
  it('원본 전역 safeStructuredClone 이 채워져 있다', () => {
    expect(typeof (globalThis as any).safeStructuredClone).toBe('function')
  })

  it('비교 도구가 다른 표를 다르다고 본다', () => {
    orig.changeLanguage('ko')
    expect(firstDifference(languageFor('cn'), orig.language)).not.toBeNull()
    expect(countFunctions(orig.language)).toBeGreaterThan(10)
  })

  for (const code of codes) {
    it(`언어 코드 '${code}'`, () => {
      orig.changeLanguage(code)
      expect(firstDifference(languageFor(code), orig.language)).toBeNull()
    })
  }

  it('원본 언어를 차례로 바꿔 가며 불러도 매번 같다', () => {
    const order = ['ko', 'cn', 'de', 'ko', 'es', 'vi', 'zh-Hant', 'xx', 'ko', 'en', 'cn']
    for (const code of order) {
      orig.changeLanguage(code)
      expect(firstDifference(languageFor(code), orig.language), code).toBeNull()
    }
  })
})
