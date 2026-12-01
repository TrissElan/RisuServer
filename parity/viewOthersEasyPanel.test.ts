// 화면의 원본 교차 확인: lib/Others/ProTools/EasyPanel.svelte 를 원본 컴포넌트로 그려 src/view/Others/ProTools/EasyPanel.ts 의 HTML 과 견준다.
// 갈래: 조건이 안 맞을 때 갈래 넷, 조건이 맞을 때 갈래 넷, 묶음 끔의 보조 칸 네 개, 묶음 켬(모델을 고르기 전·고른 뒤).
// 단추 누르기는 원본과 이쪽에 같이 한다(이쪽은 동작을 실제로 돌린다). 틀은 viewOthersAllSeperateParameters.test.ts 와 같다.
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { registerAccordionActions } from '../src/app/actions/UI/AccordionActions'
import { registerUiGuiActions } from '../src/app/actions/UI/GUI'
import { registerUiModelActions } from '../src/app/actions/UI/model'
import { registerEasyPanelActions } from '../src/app/actions/Others/ProTools/EasyPanelActions'
import type { Database } from '../src/domain/database'
import { createHordeRemote } from '../src/engine/llm/catalog/remote/horde'
import { createNanoGPTRemote } from '../src/engine/llm/catalog/remote/nanogpt'
import type { HttpClient } from '../src/ports/http'
import { EasyPanel } from '../src/view/Others/ProTools/EasyPanel'
import { prepareOriginalDb } from './helpers/originalDb'
import { RAW_STYLE, canonicalize, canonicalizeElement, diffCanonical, formatDiffs } from './helpers/viewCompare'
import { loadOriginalComponent, mountOriginal } from './helpers/viewOriginal'
import type { MountedOriginal } from './helpers/viewOriginal'
import { createProjectPress, pressOriginal, pressProject } from './helpers/viewPress'
import type { PressOptions, PressTarget } from './helpers/viewPress'
import { createProjectView } from './helpers/viewProject'

const NOW = 1_700_000_000_000
const FILE = 'lib/Others/ProTools/EasyPanel.svelte'

let previousFetch: typeof fetch
beforeAll(() => {
  previousFetch = globalThis.fetch
  vi.stubGlobal('fetch', async (input: unknown, init?: unknown) => {
    const url = typeof input === 'string' ? input : String((input as { url?: string }).url ?? input)
    if (url.startsWith('https://stablehorde.net/')) {
      return new Response(JSON.stringify([]), { status: 200 })
    }
    return previousFetch(input as never, init as never)
  })
})
afterAll(() => {
  vi.stubGlobal('fetch', previousFetch)
})

let mounted: MountedOriginal | null = null
const wraps: HTMLElement[] = []
afterEach(() => {
  mounted?.destroy()
  mounted = null
  for (const wrap of wraps.splice(0)) {
    wrap.remove()
  }
})

function sortClasses(root: Element): void {
  for (const el of Array.from(root.querySelectorAll('[class]'))) {
    el.setAttribute('class', el.getAttribute('class')!.split(/\s+/).filter((c) => c !== '').sort().join(' '))
  }
}
const sortClassesInHtml = (text: string) => {
  const host = document.createElement('div')
  host.innerHTML = text
  sortClasses(host)
  return host.innerHTML
}
const plain = (v: unknown) => JSON.parse(JSON.stringify(v ?? null))

// 원본과 이쪽에 같은 DB 를 준다. 원본 상태(갈래 등)는 단추를 눌러 맞춘다.
const METDB = {
  seperateParametersEnabled: true,
  doNotChangeSeperateModels: true,
  seperateModels: { memory: '', translate: '', emotion: '', otherAx: '' },
  epEnabled: true,
  disableSeperateParameterChangeOnPresetChange: true,
}
const UNMETDB = { ...METDB, epEnabled: false }

interface Pair {
  original: MountedOriginal
  originalDb: Record<string, any>
  mineDb: Record<string, any>
  diff: () => Promise<string>
  both: (target: PressTarget, original?: Pick<PressOptions, 'event' | 'nth' | 'value' | 'fields'>, mine?: PressOptions) => Promise<void>
}

