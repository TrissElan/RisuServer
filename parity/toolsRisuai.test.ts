// Risuai 내부 접근 도구(internal:risuai) 27개 교차 확인.
// 원본 reference/src/ts/process/mcp/risuaccess/ 를 mcp.ts 의 callMCPTool 로 실제 실행해 이 프로젝트(src/engine/tools/risuaccess)와 비교한다.
// 도구마다 정상 인자, 없는 대상, 그룹 채팅, 잘못된 인자를 부르고 DB 변화와 뜬 확인창(예·아니오 둘 다)을 비교한다.
import { describe, expect, it } from 'vitest'
import { expectToolsParity } from './helpers/toolsScenario'
import type { ToolsOutcome } from './helpers/toolsScenario'
import { aliceChar, bobChar, mcpModule, modA, modB, teamGroup, toolsDb, unnamedAsset, unnamedLore, unnamedScript } from './fixtures/tools'

type Call = [name: string, args: any]
interface Case {
  label: string
  calls: Call[]
  // 확인창에 줄 답(뜨는 순서대로)
  answers?: string[]
  // 원본의 마지막 응답 글이 이 정규식에 맞아야 한다(둘 다 같은 오류로 헛되이 같아지는 것을 막는다)
  text?: RegExp
  // DB 가 바뀌어야 하는지(true/false). 정하지 않으면 확인하지 않는다.
  mutates?: boolean
  // 확인창이 뜬 횟수
  asks?: number
  db?: Record<string, any>
}

const A = 'char-alice'
const lastText = (o: ToolsOutcome): string => {
  const r: any = o.results[o.results.length - 1]
  if (!r || !('ok' in r)) return JSON.stringify(r)
  return (r.ok as any[]).map((c) => c.text).join('\n')
}

function run(c: Case) {
  it(c.label, async () => {
    await expectToolsParity(
      { db: c.db, steps: c.calls.map(([name, args]) => ({ kind: 'call' as const, name, args })), answers: c.answers },
      (o, start) => {
        if (c.text) expect(lastText(o)).toMatch(c.text)
        if (c.asks !== undefined) expect(o.alerts.filter((a) => a.type === 'ask')).toHaveLength(c.asks)
        if (c.mutates !== undefined) expect(JSON.stringify(o.db) !== JSON.stringify(start)).toBe(c.mutates)
        expect(o.leftoverAnswers).toBe(0)
      },
    )
  })
}

// 읽기 도구: 정상, 선택된 캐릭터(id 빈 문자열), 이름으로 찾기, 없는 대상, 그룹 채팅
const NOT_FOUND = /Character with ID nobody not found/
const GROUP = /pointed to a group chat/

