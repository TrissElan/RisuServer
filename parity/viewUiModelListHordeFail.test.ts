// 화면의 원본 교차 확인: ModelList 의 Horde 목록 받기가 실패했을 때(연결 실패, JSON 이 아닌 응답)와 빈 목록.
// 원본 getHordeModels 는 실패하면 빈 목록을 돌려준다(Auto Model 단추만 남는다). 이쪽 createHordeRemote 도 같다.
// 바깥 세계는 가짜로 바꾼다: Horde 서버 응답(전역 fetch). 원본과 이쪽이 같은 가짜 fetch 를 부른다.
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { registerAccordionActions } from '../src/app/actions/UI/AccordionActions'
import { registerUiGuiActions } from '../src/app/actions/UI/GUI'
import { registerUiModelActions } from '../src/app/actions/UI/model'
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

// 'throw' 연결 실패, 'text' JSON 이 아닌 응답, 'empty' 빈 목록, 'notfound' 404 에 글
let mode: 'throw' | 'text' | 'empty' | 'notfound' = 'throw'

let previousFetch: typeof fetch
beforeAll(() => {
  previousFetch = globalThis.fetch
  vi.stubGlobal('fetch', async (input: unknown, init?: unknown) => {
    const url = typeof input === 'string' ? input : String((input as { url?: string }).url ?? input)
    if (url.startsWith('https://stablehorde.net/api/v2/status/models')) {
      if (mode === 'throw') throw new TypeError('Failed to fetch')
      if (mode === 'text') return new Response('<html>oops</html>', { status: 200 })
      if (mode === 'notfound') return new Response('not found', { status: 404 })
      return new Response('[]', { status: 200 })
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
    originalDb, mineDb, render, pressBoth,
    diff: async () => {
      dropWebLlm(mounted!.host)
      return formatDiffs(diffMounted(mounted!.host, await render()))
    },
  }
}

const exact = (text: string) => (el: Element) => el.tagName === 'BUTTON' && (el.textContent ?? '').trim() === text
const includes = (text: string) => (el: Element) => el.tagName === 'BUTTON' && (el.textContent ?? '').includes(text)

describe('ModelList: Horde 목록 받기가 실패하거나 비었을 때', () => {
  for (const m of ['throw', 'text', 'empty', 'notfound'] as const) {
    it(`${m}: Auto Model 단추만 남는다`, async () => {
      mode = m
      const p = await pair()
      await p.pressBoth(exact('Custom API'))
      await p.pressBoth(exact('Horde'))
      expect(mounted!.host.textContent).toContain('Auto Model')
      expect(mounted!.host.textContent).not.toContain('Loading...')
      expect(await p.diff()).toBe('')
      await p.pressBoth(includes('Auto Model'))
      expect(p.originalDb.aiModel).toBe('horde:::auto')
      expect(p.mineDb.aiModel).toBe('horde:::auto')
      expect(await p.diff()).toBe('')
    })
  }
})
