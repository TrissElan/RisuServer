// AI 도구 교차 확인의 시작 DB. 원본·이 프로젝트에 같은 것을 넣는다.
import { createBlankChar } from '../../src/domain/characterLookup'
import { pickHashRand } from '../../src/shared/random'

export const lore = (comment: string, content: string, key: string, o: Record<string, any> = {}): any => ({
  alwaysActive: false,
  comment,
  content,
  insertorder: 100,
  key,
  mode: 'normal',
  secondkey: '',
  selective: false,
  ...o,
})

export const regex = (comment: string, inn: string, out: string, o: Record<string, any> = {}): any => ({
  comment,
  in: inn,
  out,
  type: 'editdisplay',
  flag: 'g',
  ableFlag: true,
  ...o,
})

export const luaTrigger = (code: string): any => ({
  comment: 'lua',
  type: 'manual',
  conditions: [],
  effect: [{ type: 'triggerlua', code }],
})

// 이름 없는 항목의 표시 이름(원본 characters.ts:464 등: 'Unnamed ' + pickHashRand(5515, ...))
export const unnamedLore = (content: string): string => 'Unnamed ' + pickHashRand(5515, content)
export const unnamedScript = (inn: string, out: string): string => 'Unnamed ' + pickHashRand(5515, inn + out)
export const unnamedAsset = (path: string, ext: string): string => 'Unnamed ' + pickHashRand(5515, path + ext)

function msgs(): any[] {
  return [
    { role: 'char', data: 'Hello there' },
    { role: 'user', data: 'hi' },
    { role: 'char', data: 'How are you' },
    { role: 'user', data: 'fine' },
    { role: 'char', data: 'Good' },
  ]
}

export function aliceChar(): any {
  const c: any = createBlankChar(() => 'cid-alice')
  Object.assign(c, {
    name: 'Alice',
    chaId: 'char-alice',
    firstMessage: 'Hello there',
    desc: 'A description',
    replaceGlobalNote: 'a note',
    alternateGreetings: ['hi', 'yo'],
    backgroundHTML: '<style>a{color:red}</style>',
    globalLore: [
      lore('Castle', 'A big castle', 'castle,keep'),
      lore('Forest', 'Dark forest', 'forest', { alwaysActive: true }),
      lore('', 'secret', 'hidden'),
    ],
    customscript: [regex('Bold', 'a', 'b'), regex('', 'x', 'y', { type: 'editinput', flag: '', ableFlag: false })],
    additionalAssets: [['smile', 'data/smile.png', 'png'], ['', 'data/p2.png', 'png']],
    triggerscript: [luaTrigger('print(1)')],
  })
  c.chats[0].message = msgs()
  return c
}

export function bobChar(): any {
  const c: any = createBlankChar(() => 'cid-bob')
  c.name = 'Bob'
  c.chaId = 'char-bob'
  return c
}

export function teamGroup(): any {
  const c: any = createBlankChar(() => 'cid-team')
  Object.assign(c, {
    type: 'group',
    name: 'Team',
    chaId: 'group-team',
    characters: [],
    characterTalks: [],
    characterActive: [],
    autoMode: false,
    useCharacterLore: false,
  })
  return c
}

export function modA(): any {
  return {
    id: 'mod-a',
    name: 'ModA',
    description: 'first module',
    lowLevelAccess: false,
    backgroundEmbedding: '<style>b{}</style>',
    customModuleToggle: 'x=X',
    lorebook: [lore('ModLore', 'mod lore text', 'mk'), lore('', 'unnamed mod text', 'uk')],
    regex: [regex('ModRegex', 'p', 'q'), regex('', 'm', 'n', { type: 'editoutput' })],
    trigger: [luaTrigger('print(2)')],
  }
}

export function modB(): any {
  return { id: 'mod-b', name: 'ModB', description: 'empty', lorebook: [], regex: [], trigger: [] }
}

export function mcpModule(id: string, url: string): any {
  return { id, name: id, description: 'mcp ' + url, mcp: { url }, lorebook: [], regex: [], trigger: [] }
}

// 기본 시작 DB 덮어쓰기. 선택된 캐릭터(0번)는 Alice.
export function toolsDb(over: Record<string, any> = {}): Record<string, any> {
  return {
    characters: [aliceChar(), bobChar(), teamGroup()],
    modules: [modA(), modB()],
    enabledModules: ['mod-a'],
    ...over,
  }
}
