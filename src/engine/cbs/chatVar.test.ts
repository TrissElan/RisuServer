// 원본: reference/src/ts/parser/tests/chatVar.svelte.test.ts
import fc from 'fast-check'
import { beforeEach, expect, test } from 'vitest'
import type { character } from '../../domain/character'
import { getChatVar, getGlobalChatVar, setChatVar } from './chatVar'
import { createPlainDb, createTestContext, resetChatVariables } from './testOnlyLib'

const ctx = createTestContext({ db: createPlainDb() })
const char0 = () => ctx.db.characters[0] as character

const anyValidDefaultVarKey = fc.string({ minLength: 1, unit: 'grapheme' }).filter((s) => !/[=\n]/.test(s))
const anyValidDefaultVarValue = fc
  .anything()
  .map(JSON.stringify)
  .filter((s) => s !== undefined && !/[=\n]/.test(s))

beforeEach(() => {
  resetChatVariables(ctx.db)
})

test('can get a character default variable', () => {
  fc.assert(
    fc.property(anyValidDefaultVarKey, anyValidDefaultVarValue, (key, value) => {
      char0().defaultVariables = `${key}=${value}`
      expect(getChatVar(ctx, key)).toBe(value)
    })
  )
})

test('can get a template default variable', () => {
  fc.assert(
    fc.property(anyValidDefaultVarKey, anyValidDefaultVarValue, (key, value) => {
      ctx.db.templateDefaultVariables = `${key}=${value}`
      expect(getChatVar(ctx, key)).toBe(value)
    })
  )
})

test('can set and get a chat variable', () => {
  fc.assert(
    fc.property(
      fc.string({ unit: 'grapheme' }),
      fc
        .anything()
        .filter((v) => v !== undefined)
        .map(JSON.stringify),
      (key, value) => {
        setChatVar(ctx, key, value)
        expect(getChatVar(ctx, key)).toBe(value)
      }
    )
  )
})

test('can set a chat variable over its default value', () => {
  char0().defaultVariables = 'char=default'
  ctx.db.templateDefaultVariables = 'template=default'

  setChatVar(ctx, 'char', 'overridden')
  setChatVar(ctx, 'template', 'overridden')

  expect(getChatVar(ctx, 'char')).toBe('overridden')
  expect(getChatVar(ctx, 'template')).toBe('overridden')
})

test('can get a global chat variable', () => {
  fc.assert(
    fc.property(
      fc.string({ unit: 'grapheme' }),
      fc
        .anything()
        .filter((v) => v !== undefined)
        .map(JSON.stringify),
      (key, value) => {
        ctx.db.globalChatVariables[`toggle_${key}`] = value

        expect(getGlobalChatVar(ctx, `toggle_${key}`)).toBe(value)
      }
    )
  )
})

test('returns "null" for undefined variables', () => {
  fc.assert(
    fc.property(fc.string({ unit: 'grapheme' }), (key) => {
      expect(getChatVar(ctx, key)).toBe('null')
      expect(getGlobalChatVar(ctx, `toggle_${key}`)).toBe('null')
    })
  )
})
