// AI 도구 교차 확인: 원본 mcp.ts 의 도구 목록·도구 호출·연결 관리를 실제로 실행해 이 프로젝트(src/engine/tools)와 비교한다.
// 가짜 방법은 parity/helpers/toolsOriginal.ts, toolsProject.ts 에 적혀 있다.
import { describe, expect, it } from 'vitest'
import { expectToolsParity } from './helpers/toolsScenario'
import { mcpModule, modA, toolsDb } from './fixtures/tools'

const names = (r: any): string[] => (r.ok as any[]).map((t) => t.name)

describe('도구 목록과 연결 관리 (mcp.ts)', () => {
  it('모듈에 연결된 MCP 가 없으면 목록이 비어 있다. internal:risuai 는 호출 전용이라 목록에 없다', async () => {
    const o = await expectToolsParity({ steps: [{ kind: 'list' }] })
    expect(o.results[0]).toEqual({ ok: [] })
  })

  it('internal:dice 모듈을 켜면 목록에 rollDice 가 나온다(mcpURL 포함)', async () => {
    const o = await expectToolsParity({
      db: toolsDb({ modules: [modA(), mcpModule('mod-dice', 'internal:dice')], enabledModules: ['mod-a', 'mod-dice'] }),
      steps: [{ kind: 'list' }, { kind: 'meta' }],
    })
    expect(names(o.results[0] as any)).toEqual(['rollDice'])
  })

  it('extra 로 internal:risuai 를 주면 27개가 목록에 나온다', async () => {
    const o = await expectToolsParity({ steps: [{ kind: 'list', extra: ['internal:risuai'] }, { kind: 'meta', extra: ['internal:risuai'] }] })
    expect((o.results[0] as any).ok).toHaveLength(27)
  })
})
