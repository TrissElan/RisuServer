import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, test } from 'vitest'
import { createLuaLibraryFiles } from './luaLibraryFiles'

const dir = resolve(process.cwd(), 'resources/lua')

test('resources/lua/json.lua 를 읽는다', async () => {
  const expected = readFileSync(resolve(dir, 'json.lua'), 'utf8')
  expect(await createLuaLibraryFiles(dir).read('json.lua')).toBe(expected)
})

test('없는 이름은 null', async () => {
  expect(await createLuaLibraryFiles(dir).read('nothing.lua')).toBeNull()
})

test('허용하지 않는 이름은 null', async () => {
  const lib = createLuaLibraryFiles(dir)
  expect(await lib.read('../x')).toBeNull()
  expect(await lib.read('..')).toBeNull()
  expect(await lib.read('a/b.lua')).toBeNull()
  expect(await lib.read('a\\b.lua')).toBeNull()
  expect(await lib.read('')).toBeNull()
  expect(await lib.read('json..lua')).toBeNull()
})
