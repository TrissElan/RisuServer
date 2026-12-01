// 화면의 원본 교차 확인: PlaygroundMCP.
// MCP 서버(바깥 세계)는 고정된 메타·도구·응답을 돌려준다. 원본 컴포넌트와 alertMd 는 그대로 실행한다.
import { get } from 'svelte/store'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { registerPlaygroundMCPActions } from '../src/app/actions/Playground/PlaygroundMCPActions'
import { PlaygroundMCP } from '../src/view/Playground/PlaygroundMCP'
import { prepareOriginalDb } from './helpers/originalDb'
import { diffMounted, formatDiffs } from './helpers/viewCompare'
import { loadOriginalComponent, mountOriginal } from './helpers/viewOriginal'
import type { MountedOriginal } from './helpers/viewOriginal'
import { createProjectPress, pressOriginal, pressProject } from './helpers/viewPress'
import { createProjectView } from './helpers/viewProject'

let mounted: MountedOriginal | null = null
afterEach(() => {
  mounted?.destroy()
  mounted = null
  vi.doUnmock('src/ts/process/mcp/mcp')
})

describe('PlaygroundMCP', () => {
  it('Refresh, 도구 입력, Execute 와 알림이 원본과 같다', async () => {
    const calls: string[] = []
    const tool = { name: 'echo', description: 'Echo <tool>', inputSchema: { type: 'object', properties: { x: { type: 'number' } } }, mcpURL: 'test:' }
    const mcp = {
      initializeMCPs: async () => { calls.push('init') },
      getMCPMeta: async () => ({ test: { serverInfo: { name: 'Test', version: '1' } } }),
      getMCPTools: async () => [tool],
      callMCPTool: async (name: string, args: unknown) => {
        calls.push(`call:${name}:${JSON.stringify(args)}`)
        return [{ type: 'text', text: 'ok' }]
      },
    }
    vi.doMock('src/ts/process/mcp/mcp', () => mcp)
    const Original = await loadOriginalComponent('lib/Playground/PlaygroundMCP.svelte')
    const db = await prepareOriginalDb({ language: 'en', zoomsize: 100, hotkeys: [] })
    mounted = await mountOriginal(Original)
    const t = await createProjectView({ db, now: 1_700_000_000_000 })
    const press = createProjectPress(t)
    registerPlaygroundMCPActions(press.registry, mcp)
    const render = async () => (await PlaygroundMCP({}, t.ctx)).html
    const diff = async () => formatDiffs(diffMounted(mounted!.host, await render()))
    expect(await diff()).toBe('')

    pressOriginal(mounted, 'Refresh')
    await mounted.settle()
    await pressProject(press, await render(), 'Refresh')
    expect(await diff()).toBe('')

    const area = (el: Element) => el.tagName === 'TEXTAREA'
    pressOriginal(mounted, area, { event: 'change', value: '{"x":3}', nth: 1 })
    await mounted.settle()
    await pressProject(press, await render(), area, { event: 'change', value: '{"x":3}', nth: 1 })
    expect(await diff()).toBe('')

    pressOriginal(mounted, 'Execute echo')
    await mounted.settle()
    await pressProject(press, await render(), 'Execute echo')
    expect(await diff()).toBe('')
    expect(calls.filter((x) => x.startsWith('call:'))).toEqual(['call:echo:{"x":3}', 'call:echo:{"x":3}'])
    const stores = await import('src/ts/stores.svelte')
    expect(t.session.stores.alertStore.get().msg).toBe(get(stores.alertStore).msg)
  })
})