describe('캐릭터 읽기 도구', () => {
  const run1 = (label: string, calls: Call[], text?: RegExp) => run({ label, calls, text, mutates: false, asks: 0 })

  run1('risu-get-character-info 전체 필드', [['risu-get-character-info', { id: A, fields: ['name', 'greeting', 'description', 'id', 'replaceGlobalNote', 'alternateGreetings', 'backgroundEmbedding'] }]], /Alice/)
  run1('risu-get-character-info id 빈 문자열은 선택된 캐릭터', [['risu-get-character-info', { id: '', fields: ['name'] }]], /Alice/)
  run1('risu-get-character-info 이름으로 찾기', [['risu-get-character-info', { id: 'Bob', fields: ['name', 'description'] }]], /Bob/)
  run1('risu-get-character-info 없는 필드', [['risu-get-character-info', { id: A, fields: ['name', 'nope'] }]], /does not exist/)
  run1('risu-get-character-info 없는 캐릭터', [['risu-get-character-info', { id: 'nobody', fields: ['name'] }]], NOT_FOUND)
  run1('risu-get-character-info 그룹 채팅', [['risu-get-character-info', { id: 'group-team', fields: ['name'] }]], GROUP)
  run1('risu-get-character-info fields 가 없다', [['risu-get-character-info', { id: A }]])
  run1('risu-get-character-info fields 가 문자열', [['risu-get-character-info', { id: A, fields: 'name' }]])
  run1('risu-get-character-info 빈 fields', [['risu-get-character-info', { id: A, fields: [] }]], /\{\}/)
  run1('risu-get-character-info id 가 숫자', [['risu-get-character-info', { id: 5, fields: ['name'] }]])
  run1('risu-get-character-info 인자가 없다', [['risu-get-character-info', undefined]])

  run1('risu-list-character-lorebooks 기본', [['risu-list-character-lorebooks', { id: A }]], /Castle/)
  run1('risu-list-character-lorebooks count·offset', [['risu-list-character-lorebooks', { id: A, count: 1, offset: 1 }]], /Forest/)
  run1('risu-list-character-lorebooks count 100 초과', [['risu-list-character-lorebooks', { id: A, count: 500 }]])
  run1('risu-list-character-lorebooks count 0, offset 음수', [['risu-list-character-lorebooks', { id: A, count: 0, offset: -4 }]])
  run1('risu-list-character-lorebooks 선택된 캐릭터', [['risu-list-character-lorebooks', { id: '' }]])
  run1('risu-list-character-lorebooks 없는 캐릭터', [['risu-list-character-lorebooks', { id: 'nobody' }]], NOT_FOUND)
  run1('risu-list-character-lorebooks 그룹', [['risu-list-character-lorebooks', { id: 'group-team' }]], GROUP)
  run1('risu-list-character-lorebooks 이름 없는 항목은 해시 이름', [['risu-list-character-lorebooks', { id: A }]], new RegExp(unnamedLore('secret')))

  run1('risu-get-character-lorebook 이름으로', [['risu-get-character-lorebook', { id: A, names: ['Castle', 'Forest'] }]], /big castle/)
  run1('risu-get-character-lorebook 해시 이름으로', [['risu-get-character-lorebook', { id: A, names: [unnamedLore('secret')] }]], /secret/)
  run1('risu-get-character-lorebook 없는 항목', [['risu-get-character-lorebook', { id: A, names: ['Castle', 'Nope'] }]])
  run1('risu-get-character-lorebook names 가 없다', [['risu-get-character-lorebook', { id: A }]])
  run1('risu-get-character-lorebook 없는 캐릭터', [['risu-get-character-lorebook', { id: 'nobody', names: ['x'] }]], NOT_FOUND)
  run1('risu-get-character-lorebook 그룹', [['risu-get-character-lorebook', { id: 'group-team', names: ['x'] }]], GROUP)

  run1('risu-get-character-regex-scripts', [['risu-get-character-regex-scripts', { id: A }]], /Bold/)
  run1('risu-get-character-regex-scripts 해시 이름', [['risu-get-character-regex-scripts', { id: A }]], new RegExp(unnamedScript('x', 'y')))
  run1('risu-get-character-regex-scripts 선택된 캐릭터', [['risu-get-character-regex-scripts', { id: '' }]])
  run1('risu-get-character-regex-scripts 스크립트 없는 캐릭터', [['risu-get-character-regex-scripts', { id: 'char-bob' }]])
  run1('risu-get-character-regex-scripts 없는 캐릭터', [['risu-get-character-regex-scripts', { id: 'nobody' }]], NOT_FOUND)
  run1('risu-get-character-regex-scripts 그룹', [['risu-get-character-regex-scripts', { id: 'group-team' }]], GROUP)

  run1('risu-get-character-additional-assets', [['risu-get-character-additional-assets', { id: A }]], /smile/)
  run1('risu-get-character-additional-assets 해시 이름', [['risu-get-character-additional-assets', { id: A }]], new RegExp(unnamedAsset('data/p2.png', 'png')))
  run1('risu-get-character-additional-assets 없는 캐릭터', [['risu-get-character-additional-assets', { id: 'nobody' }]], NOT_FOUND)
  run1('risu-get-character-additional-assets 그룹', [['risu-get-character-additional-assets', { id: 'group-team' }]], GROUP)

  run1('risu-get-character-lua-script', [['risu-get-character-lua-script', { id: A }]], /print\(1\)/)
  run1('risu-get-character-lua-script 루아 없는 캐릭터', [['risu-get-character-lua-script', { id: 'char-bob' }]])
  run1('risu-get-character-lua-script 없는 캐릭터', [['risu-get-character-lua-script', { id: 'nobody' }]], NOT_FOUND)
  run1('risu-get-character-lua-script 그룹', [['risu-get-character-lua-script', { id: 'group-team' }]], GROUP)

  run1('risu-list-characters 기본', [['risu-list-characters', {}]], /Alice/)
  run1('risu-list-characters count·offset', [['risu-list-characters', { count: 1, offset: 1 }]], /Bob/)
  run1('risu-list-characters count 100 초과, offset 음수', [['risu-list-characters', { count: 1000, offset: -1 }]])
  run1('risu-list-characters count 0', [['risu-list-characters', { count: 0 }]])
  run1('risu-list-characters 인자가 없다', [['risu-list-characters', undefined]])

  run1('risu-get-chat-history 기본', [['risu-get-chat-history', { id: A }]], /Good/)
  run1('risu-get-chat-history count·offset', [['risu-get-chat-history', { id: A, count: 2, offset: 1 }]])
  run1('risu-get-chat-history count 100 초과, offset 음수', [['risu-get-chat-history', { id: A, count: 500, offset: -9 }]])
  run1('risu-get-chat-history 선택된 캐릭터', [['risu-get-chat-history', { id: '' }]])
  run1('risu-get-chat-history 메시지가 없다', [['risu-get-chat-history', { id: 'char-bob' }]])
  run1('risu-get-chat-history 없는 캐릭터', [['risu-get-chat-history', { id: 'nobody' }]], NOT_FOUND)
  run1('risu-get-chat-history 그룹', [['risu-get-chat-history', { id: 'group-team' }]], GROUP)
})

