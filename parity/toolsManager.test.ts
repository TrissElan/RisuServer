// AI 도구 관리(mcp.ts) 교차 확인 2: 이름으로 도구 찾기, 플러그인 묶음, 파일 도구 묶음(internal:fs) 제외, 도구 호출 기록, MCP 모듈 가져오기.
// 원본 reference/src/ts/process/mcp/mcp.ts 를 그대로 실행해 이 프로젝트의 createMcpManager 와 비교한다.
import { beforeAll, describe, expect, it } from 'vitest'
import { expectToolsParity } from './helpers/toolsScenario'
import type { ToolsScenario } from './helpers/toolsScenario'
import { mcpModule, modA, toolsDb } from './fixtures/tools'
import { many, streamableServer } from './helpers/toolsServer'
import { createToolCallCodec } from '../src/engine/tools/mcp/toolCallStore'
import { parityIds } from './helpers/ids'
import { makeMemoryBlobStore } from './helpers/storeHarness'
import { installStructuredCloneStorage } from './helpers/toolsIdbLike'

const text = (r: any): string => (r.ok as any[]).map((c) => c.text).join('\n')
const names = (r: any): string[] => (r.ok as any[]).map((t) => t.name)
const dbWith = (...urls: string[]) => {
  const mods = urls.map((u, i) => mcpModule(`m${i}`, u))
  return toolsDb({ modules: [modA(), ...mods], enabledModules: ['mod-a', ...mods.map((m) => m.id)] })
}

describe('도구 호출 이름 찾기와 연결 정리 (mcp.ts)', () => {
  it('없는 도구 이름', async () => {
    const o = await expectToolsParity({ db: dbWith('internal:dice'), steps: [{ kind: 'call', name: 'nothing', args: {} }] })
    expect(text(o.results[0])).toBe('Tool nothing not found on any MCP')
  })
  it('internal:risuai 는 모듈에 없어도 호출은 되고 목록에는 없다', async () => {
    const o = await expectToolsParity({ steps: [{ kind: 'list' }, { kind: 'call', name: 'risu-list-characters', args: {} }] })
    expect((o.results[0] as any).ok).toEqual([])
    expect(text(o.results[1])).toContain('Alice')
  })
  it('내부 묶음 넷을 한꺼번에 켠다(목록 순서는 모듈 순서)', async () => {
    const o = await expectToolsParity({ db: dbWith('internal:graphmem', 'internal:dice', 'internal:aiaccess', 'internal:risuai'), steps: [{ kind: 'list' }, { kind: 'meta' }] })
    expect(names(o.results[0]).slice(0, 3)).toEqual(['writeMemory', 'readMemory', 'rollDice'])
    expect((o.results[0] as any).ok).toHaveLength(2 + 1 + 1 + 27)
  })
  it('모르는 internal: 주소는 목록을 만들다 던진다', async () => {
    const o = await expectToolsParity({ db: dbWith('internal:nope'), steps: [{ kind: 'list' }, { kind: 'call', name: 'x', args: {} }] })
    expect((o.results[0] as any).thrown).toMatch(/TypeError/)
  })
  it('등록되지 않은 plugin: 주소는 연결하지 않는다', async () => {
    const o = await expectToolsParity({ db: dbWith('plugin:none'), steps: [{ kind: 'list' }, { kind: 'meta' }] })
    expect((o.results[0] as any).ok).toEqual([])
  })
  it('플러그인이 등록한 도구 묶음을 목록에 올리고 부른다', async () => {
    const tools = [{ name: 'greet', description: 'say hi', inputSchema: { type: 'object' } }]
    const o = await expectToolsParity({
      db: dbWith('plugin:greeter'),
      plugins: [{ identifier: 'plugin:greeter', name: 'Greeter', version: '3.1.4', description: 'greets', tools, reply: 'R' }],
      steps: [{ kind: 'list' }, { kind: 'meta' }, { kind: 'call', name: 'greet', args: { who: 'x' } }],
    })
    expect(text(o.results[2])).toBe('R:greet:{"who":"x"}')
  })
  it('플러그인 등록부: 잘못된 식별자는 던지고 등록·해제가 같다', async () => {
    const { runPluginRegistry } = await import('./helpers/toolsDirect')
    const r = await runPluginRegistry()
    expect(r.project).toEqual(r.original)
    expect(r.original.bad).toMatch(/must start with 'plugin:'/)
  })
})

