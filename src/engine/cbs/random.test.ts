// 난수 문법(random, randint, dice, roll, pick, rollp, hash). 난수는 RandomSource 로 받고, 해시 기반은 shared/random 의 pickHashRand 로 낸다.
import { describe, expect, test } from 'vitest'
import type { Database } from '../../domain/database'
import { pickHashRand } from '../../shared/random'
import { createCbsParser } from './parser'
import { createTestContext } from './testOnlyLib'

// 고정 값을 돌려주는 난수. calls 로 호출 횟수를 센다.
const fixed = (value: number) => {
  const state = { calls: 0 }
  const source = { random: () => { state.calls++; return value } }
  return { state, source }
}

const parseWith = (value: number, text: string, arg: { tokenizeAccurate?: boolean } = {}) => {
  const { source } = fixed(value)
  return createCbsParser(createTestContext({ random: source })).risuChatParser(text, arg)
}

const hashDb = (messageCount: number): Database =>
  ({
    characters: [
      {
        type: 'character',
        name: 'Alice',
        chaId: 'cha1',
        chatPage: 0,
        chats: [{ id: 'chat1', message: Array.from({ length: messageCount }, () => ({ role: 'user', data: 'x' })), scriptstate: {} }],
      },
    ],
    globalChatVariables: {},
    templateDefaultVariables: '',
  }) as unknown as Database

describe('random', () => {
  test('인자가 없으면 난수를 그대로 문자열로 낸다', () => {
    expect(parseWith(0.25, '{{random}}')).toBe('0.25')
  })

  test('인자가 여럿이면 그중 하나를 고른다', () => {
    expect(parseWith(0, '{{random::a::b::c::d}}')).toBe('a')
    expect(parseWith(0.5, '{{random::a::b::c::d}}')).toBe('c')
    expect(parseWith(0.99, '{{random::a::b::c::d}}')).toBe('d')
  })

  test('인자가 하나면 쉼표나 콜론으로 나눠 고른다', () => {
    expect(parseWith(0.5, '{{random::a,b,c}}')).toBe('b')
    expect(parseWith(0.99, '{{random::a,b,c}}')).toBe('c')
  })

  test('역슬래시 쉼표는 나누지 않고 쉼표로 낸다', () => {
    expect(parseWith(0, String.raw`{{random::a\,b,c}}`)).toBe('a,b')
    expect(parseWith(0.99, String.raw`{{random::a\,b,c}}`)).toBe('c')
  })

  test('JSON 배열이면 원소를 고르고, 문자열이 아닌 원소는 JSON 으로 낸다', () => {
    expect(parseWith(0.5, '{{random::[1,2,3]}}')).toBe('2')
    expect(parseWith(0.99, '{{random::[1,2,3]}}')).toBe('3')
    expect(parseWith(0, '{{random::["x",{"a":1}]}}')).toBe('x')
    expect(parseWith(0.99, '{{random::["x",{"a":1}]}}')).toBe('{"a":1}')
  })

  test('tokenizeAccurate 이면 항상 첫 번째를 고른다', () => {
    expect(parseWith(0.99, '{{random::a::b::c}}', { tokenizeAccurate: true })).toBe('a')
  })

  test('난수는 RandomSource 에서 한 번만 가져온다', () => {
    const { state, source } = fixed(0.3)
    createCbsParser(createTestContext({ random: source })).risuChatParser('{{random::a::b}}')
    expect(state.calls).toBe(1)
  })
})

describe('randint', () => {
  test('최솟값과 최댓값을 포함한다', () => {
    expect(parseWith(0, '{{randint::5::10}}')).toBe('5')
    expect(parseWith(0.99, '{{randint::5::10}}')).toBe('10')
    expect(parseWith(0.5, '{{randint::1::10}}')).toBe('6')
  })

  test('음수 범위', () => {
    // floor(0.5 * (5 - (-5) + 1)) + (-5) = floor(5.5) - 5 = 0
    expect(parseWith(0.5, '{{randint::-5::5}}')).toBe('0')
  })

  test('숫자가 아니면 NaN', () => {
    expect(parseWith(0.5, '{{randint::a::10}}')).toBe('NaN')
    expect(parseWith(0.5, '{{randint::1::b}}')).toBe('NaN')
  })
})