async function pair(dbExtra: Record<string, unknown>): Promise<Pair> {
  const Original = await loadOriginalComponent(FILE)
  const originalDb = await prepareOriginalDb({
    language: 'en',
    zoomsize: 100,
    hotkeys: [],
    aiModel: 'gpt4o',
    subModel: 'gpt4o_mini',
    seperateModelsForAxModels: false,
    customModels: [],
    seperateParameters: { memory: {}, emotion: {}, translate: {}, otherAx: {}, overrides: {} },
    ...dbExtra,
  })
  const pre = plain(originalDb)
  mounted = await mountOriginal(Original, {})
  const wrap = document.createElement('div')
  document.body.appendChild(wrap)
  wrap.appendChild(mounted.host)
  mounted.host.className = 'flex flex-col'
  wraps.push(wrap)

  const t = await createProjectView({ db: pre as Database, now: NOW })
  const mineDb = t.db as unknown as Record<string, any>
  const press = createProjectPress(t)
  const http = { fetchNative: (url: string) => fetch(url), globalFetch: async () => ({ ok: false, status: 404, data: null, headers: {} }) } as unknown as HttpClient
  const getDb = () => mineDb as unknown as Database
  registerUiGuiActions(press.registry, { logger: t.logger })
  registerAccordionActions(press.registry, { logger: t.logger })
  registerUiModelActions(press.registry, {
    logger: t.logger,
    getDatabase: getDb,
    remote: { horde: createHordeRemote({ http }), nanoGPT: createNanoGPTRemote({ http, settings: { nanogptKey: '' } }) },
  })
  registerEasyPanelActions(press.registry, { logger: t.logger, getDatabase: getDb })
  const settle = async () => {
    await mounted!.settle()
    for (let i = 0; i < 20; i++) {
      await new Promise<void>((resolve) => setTimeout(resolve, 0))
    }
  }
  await settle()
  const render = async () => (await EasyPanel({}, t.ctx)).html
  const diff = async () => {
    mounted!.host.querySelectorAll('.segmented-indicator').forEach((el) => el.removeAttribute('style'))
    for (const el of Array.from(mounted!.host.querySelectorAll('*'))) {
      delete (el as unknown as Record<symbol, unknown>)[RAW_STYLE]
    }
    sortClasses(wrap)
    return formatDiffs(diffCanonical(canonicalizeElement(wrap), canonicalize(sortClassesInHtml(`<div class="flex flex-col">${await render()}</div>`))))
  }
  const both = async (target: PressTarget, original: Pick<PressOptions, 'event' | 'nth' | 'value' | 'fields'> = {}, mine: PressOptions = original) => {
    pressOriginal(mounted!, target, original)
    await settle()
    await pressProject(press, await render(), target, mine)
    await settle()
  }
  return { original: mounted, originalDb, mineDb, diff, both }
}

// 원본의 갈래 단추 글(en)
const OPTION_LABEL: Record<string, string> = {
  models: 'Model',
  parameters: 'Parameters',
  customModels: 'Custom Models',
  settings: 'Settings',
}
// 원본의 보조 모델 칸 단추 글(en)
const PARAMETER_LABEL: Record<string, string> = {
  memory: 'Long Term Memory',
  translate: 'Translator',
  emotion: 'Emotion Images',
  otherAx: 'Others',
}

// 모델 고르기 창의 첫 모델 단추(창 안의 글 단추 가운데 None 이 아닌 첫 것). 원본과 이쪽에 같은 규칙을 준다.
const firstModelButton = (el: Element) => el.tagName === 'BUTTON' && el.classList.contains('text-lg') && el.classList.contains('px-6') && (el.textContent ?? '').trim() !== 'None'

describe('EasyPanel: 조건이 안 맞을 때 갈래 넷이 원본과 같다', () => {
  for (const option of ['models', 'parameters', 'customModels', 'settings']) {
    it(`갈래 ${option}`, async () => {
      const p = await pair(UNMETDB)
      if (option !== 'models') {
        await p.both(OPTION_LABEL[option])
      }
      expect(await p.diff()).toBe('')
      expect(p.original.host.textContent).toContain('Easy Panel')
    })
  }
})

describe('EasyPanel: 조건이 맞을 때 갈래 넷이 원본과 같다', () => {
  for (const option of ['models', 'parameters', 'customModels', 'settings']) {
    it(`갈래 ${option}`, async () => {
      const p = await pair({ ...METDB, aiModel: 'gpt4o' })
      if (option !== 'models') {
        await p.both(OPTION_LABEL[option])
      }
      expect(await p.diff()).toBe('')
    })
  }

  it('모델 여섯 칸: 기본 모델이 있을 때', async () => {
    const p = await pair({ ...METDB, seperateModels: { memory: 'gpt4o', translate: '', emotion: 'gpt4o_mini', otherAx: '' } })
    expect(await p.diff()).toBe('')
  })
})

describe('EasyPanel: 묶음 끔(보조 모델 네 칸)이 원본과 같다', () => {
  for (const param of ['memory', 'translate', 'emotion', 'otherAx']) {
    it(`칸 ${param}`, async () => {
      const p = await pair({
        ...METDB,
        seperateParametersByModel: false,
        seperateParameters: { memory: { temperature: 50, top_k: 4 }, emotion: { top_p: 0.5 }, translate: {}, otherAx: {}, overrides: {} },
      })
      await p.both(OPTION_LABEL.parameters)
      if (param !== 'memory') {
        await p.both(PARAMETER_LABEL[param])
      }
      expect(await p.diff()).toBe('')
    })
  }
})

describe('EasyPanel: 묶음 켬이 원본과 같다', () => {
  it('모델을 고르기 전: 모델 고르기 칸만 있다', async () => {
    const p = await pair({ ...METDB, seperateParametersByModel: true, seperateParameters: { memory: {}, emotion: {}, translate: {}, otherAx: {}, overrides: {} } })
    await p.both(OPTION_LABEL.parameters)
    expect(await p.diff()).toBe('')
  })

  it('모델을 고른 뒤: 창을 열어 첫 모델을 고르면 고른 모델의 칸이 원본과 같다', async () => {
    const p = await pair({ ...METDB, seperateParametersByModel: true, seperateParameters: { memory: {}, emotion: {}, translate: {}, otherAx: {}, overrides: {} } })
    await p.both(OPTION_LABEL.parameters)
    // 고르기 단추를 연다(원본과 이쪽 둘 다). 값이 비어 있으면 단추 글은 getModelInfo('') 의 이름 Unknown 이다(원본도 그렇게 그린다).
    await p.both('Unknown')
    // 첫 모델을 고른다(원본과 이쪽 둘 다). 고른 모델의 칸이 그려진다.
    await p.both(firstModelButton)
    expect(p.mineDb.seperateParameters.overrides).toEqual(p.originalDb.seperateParameters.overrides)
    expect(await p.diff()).toBe('')
  })
})
