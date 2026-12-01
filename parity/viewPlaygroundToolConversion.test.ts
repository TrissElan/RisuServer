// 화면의 원본 교차 확인: ToolConversion.
// 원본 selectMultipleFile(브라우저 파일 선택)만 같은 파일을 돌려주는 대역으로 바꾼다. 원본 컴포넌트와 종류 판별은 그대로 실행한다.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { registerToolConversionActions } from '../src/app/actions/Playground/ToolConversionActions'
import { detectPromptJSONType } from '../src/engine/prompt/promptJson'
import { ToolConversion } from '../src/view/Playground/ToolConversion'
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
  vi.doUnmock('src/ts/util')
})

describe('ToolConversion', () => {
  it('초기 모습과 Add 로 고른 파일의 모습이 원본과 같다', async () => {
    const files = [
      { name: 'chat.json', data: new TextEncoder().encode(JSON.stringify({ chat_completion_source: 'openai', prompts: [], prompt_order: [] })) },
      { name: '<bad>.json', data: new TextEncoder().encode('not json') },
    ]
    vi.doMock('src/ts/util', async (original) => ({ ...await original(), selectMultipleFile: async () => files }))
    const Original = await loadOriginalComponent('lib/Playground/ToolConversion.svelte')
    const db = await prepareOriginalDb({ language: 'en', zoomsize: 100, hotkeys: [] })
    mounted = await mountOriginal(Original)
    const t = await createProjectView({ db, now: 1_700_000_000_000 })
    const press = createProjectPress(t)
    const converted: unknown[] = []
    registerToolConversionActions(press.registry, {
      pickFiles: async () => files,
      detectPromptJSONType,
      promptConvertion: (value) => { converted.push(value) },
    })
    const render = async () => (await ToolConversion({}, t.ctx)).html
    const diff = async () => formatDiffs(diffMounted(mounted!.host, await render()))
    expect(await diff()).toBe('')

    pressOriginal(mounted, 'Add')
    await mounted.settle()
    await pressProject(press, await render(), 'Add')
    expect(await diff()).toBe('')

    await pressProject(press, await render(), 'Run')
    expect(converted).toHaveLength(1)
  })
})