describe('캐릭터 쓰기·삭제 도구 (확인창: 예, 아니오)', () => {
  const both = (label: string, calls: Call[], opts: { text?: RegExp; denied?: RegExp; asks?: number } = {}) => {
    run({ label: `${label} - 예`, calls, answers: Array(calls.length).fill('yes'), text: opts.text, mutates: true, asks: opts.asks ?? calls.length })
    run({ label: `${label} - 아니오`, calls, answers: Array(calls.length).fill('no'), text: opts.denied ?? /Access denied/, mutates: false, asks: opts.asks ?? calls.length })
  }
  // 확인창 없이 오류로 끝나는 쓰기 호출
  const noAsk = (label: string, calls: Call[], text?: RegExp) => run({ label, calls, text, mutates: false, asks: 0 })

  both('risu-set-character-info 여러 필드', [['risu-set-character-info', { id: A, data: { name: 'Alicia', greeting: 'Hey', description: 'New desc', replaceGlobalNote: 'n2', alternateGreetings: ['a'], backgroundEmbedding: '<style>x{}</style>' } }]], { text: /Successfully updated character Alicia/ })
  run({ label: 'risu-set-character-info 없는 필드 (예)', calls: [['risu-set-character-info', { id: A, data: { nope: 1 } }]], answers: ['yes'], text: /does not exist/, mutates: false, asks: 1 })
  run({ label: 'risu-set-character-info 없는 필드가 뒤에 오면 앞 필드는 이미 바뀐다 (예)', calls: [['risu-set-character-info', { id: A, data: { name: 'Zed', nope: 1 } }]], answers: ['yes'], text: /does not exist/, mutates: true, asks: 1 })
  noAsk('risu-set-character-info 없는 캐릭터', [['risu-set-character-info', { id: 'nobody', data: { name: 'x' } }]], NOT_FOUND)
  noAsk('risu-set-character-info 그룹', [['risu-set-character-info', { id: 'group-team', data: { name: 'x' } }]], GROUP)
  run({ label: 'risu-set-character-info data 가 null (예)', calls: [['risu-set-character-info', { id: A, data: null }]], answers: ['yes'], asks: 1 })
  run({ label: 'risu-set-character-info 빈 data (예)', calls: [['risu-set-character-info', { id: A, data: {} }]], answers: ['yes'], mutates: false, asks: 1 })
  run({ label: 'risu-set-character-info 선택된 캐릭터에 쓴다 (예)', calls: [['risu-set-character-info', { id: '', data: { name: 'Sel' } }]], answers: ['yes'], mutates: true, asks: 1 })
  run({ label: 'risu-set-character-info 이름이 빈 캐릭터는 chaId 를 쓴다 (예)', calls: [['risu-set-character-info', { id: A, data: { name: '' } }]], answers: ['yes'], text: /char-alice/, mutates: true, asks: 1 })

  both('risu-set-character-lorebook 있는 항목 고치기', [['risu-set-character-lorebook', { id: A, name: 'Castle', content: 'Ruined', keys: ['ruin'], newName: 'Ruins', alwaysActive: true }]])
  both('risu-set-character-lorebook 새 항목 만들기', [['risu-set-character-lorebook', { id: A, name: 'Lake', content: 'Cold lake', keys: ['lake', 'water'] }]])
  both('risu-set-character-lorebook 해시 이름 항목 고치기', [['risu-set-character-lorebook', { id: A, name: unnamedLore('secret'), content: 'changed' }]])
  both('risu-set-character-lorebook 내용 없이 새 항목', [['risu-set-character-lorebook', { id: A, name: 'Empty' }]])
  noAsk('risu-set-character-lorebook 없는 캐릭터', [['risu-set-character-lorebook', { id: 'nobody', name: 'x' }]], NOT_FOUND)
  noAsk('risu-set-character-lorebook 그룹', [['risu-set-character-lorebook', { id: 'group-team', name: 'x' }]], GROUP)
  run({ label: 'risu-set-character-lorebook name 이 없다 (예)', calls: [['risu-set-character-lorebook', { id: A, content: 'x' }]], answers: ['yes'] })
  run({ label: 'risu-set-character-lorebook keys 가 문자열 (예)', calls: [['risu-set-character-lorebook', { id: A, name: 'Castle', keys: 'a,b' }]], answers: ['yes'] })

  both('risu-delete-character-lorebook', [['risu-delete-character-lorebook', { id: A, name: 'Forest' }]])
  both('risu-delete-character-lorebook 해시 이름', [['risu-delete-character-lorebook', { id: A, name: unnamedLore('secret') }]])
  run({ label: 'risu-delete-character-lorebook 없는 항목 (예)', calls: [['risu-delete-character-lorebook', { id: A, name: 'Nope' }]], answers: ['yes'], mutates: false })
  noAsk('risu-delete-character-lorebook 없는 캐릭터', [['risu-delete-character-lorebook', { id: 'nobody', name: 'x' }]], NOT_FOUND)
  noAsk('risu-delete-character-lorebook 그룹', [['risu-delete-character-lorebook', { id: 'group-team', name: 'x' }]], GROUP)

  both('risu-set-character-regex-scripts 있는 스크립트 고치기', [['risu-set-character-regex-scripts', { id: A, name: 'Bold', in: 'zz', out: 'yy', flag: 'gi', ableFlag: false, type: 'editoutput', newName: 'Bolder' }]])
  both('risu-set-character-regex-scripts 새 스크립트', [['risu-set-character-regex-scripts', { id: A, name: 'New', in: 'q', out: 'w', type: 'editprocess' }]])
  both('risu-set-character-regex-scripts 해시 이름', [['risu-set-character-regex-scripts', { id: A, name: unnamedScript('x', 'y'), out: 'changed' }]])
  both('risu-set-character-regex-scripts 잘못된 type', [['risu-set-character-regex-scripts', { id: A, name: 'Bold', type: 'bogus' }]])
  noAsk('risu-set-character-regex-scripts 없는 캐릭터', [['risu-set-character-regex-scripts', { id: 'nobody', name: 'x' }]], NOT_FOUND)
  noAsk('risu-set-character-regex-scripts 그룹', [['risu-set-character-regex-scripts', { id: 'group-team', name: 'x' }]], GROUP)
  run({ label: 'risu-set-character-regex-scripts 정규식이 잘못됐다 (예)', calls: [['risu-set-character-regex-scripts', { id: A, name: 'Bad', in: '(', out: 'x', flag: 'g' }]], answers: ['yes'] })

  both('risu-delete-character-regex-scripts', [['risu-delete-character-regex-scripts', { id: A, name: 'Bold' }]])
  run({ label: 'risu-delete-character-regex-scripts 없는 스크립트 (예)', calls: [['risu-delete-character-regex-scripts', { id: A, name: 'Nope' }]], answers: ['yes'], mutates: false })
  noAsk('risu-delete-character-regex-scripts 없는 캐릭터', [['risu-delete-character-regex-scripts', { id: 'nobody', name: 'x' }]], NOT_FOUND)
  noAsk('risu-delete-character-regex-scripts 그룹', [['risu-delete-character-regex-scripts', { id: 'group-team', name: 'x' }]], GROUP)

  both('risu-set-character-lua-script 있는 루아 고치기', [['risu-set-character-lua-script', { id: A, code: 'print("new")' }]])
  run({ label: 'risu-set-character-lua-script 루아가 없는 캐릭터 (예)', calls: [['risu-set-character-lua-script', { id: 'char-bob', code: 'print("bob")' }]], answers: ['yes'], asks: 1 })
  noAsk('risu-set-character-lua-script 없는 캐릭터', [['risu-set-character-lua-script', { id: 'nobody', code: 'x' }]], NOT_FOUND)
  noAsk('risu-set-character-lua-script 그룹', [['risu-set-character-lua-script', { id: 'group-team', code: 'x' }]], GROUP)
  run({ label: 'risu-set-character-lua-script code 가 없다 (예)', calls: [['risu-set-character-lua-script', { id: A }]], answers: ['yes'] })

  both('risu-delete-character-additional-assets', [['risu-delete-character-additional-assets', { id: A, assetName: 'smile' }]])
  both('risu-delete-character-additional-assets 해시 이름', [['risu-delete-character-additional-assets', { id: A, assetName: unnamedAsset('data/p2.png', 'png') }]])
  run({ label: 'risu-delete-character-additional-assets 없는 에셋 (예)', calls: [['risu-delete-character-additional-assets', { id: A, assetName: 'Nope' }]], answers: ['yes'], mutates: false })
  noAsk('risu-delete-character-additional-assets 없는 캐릭터', [['risu-delete-character-additional-assets', { id: 'nobody', assetName: 'x' }]], NOT_FOUND)
  noAsk('risu-delete-character-additional-assets 그룹', [['risu-delete-character-additional-assets', { id: 'group-team', assetName: 'x' }]], GROUP)

  run({ label: '쓰기 호출 여러 개를 이어서: 이름을 바꾼 뒤 새 이름으로 다시 찾는다 (예)', calls: [['risu-set-character-info', { id: A, data: { name: 'Renamed' } }], ['risu-get-character-info', { id: 'Renamed', fields: ['name'] }]], answers: ['yes'], text: /Renamed/, mutates: true, asks: 1 })
  run({ label: '첫 확인은 아니오, 둘째는 예', calls: [['risu-delete-character-lorebook', { id: A, name: 'Castle' }], ['risu-delete-character-lorebook', { id: A, name: 'Castle' }]], answers: ['no', 'yes'], mutates: true, asks: 2 })
  run({ label: '예·아니오가 아닌 답은 거절로 본다', calls: [['risu-delete-character-lorebook', { id: A, name: 'Castle' }]], answers: ['maybe'], text: /Access denied/, mutates: false, asks: 1 })
})

