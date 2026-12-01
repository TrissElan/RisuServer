// 화면의 원본 교차 확인: 모델 고르기 화면 가운데 ModelList(Horde 목록이 바로 받아지는 경우).
// 틀은 viewUiGuiSelect.test.ts 와 같다(원본 mount, 같은 조작을 양쪽에 한다).
// 원본·이쪽 모두 모델 목록은 각자의 코드로 만든다(원본 modellist.ts, 이 프로젝트 createModelCatalog). 이 프로젝트 목록에는 hf::: 로컬 모델이 없다(AGENTS.md 제외하는 기능).
// 그래서 원본 쪽에서 그 모델들만 든 'WebLLM' 칸을 지우고 견준다(아래 dropWebLlm).
// 바깥 세계는 가짜로 바꾼다: Horde 서버 응답(전역 fetch). 원본 getHordeModels 와 이 프로젝트의 createHordeRemote 가 같은 가짜 fetch 를 부른다.
import { SvelteMap } from 'svelte/reactivity'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { registerAccordionActions } from '../src/app/actions/UI/AccordionActions'
import { registerUiGuiActions } from '../src/app/actions/UI/GUI'
import { registerUiModelActions } from '../src/app/actions/UI/model'
import type { Database } from '../src/domain/database'
import { createModelCatalog } from '../src/engine/llm/catalog/modelCatalog'
import { createHordeRemote } from '../src/engine/llm/catalog/remote/horde'
import type { HttpClient } from '../src/ports/http'
import { ModelList } from '../src/view/UI/ModelList'
import type { ModelListProps } from '../src/view/UI/ModelList'
import { prepareOriginalDb } from './helpers/originalDb'
import { diffMounted, formatDiffs } from './helpers/viewCompare'
import { loadOriginalComponent, mountOriginal } from './helpers/viewOriginal'
import type { MountedOriginal } from './helpers/viewOriginal'
import { createProjectPress, pressOriginal, pressProject } from './helpers/viewPress'
import type { PressOptions, PressTarget } from './helpers/viewPress'
import { createProjectView } from './helpers/viewProject'

const NOW = 1_700_000_000_000

const hordeModels = [
  { performance: 12.345, queued: 1, jobs: 1, eta: 3, type: 'text', name: ' aphrodite/Undi95/Toppy-M-7B ', count: 2 },
  { performance: 7, queued: 0, jobs: 0, eta: 1, type: 'text', name: 'koboldcpp/Mistral <b>', count: 1 },
]