describe('internal:fs(파일 도구 묶음)는 이 프로젝트에 없다', () => {
  // AGENTS.md "제외하는 기능": internal:fs 12개 전체. 원본은 목록에 올리고 부를 수 있다. 이 프로젝트는 목록에도 호출에도 나오지 않는다.
  it('원본 목록에는 12개가 있고 이 프로젝트에는 없다. 호출은 못 찾는다', async () => {
    const { runOriginalTools } = await import('./helpers/toolsOriginal')
    const { runProjectTools } = await import('./helpers/toolsProject')
    const s: ToolsScenario = { db: dbWith('internal:fs'), steps: [{ kind: 'list' }] }
    // 원본 FileSystemClient 는 연결할 때 브라우저의 폴더 선택창(window.showDirectoryPicker)을 부른다(filesystemclient.ts:24-33). 바깥 세계라 이름만 있는 가짜 폴더를 준다.
    const w = window as any
    w.showDirectoryPicker = async () => ({ name: 'fake-dir' })
    let original: Awaited<ReturnType<typeof runOriginalTools>>
    try {
      original = await runOriginalTools(s)
    } finally {
      delete w.showDirectoryPicker
    }
    const fsTools = names(original.outcome.results[0])
    expect(fsTools).toHaveLength(12)
    const project = await runProjectTools({ ...s, steps: [{ kind: 'list' }, { kind: 'call', name: fsTools[0], args: {} }] }, original.startDb)
    expect((project.results[0] as any).ok).toEqual([])
    expect(text(project.results[1])).toBe(`Tool ${fsTools[0]} not found on any MCP`)
  })
})

describe('도구 호출 기록(encodeToolCall, decodeToolCall)', () => {
  const rec = (id: string) => ({ call: { id, name: 'tool', arg: { a: 1 } }, response: [{ type: 'text', text: 'r' }] })
  it('식별자가 있으면 그대로 쓰고, 없으면 새로 만든다', async () => {
    const o = await expectToolsParity({ steps: [{ kind: 'encode', call: rec('given') }, { kind: 'encode', call: rec('') }] })
    expect((o.results[0] as any).ok).toBe('<tool_call>given\uF100tool</tool_call>\n\n')
    expect((o.results[1] as any).ok).toMatch(/^<tool_call>00000000-0000-4000-8000-0+1\uF100tool<\/tool_call>/)
  })
  it('되살리기: 저장한 것, 없는 것, 빈 글, 태그가 붙은 글', async () => {
    const enc = '<tool_call>given\uF100tool</tool_call>\n\n'
    const o = await expectToolsParity({
      steps: [
        { kind: 'encode', call: rec('given') },
        { kind: 'decode', text: enc },
        { kind: 'decode', text: 'given\uF100tool' },
        { kind: 'decode', text: '<tool_call>given' },
        { kind: 'decode', text: 'given\uF100tool</tool_call>' },
        { kind: 'decode', text: '  <tool_call>given\uF100tool</tool_call>  ' },
        { kind: 'decode', text: 'unknown\uF100tool' },
        { kind: 'decode', text: '' },
        { kind: 'decode', text: '\uF100tool' },
      ],
    })
    // 원본 decodeToolCall 은 '<tool_call>' 로 시작하는 글에서 text.slice('<tool_call>'.length, 0) 이 빈 글을 만들어(mcp.ts:370) 되살리지 못하고 undefined 를 돌려준다. 이 프로젝트도 같다.
    expect((o.results[1] as any).ok).toBeNull()
    expect((o.results[2] as any).ok).toEqual(rec('given'))
    expect((o.results[4] as any).ok).toEqual(rec('given'))
    expect((o.results[7] as any).ok).toBeNull()
  })
})

describe('MCP 모듈 가져오기(importMCPModule)', () => {
  const imp = (answers: string[], extra: Partial<ToolsScenario> = {}) => expectToolsParity({ answers, steps: [{ kind: 'import' }], ...extra })
  it('internal:dice 를 가져오면 모듈이 DB 에 더해진다', async () => {
    const o = await imp(['internal:dice'])
    expect(o.alerts.map((a) => a.type)).toEqual(['input', 'normal'])
    expect(o.alerts[1].msg).toBe('MCP module imported successfully!\nName: Dice')
    expect(o.db.modules.at(-1).mcp).toEqual({ url: 'internal:dice' })
    expect(o.inputLists[0].datalist.length).toBe(10)
  })
  it('internal:risuai 도 가져온다(호출 전용 묶음의 정보)', async () => {
    const o = await imp(['internal:risuai'])
    expect(o.db.modules.at(-1).lorebook[0].content).toContain('Risuai Access MCP')
  })
  it('잘못된 주소', async () => {
    const o = await imp(['ftp://nope'])
    expect(o.alerts.at(-1)).toEqual({ type: 'error', msg: 'Invalid URL' })
  })
  it('만들 수 없는 internal: 주소는 오류 알림이 된다', async () => {
    const o = await imp(['internal:nope'])
    expect(o.alerts.at(-1)!.type).toBe('error')
  })
  it('연결이 안 되는 https 주소는 모듈을 못 찾는다고 알린다', async () => {
    const o = await imp(['https://down.example.test/mcp'], { responders: () => many(() => new Response('x', { status: 500 }), 5) })
    expect(o.alerts.at(-1)).toEqual({ type: 'error', msg: 'MCP module not found or invalid URL' })
  })
  it('https 서버의 정보로 모듈을 만든다(서버 안내 글 포함)', async () => {
    const o = await imp(['https://ok.example.test/mcp'], { responders: () => many(streamableServer({ serverName: 'Srv', serverVersion: '9', instructions: 'use me' })) })
    expect(o.db.modules.at(-1).lorebook[0].content).toBe('@@mcp\n\n<MCP Info>Name:Srv\nVersion:9\nInst:use me</MCP Info>')
  })
  it('서버 안내 글이 없으면 None', async () => {
    const o = await imp(['http://localhost:8080/mcp'], { responders: () => many(streamableServer({})) })
    expect(o.db.modules.at(-1).lorebook[0].content).toContain('Inst:None')
  })
  it('stdio: 주소가 JSON 이 아니면 던진 오류를 알린다', async () => {
    const o = await imp(['stdio:notjson'])
    expect(o.alerts.at(-1)!.type).toBe('error')
  })
  it('가져온 모듈은 MCP 모듈이라 risu-list-modules 에 나오지 않는다', async () => {
    const o = await expectToolsParity({ answers: ['internal:dice'], steps: [{ kind: 'import' }, { kind: 'call', name: 'risu-list-modules', args: {} }] })
    expect(text(o.results[1])).not.toContain('MCP from')
  })
})

