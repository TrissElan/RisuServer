import { describe, expect, it } from 'vitest'
import { AppendableBuffer } from './appendableBuffer'

// 기대값은 reference/src/ts/globalApi.svelte.ts:1589-1661 의 AppendableBuffer 를 그대로 옮겨 돌려 얻었다.
const arr = (u:Uint8Array) => Array.from(u)
const bytes = (...v:number[]) => new Uint8Array(v)
const filled = (n:number, v:number) => new Uint8Array(n).fill(v)

describe('AppendableBuffer', () => {
  it('새 객체는 비어 있다', () => {
    const b = new AppendableBuffer()
    expect(b.length()).toBe(0)
    expect(arr(b.buffer)).toEqual([])
    expect(b.deapended).toBe(0)
  })

  it('append 를 이어 붙인다', () => {
    const b = new AppendableBuffer()
    b.append(bytes(1, 2, 3))
    b.append(bytes(4, 5))
    expect(arr(b.buffer)).toEqual([1, 2, 3, 4, 5])
    expect(b.length()).toBe(5)
  })

  it('deappend 는 앞을 잘라내고 length 는 그대로다', () => {
    const b = new AppendableBuffer()
    b.append(bytes(1, 2, 3))
    b.append(bytes(4, 5))
    b.deappend(2)
    expect(b.deapended).toBe(2)
    expect(arr(b.buffer)).toEqual([3, 4, 5])
    expect(b.length()).toBe(5)
  })

  it('slice 는 잘라낸 길이를 빼서 계산한다', () => {
    const b = new AppendableBuffer()
    b.append(bytes(1, 2, 3, 4, 5))
    b.deappend(2)
    expect(arr(b.slice(2, 4))).toEqual([3, 4])
    expect(arr(b.slice(3, 5))).toEqual([4, 5])
    expect(arr(b.slice(2, 10))).toEqual([3, 4, 5])
    expect(arr(b.slice(0, 4))).toEqual([4])
    expect(arr(b.slice(0, 2))).toEqual([])
  })

  it('deappend 뒤 append', () => {
    const b = new AppendableBuffer()
    b.append(bytes(1, 2, 3, 4, 5))
    b.deappend(2)
    b.append(bytes(6))
    expect(arr(b.buffer)).toEqual([3, 4, 5, 6])
    expect(b.length()).toBe(6)
  })

  it('clear 는 처음 상태로 되돌린다', () => {
    const b = new AppendableBuffer()
    b.append(bytes(1, 2, 3, 4, 5))
    b.deappend(2)
    b.append(bytes(6))
    b.clear()
    expect(b.length()).toBe(0)
    expect(arr(b.buffer)).toEqual([])
    expect(b.deapended).toBe(0)
    b.append(bytes(9))
    expect(arr(b.buffer)).toEqual([9])
    expect(b.length()).toBe(1)
  })

  it('처음 용량(128바이트)을 넘겨도 한 번에 붙인다', () => {
    const b = new AppendableBuffer()
    const data = new Uint8Array(200)
    for (let i = 0; i < 200; i++) data[i] = i
    b.append(data)
    expect(b.length()).toBe(200)
    expect(arr(b.buffer)).toEqual(arr(data))
  })

  it('용량 경계에서 이어 붙인다', () => {
    const b = new AppendableBuffer()
    b.append(filled(128, 7))
    b.append(bytes(8))
    expect(b.length()).toBe(129)
    expect(b.buffer[128]).toBe(8)
    b.append(filled(300, 1))
    expect(b.length()).toBe(429)
  })

  it('buffer 는 복사본이다', () => {
    const b = new AppendableBuffer()
    b.append(bytes(1, 2))
    const first = b.buffer
    first[0] = 99
    expect(arr(b.buffer)).toEqual([1, 2])
  })

  it('deappend 를 두 번 해도 길이가 이어진다', () => {
    const b = new AppendableBuffer()
    b.append(bytes(1, 2, 3, 4, 5))
    b.deappend(2)
    b.deappend(1)
    expect(b.deapended).toBe(3)
    expect(arr(b.buffer)).toEqual([4, 5])
    expect(b.length()).toBe(5)
    expect(arr(b.slice(3, 5))).toEqual([4, 5])
  })

  it('deappend 뒤 용량을 넘겨 append', () => {
    const b = new AppendableBuffer()
    b.append(filled(100, 1))
    b.deappend(10)
    b.append(filled(50, 2))
    expect(b.length()).toBe(150)
    expect(b.buffer.length).toBe(140)
    expect(b.buffer[89]).toBe(1)
    expect(b.buffer[90]).toBe(2)
    expect(b.buffer[139]).toBe(2)
  })
})