describe('dice, roll', () => {
  test('dice: XdY', () => {
    expect(parseWith(0.5, '{{dice::2d6}}')).toBe('8')
    expect(parseWith(0, '{{dice::2d6}}')).toBe('2')
    expect(parseWith(0.99, '{{dice::3d6}}')).toBe('18')
    expect(parseWith(0.5, '{{dice::abc}}')).toBe('NaN')
    expect(parseWith(0.5, '{{dice::2}}')).toBe('NaN')
  })

  test('roll: 인자가 없으면 1', () => {
    expect(parseWith(0.99, '{{roll}}')).toBe('1')
  })

  test('roll: 면 수만 쓰면 한 번 굴린다', () => {
    expect(parseWith(0.5, '{{roll::20}}')).toBe('11')
  })

  test('roll: XdY, dY, Xd', () => {
    expect(parseWith(0.75, '{{roll::3d4}}')).toBe('12')
    expect(parseWith(0.5, '{{roll::d6}}')).toBe('4')
    // 면 수가 비면 6
    expect(parseWith(0.5, '{{roll::2d}}')).toBe('8')
  })

  test('roll: 잘못된 입력은 NaN', () => {
    expect(parseWith(0.5, '{{roll::0d6}}')).toBe('NaN')
    expect(parseWith(0.5, '{{roll::2d0}}')).toBe('NaN')
    expect(parseWith(0.5, '{{roll::xd6}}')).toBe('NaN')
    expect(parseWith(0.5, '{{roll::abc}}')).toBe('NaN')
  })
})

describe('해시 기반(pick, rollp, hash)', () => {
  const parseHash = (messageCount: number, text: string, arg: { tokenizeAccurate?: boolean } = {}) =>
    createCbsParser(createTestContext({ db: hashDb(messageCount), random: { random: () => { throw new Error('Random 을 쓰면 안 된다') } } })).risuChatParser(text, arg)

  test('pick: 메시지 수와 캐릭터 id + 채팅 id 로 고른다', () => {
    const h = pickHashRand(3, 'cha1chat1')
    const items = ['a', 'b', 'c']
    expect(parseHash(3, '{{pick::a::b::c}}')).toBe(items[Math.floor(h * 3)])
    expect(parseHash(3, '{{pick}}')).toBe(h.toString())
  })

  test('pick: 메시지 수가 달라지면 값이 달라질 수 있고 같은 입력이면 같은 값이다', () => {
    expect(parseHash(5, '{{pick}}')).toBe(pickHashRand(5, 'cha1chat1').toString())
    expect(parseHash(5, '{{pick}}')).toBe(parseHash(5, '{{pick}}'))
  })

  test('pick: tokenizeAccurate 이면 첫 번째', () => {
    expect(parseHash(3, '{{pick::a::b::c}}', { tokenizeAccurate: true })).toBe('a')
  })

  test('rollp: 주사위마다 메시지 수 + 15 * 번호 로 해시를 낸다', () => {
    const sides = 6
    const expected = [0, 1].reduce((sum, i) => sum + Math.floor(pickHashRand(4 + i * 15, 'cha1chat1') * sides) + 1, 0)
    expect(parseHash(4, '{{rollp::2d6}}')).toBe(expected.toString())
    expect(parseHash(4, '{{rollpick::2d6}}')).toBe(expected.toString())
    expect(parseHash(4, '{{rollp}}')).toBe('1')
    expect(parseHash(4, '{{rollp::0d6}}')).toBe('NaN')
  })

  test('hash: 7자리로 0 을 채운다', () => {
    const expected = ((pickHashRand(0, 'hello') * 10000000) + 1).toFixed(0).padStart(7, '0')
    expect(parseHash(0, '{{hash::hello}}')).toBe(expected)
    expect(expected.length).toBeGreaterThanOrEqual(7)
    expect(parseHash(0, '{{hash::hello}}')).toBe(parseHash(0, '{{hash::hello}}'))
  })
})
