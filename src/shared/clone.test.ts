import { describe, expect, it } from 'vitest'
import { safeStructuredClone } from './clone'

describe('safeStructuredClone', () => {
  it('일반 객체를 깊은 복사한다', () => {
    const src = { a: 1, b: { c: [1, 2, { d: 'x' }] }, e: null }
    const out = safeStructuredClone(src)
    expect(out).toEqual(src)
    expect(out).not.toBe(src)
    expect(out.b).not.toBe(src.b)
    expect(out.b.c[2]).not.toBe(src.b.c[2])
  })

  it('함수가 든 객체도 예외 없이 복제한다', () => {
    const fn = () => 1
    const src = { name: 'x', fn, nested: { fn } }
    expect(() => structuredClone(src)).toThrow()
    const out = safeStructuredClone(src)
    expect(out.name).toBe('x')
    expect(out).not.toBe(src)
    expect(out.nested).not.toBe(src.nested)
    expect(typeof out.fn).toBe('function')
  })

  it('원본 객체를 바꾸지 않는다', () => {
    const src = { list: [1, 2, 3] }
    const out = safeStructuredClone(src)
    out.list.push(4)
    expect(src.list).toEqual([1, 2, 3])
  })
})
