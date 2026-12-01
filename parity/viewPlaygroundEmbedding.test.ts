// 화면의 원본 교차 확인: PlaygroundEmbedding.
// 모델 선택은 AGENTS.md 바꾸는 기능에 따라 이쪽에 없다. 원본은 custom 을 고른 뒤 Model 제목과 select 만 비교에서 뺀다.
// 실행은 원본 HypaProcesser 를 양쪽에 그대로 연결하고, 바깥 HTTP 만 고정된 embedding 응답으로 바꾼다.
import localforage from 'localforage'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { registerPlaygroundEmbeddingActions } from '../src/app/actions/Playground/PlaygroundEmbeddingActions'
import { playgroundEmbeddingLocalState } from '../src/app/actions/Playground/PlaygroundEmbeddingActions'
import { PlaygroundEmbedding } from '../src/view/Playground/PlaygroundEmbedding'
import { prepareOriginalDb } from './helpers/originalDb'
import { diffMounted, formatDiffs } from './helpers/viewCompare'
import { loadOriginalComponent, mountOriginal } from './helpers/viewOriginal'
import type { MountedOriginal } from './helpers/viewOriginal'
import { createProjectPress, pressOriginal, pressProject } from './helpers/viewPress'
import type { PressTarget } from './helpers/viewPress'
import { createProjectView } from './helpers/viewProject'

let mounted: MountedOriginal | null = null
afterEach(() => {
  mounted?.destroy()
  mounted = null
  vi.doUnmock('src/lib/UI/GUI/SelectInput.svelte')
})

async function pair() {
  // 제외 대상인 select 는 그리지 않고, 부모의 실제 bind:value 에만 custom 을 넣는다.
  vi.doMock('src/lib/UI/GUI/SelectInput.svelte', () => ({
    default: (_anchor: Comment, props: { value: string }) => { props.value = 'custom' },
  }))
  const Original = await loadOriginalComponent('lib/Playground/PlaygroundEmbedding.svelte')
  const db = await prepareOriginalDb({
    language: 'en', zoomsize: 100, hotkeys: [], usePlainFetch: true,
    hypaCustomSettings: { url: 'http://embedding.test', key: 'k', model: 'm' },
  })
  mounted = await mountOriginal(Original)
  expect(mounted.host.textContent).toContain('Request Model')
  const t = await createProjectView({ db, now: 1_700_000_000_000 })
  const press = createProjectPress(t)
  const original = await import('src/ts/process/memory/hypamemory')
  registerPlaygroundEmbeddingActions(press.registry, {
    getDatabase: () => db,
    createProcessor: (model, url) => new original.HypaProcesser(model as never, url),
  })
  const render = async () => (await PlaygroundEmbedding({}, t.ctx)).html
  const normalizeOriginal = () => {
    for (const span of Array.from(mounted!.host.querySelectorAll('span'))) {
      if ((span.textContent ?? '').trim() === 'Model') span.remove()
    }
  }
  return {
    original: mounted,
    render,
    press,
    state: playgroundEmbeddingLocalState(t.session.local),
    diff: async () => {
      normalizeOriginal()
      return formatDiffs(diffMounted(mounted!.host, await render()))
    },
  }
}

type Pair = Awaited<ReturnType<typeof pair>>
async function pressBoth(p: Pair, target: PressTarget, opts: { event?: 'click' | 'input' | 'change', value?: string, nth?: number } = {}) {
  pressOriginal(p.original, target, opts)
  await p.original.settle()
  await pressProject(p.press, await p.render(), target, opts)
}

describe('PlaygroundEmbedding', () => {
  it('custom 설정, 데이터 추가·입력, 실행 결과가 원본과 같다', async () => {
    const p = await pair()
    expect(await p.diff()).toBe('')
    await pressBoth(p, '+')
    expect(await p.diff()).toBe('')
    const input = (el: Element) => el.tagName === 'INPUT'
    await pressBoth(p, input, { event: 'input', value: 'query', nth: 3 })
    await pressBoth(p, input, { event: 'input', value: 'document', nth: 4 })
    expect(await p.diff()).toBe('')

    const previousFetch = globalThis.fetch
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ data: [{ embedding: [1, 0] }] }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    }))
    try {
      await localforage.createInstance({ name: 'hypaVector' }).clear()
      await pressBoth(p, 'RUN')
      expect(await p.diff()).toBe('')
      expect(p.state.dataresult.get()).toEqual([['document', 1]])
    } finally {
      vi.stubGlobal('fetch', previousFetch)
    }
  })
})
