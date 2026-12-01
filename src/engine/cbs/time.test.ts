// 시각 문법(time, date, isotime, isodate, unixtime, messagetime, messagedate, idleduration, dateTimeFormat 등).
// 고정 시각: 2024-01-15T23:05:09Z = unix 1705359909.
//   Asia/Seoul(UTC+9)          : 2024-01-16(화) 08:05:09
//   America/Los_Angeles(UTC-8) : 2024-01-15(월) 15:05:09
import { describe, expect, test } from 'vitest'
import type { Database } from '../../domain/database'
import type { Message } from '../../domain/chat'
import { createCbsParser } from './parser'
import { createTestContext } from './testOnlyLib'
import type { CbsContext } from './types'

const NOW = Date.UTC(2024, 0, 15, 23, 5, 9)

const ctxAt = (timeZone: string, now = NOW, language = 'en-US'): CbsContext =>
  createTestContext({
    clock: { now: () => now },
    clientInfo: { screenWidth: 1, screenHeight: 1, language, timeZone },
  })

const parseAt = (timeZone: string, text: string, now = NOW, language = 'en-US') =>
  createCbsParser(ctxAt(timeZone, now, language)).risuChatParser(text)

const makeDb = (messages: Message[]): Database =>
  ({
    characters: [
      {
        type: 'character',
        name: 'Alice',
        chaId: 'cha1',
        chatPage: 0,
        firstMessage: 'FIRST',
        alternateGreetings: [],
        chats: [{ id: 'chat1', message: messages, note: '', localLore: [], scriptstate: {}, fmIndex: -1 }],
      },
    ],
    globalChatVariables: {},
    templateDefaultVariables: '',
  }) as unknown as Database

describe('시간대에 따라 달라지는 값', () => {
  test('time: 지역 시각을 0 채움 없이 h:m:s 로 낸다', () => {
    expect(parseAt('Asia/Seoul', '{{time}}')).toBe('8:5:9')
    expect(parseAt('America/Los_Angeles', '{{time}}')).toBe('15:5:9')
    expect(parseAt('UTC', '{{time}}')).toBe('23:5:9')
  })

  test('date: 지역 날짜를 0 채움 없이 Y-M-D 로 낸다', () => {
    expect(parseAt('Asia/Seoul', '{{date}}')).toBe('2024-1-16')
    expect(parseAt('America/Los_Angeles', '{{date}}')).toBe('2024-1-15')
  })

  test('isotime, isodate, unixtime 은 시간대와 무관하다', () => {
    for(const tz of ['Asia/Seoul', 'America/Los_Angeles', 'UTC']){
      expect(parseAt(tz, '{{isotime}}')).toBe('23:5:9')
      expect(parseAt(tz, '{{isodate}}')).toBe('2024-1-15')
      expect(parseAt(tz, '{{unixtime}}')).toBe('1705359909')
    }
  })

  test('자정과 정오 경계에서 시가 0~23 으로 나온다(24 가 아니다)', () => {
    expect(parseAt('UTC', '{{time}}', Date.UTC(2024, 0, 1, 0, 0, 0))).toBe('0:0:0')
    expect(parseAt('UTC', '{{date::HH hh A}}', Date.UTC(2024, 0, 1, 0, 0, 0))).toBe('00 12 AM')
    expect(parseAt('UTC', '{{date::HH hh A}}', Date.UTC(2024, 0, 1, 12, 0, 0))).toBe('12 12 PM')
  })

  test('서머타임 전환 시각(미국 동부, 2024-03-10 07:00Z)', () => {
    expect(parseAt('America/New_York', '{{time}}', Date.UTC(2024, 2, 10, 6, 59, 0))).toBe('1:59:0')
    expect(parseAt('America/New_York', '{{time}}', Date.UTC(2024, 2, 10, 7, 30, 0))).toBe('3:30:0')
  })

  test('연도가 바뀌는 시각(서울 2024-01-01 08:00)', () => {
    const at = Date.UTC(2023, 11, 31, 23, 0, 0)
    expect(parseAt('Asia/Seoul', '{{date}}', at)).toBe('2024-1-1')
    expect(parseAt('Asia/Seoul', '{{date::YYYY-MM-DD HH:mm:ss}}', at)).toBe('2024-01-01 08:00:00')
    expect(parseAt('Asia/Seoul', '{{date::DDDD}}', at)).toBe('1')
  })
})

