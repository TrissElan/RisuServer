// 원본: reference/src/ts/parser/tests/cbs/strings.test.ts
// 원본의 Math.floor(Math.random() * a.length) 는 fast-check 가 만든 정수를 길이로 나눈 나머지로 바꿨다(시험 입력을 재현할 수 있게).
import fc from 'fast-check'
import { expect, test } from 'vitest'
import { createCbsParser } from './parser'
import { cbs, createTestContext, validCBSArgProp } from './testOnlyLib'

const { risuChatParser } = createCbsParser(createTestContext())

const validCBSArgPropLong = validCBSArgProp.filter((s) => s.length > 1)

const quickParse = (op: string, ...args: (string | number)[]) => risuChatParser(cbs(op, ...args.map(String)))

test('startswith, endswith, contains', () => {
  expect(quickParse('startswith', 'Hello World', 'Hello')).toBe('1')
  expect(quickParse('endswith', 'Hello World', 'World')).toBe('1')
  expect(quickParse('contains', 'Hello World', 'lo Wo')).toBe('1')

  fc.assert(
    fc.property(validCBSArgPropLong, validCBSArgPropLong, (a, b) => {
      fc.pre(!a.includes(b))

      expect(quickParse('startsWith', a, a.slice(0, -1))).toBe('1')
      expect(quickParse('startsWith', a, b)).toBe('0')

      expect(quickParse('endsWith', a, a.slice(-1))).toBe('1')
      expect(quickParse('endsWith', a, b)).toBe('0')

      expect(quickParse('contains', a, a.slice(0, -1))).toBe('1')
      expect(quickParse('contains', a, a.slice(-1))).toBe('1')
      expect(quickParse('contains', a, a)).toBe('1')
      expect(quickParse('contains', a, b)).toBe('0')
    })
  )
})

test('replace', () => {
  expect(quickParse('replace', 'Hello World', 'o', '0')).toBe('Hell0 W0rld')

  fc.assert(
    fc.property(validCBSArgPropLong, validCBSArgPropLong, fc.nat(), (a, b, n) => {
      const randIndex = n % a.length
      expect(quickParse('replace', a, a[randIndex], b)).toBe(a.replaceAll(a[randIndex], b))
    }),
  )
})

test('split', () => {
  expect(quickParse('split', 'apple,banana,cherry', ',')).toBe(JSON.stringify(['apple', 'banana', 'cherry']))

  fc.assert(
    fc.property(fc.array(validCBSArgPropLong), validCBSArgProp, (arr, b) => {
      const a = arr.join(b)

      expect(quickParse('split', a, b)).toBe(JSON.stringify(a.split(b)))
    }),
  )
})

test('trim', () => {
  expect(quickParse('trim', '  hello world  ')).toBe('hello world')
  expect(quickParse('trim', '  hello  \n  world  ')).toBe('hello  \n  world')

  fc.assert(
    fc.property(validCBSArgProp, (a) => {
      expect(quickParse('trim', a)).toBe(a.trim())
    }),
  )
})

test('length', () => {
  expect(quickParse('length', 'Hello')).toBe('5')

  fc.assert(
    fc.property(validCBSArgProp, (a) => {
      expect(quickParse('length', a)).toBe(String(a.length))
    }),
  )
})

test('capitalize, lower, upper', () => {
  expect(quickParse('capitalize', 'hello world')).toBe('Hello world')
  expect(quickParse('lower', 'Hello WORLD')).toBe('hello world')
  expect(quickParse('upper', 'Hello WORLD')).toBe('HELLO WORLD')

  fc.assert(
    fc.property(validCBSArgProp, (a) => {
      expect(quickParse('capitalize', a)).toBe(a.charAt(0).toUpperCase() + a.slice(1))
      // 컨텍스트의 언어가 en-US 이므로 기대값도 같은 언어로 계산한다
      expect(quickParse('lower', a)).toBe(a.toLocaleLowerCase('en-US'))
      expect(quickParse('upper', a)).toBe(a.toLocaleUpperCase('en-US'))
    }),
  )
})

test('reverse', () => {
  const splitByPoints = (str: string) => [...str].reverse().join('')

  expect(quickParse('reverse', 'Hello World')).toBe('dlroW olleH')
  // No combiner: 👦‍👧‍👩‍👨
  // Intended behavior. See https://github.com/kwaroran/Risuai/pull/1151#issuecomment-3714792523
  expect(quickParse('reverse', '👨‍👩‍👧‍👦')).toBe(splitByPoints('👨‍👩‍👧‍👦'))

  fc.assert(
    fc.property(validCBSArgProp, (a) => {
      expect(quickParse('reverse', a)).toBe(splitByPoints(a))
    }),
  )
})

test('unicodeencode', () => {
  fc.assert(
    fc.property(validCBSArgProp, fc.nat(), (a, n) => {
      const randIndex = n % a.length
      expect(quickParse('unicodeencode', a, randIndex)).toBe(String(a.charCodeAt(randIndex)))
    }),
  )
})

test('unicodedecode, u', () => {
  fc.assert(
    fc.property(fc.integer(), (a) => {
      expect(quickParse('unicodedecode', a)).toBe(String.fromCharCode(a))
      expect(quickParse('u', a.toString(16))).toBe(String.fromCharCode(a))
    }),
  )
})
