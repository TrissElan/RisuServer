// 함수 등록표: 원본 reference/src/ts/cbs.ts 의 registerFunction 호출 수와 같은지, 같은 이름이 두 번 등록될 때 나중 것이 이기는지.
import { describe, expect, test } from 'vitest'
import type { RisuChatParser } from '../contracts/cbs'
import { createCbsParser } from './parser'
import { createDefaultCBSRegisterArg, registerCBS } from './registerCbs'
import { createTestContext } from './testOnlyLib'
import type { CbsContext } from './types'

const seoul = (): CbsContext =>
  createTestContext({
    clientInfo: { screenWidth: 1, screenHeight: 1, language: 'ko-KR', timeZone: 'Asia/Seoul' },
  })

describe('등록표 항목 수', () => {
  const { functionTable, matcherMap } = createCbsParser(createTestContext())

  // 원본 cbs.ts 에서 registerFunction({ 로 시작하는 호출을 센 값(176), 그중 callback 이 'doc_only' 인 것(26)
  test('registerFunction 호출 수는 원본과 같은 176 이다', () => {
    expect(functionTable.length).toBe(176)
  })

  test('설명 전용 항목은 26 개, 호출 가능한 항목은 150 개다', () => {
    expect(functionTable.filter((f) => f.callback === 'doc_only').length).toBe(26)
    expect(functionTable.filter((f) => f.callback !== 'doc_only').length).toBe(150)
  })

  // 호출 가능한 150 개 항목의 이름과 별칭을 모아 중복을 뺀 수(원본 소스에서 센 값 242)
  test('이름과 별칭으로 찾는 키는 242 개다', () => {
    expect(matcherMap.size).toBe(242)
  })

  test('설명 전용 항목은 해석기가 호출하지 않는다', () => {
    for(const name of ['//', '?', 'asset', 'emotion', 'audio', 'bg', 'bgm', 'video', 'video-img', 'image', 'img', 'path', 'raw', 'inlay', 'inlayed', 'inlayeddata', 'source', '#if', '#if_pure', '#when', ':else', '#pure', '#puredisplay', '#escape', '#each', ':each', 'slot', 'position']){
      expect(matcherMap.has(name)).toBe(false)
    }
  })

  test('등록 순서는 원본과 같다(첫 항목 char, 마지막 항목 position)', () => {
    expect(functionTable[0].name).toBe('char')
    expect(functionTable[1].name).toBe('user')
    expect(functionTable[functionTable.length - 1].name).toBe('position')
  })

  test('deprecated 와 internalOnly 표시가 원본과 같다', () => {
    const find = (name: string) => functionTable.find((f) => f.name === name)!
    expect(find('#if').deprecated?.replacement).toBe('#when')
    expect(find('#if_pure').deprecated?.replacement).toBe('#when')
    expect(find('#pure').deprecated?.replacement).toBe('#puredisplay')
    expect(find('__').internalOnly).toBe(true)
    expect(find('char').internalOnly).toBeUndefined()
  })

  test('기본 등록 인자로도 같은 수가 등록된다', () => {
    const names: string[] = []
    registerCBS({
      ...createDefaultCBSRegisterArg(() => 0, () => 0),
      registerFunction: (entry) => { names.push(entry.name) },
    })
    expect(names.length).toBe(176)
  })
})

describe('같은 이름이 두 번 등록될 때', () => {
  test("'time' 은 두 번 등록되고 나중 것(인자를 받아 날짜 형식으로 바꾸는 것)이 이긴다", () => {
    const { functionTable, risuChatParser } = createCbsParser(seoul())
    expect(functionTable.filter((f) => f.name === 'time').length).toBe(2)
    // 첫 번째 등록(인자를 무시하고 h:m:s)이 이기면 '8:5:9' 가 나온다. 두 번째가 이기면 인자의 형식을 쓴다.
    expect(risuChatParser('{{time::HH:mm}}')).toBe('08:05')
    expect(risuChatParser('{{time}}')).toBe('8:5:9')
  })
})

describe('contracts 타입과 언어별 대소문자', () => {
  test('risuChatParser 는 RisuChatParser 타입이다', () => {
    const f: RisuChatParser = createCbsParser(createTestContext()).risuChatParser
    expect(f('{{? 1+2}}')).toBe('3')
  })

  // 원본: reference/src/ts/cbs.ts:1079 (lower), :1088 (upper). 같은 변환 함수의 값은 src/shared/locale.test.ts 가 확인한다.
  test('lower, upper 는 clientInfo.language 로 바꾼다', () => {
    const tr = createCbsParser(createTestContext({ clientInfo: { screenWidth: 1280, screenHeight: 720, language: 'tr', timeZone: 'UTC' } }))
    expect(tr.risuChatParser('{{lower::I}}')).toBe('ı')
    expect(tr.risuChatParser('{{upper::i}}')).toBe('İ')
  })

  test('언어가 빈 문자열이어도 예외 없이 바꾼다', () => {
    const empty = createCbsParser(createTestContext({ clientInfo: { screenWidth: 1280, screenHeight: 720, language: '', timeZone: 'UTC' } }))
    expect(empty.risuChatParser('{{lower::ABC}}')).toBe('abc')
    expect(empty.risuChatParser('{{upper::abc}}')).toBe('ABC')
  })
})