describe('date 의 형식 문자열(dateTimeFormat)', () => {
  test('숫자 형식', () => {
    expect(parseAt('Asia/Seoul', '{{date::YYYY-MM-DD HH:mm:ss}}')).toBe('2024-01-16 08:05:09')
    expect(parseAt('Asia/Seoul', '{{date::YY}}')).toBe('24')
    expect(parseAt('America/Los_Angeles', '{{date::YYYY-MM-DD HH:mm}}')).toBe('2024-01-15 15:05')
    expect(parseAt('Asia/Seoul', '{{date::hh:mm A}}')).toBe('08:05 AM')
    expect(parseAt('America/Los_Angeles', '{{date::hh:mm A}}')).toBe('03:05 PM')
  })

  test('월, 요일 이름은 영어이고 시간대의 날짜를 쓴다', () => {
    expect(parseAt('Asia/Seoul', '{{date::MMMM}}')).toBe('January')
    expect(parseAt('Asia/Seoul', '{{date::MMM DD}}')).toBe('Jan 16')
    expect(parseAt('Asia/Seoul', '{{date::dddd}}')).toBe('Tuesday')
    expect(parseAt('Asia/Seoul', '{{date::ddd}}')).toBe('Tue')
    expect(parseAt('America/Los_Angeles', '{{date::dddd}}')).toBe('Monday')
  })

  test('원본의 치환 순서 때문에 8월의 A 가 오전/오후로 바뀐다', () => {
    // MMMM 이 August 로 바뀐 뒤 마지막의 /A/g 치환이 A 를 AM/PM 으로 바꾼다(원본 그대로)
    expect(parseAt('UTC', '{{date::MMMM}}', Date.UTC(2024, 7, 5, 3, 0, 0))).toBe('AMugust')
    expect(parseAt('UTC', '{{date::MMMM}}', Date.UTC(2024, 7, 5, 15, 0, 0))).toBe('PMugust')
  })

  test('DDDD: 해당 연도의 몇 번째 날인지(자정 기준 일수, 소수 버림)', () => {
    expect(parseAt('Asia/Seoul', '{{date::DDDD}}')).toBe('16')
    // 2024 는 윤년: 1월 31 + 2월 29 + 1 = 61
    expect(parseAt('UTC', '{{date::DDDD}}', Date.UTC(2024, 2, 1, 12, 0, 0))).toBe('61')
    // 미국 동부 2024-03-10: 31 + 29 + 10 = 70
    expect(parseAt('America/New_York', '{{date::DDDD}}', Date.UTC(2024, 2, 10, 7, 30, 0))).toBe('70')
  })

  test('X, x 는 초와 밀리초 단위의 시각이다', () => {
    expect(parseAt('Asia/Seoul', '{{date::X}}')).toBe('1705359909')
    expect(parseAt('Asia/Seoul', '{{date::x}}')).toBe('1705359909000')
  })

  test('두 번째 인자는 1000 으로 나눈 값을 밀리초로 읽는다(원본의 단위 혼동)', () => {
    // 1640995200000 / 1000 = 1640995200 를 밀리초로 읽어 1970-01-19
    expect(parseAt('UTC', '{{date::YYYY-MM-DD::1640995200000}}')).toBe('1970-01-19')
    expect(parseAt('UTC', '{{date::x::1640995200000}}')).toBe('1640995200')
    expect(parseAt('UTC', '{{date::X::1640995200000}}')).toBe('1640995')
  })

  test('숫자가 아닌 두 번째 인자는 현재 시각으로 처리한다', () => {
    expect(parseAt('Asia/Seoul', '{{date::YYYY::abc}}')).toBe('2024')
    expect(parseAt('Asia/Seoul', '{{date::YYYY-MM-DD::abc}}')).toBe('2024-01-16')
  })

  test('빈 형식, 앞의 콜론, 300자 초과', () => {
    expect(parseAt('UTC', '{{date::}}')).toBe('')
    expect(parseAt('UTC', '{{date:::YYYY}}')).toBe('2024')
    expect(parseAt('UTC', `{{date::${'Y'.repeat(301)}}}`)).toBe('')
    expect(parseAt('UTC', `{{date::${'-'.repeat(300)}}}`)).toBe('-'.repeat(300))
  })

  test('datetimeformat 별칭과 time 의 인자 형식', () => {
    expect(parseAt('Asia/Seoul', '{{datetimeformat::HH:mm}}')).toBe('08:05')
    expect(parseAt('Asia/Seoul', '{{time::HH:mm}}')).toBe('08:05')
  })
})

