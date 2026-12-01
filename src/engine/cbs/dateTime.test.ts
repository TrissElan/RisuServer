// 시간대 계산 도구와 로케일 도구.
import { describe, expect, test } from 'vitest'
import { createDateTimeFormat, localeDateString, localeTimeString, zonedMidnightMs, zonedParts } from './dateTime'

describe('zonedParts', () => {
  test('UTC', () => {
    expect(zonedParts(Date.UTC(2024, 0, 15, 23, 5, 9), 'UTC')).toEqual({ year: 2024, month: 1, day: 15, hour: 23, minute: 5, second: 9 })
  })

  test('서울은 UTC+9 이므로 날짜가 넘어간다', () => {
    expect(zonedParts(Date.UTC(2024, 0, 15, 23, 5, 9), 'Asia/Seoul')).toEqual({ year: 2024, month: 1, day: 16, hour: 8, minute: 5, second: 9 })
  })

  test('연말에서 연초로 넘어간다', () => {
    expect(zonedParts(Date.UTC(2023, 11, 31, 23, 0, 0), 'Asia/Seoul')).toEqual({ year: 2024, month: 1, day: 1, hour: 8, minute: 0, second: 0 })
  })

  test('자정은 0시이고 24시가 아니다', () => {
    expect(zonedParts(Date.UTC(2024, 0, 1, 0, 0, 0), 'UTC').hour).toBe(0)
    expect(zonedParts(Date.UTC(2024, 0, 1, 15, 0, 0), 'Asia/Seoul').hour).toBe(0)
  })

  test('서머타임이 있는 시간대(로스앤젤레스 겨울 UTC-8, 여름 UTC-7)', () => {
    expect(zonedParts(Date.UTC(2024, 0, 15, 12, 0, 0), 'America/Los_Angeles').hour).toBe(4)
    expect(zonedParts(Date.UTC(2024, 6, 15, 12, 0, 0), 'America/Los_Angeles').hour).toBe(5)
  })

  test('30분 단위 시간대(인도 UTC+5:30)', () => {
    expect(zonedParts(Date.UTC(2024, 0, 15, 0, 0, 0), 'Asia/Kolkata')).toMatchObject({ day: 15, hour: 5, minute: 30 })
  })

  test('없는 시간대 이름은 오류', () => {
    expect(() => zonedParts(0, 'Not/AZone')).toThrow(RangeError)
  })
})

describe('zonedMidnightMs', () => {
  test('서울 2024-01-01 00:00 은 UTC 로 2023-12-31 15:00', () => {
    expect(zonedMidnightMs('Asia/Seoul', 2024, 0, 1)).toBe(Date.UTC(2023, 11, 31, 15, 0, 0))
  })

  test('day 0 은 전달의 마지막 날이다(new Date(year, 0, 0) 과 같다)', () => {
    expect(zonedMidnightMs('UTC', 2024, 0, 0)).toBe(Date.UTC(2023, 11, 31, 0, 0, 0))
    // 미국 동부 겨울은 UTC-5
    expect(zonedMidnightMs('America/New_York', 2024, 0, 0)).toBe(Date.UTC(2023, 11, 31, 5, 0, 0))
  })

  test('서머타임 기간의 자정(미국 동부 UTC-4)', () => {
    expect(zonedMidnightMs('America/New_York', 2024, 6, 1)).toBe(Date.UTC(2024, 6, 1, 4, 0, 0))
  })
})

describe('createDateTimeFormat', () => {
  const fmt = createDateTimeFormat(() => Date.UTC(2024, 0, 15, 23, 5, 9), 'Asia/Seoul')

  test('time 이 0 이면 현재 시각을 쓴다', () => {
    expect(fmt('YYYY-MM-DD HH:mm:ss')).toBe('2024-01-16 08:05:09')
    expect(fmt('YYYY-MM-DD HH:mm:ss', 0)).toBe('2024-01-16 08:05:09')
  })

  test('time 이 있으면 그 값을 밀리초로 읽는다', () => {
    expect(fmt('YYYY-MM-DD HH:mm:ss', Date.UTC(2020, 5, 30, 16, 0, 0))).toBe('2020-07-01 01:00:00')
  })

  test('빈 형식은 빈 문자열', () => {
    expect(fmt('')).toBe('')
  })

  test('잘못된 시각이면 월 이름 계산에서 오류가 난다(원본과 같다)', () => {
    expect(() => fmt('YYYY', Number.POSITIVE_INFINITY)).toThrow(RangeError)
  })
})

describe('locale 도구', () => {
  test('시간과 날짜 문자열', () => {
    const at = Date.UTC(2024, 0, 15, 23, 5, 9)
    expect(localeTimeString(at, 'ko-KR', 'Asia/Seoul')).toBe('오전 8:05:09')
    expect(localeDateString(at, 'ko-KR', 'Asia/Seoul')).toBe('2024. 1. 16.')
    expect(localeTimeString(at, 'en-GB', 'UTC')).toBe('23:05:09')
    expect(localeDateString(at, 'en-GB', 'UTC')).toBe('15/01/2024')
  })

  test('올바르지 않은 언어 태그는 en-US 로 낸다', () => {
    const at = Date.UTC(2024, 0, 15, 23, 5, 9)
    expect(localeDateString(at, 'not a tag!!', 'UTC')).toBe('1/15/2024')
  })
})
