// 화면의 원본 교차 확인: DevTool(reference/src/lib/SideBars/DevTool.svelte).
// 원본 컴포넌트를 parity 의 DOM(happy-dom)에 mount 해 그린 모습과 src/view/SideBars/DevTool.ts 가 같은 상태로 만든 HTML 을 견준다.
// - 상태는 원본 스토어(src/ts/stores.svelte)와 DB 에 값만 넣고, 이쪽은 세션 스토어와 DB 에 같은 값을 넣는다.
// - 토큰 수({#await getCharToken/getChatToken/tokenizePreset})는 양쪽 모두 원본 tokenizer 로 센다(이쪽은 ViewServices.tokenize/tokenizeAccurate).
// - 칸 열기(Accordion), Autopilot 더하기·지우기, 미리보기 방식 고르기는 양쪽을 실제로 눌러 견준다.
// - AI 요청을 보내는 단추(Preview Prompt 의 Run, Autopilot 의 Run)는 원본이 sendChat 으로 실제 요청을 보내므로 견주지 않는다(it.todo).
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { registerAccordionActions } from '../src/app/actions/UI/AccordionActions'
import { registerDevToolActions } from '../src/app/actions/SideBars/DevToolActions'
import type { DevToolActionDeps } from '../src/app/actions/SideBars/DevToolActions'
import type { Database } from '../src/domain/database'
import { DevTool } from '../src/view/SideBars/DevTool'
import { prepareOriginalDb } from './helpers/originalDb'
import { diffMounted, formatDiffs } from './helpers/viewCompare'
import { loadOriginalComponent, mountOriginal } from './helpers/viewOriginal'
import type { MountedOriginal } from './helpers/viewOriginal'
import { createProjectPress, pressOriginal, pressProject } from './helpers/viewPress'
import type { PressTarget } from './helpers/viewPress'
import { createProjectView } from './helpers/viewProject'
import { tokenizerFetch } from './helpers/tokenizerLibs'

// 원본 tokenizer.ts 의 await import('@mlc-ai/web-tokenizers') 는 vitest 에서 Tokenizer 없는 모듈이 돌아온다. 같은 진짜 라이브러리 파일을 Node 에서 평가하게만 바꾼다.
vi.mock('@mlc-ai/web-tokenizers', async () => {
  const { loadRealWebTokenizers } = await import('./helpers/tokenizerLibs')
  const { Tokenizer } = await loadRealWebTokenizers()
  return { Tokenizer, default: { Tokenizer } }
})

const NOW = 1_700_000_000_000

let mounted: MountedOriginal | null = null
let Original: unknown
let previousFetch: typeof fetch
// happy-dom 의 select.querySelector(':checked') 는 null 을 돌려준다. 원본 SelectInput 의 bind:value 는
// change 때 select.querySelector(':checked') 로 고른 option 을 읽으므로(svelte select.js bind_select_value),
// 그대로 두면 원본의 previewMode·instructType 이 바뀌지 않는다. 실제 브라우저처럼 고른 option 을 돌려주게 한다.
// viewSettingBotParts.test.ts 와 같은 보정이다.
const selectProto = (window as unknown as { HTMLSelectElement: { prototype: { querySelector: (selector: string) => Element | null, options: ArrayLike<Element>, selectedIndex: number } } }).HTMLSelectElement.prototype
const realSelectQuerySelector = selectProto.querySelector
beforeAll(async () => {
  selectProto.querySelector = function (this: typeof selectProto, selector: string) {
    return selector === ':checked' ? (this.options[this.selectedIndex] ?? null) : realSelectQuerySelector.call(this, selector)
  }
  // 원본 tokenizer 가 fetch('/token/...') 로 읽는 데이터 파일을 reference/public/token 에서 준다.
  previousFetch = globalThis.fetch
  vi.stubGlobal('fetch', tokenizerFetch)
  Original = await loadOriginalComponent('lib/SideBars/DevTool.svelte')
}, 180_000)
afterAll(() => {
  selectProto.querySelector = realSelectQuerySelector
  vi.stubGlobal('fetch', previousFetch)
})

afterEach(async () => {
  mounted?.destroy()
  mounted = null
  const s = await import('src/ts/stores.svelte')
  s.selectedCharID.set(-1)
})

function chat(extra: Record<string, unknown> = {}) {
  return { message: [{ role: 'user', data: 'hello' }], note: '', name: 'Chat 1', localLore: [], ...extra }
}
function char(extra: Record<string, unknown> = {}) {
  return {
    type: 'character', name: 'Alice', image: '', desc: 'desc', personality: 'p', scenario: 's',
    chats: [chat({ scriptstate: { hp: 10, name: 'Bob', obj: { a: 1 } } })], chatPage: 0, chaId: 'id-1',
    lastInteraction: 0, globalLore: [], firstMessage: '', notes: '', chatFolders: [], viewScreen: 'none',
    bias: [], emotionImages: [], sdData: [], customscript: [], triggerscript: [], utilityBot: false,
    exampleMessage: '', creatorNotes: '', systemPrompt: '', postHistoryInstructions: '', alternateGreetings: [],
    tags: [], creator: '', characterVersion: '', firstMsgIndex: 0,
    ...extra,
  }
}

interface Env {
  characters: Record<string, unknown>[]
  charId: number
  promptTemplate: unknown
}
const defaults: Env = { characters: [char()], charId: 0, promptTemplate: [] }

async function setOriginal(env: Env) {
  const s = await import('src/ts/stores.svelte')
  await prepareOriginalDb({ characters: structuredClone(env.characters), promptTemplate: env.promptTemplate })
  s.selectedCharID.set(env.charId)
}

