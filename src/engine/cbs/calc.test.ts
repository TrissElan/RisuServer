// 계산식({{? ...}}, {{calc::...}}). 원본: reference/src/ts/process/infunctions.ts 에는 테스트가 없어 코드를 따라 손으로 구한 값을 쓴다.
import { describe, expect, test } from 'vitest'
import { calcString } from './calc'
import { createCbsParser } from './parser'
import { createPlainDb, createTestContext } from './testOnlyLib'
import type { character } from '../../domain/character'

const noVars = { getChatVar: () => 'null', getGlobalChatVar: () => 'null' }

describe('calcString', () => {
  test('사칙연산과 우선순위', () => {
    expect(calcString(noVars, '1+2')).toBe(3)
    expect(calcString(noVars, '2+2*3')).toBe(8)
    expect(calcString(noVars, '10-4-3')).toBe(3)
    expect(calcString(noVars, '5/2')).toBe(2.5)
    expect(calcString(noVars, '7%4')).toBe(3)
    expect(calcString(noVars, '2^3')).toBe(8)
  })

  test('괄호', () => {
    expect(calcString(noVars, '(2*3)+4')).toBe(10)
    expect(calcString(noVars, '2*(3+4)')).toBe(14)
    expect(calcString(noVars, '((1+2))*3')).toBe(9)
  })

  test('공백은 무시한다', () => {
    expect(calcString(noVars, ' 1 + 2 * 3 ')).toBe(7)
  })

  test('비교와 논리', () => {
    expect(calcString(noVars, '1<2')).toBe(1)
    expect(calcString(noVars, '2<1')).toBe(0)
    expect(calcString(noVars, '2>=2')).toBe(1)
    expect(calcString(noVars, '2<=1')).toBe(0)
    expect(calcString(noVars, '3==3')).toBe(1)
    expect(calcString(noVars, '3!=3')).toBe(0)
    expect(calcString(noVars, '1&&0')).toBe(0)
    expect(calcString(noVars, '1||0')).toBe(1)
  })

  test('음수', () => {
    expect(calcString(noVars, '-3+5')).toBe(2)
    expect(calcString(noVars, '2*-3')).toBe(-6)
    expect(calcString(noVars, '(-2)*3')).toBe(-6)
  })

  test('빈 식과 닫히지 않은 괄호', () => {
    expect(calcString(noVars, '')).toBe(0)
    expect(calcString(noVars, '(1+2')).toBe(3)
  })

  test('null 은 0 으로 본다', () => {
    expect(calcString(noVars, 'null+5')).toBe(5)
    expect(calcString(noVars, 'NULL*5')).toBe(0)
  })

  test('$채팅변수 와 @전역변수 를 읽는다. 숫자가 아니면 0', () => {
    const vars = {
      getChatVar: (key: string) => ({ a: '4', b: 'abc', c: '2.5' } as Record<string, string>)[key] ?? 'null',
      getGlobalChatVar: (key: string) => ({ g: '10' } as Record<string, string>)[key] ?? 'null',
    }
    expect(calcString(vars, '$a+@g')).toBe(14)
    expect(calcString(vars, '$b+1')).toBe(1)
    expect(calcString(vars, '$c*2')).toBe(5)
    expect(calcString(vars, '$none+1')).toBe(1)
    expect(calcString(vars, '@none+1')).toBe(1)
  })
})

describe('CBS 에서 계산식', () => {
  const ctx = createTestContext({ db: createPlainDb() })
  const { risuChatParser } = createCbsParser(ctx)

  test('{{? 식}} 과 {{calc::식}}', () => {
    expect(risuChatParser('{{? 1+2}}')).toBe('3')
    expect(risuChatParser('{{? (2*3)+4}}')).toBe('10')
    expect(risuChatParser('{{calc::2+2*3}}')).toBe('8')
    expect(risuChatParser('{{? 5/2}}')).toBe('2.5')
  })

  test('변수를 읽는다(채팅 변수, 전역 변수)', () => {
    ;(ctx.db.characters[0] as character).chats[0].scriptstate = { $hp: '7' }
    ctx.db.globalChatVariables = { bonus: '3' }
    expect(risuChatParser('{{? $hp+@bonus}}')).toBe('10')
    expect(risuChatParser('{{calc::$hp*2}}')).toBe('14')
  })
})