describe('도구 호출 기록: JSON 으로 왕복하지 않는 값', () => {
  // 원본은 localforage(IndexedDB, 구조화 복제)에 call 객체를 그대로 넣는다(mcp.ts:355-364). parity 환경의 가짜 저장소는 toolsIdbLike.ts 가 구조화 복제로 바꾼다.
  // 이 사례들은 expectToolsParity 를 쓰지 않는다(결과를 plain() 으로 JSON 왕복해 차이를 지운다).
  // 알고 있는 차이: -0 은 0 으로 돌아온다(바깥으로 나가는 요청은 JSON 이라 드러나지 않는다). 그래서 사례에 넣지 않는다.
  beforeAll(async () => {
    await installStructuredCloneStorage()
  })
  const SEP = '\uF100'
  const rich = (id: string) => ({
    call: { id, name: 'richTool', arg: undefined as any },
    response: [{ type: 'text', text: NaN, inf: -Infinity, d: new Date(1700000000123), u: new Uint8Array([1, 2, 255]), m: new Map<any, any>([['a', { x: undefined }]]), s: new Set([1, 'x']), arr: [undefined, 1], deep: { a: { b: undefined, c: 1 } } }],
  })
  const withFn = (id: string) => ({ call: { id, name: 'fnTool', arg: { f: () => 1 } }, response: [{ type: 'text', text: 'r' }] })

  async function both(make: () => any) {
    const mcp: any = await import('src/ts/process/mcp/mcp')
    parityIds.reset()
    const oc = make()
    const original: any = {}
    try { original.marker = await mcp.encodeToolCall(oc) } catch (e: any) { original.thrown = `${e.name}: ${e.message}` }
    original.id = oc.call.id
    original.back = await mcp.decodeToolCall(oc.call.id + SEP + oc.call.name)

    parityIds.reset()
    const codec = createToolCallCodec({ store: makeMemoryBlobStore(), ids: { uuid: () => parityIds.next() } })
    const pc = make()
    const project: any = {}
    try { project.marker = await codec.encodeToolCall(pc) } catch (e: any) { project.thrown = `${e.name}: ${e.message}` }
    project.id = pc.call.id
    project.back = await codec.decodeToolCall(pc.call.id + SEP + pc.call.name)
    return { original, project }
  }

  it('arg 가 undefined 이고 response 에 여러 값이 든 기록', async () => {
    const { original: o, project: p } = await both(() => rich('rich-1'))
    // 가짜 저장소가 구조화 복제로 켜져 있다는 증거
    expect('arg' in o.back.call).toBe(true)
    expect(Number.isNaN(o.back.response[0].text)).toBe(true)
    expect(o.back.response[0].d instanceof Date).toBe(true)
    expect(Object.getPrototypeOf(o.back.response[0].u) === Uint8Array.prototype).toBe(true)
    expect(o.back.response[0].m instanceof Map).toBe(true)
    expect(p.marker).toBe(o.marker)
    expect(p.back).toStrictEqual(o.back)
  })

  it('빈 식별자: 새 식별자를 만들고 그 식별자로 되살린다', async () => {
    const { original: o, project: p } = await both(() => rich(''))
    expect(o.id).toMatch(/^00000000-0000-4000-8000-0+1$/)
    expect(p.id).toBe(o.id)
    expect(p.marker).toBe(o.marker)
    expect('arg' in o.back.call).toBe(true)
    expect(p.back).toStrictEqual(o.back)
  })

  it('함수가 든 기록은 같은 이름·문구로 거부되고 되살려도 없다', async () => {
    const { original: o, project: p } = await both(() => withFn('fn-1'))
    expect(o.thrown).toMatch(/^DataCloneError: /)
    expect(p.thrown).toBe(o.thrown)
    expect(o.back).toBeUndefined()
    expect(p.back).toBeUndefined()
  })
})
