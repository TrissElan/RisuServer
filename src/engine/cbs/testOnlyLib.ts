// 테스트 전용. 제품 코드에서 가져오지 않는다.
// CBS 테스트 보조. 원본 테스트의 lib.ts 와, 원본 테스트가 vi.mock 으로 넣어 주던 값(DBState.db, selectedCharID 등)을 컨텍스트로 만든다.
import fc from 'fast-check'
import type { Database } from '../../domain/database'
import { findCharacterbyId } from '../../domain/characterLookup'
import type { CbsContext } from './types'

// 원본: reference/src/ts/parser/tests/cbs/lib.ts:4-5
export const cbs = (op: string, ...args: string[]): string =>
  `{{${op}${args.length > 0 ? '::' : ''}${args.join('::')}}}`

// 원본: reference/src/ts/parser/tests/cbs/lib.ts:11-21
// 원본은 전역 DBState.db 를 고쳤다. 여기서는 받은 db 를 고친다.
export const resetChatVariables = (db: Database): void => {
  for (const char of db.characters) {
    for (const chat of char.chats) {
      chat.scriptstate = {}
    }
    char.defaultVariables = ''
  }

  db.globalChatVariables = {}
  db.templateDefaultVariables = ''
}

// 원본: reference/src/ts/parser/tests/cbs/lib.ts:23-37
export const trimVarPrefix = (key: unknown): string => {
  if (typeof key !== 'string') {
    return 'null'
  }

  if (key.startsWith('$')) {
    return key.slice(1)
  }

  if (key.startsWith('toggle_')) {
    return key.slice('toggle_'.length)
  }

  return 'null'
}

// 원본: reference/src/ts/parser/tests/cbs/lib.ts:39-45
/** No hashes, colons, curly braces, line breaks */
export const validCBSArgRegExp = /^[^#:{}\r\n]+$/
// 원본: reference/src/ts/parser/tests/cbs/lib.ts:39-45
export const validCBSArgProp = fc.oneof(
  fc.stringMatching(validCBSArgRegExp),
  fc.string({ unit: 'grapheme' }).filter((s) => validCBSArgRegExp.test(s))
)

// 원본: reference/src/ts/parser/tests/cbs/conditionals.test.ts:25-36 (varStorage)
// 읽는 키를 값으로 돌려주는 객체
export const createVarStorage = (): { [key: string]: string } =>
  new Proxy(
    {},
    {
      get(_, prop) {
        return trimVarPrefix(prop)
      },
    },
  ) as { [key: string]: string }

// 원본: reference/src/ts/parser/tests/cbs/conditionals.test.ts:38-63 (stores.svelte 모킹의 DBState.db)
// scriptstate 와 globalChatVariables 가 varStorage 다.
export const createVarStorageDb = (): Database => {
  const varStorage = createVarStorage()
  return {
    characters: [
      {
        chatPage: 0,
        chats: [{ scriptstate: varStorage }],
        defaultVariables: '',
      },
    ],
    globalChatVariables: varStorage,
    templateDefaultVariables: '',
  } as unknown as Database
}

// 원본: reference/src/ts/parser/tests/cbs/loop.test.ts:24-48
// 변수는 빈 객체에서 시작한다.
export const createPlainDb = (): Database => {
  return {
    characters: [
      {
        chatPage: 0,
        chats: [{ scriptstate: {} }],
        defaultVariables: '',
      },
    ],
    globalChatVariables: {},
    templateDefaultVariables: '',
  } as unknown as Database
}

// 원본: reference/src/ts/parser/tests/cbs/loop.test.ts:9-17 (appVer '1234.5.67'), reference/src/ts/parser/tests/cbs/conditionals.test.ts:38-63 (selectedCharID 0)
// 시각, 난수, 화면 크기, 언어, 시간대, findCharacterById 의 newId 는 원본에 없는 시험용 고정값이다.
export const createTestContext = (overrides: Partial<CbsContext> = {}): CbsContext => {
  const ctx: CbsContext = {
    db: createVarStorageDb(),
    selectedCharID: 0,
    clock: { now: () => Date.UTC(2024, 0, 15, 23, 5, 9) },
    random: { random: () => 0.5 },
    clientInfo: { screenWidth: 1280, screenHeight: 720, language: 'en-US', timeZone: 'UTC' },
    currentTriggerId: null,
    appVer: '1234.5.67',
    getUserName: () => 'User',
    getPersonaPrompt: () => '',
    getModules: () => [],
    getModuleLorebooks: () => [],
    getModelInfo: (model: string) => ({
      id: model,
      name: 'Test Model',
      shortName: 'Test',
      internalID: 'test-internal',
      format: 0,
      provider: 0,
      tokenizer: 0,
      flags: [],
    }),
    findCharacterById: () => {
      throw new Error('unreachable')
    },
    ...overrides,
  }
  if (overrides.findCharacterById === undefined) {
    ctx.findCharacterById = (id: string) => findCharacterbyId(ctx.db, id, () => 'test-uuid')
  }
  return ctx
}
