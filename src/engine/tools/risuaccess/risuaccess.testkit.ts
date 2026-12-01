// src/engine/tools/risuaccess 의 테스트가 함께 쓰는 가짜 바깥 것들.
import { createBlankChar } from '../../../domain/characterLookup'
import type { character, groupChat } from '../../../domain/character'
import type { loreBook } from '../../../domain/lorebook'
import type { RisuModule } from '../../../domain/module'
import type { customscript } from '../../../domain/script'
import type { RPCToolCallContent } from '../mcp/types'
import type { RisuAccessDeps } from './types'

export type TestDb = RisuAccessDeps extends { getDatabase(): infer D } ? D : never

export interface AccessHarness {
  db: TestDb
  deps: RisuAccessDeps
  // 확인창이 받은 문구(들)
  prompts: string[]
  // 지금 선택된 캐릭터를 바꾼다
  select(char: character | groupChat | undefined): void
}

// answers: 확인창 답. 앞에서부터 하나씩 쓰고 다 쓰면 마지막 값을 계속 쓴다. 기본은 늘 허용.
export function makeHarness(
  init: { characters?: (character | groupChat)[]; modules?: RisuModule[]; enabledModules?: string[] } = {},
  answers: boolean[] = [true]
): AccessHarness {
  const db: TestDb = {
    characters: init.characters ?? [],
    modules: init.modules ?? [],
    enabledModules: init.enabledModules ?? [],
  }
  const prompts: string[] = []
  const queue = [...answers]
  let selected: character | groupChat | undefined
  const deps: RisuAccessDeps = {
    getDatabase: () => db,
    getSelectedCharacter: () => selected,
    userDialog: {
      alertConfirm: async (msg: string) => {
        prompts.push(msg)
        return queue.length > 1 ? queue.shift()! : queue[0]
      },
    },
    getAccessPromptTemplate: () => '{{tool}} wants to "{{action}}". Allow?',
  }
  return { db, deps, prompts, select: (c) => { selected = c } }
}

export function makeChar(id: string, name: string, over: Partial<character> = {}): character {
  const c = createBlankChar(() => id)
  c.name = name
  c.chaId = id
  return Object.assign(c, over)
}

export function makeGroup(id: string, name: string): groupChat {
  return { ...makeChar(id, name), type: 'group', characters: [], characterTalks: [], characterActive: [], autoMode: false, useCharacterLore: false } as unknown as groupChat
}

export function makeLorebook(name: string): loreBook {
  return {
    alwaysActive: false,
    comment: name,
    content: `${name}Content`,
    insertorder: 100,
    key: `${name}Key`,
    mode: 'normal',
    secondkey: '',
    selective: false,
  }
}

export function makeRegex(name: string): customscript {
  return {
    ableFlag: true,
    comment: name,
    flag: '',
    in: `${name}In`,
    out: `${name}Out`,
    type: 'editdisplay',
  }
}

export function makeModule(name: string): RisuModule {
  return {
    backgroundEmbedding: '<style>abc</style>',
    customModuleToggle: 'a=b\nc=d',
    id: name,
    description: `${name}Description`,
    lorebook: [],
    lowLevelAccess: false,
    name,
    regex: [],
    trigger: [],
  }
}

export function luaTrigger(code: string): RisuModule['trigger'] {
  return [{ comment: '', conditions: [], effect: [{ code, type: 'triggerlua' }], type: 'manual' }]
}

// 응답 글만 모은다
export function replyText(content: RPCToolCallContent[] | null): string {
  return content!.map((c) => (c as { text: string }).text).join('\n')
}

export function reply(text: unknown): RPCToolCallContent[] {
  return [{ type: 'text', text: typeof text === 'string' ? text : JSON.stringify(text) }]
}
