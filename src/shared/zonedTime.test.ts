import { describe, expect, test } from 'vitest'
import { zonedParts } from './zonedTime'

describe('zonedParts', () => {
  test('UTC', () => {
    expect(zonedParts(Date.UTC(2024, 0, 15, 23, 5, 9), 'UTC')).toEqual({ year: 2024, month: 1, day: 15, hour: 23, minute: 5, second: 9 })
  })

  test('서울은 UTC+9 이므로 날짜가 넘어간다', () => {
    expect(zonedParts(Date.UTC(2024, 0, 15, 23, 5, 9), 'Asia/Seoul')).toEqual({ year: 2024, month: 1, day: 16, hour: 8, minute: 5, second: 9 })
  })

  test('자정은 0시이고 24시가 아니다', () => {
    expect(zonedParts(Date.UTC(2024, 0, 1, 0, 0, 0), 'UTC').hour).toBe(0)
    expect(zonedParts(Date.UTC(2024, 0, 1, 15, 0, 0), 'Asia/Seoul').hour).toBe(0)
  })

  test('없는 시간대 이름은 오류', () => {
    expect(() => zonedParts(0, 'Not/AZone')).toThrow(RangeError)
  })
})