let previousFetch: typeof fetch
beforeAll(() => {
  previousFetch = globalThis.fetch
  vi.stubGlobal('fetch', async (input: unknown, init?: unknown) => {
    const url = typeof input === 'string' ? input : String((input as { url?: string }).url ?? input)
    if (url.startsWith('https://stablehorde.net/api/v2/status/models')) {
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

const customModels = [
  { id: 'xcustom:::one', internalId: 'one', url: 'http://localhost/one', format: 0, tokenizer: 0, key: '', name: 'My <Custom> One', params: '', flags: [] },
  { id: 'xcustom:::two', internalId: 'two', url: 'http://localhost/two', format: 0, tokenizer: 0, key: '', name: undefined as unknown as string, params: '', flags: [] },
]

// 원본 DB 와 같은 내용의 이쪽 DB(두 쪽이 따로 고치므로 객체는 따로 둔다). 원본 DB 에서 JSON 으로 복사한다.
function cloneDb(db: unknown): Database {
  return JSON.parse(JSON.stringify(db)) as Database
}

interface Pair {
  original: MountedOriginal
  render: () => Promise<string>
  press: ReturnType<typeof createProjectPress>
  originalDb: Record<string, any>
  mineDb: Record<string, any>
  originalCalls: unknown[]
  mineCalls: Record<string, unknown[]>
  diff: () => Promise<string>
}

// 원본 쪽에서 WebLLM 칸을 지운다. hf::: 로컬 모델은 이 프로젝트에서 고를 수 있는 목록에서 빠진다.
function dropWebLlm(host: Element): void {
  for (const b of Array.from(host.querySelectorAll('button'))) {
    if ((b.textContent ?? '').trim() === 'WebLLM') {
      b.parentElement?.remove()
    }
  }
}

async function pair(dbExtra: Record<string, unknown>, props: Omit<ModelListProps, 'bind' | 'onChange' | 'onclick' | 'instance' | 'value'> & { value: string }, withOnclick = false): Promise<Pair> {
  const Original = await loadOriginalComponent('lib/UI/ModelList.svelte')
  const originalDb = await prepareOriginalDb({ language: 'en', zoomsize: 100, hotkeys: [], aiModel: props.value, ...dbExtra })
  const mineDb = cloneDb(originalDb) as unknown as Record<string, any>
  const originalCalls: unknown[] = []
  const originalProps: Record<string, unknown> = { ...props, value: undefined, onChange: (v: string) => { originalCalls.push(v) } }
  if (withOnclick) {
    originalProps.onclick = () => { originalCalls.push('onclick') }
  }
  Object.defineProperty(originalProps, 'value', { enumerable: true, get: () => originalDb.aiModel, set: (v: string) => { originalDb.aiModel = v } })
  mounted = await mountOriginal(Original, originalProps)

  const catalog = createModelCatalog({
    getSettings: () => mineDb as unknown as Database,
    getPluginModels: () => [],
    fetchModelList: async () => ({ json: async () => ({}) }),
  })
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
  const mineCalls: Record<string, unknown[]> = {}
  press.registry.register({ name: 'test/Parent.svelte#set', run: ({ input, notifyDatabaseChanged }) => { mineDb.aiModel = input; (mineCalls.set ??= []).push(input); notifyDatabaseChanged('aiModel') } })
  press.registry.register({ name: 'test/Parent.svelte#onChange', run: ({ input }) => { (mineCalls.onChange ??= []).push(input) } })
  press.registry.register({ name: 'test/Parent.svelte#onclick', run: ({ input }) => { (mineCalls.onclick ??= []).push(input) } })
  const render = async () => (await ModelList({
    ...props,
    value: mineDb.aiModel,
    instance: 'a',
    bind: { name: 'test/Parent.svelte#set' },
    onChange: { name: 'test/Parent.svelte#onChange' },
    ...(withOnclick ? { onclick: { name: 'test/Parent.svelte#onclick' } } : {}),
  }, t.ctx)).html
  return {
    original: mounted, render, press, originalDb, mineDb, originalCalls, mineCalls,
    diff: async () => {
      dropWebLlm(mounted!.host)
      return formatDiffs(diffMounted(mounted!.host, await render()))
    },
  }
}

async function pressBoth(p: Pair, target: PressTarget, original: Pick<PressOptions, 'event' | 'nth' | 'value'> = {}, mine: PressOptions = original) {
  pressOriginal(p.original, target, original)
  await p.original.settle()
  await pressProject(p.press, await p.render(), target, mine)
}

const exact = (text: string) => (el: Element) => el.tagName === 'BUTTON' && (el.textContent ?? '').trim() === text
const includes = (text: string) => (el: Element) => el.tagName === 'BUTTON' && (el.textContent ?? '').includes(text)
const checkBox = (el: Element) => el.tagName === 'INPUT'

describe('ModelList: 닫힌 모습이 원본과 같다', () => {
  const cases: [string, string, Record<string, unknown>, Omit<ModelListProps, 'value'>][] = [
    ['value 가 비어 있다(None)', '', {}, {}],
    ['알려진 모델', 'reverse_proxy', {}, {}],
    ['모르는 모델 id 는 그대로 글이 된다', 'some-unknown-model', {}, {}],
    ['horde 로 시작하는 id', 'horde:::my/model', {}, {}],
    ['사용자 모델', 'xcustom:::one', { customModels }, {}],
    ['noMargin', 'reverse_proxy', {}, { noMargin: true }],
    ['blankable, excludesPrefix 는 닫힌 모습에 영향이 없다', 'reverse_proxy', {}, { blankable: true, excludesPrefix: 'plugin' }],
  ]
  for (const [name, value, dbExtra, props] of cases) {
    it(name, async () => {
      const p = await pair(dbExtra, { ...props, value })
      expect(await p.diff()).toBe('')
    })
  }
})

describe('ModelList: 열었을 때와 고른 뒤가 원본과 같다', () => {
  const open = exact('Custom API')

  it('열면 추천 목록이 나온다(칸은 모두 닫혀 있다)', async () => {
    const p = await pair({}, { value: 'reverse_proxy' })
    await pressBoth(p, open)
    expect(await p.diff()).toBe('')
  })

  it('blankable 이면 None 단추가 있고, 고르면 빈 글이 된다', async () => {
    const p = await pair({}, { value: 'reverse_proxy', blankable: true })
    await pressBoth(p, open)
    expect(await p.diff()).toBe('')
    await pressBoth(p, exact('None'))
    expect(p.mineDb.aiModel).toBe('')
    expect(p.originalDb.aiModel).toBe('')
    expect(p.originalCalls).toEqual([''])
    expect(p.mineCalls.onChange).toEqual([''])
    expect(await p.diff()).toBe('')
  })

  it('공급자 칸을 열면 모델 단추가 나오고, 하나를 고르면 DB 의 값이 바뀌고 창이 닫히고 onChange 가 불린다', async () => {
    const p = await pair({}, { value: 'reverse_proxy' })
    await pressBoth(p, open)
    await pressBoth(p, exact('OpenAI'))
    expect(await p.diff()).toBe('')
    const firstOpenAiModel = p.original.host.querySelector('.bg-darkbg button')!.textContent!.trim()
    await pressBoth(p, exact(firstOpenAiModel))
    expect(p.originalDb.aiModel).not.toBe('reverse_proxy')
    expect(p.mineDb.aiModel).toBe(p.originalDb.aiModel)
    expect(p.originalCalls).toEqual([p.originalDb.aiModel])
    expect(p.mineCalls.onChange).toEqual([p.mineDb.aiModel])
    expect(await p.diff()).toBe('')
  })

  it('@as-is 로 묶인 모델(칸 없이 바로 나오는 단추)을 고른다', async () => {
    const p = await pair({}, { value: '' })
    // 원본 getModelInfo('') 는 fullName 이 Unknown 인 항목을 돌려주므로 닫힌 단추의 글이 Unknown 이다
    await pressBoth(p, exact('Unknown'))
    expect(await p.diff()).toBe('')
    await pressBoth(p, exact('OpenRouter'))
    expect(p.originalDb.aiModel).toBe('openrouter')
    expect(p.mineDb.aiModel).toBe('openrouter')
    expect(await p.diff()).toBe('')
  })

  it('excludesPrefix 가 있으면 그 접두사로 시작하는 모델은 칸 안에서 빠진다(@as-is 는 그대로)', async () => {
    const p = await pair({}, { value: 'reverse_proxy', excludesPrefix: 'deepseek' })
    await pressBoth(p, open)
    await pressBoth(p, exact('DeepSeek'))
    expect(await p.diff()).toBe('')
    expect(p.original.host.textContent).not.toContain('DeepSeek V4 Pro')
  })

  it('추천하지 않는 모델 보기를 켜고 끄면 목록이 바뀐다', async () => {
    const p = await pair({}, { value: 'reverse_proxy' })
    await pressBoth(p, open)
    await pressBoth(p, checkBox, { event: 'click' }, { event: 'change', value: true })
    expect(await p.diff()).toBe('')
    await pressBoth(p, exact('OpenAI'))
    expect(await p.diff()).toBe('')
    await pressBoth(p, checkBox, { event: 'click' }, { event: 'change', value: false })
    expect(await p.diff()).toBe('')
  })

  it('켜 둔 체크 칸은 창을 닫았다 다시 열어도 남아 있다', async () => {
    const p = await pair({}, { value: 'reverse_proxy' })
    await pressBoth(p, open)
    await pressBoth(p, checkBox, { event: 'click' }, { event: 'change', value: true })
    await pressBoth(p, (el) => el.tagName === 'BUTTON' && el.getAttribute('title') === 'Back')
    expect(await p.diff()).toBe('')
    await pressBoth(p, open)
    expect(await p.diff()).toBe('')
    expect((p.original.host.querySelector('input[type=checkbox]') as HTMLInputElement).checked).toBe(true)
  })

  it('Horde 칸: 받은 목록이 나오고 Auto 와 모델을 고를 수 있다', async () => {
    const p = await pair({}, { value: 'reverse_proxy' })
    await pressBoth(p, open)
    await pressBoth(p, exact('Horde'))
    expect(await p.diff()).toBe('')
    await pressBoth(p, includes('Auto Model'))
    expect(p.originalDb.aiModel).toBe('horde:::auto')
    expect(p.mineDb.aiModel).toBe('horde:::auto')
    expect(await p.diff()).toBe('')
    // 다시 열어 모델 하나를 고른다(이름은 자르지 않은 채 id 에 붙는다)
    await pressBoth(p, exact('auto'))
    await pressBoth(p, exact('Horde'))
    await pressBoth(p, includes('Toppy'))
    expect(p.originalDb.aiModel).toBe('horde:::' + hordeModels[0].name)
    expect(p.mineDb.aiModel).toBe(p.originalDb.aiModel)
    expect(p.originalCalls).toEqual(['horde:::auto', 'horde:::' + hordeModels[0].name])
    expect(await p.diff()).toBe('')
  })

  it('사용자 모델 칸: 이름이 없으면 Unnamed 로 나오고, 고르면 그 id 가 된다', async () => {
    const p = await pair({ customModels }, { value: 'reverse_proxy' })
    await pressBoth(p, open)
    await pressBoth(p, exact('Custom Models'))
    expect(await p.diff()).toBe('')
    expect(p.original.host.textContent).toContain('Unnamed')
    await pressBoth(p, includes('My <Custom> One'))
    expect(p.originalDb.aiModel).toBe('xcustom:::one')
    expect(p.mineDb.aiModel).toBe('xcustom:::one')
    expect(await p.diff()).toBe('')
  })

  it('사용자 모델이 없으면 그 칸이 없다', async () => {
    const p = await pair({ customModels: [] }, { value: 'reverse_proxy' })
    await pressBoth(p, open)
    expect(p.original.host.textContent).not.toContain('Custom Models')
    expect(await p.diff()).toBe('')
  })

  it('되돌아가기 단추와 바깥 배경을 누르면 값을 바꾸지 않고 닫힌다', async () => {
    const p = await pair({}, { value: 'reverse_proxy' })
    await pressBoth(p, open)
    await pressBoth(p, (el) => el.tagName === 'BUTTON' && el.getAttribute('title') === 'Back')
    expect(await p.diff()).toBe('')
    await pressBoth(p, open)
    await pressBoth(p, (el) => el.getAttribute('role') === 'button' && el.className.includes('fixed'))
    expect(await p.diff()).toBe('')
    expect(p.originalDb.aiModel).toBe('reverse_proxy')
    expect(p.mineDb.aiModel).toBe('reverse_proxy')
    expect(p.originalCalls).toEqual([])
    expect(p.mineCalls.onChange).toBeUndefined()
  })

  it('창 안쪽(제목)을 눌러도 닫히지 않고, onclick 은 안쪽 어디를 눌러도 불린다', async () => {
    const p = await pair({}, { value: 'reverse_proxy' }, true)
    await pressBoth(p, open)
    await pressBoth(p, (el) => el.tagName === 'H1')
    expect(await p.diff()).toBe('')
    expect(p.originalCalls).toEqual(['onclick'])
    expect(p.mineCalls.onclick).toEqual([null])
    await pressBoth(p, exact('OpenAI'))
    expect(p.originalCalls).toEqual(['onclick', 'onclick'])
    expect(p.mineCalls.onclick).toEqual([null, null])
    expect(await p.diff()).toBe('')
  })
})