describe('모듈 읽기 도구', () => {
  const run1 = (label: string, calls: Call[], text?: RegExp, db?: Record<string, any>) => run({ label, calls, text, mutates: false, asks: 0, db })
  const withMcp = toolsDb({ modules: [modA(), modB(), mcpModule('mod-mcp', 'internal:dice')], enabledModules: ['mod-a'] })
  const NF = /Module with ID nope not found/

  run1('risu-list-modules 기본(MCP 모듈은 뺀다)', [['risu-list-modules', {}]], /ModA/, withMcp)
  run1('risu-list-modules 켜진 표시', [['risu-list-modules', {}]], /"enabled":true/)
  run1('risu-list-modules count·offset', [['risu-list-modules', { count: 1, offset: 1 }]], /ModB/)
  run1('risu-list-modules count 100 초과, offset 음수', [['risu-list-modules', { count: 1000, offset: -5 }]])
  run1('risu-list-modules count 0', [['risu-list-modules', { count: 0 }]])
  run1('risu-list-modules 인자가 없다', [['risu-list-modules', undefined]])
  run1('risu-list-modules enabledModules 가 없는 DB', [['risu-list-modules', {}]], undefined, toolsDb({ enabledModules: undefined }))

  run1('risu-get-module-info 기본 필드', [['risu-get-module-info', { id: 'mod-a' }]], /ModA/)
  run1('risu-get-module-info 모든 필드', [['risu-get-module-info', { id: 'mod-a', fields: ['name', 'description', 'id', 'enabled', 'lowLevelAccess', 'backgroundEmbedding', 'customModuleToggle'] }]], /customModuleToggle/)
  run1('risu-get-module-info 허용되지 않은 필드는 건너뛴다', [['risu-get-module-info', { id: 'mod-a', fields: ['name', 'regex', 'mcp'] }]])
  run1('risu-get-module-info 값이 없는 필드는 빠진다', [['risu-get-module-info', { id: 'mod-b', fields: ['backgroundEmbedding', 'lowLevelAccess', 'name'] }]])
  run1('risu-get-module-info 없는 모듈', [['risu-get-module-info', { id: 'nope' }]], NF)
  run1('risu-get-module-info MCP 모듈은 없는 것으로 본다', [['risu-get-module-info', { id: 'mod-mcp' }]], /Module with ID mod-mcp not found/, withMcp)
  run1('risu-get-module-info 이름으로는 찾지 않는다', [['risu-get-module-info', { id: 'ModA' }]], /not found/)
  run1('risu-get-module-info fields 가 문자열', [['risu-get-module-info', { id: 'mod-a', fields: 'name' }]])
  run1('risu-get-module-info 빈 fields', [['risu-get-module-info', { id: 'mod-a', fields: [] }]])

  run1('risu-list-module-lorebooks', [['risu-list-module-lorebooks', { id: 'mod-a' }]], /ModLore/)
  run1('risu-list-module-lorebooks 해시 이름', [['risu-list-module-lorebooks', { id: 'mod-a' }]], new RegExp(unnamedLore('unnamed mod text')))
  run1('risu-list-module-lorebooks count·offset', [['risu-list-module-lorebooks', { id: 'mod-a', count: 1, offset: 1 }]])
  run1('risu-list-module-lorebooks count 100 초과, offset 음수', [['risu-list-module-lorebooks', { id: 'mod-a', count: 900, offset: -1 }]])
  run1('risu-list-module-lorebooks 없는 모듈', [['risu-list-module-lorebooks', { id: 'nope' }]], NF)
  run1('risu-list-module-lorebooks 빈 모듈', [['risu-list-module-lorebooks', { id: 'mod-b' }]])

  run1('risu-get-module-lorebook', [['risu-get-module-lorebook', { id: 'mod-a', names: ['ModLore'] }]], /mod lore text/)
  run1('risu-get-module-lorebook 해시 이름', [['risu-get-module-lorebook', { id: 'mod-a', names: [unnamedLore('unnamed mod text')] }]], /unnamed mod text/)
  run1('risu-get-module-lorebook 없는 항목', [['risu-get-module-lorebook', { id: 'mod-a', names: ['ModLore', 'Nope'] }]])
  run1('risu-get-module-lorebook names 가 없다', [['risu-get-module-lorebook', { id: 'mod-a' }]])
  run1('risu-get-module-lorebook 없는 모듈', [['risu-get-module-lorebook', { id: 'nope', names: ['x'] }]], NF)

  run1('risu-get-module-regex-scripts', [['risu-get-module-regex-scripts', { id: 'mod-a' }]], /ModRegex/)
  run1('risu-get-module-regex-scripts 해시 이름', [['risu-get-module-regex-scripts', { id: 'mod-a' }]], new RegExp(unnamedScript('m', 'n')))
  run1('risu-get-module-regex-scripts 빈 모듈', [['risu-get-module-regex-scripts', { id: 'mod-b' }]])
  run1('risu-get-module-regex-scripts 없는 모듈', [['risu-get-module-regex-scripts', { id: 'nope' }]], NF)

  run1('risu-get-module-lua-script', [['risu-get-module-lua-script', { id: 'mod-a' }]], /print\(2\)/)
  run1('risu-get-module-lua-script 루아가 없는 모듈', [['risu-get-module-lua-script', { id: 'mod-b' }]])
  run1('risu-get-module-lua-script 없는 모듈', [['risu-get-module-lua-script', { id: 'nope' }]], NF)
})

