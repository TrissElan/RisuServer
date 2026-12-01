// 화면의 원본 교차 확인: ModelList 의 Horde 목록이 받는 중일 때와 받은 뒤.
// 원본 getHordeModels 는 받은 목록을 모듈 안에 기억하므로(받는 중에는 다음 호출이 끝나기를 기다린다) 한 파일에 한 흐름만 둔다.
// 바깥 세계는 가짜로 바꾼다: Horde 서버 응답(전역 fetch). 열쇠(gate)를 열기 전까지 응답이 오지 않는다. 원본과 이쪽이 같은 가짜 fetch 를 부른다.
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { registerAccordionActions } from '../src/app/actions/UI/AccordionActions'
import { registerUiGuiActions } from '../src/app/actions/UI/GUI'
import { registerUiModelActions } from '../src/app/actions/UI/model'
import { yieldTurn } from '../src/app/session/session.testkit'
import type { Database } from '../src/domain/database'
import { createModelCatalog } from '../src/engine/llm/catalog/modelCatalog'
import { createHordeRemote } from '../src/engine/llm/catalog/remote/horde'
import type { HttpClient } from '../src/ports/http'
import { ModelList } from '../src/view/UI/ModelList'
import { prepareOriginalDb } from './helpers/originalDb'
import { diffMounted, formatDiffs } from './helpers/viewCompare'
import { loadOriginalComponent, mountOriginal } from './helpers/viewOriginal'
import type { MountedOriginal } from './helpers/viewOriginal'
import { createProjectPress, pressOriginal, pressProject } from './helpers/viewPress'
import type { PressTarget } from './helpers/viewPress'
import { createProjectView } from './helpers/viewProject'

const NOW = 1_700_000_000_000

const hordeModels = [
  { performance: 12.345, queued: 1, jobs: 1, eta: 3, type: 'text', name: ' aphrodite/Undi95/Toppy-M-7B ', count: 2 },
  { performance: 0.04, queued: 0, jobs: 0, eta: 1, type: 'text', name: 'koboldcpp/Mistral', count: 1 },
]

let release!: () => void
const gate = new Promise<void>((resolve) => { release = resolve })
let hordeRequests = 0

let previousFetch: typeof fetch
beforeAll(() => {
  previousFetch = globalThis.fetch
  vi.stubGlobal('fetch', async (input: unknown, init?: unknown) => {
    const url = typeof input === 'string' ? input : String((input as { url?: string }).url ?? input)
    if (url.startsWith('https://stablehorde.net/api/v2/status/models')) {
      hordeRequests++
      await gate
      return new Response(JSON.stringify(hordeModels), { status: 200 })
    }
    return previousFetch(input as never, init as never)
  })
})
afterAll(() => {
  vi.stubGlobal('fetch', previousFetch)
})

let mounted: MountedOriginal | null = null
afterEach(() => {
  mounted?.destroy()
  mounted = null
})

function dropWebLlm(host: Element): void {
  for (const b of Array.from(host.querySelectorAll('button'))) {
    if ((b.textContent ?? '').trim() === 'WebLLM') {
      b.parentElement?.remove()
    }
  }
}

