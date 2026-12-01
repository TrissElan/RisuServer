// 비교 도우미 자체 확인. 다른 곳을 실제로 잡아내는지(비교가 헛돌지 않는지) 본다.
import { describe, expect, it } from 'vitest'
import { diffPaths, expectSame, omitPaths, toPlain } from './compare'

describe('compare 도우미', () => {
  it('diffPaths: 값·키 있음/없음·배열 길이·바이트 차이를 경로와 함께 알려 준다', () => {
    const a = { x: 1, y: [1, 2, 3], z: { k: undefined }, b: new Uint8Array([1, 2, 3]) }
    const b = { x: 2, y: [1, 2], z: {}, b: new Uint8Array([1, 9, 3]) }
    const d = diffPaths(toPlain(a), toPlain(b)).map((e) => e.path).sort()
    expect(d).toEqual(['b', 'x', 'y.length', 'z.k'].sort())
  })

  it('diffPaths: 키가 있고 값이 undefined 인 것과 키가 없는 것을 구별한다', () => {
    expect(diffPaths({ a: undefined }, {}).length).toBe(1)
    expect(diffPaths({ a: undefined }, { a: undefined })).toEqual([])
  })

  it('diffPaths: NaN 은 같고, 0 과 -0 은 다르다', () => {
    expect(diffPaths(NaN, NaN)).toEqual([])
    expect(diffPaths(0, -0).length).toBe(1)
  })

  it('toPlain: 바이트 배열은 바이트 배열로, 중첩 객체는 복사한다', () => {
    const src = { u: Buffer.from([1, 2]), n: { m: [1, { q: 2 }] } }
    const p = toPlain(src)
    expect(p.u).toBeInstanceOf(Uint8Array)
    expect(p.n).not.toBe(src.n)
    expect(p.n).toEqual(src.n)
  })

  it('omitPaths: 와일드카드 경로를 지운다', () => {
    const o = omitPaths({ list: [{ id: 1, v: 1 }, { id: 2, v: 2 }], t: 5 }, [{ path: 'list[*].id', reason: '시험' }, { path: 't', reason: '시험' }])
    expect(o).toEqual({ list: [{ v: 1 }, { v: 2 }] })
  })

  it('expectSame: 다르면 경로가 든 오류를 낸다', () => {
    expect(() => expectSame({ a: { b: 1 } }, { a: { b: 2 } }, '라벨')).toThrow(/a\.b/)
    expect(() => expectSame({ a: 1 }, { a: 1 })).not.toThrow()
  })
})