describe('모듈 쓰기·삭제 도구 (확인창: 예, 아니오)', () => {
  const both = (label: string, calls: Call[], opts: { text?: RegExp; denied?: RegExp; mutates?: boolean } = {}) => {
    run({ label: `${label} - 예`, calls, answers: Array(calls.length).fill('yes'), text: opts.text, mutates: opts.mutates ?? true, asks: calls.length })
    run({ label: `${label} - 아니오`, calls, answers: Array(calls.length).fill('no'), text: opts.denied ?? /Access denied/, mutates: false, asks: calls.length })
  }
  const noAsk = (label: string, calls: Call[], text?: RegExp) => run({ label, calls, text, mutates: false, asks: 0 })
  const NF = /Module with ID nope not found/

  both('risu-set-module-info 여러 필드', [['risu-set-module-info', { id: 'mod-a', data: { name: 'ModA2', description: 'd2', lowLevelAccess: true, backgroundEmbedding: '<style>z{}</style>', customModuleToggle: 'k=K' } }]])
  both('risu-set-module-info 켜기', [['risu-set-module-info', { id: 'mod-b', data: { enabled: true } }]])
  both('risu-set-module-info 끄기', [['risu-set-module-info', { id: 'mod-a', data: { enabled: false } }]])
  both('risu-set-module-info 허용되지 않은 필드는 건너뛴다', [['risu-set-module-info', { id: 'mod-a', data: { regex: [], name: 'Only' } }]])
  run({ label: 'risu-set-module-info 허용되지 않은 필드만 (예)', calls: [['risu-set-module-info', { id: 'mod-a', data: { regex: [] } }]], answers: ['yes'], mutates: false, asks: 1 })
  noAsk('risu-set-module-info 없는 모듈', [['risu-set-module-info', { id: 'nope', data: { name: 'x' } }]], NF)
  run({ label: 'risu-set-module-info data 가 null (예)', calls: [['risu-set-module-info', { id: 'mod-a', data: null }]], answers: ['yes'], asks: 1 })
  noAsk('risu-set-module-info MCP 모듈', [['risu-set-module-info', { id: 'mod-mcp', data: { name: 'x' } }]])

  both('risu-set-module-lorebook 있는 항목 고치기', [['risu-set-module-lorebook', { id: 'mod-a', name: 'ModLore', content: 'changed', keys: ['k1', 'k2'], newName: 'Renamed', alwaysActive: true }]])
  both('risu-set-module-lorebook 새 항목', [['risu-set-module-lorebook', { id: 'mod-b', name: 'Fresh', content: 'fresh text', keys: ['f'] }]])
  both('risu-set-module-lorebook 해시 이름', [['risu-set-module-lorebook', { id: 'mod-a', name: unnamedLore('unnamed mod text'), content: 'x' }]])
  noAsk('risu-set-module-lorebook 없는 모듈', [['risu-set-module-lorebook', { id: 'nope', name: 'x' }]], NF)
  run({ label: 'risu-set-module-lorebook name 이 없다 (예)', calls: [['risu-set-module-lorebook', { id: 'mod-a', content: 'x' }]], answers: ['yes'] })

  both('risu-delete-module-lorebook', [['risu-delete-module-lorebook', { id: 'mod-a', name: 'ModLore' }]])
  run({ label: 'risu-delete-module-lorebook 없는 항목 (예)', calls: [['risu-delete-module-lorebook', { id: 'mod-a', name: 'Nope' }]], answers: ['yes'], mutates: false })
  noAsk('risu-delete-module-lorebook 없는 모듈', [['risu-delete-module-lorebook', { id: 'nope', name: 'x' }]], NF)

  both('risu-set-module-regex-script 있는 스크립트 고치기', [['risu-set-module-regex-script', { id: 'mod-a', name: 'ModRegex', in: 'aa', out: 'bb', flag: 'i', ableFlag: false, type: 'editprocess', newName: 'R2' }]])
  both('risu-set-module-regex-script 새 스크립트', [['risu-set-module-regex-script', { id: 'mod-b', name: 'NewR', in: 'a', out: 'b', type: 'editinput' }]])
  both('risu-set-module-regex-script 잘못된 type', [['risu-set-module-regex-script', { id: 'mod-a', name: 'ModRegex', type: 'bogus' }]])
  noAsk('risu-set-module-regex-script 없는 모듈', [['risu-set-module-regex-script', { id: 'nope', name: 'x' }]], NF)

  both('risu-delete-module-regex-script', [['risu-delete-module-regex-script', { id: 'mod-a', name: 'ModRegex' }]])
  run({ label: 'risu-delete-module-regex-script 없는 스크립트 (예)', calls: [['risu-delete-module-regex-script', { id: 'mod-a', name: 'Nope' }]], answers: ['yes'], mutates: false })
  noAsk('risu-delete-module-regex-script 없는 모듈', [['risu-delete-module-regex-script', { id: 'nope', name: 'x' }]], NF)

  both('risu-set-module-lua-script 있는 루아 고치기', [['risu-set-module-lua-script', { id: 'mod-a', code: 'print("m")' }]])
  run({ label: 'risu-set-module-lua-script 루아가 없는 모듈 (예)', calls: [['risu-set-module-lua-script', { id: 'mod-b', code: 'print("b")' }]], answers: ['yes'], asks: 1 })
  noAsk('risu-set-module-lua-script 없는 모듈', [['risu-set-module-lua-script', { id: 'nope', code: 'x' }]], NF)
  run({ label: 'risu-set-module-lua-script code 가 없다 (예)', calls: [['risu-set-module-lua-script', { id: 'mod-a' }]], answers: ['yes'] })

  run({ label: '모듈을 켠 뒤 목록에서 켜진 것으로 보인다 (예)', calls: [['risu-set-module-info', { id: 'mod-b', data: { enabled: true } }], ['risu-list-modules', {}]], answers: ['yes'], text: /"id":"mod-b","name":"ModB","description":"empty","enabled":true/, mutates: true, asks: 1 })
})