async function pair() {
  const Original = await loadOriginalComponent('lib/UI/ModelList.svelte')
  const originalDb: Record<string, any> = await prepareOriginalDb({ language: 'en', zoomsize: 100, hotkeys: [], aiModel: 'reverse_proxy' })
  const mineDb = JSON.parse(JSON.stringify(originalDb)) as Record<string, any>
  const originalProps: Record<string, unknown> = {}
  Object.defineProperty(originalProps, 'value', { enumerable: true, get: () => originalDb.aiModel, set: (v: string) => { originalDb.aiModel = v } })
  mounted = await mountOriginal(Original, originalProps)
  const catalog = createModelCatalog({ getSettings: () => mineDb as unknown as Database, getPluginModels: () => [], fetchModelList: async () => ({ json: async () => ({}) }) })
  const t = await createProjectView({ db: mineDb as unknown as Database, now: NOW, services: { getModelList: catalog.getModelList, getModelInfo: catalog.getModelInfo } })
  const press = createProjectPress(t)
  const http = { fetchNative: (url: string) => fetch(url) } as unknown as HttpClient
  registerUiGuiActions(press.registry, { logger: t.logger })
  registerAccordionActions(press.registry, { logger: t.logger })
  registerUiModelActions(press.registry, {
    logger: t.logger,
    getDatabase: () => mineDb as unknown as Database,
    remote: {
      horde: createHordeRemote({ http }),
      nanoGPT: { getNanoGPTBalance: async () => null, getNanoGPTSubscription: async () => null, getNanoGPTModelProviders: async () => null },
    },
  })
  press.registry.register({ name: 'test/Parent.svelte#set', run: ({ input, notifyDatabaseChanged }) => { mineDb.aiModel = input; notifyDatabaseChanged('aiModel') } })
  const render = async () => (await ModelList({ value: mineDb.aiModel, instance: 'a', bind: { name: 'test/Parent.svelte#set' } }, t.ctx)).html
  const pressBoth = async (target: PressTarget) => {
    pressOriginal(mounted!, target)
    await mounted!.settle()
    await pressProject(press, await render(), target)
  }
  return {
    t, press, originalDb, mineDb, render, pressBoth,
    diff: async () => {
      dropWebLlm(mounted!.host)
      return formatDiffs(diffMounted(mounted!.host, await render()))
    },
  }
}

const exact = (text: string) => (el: Element) => el.tagName === 'BUTTON' && (el.textContent ?? '').trim() === text
const includes = (text: string) => (el: Element) => el.tagName === 'BUTTON' && (el.textContent ?? '').includes(text)

describe('ModelList: Horde 목록을 받는 동안과 받은 뒤', () => {
  it('받는 중에는 Loading..., 받은 뒤에는 목록이고, 받는 중에 닫았다 열어도 같다', async () => {
    const p = await pair()
    await p.pressBoth(exact('Custom API'))
    // 창을 열기만 해서는 두 쪽 모두 바깥 요청이 나가지 않는다
    expect(hordeRequests).toBe(0)
    // 두 쪽 모두 Horde 칸을 펼칠 때 받기 시작한다.
    await p.pressBoth(exact('Horde'))
    expect(hordeRequests).toBeGreaterThanOrEqual(2)
    expect(mounted!.host.textContent).toContain('Loading...')
    expect(await p.render()).toContain('Loading...')
    expect(await p.diff()).toBe('')

    // 받는 중에 창을 닫는다
    await p.pressBoth((el) => el.tagName === 'BUTTON' && el.getAttribute('title') === 'Back')
    expect(await p.diff()).toBe('')

    // 응답이 온다. 이쪽은 닫힌 창의 Horde 상태를 남기지 않는다.
    release()
    await mounted!.settle()
    for (let i = 0; i < 10; i++) {
      await yieldTurn()
    }
    expect(p.t.session.local.keys().filter((k) => k.includes('horde'))).toEqual([])
    expect(await p.diff()).toBe('')

    // 다시 열면 받아 둔 목록이 바로 나온다
    await p.pressBoth(exact('Custom API'))
    await p.pressBoth(exact('Horde'))
    expect(mounted!.host.textContent).toContain('Performace: 12.3')
    expect(mounted!.host.textContent).toContain('Performace: 0.0')
    expect(await p.diff()).toBe('')

    await p.pressBoth(includes('koboldcpp/Mistral'))
    expect(p.originalDb.aiModel).toBe('horde:::koboldcpp/Mistral')
    expect(p.mineDb.aiModel).toBe('horde:::koboldcpp/Mistral')
    expect(await p.diff()).toBe('')
  })
})