async function projectView(env: Env) {
  const t = await createProjectView({
    db: { characters: structuredClone(env.characters), language: 'en', promptTemplate: env.promptTemplate } as never,
    now: NOW,
  })
  t.session.stores.selectedCharID.set(env.charId)
  const press = createProjectPress(t)
  registerAccordionActions(press.registry, { logger: t.logger })
  const deps: DevToolActionDeps = {
    logger: t.logger,
    getDatabase: () => t.db as unknown as Database,
    sendChat: async () => true,
    loadLoreBookV3Prompt: async () => ({ actives: [], matchLog: [] }),
    getModules: () => [],
    getFetchLogs: () => [],
    getFiles: () => ({ pickFiles: async () => [] }),
  }
  registerDevToolActions(press.registry, deps)
  return Object.assign(t, { press })
}

type Project = Awaited<ReturnType<typeof projectView>>

// 원본의 {#await} 가 끝날 때까지(받는 중 표시가 사라질 때까지) 기다린다.
async function settle() {
  await mounted!.settle()
  for (let i = 0; i < 100; i++) {
    await new Promise<void>((resolve) => setTimeout(resolve, i < 20 ? 0 : 20))
    if (i >= 20 && !mounted!.host.textContent!.includes('Loading...')) {
      break
    }
  }
  await mounted!.settle()
}

async function mountPair(env: Env) {
  await setOriginal(env)
  mounted = await mountOriginal(Original, {})
  const t = await projectView(env)
  await settle()
  return t
}

const render = async (t: Project) => (await DevTool({}, t.ctx)).html
const same = (m: MountedOriginal, html: string) => expect(formatDiffs(diffMounted(m.host, html)), `원본\n${m.html()}\n이쪽\n${html}`).toBe('')

async function both(t: Project, target: PressTarget, opts: { event?: string, nth?: number, value?: unknown } = {}) {
  pressOriginal(mounted!, target, opts)
  await settle()
  await pressProject(t.press, await render(t), target, opts)
  await settle()
}

const accordion = (name: string) => (el: Element) => el.tagName === 'BUTTON' && (el.textContent ?? '').trim() === name

describe('DevTool: 처음 모습이 원본과 같다', () => {
  it('칸이 모두 닫혀 있다', async () => {
    const t = await mountPair(defaults)
    same(mounted!, await render(t))
  })

  it('scriptstate 가 없으면 Variables 칸이 No variables 이다', async () => {
    const t = await mountPair({ ...defaults, characters: [char({ chats: [chat()] })] })
    await both(t, accordion('Variables'))
    same(mounted!, await render(t))
  })
})

describe('DevTool: 칸을 열면 원본과 같다', () => {
  for (const name of ['Variables', 'Tokens', 'Autopilot', 'Preview Prompt', 'Preview Lorebook']) {
    it(name, async () => {
      const t = await mountPair(defaults)
      await both(t, accordion(name))
      same(mounted!, await render(t))
    })
  }

  it('Tokens: promptTemplate 이 없으면 Prompt Template 줄이 없다', async () => {
    const t = await mountPair({ ...defaults, promptTemplate: undefined })
    await both(t, accordion('Tokens'))
    same(mounted!, await render(t))
  })
})

describe('DevTool: Autopilot 더하기·지우기(원본 170-182행)', () => {
  it('더하기 두 번, 지우기 한 번', async () => {
    const t = await mountPair(defaults)
    await both(t, accordion('Autopilot'))
    const plus = (el: Element) => el.tagName === 'BUTTON' && el.querySelector('svg.lucide-plus') !== null
    const trash = (el: Element) => el.tagName === 'BUTTON' && el.querySelector('svg.lucide-trash') !== null
    await both(t, plus)
    await both(t, plus)
    same(mounted!, await render(t))
    await both(t, trash)
    same(mounted!, await render(t))
  })
})

describe('DevTool: 미리보기 방식 고르기(원본 244-262행)', () => {
  it('Type 을 instruct 로 바꾸면 Instruction Type 이 나온다', async () => {
    const t = await mountPair(defaults)
    await both(t, accordion('Preview Prompt'))
    const typeSelect = (el: Element) => el.tagName === 'SELECT' && el.querySelector('option[value="instruct"]') !== null
    await both(t, typeSelect, { event: 'change', value: 'instruct' })
    same(mounted!, await render(t))
  })

  it('Instruction Type 을 jinja 로 바꾸면 Custom Jinja 글칸이 나온다', async () => {
    const t = await mountPair(defaults)
    await both(t, accordion('Preview Prompt'))
    const typeSelect = (el: Element) => el.tagName === 'SELECT' && el.querySelector('option[value="instruct"]') !== null
    await both(t, typeSelect, { event: 'change', value: 'instruct' })
    const instructSelect = (el: Element) => el.tagName === 'SELECT' && el.querySelector('option[value="jinja"]') !== null
    await both(t, instructSelect, { event: 'change', value: 'jinja' })
    same(mounted!, await render(t))
  })

  it('Join 을 As Request 로 바꾼다', async () => {
    const t = await mountPair(defaults)
    await both(t, accordion('Preview Prompt'))
    const joinSelect = (el: Element) => el.tagName === 'SELECT' && el.querySelector('option[value="prompt"]') !== null
    await both(t, joinSelect, { event: 'change', value: 'prompt' })
    same(mounted!, await render(t))
  })
})

describe('DevTool: AI 요청을 보내는 단추', () => {
  it.todo('Preview Prompt 의 Run: 원본이 sendChat 으로 실제 AI 요청을 보내므로 견주지 않는다(원본 267행)')
  it.todo('Autopilot 의 Run: 원본이 메시지를 밀어 넣고 sendChat(i) 으로 실제 AI 요청을 보내므로 견주지 않는다(원본 213-238행)')
})