describe('도구 이름과 인자 바깥 경우', () => {
  run({ label: '없는 도구 이름', calls: [['risu-nope', {}]], text: /Tool risu-nope not found on any MCP/, mutates: false, asks: 0 })
  run({ label: '인자가 문자열', calls: [['risu-get-character-info', 'x']], mutates: false })
  run({ label: '인자가 null', calls: [['risu-list-characters', null]], mutates: false })
  run({ label: 'DB 에 캐릭터가 없다', calls: [['risu-get-character-info', { id: '', fields: ['name'] }], ['risu-list-characters', {}], ['risu-get-chat-history', { id: '' }]], db: toolsDb({ characters: [] }), mutates: false })
  run({ label: 'DB 에 모듈이 없다', calls: [['risu-list-modules', {}], ['risu-get-module-info', { id: 'mod-a' }]], db: toolsDb({ modules: [], enabledModules: [] }), mutates: false })
  run({ label: '같은 이름의 캐릭터 둘 중 앞의 것', calls: [['risu-get-character-info', { id: 'Twin', fields: ['id'] }]], db: toolsDb({ characters: [Object.assign(aliceChar(), { name: 'Twin', chaId: 't1' }), Object.assign(bobChar(), { name: 'Twin', chaId: 't2' })] }), text: /t1/ })
  run({ label: 'chaId 가 이름과 같은 다른 캐릭터', calls: [['risu-get-character-info', { id: 'Bob', fields: ['id'] }]], db: toolsDb({ characters: [Object.assign(aliceChar(), { name: 'x', chaId: 'Bob' }), bobChar()] }), text: /"id":"Bob"/ })
  run({ label: '선택된 캐릭터가 그룹일 때 id 가 빈 문자열', calls: [['risu-get-character-info', { id: '', fields: ['name'] }]], db: toolsDb({ characters: [teamGroup(), aliceChar()] }), text: GROUP })
  run({ label: 'regex 가 빈 모듈에도 쓰기가 된다', calls: [['risu-set-module-regex-script', { id: 'mod-b', name: 'Z', in: 'a', out: 'b' }]], db: toolsDb({ modules: [modA(), Object.assign(modB(), { regex: undefined })] }), answers: ['yes'], asks: 1 })
})
