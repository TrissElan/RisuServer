import { expect, test } from 'vitest'
import { luaCodeWrapper } from './wrapper'

// 정확한 문자 일치는 원본과의 교차 확인(parity)이 오류 문구의 줄 번호로 확인한다.
// 기대값은 원본 reference/src/ts/process/scriptings.ts:1302-1476 을 보고 손으로 적었다.
test('사용자 코드가 172번째 줄에 오고, 전체 줄 수가 같다', () => {
  const lines = luaCodeWrapper("return value .. ''").split('\n')
  expect(lines[171]).toBe("return value .. ''")
  expect(lines.length).toBe(173)
  expect(lines[172]).toBe('')
})

test('첫 줄은 빈 줄이고 두 번째 줄은 json 불러오기', () => {
  const lines = luaCodeWrapper('x').split('\n')
  expect(lines[0]).toBe('')
  expect(lines[1]).toBe("json = require 'json'")
})

test('원본 줄 위치의 대표 줄들', () => {
  const lines = luaCodeWrapper('x').split('\n')
  // 원본 1306 -> 4 번째 줄: function getChat(id, index)
  expect(lines[3]).toBe('function getChat(id, index)')
  // 원본 1433 -> 131 번째 줄: callListenMain = async(function(eventType, id, value, meta)
  expect(lines[130]).toBe('callListenMain = async(function(eventType, id, value, meta)')
  // 원본 1472 -> 170 번째 줄: end)
  expect(lines[169]).toBe('end)')
  expect(lines[170]).toBe('')
})

test('코드는 그대로 끼워 넣고 바꾸지 않는다', () => {
  expect(luaCodeWrapper('a\nb')).toContain('\na\nb\n')
})
