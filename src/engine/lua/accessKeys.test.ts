import { expect, test } from 'vitest'
import { createLuaAccessKeys } from './accessKeys'

test('집합 세 개를 만들고 만들 때마다 새것이다', () => {
  const a = createLuaAccessKeys()
  const b = createLuaAccessKeys()
  a.safe.add('x')
  expect(a.safe.has('x')).toBe(true)
  expect(a.editDisplay.size).toBe(0)
  expect(a.lowLevel.size).toBe(0)
  expect(b.safe.size).toBe(0)
  expect(a.safe).not.toBe(a.lowLevel)
})