describe('메시지 시각', () => {
  const t0 = Date.UTC(2024, 0, 15, 23, 5, 9)
  const messages: Message[] = [
    { role: 'user', data: 'hi', time: t0 },
    { role: 'char', data: 'yo' },
  ]
  const parseMsg = (language: string, timeZone: string, text: string, arg: { chatID?: number, tokenizeAccurate?: boolean } = { chatID: 0 }) => {
    const ctx = createTestContext({
      db: makeDb(messages),
      clientInfo: { screenWidth: 1, screenHeight: 1, language, timeZone },
    })
    return createCbsParser(ctx).risuChatParser(text, arg)
  }

  test('messagetime, messagedate 는 언어와 시간대로 낸다', () => {
    expect(parseMsg('ko-KR', 'Asia/Seoul', '{{messagetime}}')).toBe('오전 8:05:09')
    expect(parseMsg('ko-KR', 'Asia/Seoul', '{{messagedate}}')).toBe('2024. 1. 16.')
    expect(parseMsg('en-GB', 'UTC', '{{messagetime}}')).toBe('23:05:09')
    expect(parseMsg('en-GB', 'UTC', '{{messagedate}}')).toBe('15/01/2024')
  })

  test('시각이 없거나 메시지 번호가 없으면 오류 문구를 낸다', () => {
    expect(parseMsg('en-GB', 'UTC', '{{messagetime}}', { chatID: 1 })).toBe('[Cannot get time, message was sent in older version]')
    expect(parseMsg('en-GB', 'UTC', '{{messagedate}}', { chatID: 1 })).toBe('[Cannot get time, message was sent in older version]')
    expect(parseMsg('en-GB', 'UTC', '{{messagetime}}', { chatID: -1 })).toBe('[Cannot get time]')
    expect(parseMsg('en-GB', 'UTC', '{{messagetime}}', { chatID: 0, tokenizeAccurate: true })).toBe('00:00:00')
  })

  test('messageunixtimearray 는 시각이 없는 메시지를 0 으로 낸다', () => {
    expect(parseMsg('en-GB', 'UTC', '{{messageunixtimearray}}')).toBe(JSON.stringify([`${t0}`, '0']))
  })
})

describe('대기 시간', () => {
  const parseIdle = (messages: Message[], now: number, text: string, arg: { chatID?: number } = {}) => {
    const ctx = createTestContext({ db: makeDb(messages), clock: { now: () => now } })
    return createCbsParser(ctx).risuChatParser(text, arg)
  }

  test('idleduration: 마지막 메시지부터 지금까지', () => {
    const last = 1_000_000
    // 3725 초 = 1시간 2분 5초
    expect(parseIdle([{ role: 'user', data: 'a', time: last }], last + 3_725_000, '{{idleduration}}')).toBe('1:02:05')
    expect(parseIdle([], 5, '{{idleduration}}')).toBe('00:00:00')
    expect(parseIdle([{ role: 'user', data: 'a' }], 5, '{{idleduration}}')).toBe('[Cannot get time, message was sent in older version]')
    // 100 시간을 넘어도 시는 계속 늘어난다
    expect(parseIdle([{ role: 'user', data: 'a', time: 1000 }], 1000 + 100 * 3600_000 + 7_000, '{{idleduration}}')).toBe('100:00:07')
    // 시각이 0 이면 원본은 "시각 없음"으로 본다
    expect(parseIdle([{ role: 'user', data: 'a', time: 0 }], 5, '{{idleduration}}')).toBe('[Cannot get time, message was sent in older version]')
  })

  test('messageidleduration: 앞뒤 사용자 메시지 사이', () => {
    const msgs: Message[] = [
      { role: 'user', data: 'a', time: 1_000_000 },
      { role: 'char', data: 'b', time: 1_000_500 },
      { role: 'user', data: 'c', time: 1_000_000 + 3_661_000 },
      { role: 'char', data: 'd', time: 9_999_999 },
    ]
    // 3661 초 = 1시간 1분 1초
    expect(parseIdle(msgs, 0, '{{messageidleduration}}', { chatID: 3 })).toBe('1:01:01')
    expect(parseIdle(msgs, 0, '{{messageidleduration}}', { chatID: 2 })).toBe('1:01:01')
    // 사용자 메시지가 하나뿐
    expect(parseIdle(msgs, 0, '{{messageidleduration}}', { chatID: 0 })).toBe('[No previous user message found]')
    expect(parseIdle(msgs, 0, '{{messageidleduration}}', { chatID: -1 })).toBe('[Cannot get time]')
    // 사용자 메시지가 없음
    expect(parseIdle([{ role: 'char', data: 'x', time: 1 }], 0, '{{messageidleduration}}', { chatID: 0 })).toBe('[No user message found]')
  })
})
