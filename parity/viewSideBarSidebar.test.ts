// 화면의 원본 교차 확인: 사이드바(reference/src/lib/SideBars/Sidebar.svelte).
// 원본 .svelte 를 parity 의 DOM(happy-dom)에 mount 한 모습과 src/view/SideBars/Sidebar 가 같은 상태로 만든 HTML 을 견준다.
// 원본의 자식(SideChatList·DevTool·SidebarAvatar·SidebarIndicator·BarIcon·BaseRoundedButton)은 이미 옮겨진 것을 그대로 쓴다.
// 원본이 부르는 바깥 세계 가운데 설치되지 않은 것(SortableJS)과 제외 기능(다중 사용자 방)은 빈 대역으로 바꾼다.
// SidebarAvatar 의 use:tooltipRight(tippy.js 미설치)도 빈 함수로 바꾼다(HTML 에 영향이 없다).
// 원본의 HTML5 끌기는 happy-dom 에서 dataTransfer 를 만들 수 없어 원본을 조작할 수 없다. 끌기 동작은 src 쪽 시험이 본다.
import { writable } from 'svelte/store'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { registerSidebarActions } from '../src/app/actions/SideBars/SidebarActions'
import { changeChar } from '../src/app/characters/changeChar'
import type { Database } from '../src/domain/database'
import { Sidebar } from '../src/view/SideBars/Sidebar'
import { prepareOriginalDb } from './helpers/originalDb'
import { tokenizerFetch } from './helpers/tokenizerLibs'
import { diffMounted, formatDiffs } from './helpers/viewCompare'
import { loadOriginalComponent, mountOriginal } from './helpers/viewOriginal'
import type { MountedOriginal } from './helpers/viewOriginal'
import { createProjectPress, pressOriginal, pressProject } from './helpers/viewPress'
import type { PressTarget } from './helpers/viewPress'
import { createProjectView } from './helpers/viewProject'

// 원본 tokenizer.ts 의 await import('@mlc-ai/web-tokenizers') 는 vitest 에서 Tokenizer 없는 모듈이 돌아온다. 같은 진짜 라이브러리 파일을 Node 에서 평가하게만 바꾼다.
vi.mock('@mlc-ai/web-tokenizers', async () => {
  const { loadRealWebTokenizers } = await import('./helpers/tokenizerLibs')
  const { Tokenizer } = await loadRealWebTokenizers()
  return { Tokenizer, default: { Tokenizer } }
})

const NOW = 1_700_000_000_000

let mounted: MountedOriginal | null = null
let previousFetch: typeof fetch
beforeAll(async () => {
  class FakeSortable {
    constructor() {}
    destroy(): void {}
    static create(): { destroy: () => void } {
      return { destroy: () => {} }
    }
  }
  vi.doMock('sortablejs/modular/sortable.core.esm.js', () => ({ default: FakeSortable }))
  vi.doMock('src/ts/sync/multiuser', () => ({
    createMultiuserRoom: () => {},
    ConnectionOpenStore: writable(false),
    ConnectionIsHost: writable(false),
    RoomIdStore: writable(''),
  }))
  vi.doMock('src/ts/gui/tooltip', () => ({ tooltip: () => {}, tooltipRight: () => {} }))
  // 원본 tokenizer 가 fetch('/token/...') 로 읽는 데이터 파일을 reference/public/token 에서 준다.
  previousFetch = globalThis.fetch
  vi.stubGlobal('fetch', tokenizerFetch)
  await loadOriginalComponent('lib/SideBars/Sidebar.svelte')
}, 180_000)
afterAll(() => {
  vi.stubGlobal('fetch', previousFetch)
})
afterEach(() => {
  mounted?.destroy()
  mounted = null
})

const plain = <T>(v: T): T => JSON.parse(JSON.stringify(v ?? null))

// class 낱말의 순서만 정렬한다(집합은 그대로). 원본의 class: 지시문은 DOM 에 더하고 빼므로 순서가 상태 변화 순서에 따라 달라진다.
function sortClassTokens(html: string): string {
  return html.replace(/class="([^"]*)"/g, (_, cls: string) => `class="${cls.split(/\s+/).filter(Boolean).sort().join(' ')}"`)
}
function sortHostClassTokens(host: Element): void {
  for (const el of Array.from(host.querySelectorAll('[class]'))) {
    const cls = el.getAttribute('class') ?? ''
    el.setAttribute('class', cls.split(/\s+/).filter(Boolean).sort().join(' '))
  }
}

// 원본 SideChatList 는 SortableJS 가 누르는 순간 draggable 을 붙였다 뗀다(설치돼 있지 않아 대역이 아무것도 하지 않는다).
// 이쪽 SideChatList 는 머리 줄에 draggable="true" 를 단다. 사이드바의 캐릭터 항목(div)은 원본도 draggable 이므로 button 만 뗀다.
function normalizeOriginal(host: Element): void {
  for (const el of Array.from(host.querySelectorAll('button[draggable]'))) {
    el.removeAttribute('draggable')
  }
}
const normalizeMine = (html: string) => html.replace(/<button([^>]*?) draggable="true"/g, '<button$1')

function chat(over: Record<string, unknown> = {}) {
  return { message: [], note: '', name: 'Chat 1', localLore: [], fmIndex: -1, id: 'c1', ...over }
}

function folder(over: Record<string, unknown> = {}) {
  return { id: 'f1', name: 'Folder 1', folded: false, ...over }
}

function char(over: Record<string, unknown> = {}) {
  return {
    type: 'character',
    name: 'Alice',
    image: '',
    desc: '',
    personality: '',
    scenario: '',
    firstMessage: '',
    chats: [chat()],
    chatFolders: [],
    chatPage: 0,
    chaId: 'id-1',
    lastInteraction: 0,
    globalLore: [],
    supaMemory: false,
    customModuleToggle: '',
    ...over,
  }
}

const base = {
  characters: [],
  characterOrder: [],
  customPromptTemplateToggle: '',
  globalChatVariables: {},
  jailbreak: '',
  jailbreakToggle: false,
  hypaV3: false,
  hypaV3Presets: [],
  hypaV3PresetId: 0,
  modules: [],
  enabledModules: [],
  moduleIntergration: '',
  personas: [],
  customSidebarItems: [],
  username: 'User',
  language: 'en',
  roundIcons: false,
  menuSideBar: false,
  hamburgerButtonBottom: false,
  showFolderName: false,
  enableDevTools: false,
}

interface PairOptions {
  selected?: number
  hidden?: boolean
  dynamic?: boolean
  size?: number
}

interface Pair {
  original: MountedOriginal
  originalDb: Record<string, any>
  mineDb: Record<string, any>
  render: () => Promise<string>
  diff: () => Promise<string>
  both: (target: PressTarget, original?: { event?: string, nth?: number, value?: unknown }, mine?: { event?: string, nth?: number, value?: unknown }) => Promise<void>
  originalOpenGrid: number[]
  projectOpenGrid: number[]
}

async function pair(dbOverrides: Record<string, unknown> = {}, opts: PairOptions = {}): Promise<Pair> {
  const Original = await loadOriginalComponent('lib/SideBars/Sidebar.svelte')
  const originalDb = await prepareOriginalDb({ ...base, ...dbOverrides })
  const s = await import('src/ts/stores.svelte')
  s.selectedCharID.set(opts.selected ?? -1)
  s.settingsOpen.set(false)
  s.PlaygroundStore.set(0)
  s.botMakerMode.set(false)
  s.sideBarClosing.set(false)
  s.DynamicGUI.set(opts.dynamic ?? false)
  const gs = await import('src/ts/gui/guisize')
  gs.sideBarSize.set(opts.size ?? 0)
  const originalOpenGrid: number[] = []
  mounted = await mountOriginal(Original, { openGrid: () => { originalOpenGrid.push(1) }, hidden: opts.hidden ?? false })
  const t = await createProjectView({ db: plain(originalDb) as Database, now: NOW })
  t.session.stores.selectedCharID.set(opts.selected ?? -1)
  t.session.stores.settingsOpen.set(false)
  t.session.stores.PlaygroundStore.set(0)
  t.session.stores.botMakerMode.set(false)
  t.session.stores.sideBarClosing.set(false)
  t.session.stores.DynamicGUI.set(opts.dynamic ?? false)
  t.session.stores.sideBarSize.set(opts.size ?? 0)
  const press = createProjectPress(t)
  const projectOpenGrid: number[] = []
  press.registry.register({ name: 'test#openGrid', run: () => { projectOpenGrid.push(1) } })
  const ids = { uuid: () => 'new-id' }
  const dialog = { alertError: () => {}, alertNormal: () => {}, alertAddCharacter: () => new Promise<string>(() => {}) }
  registerSidebarActions(press.registry, {
    getDatabase: () => t.db as never,
    getLanguage: () => t.ctx.language,
    logger: t.logger,
    ids,
    changeChar: (session, index, reseter) => changeChar({
      db: t.db as never, dialog, lang: t.ctx.language,
      stores: { selectedCharID: session.stores.selectedCharID, doingChat: session.stores.doingChat },
      coldStorage: { get: async () => null } as never, clock: t.clock, ids,
    }, index, { reseter }),
    addCharacter: async () => {},
    pickFiles: async () => [],
    saveAsset: async () => 'assets/saved.png',
    getFileSrc: async (path) => path,
    elementOps: async () => true,
  })
  const render = async () => (await Sidebar({ openGrid: { name: 'test#openGrid' }, hidden: opts.hidden ?? false }, t.ctx)).html
  // 원본은 class: 지시문을 DOM 에 더하고 빼며 class 낱말의 순서가 상태 변화 순서에 따라 달라진다(같은 class 집합이라도 순서가 다르다).
  // CSS 는 class 낱말의 순서를 따지지 않으므로, 견주기 전에 양쪽 class 낱말을 정렬한다(집합은 그대로 견준다).
  const diff = async () => {
    normalizeOriginal(mounted!.host)
    sortHostClassTokens(mounted!.host)
    return formatDiffs(diffMounted(mounted!.host, sortClassTokens(normalizeMine(await render()))))
  }
  const both = async (target: PressTarget, original: { event?: string, nth?: number, value?: unknown } = {}, mine: { event?: string, nth?: number, value?: unknown } = original) => {
    pressOriginal(mounted!, target, original)
    await mounted!.settle()
    await pressProject(press, await render(), target, mine)
    await mounted!.settle()
  }
  return { original: mounted, originalDb, mineDb: t.db as unknown as Record<string, any>, render, diff, both, originalOpenGrid, projectOpenGrid }
}

const hamburger = (el: Element) => el.tagName === 'BUTTON' && el.querySelector('svg.lucide-list') !== null
const closeButton = (el: Element) => el.tagName === 'BUTTON' && el.className.includes('justify-end')
const folderAvatar = (el: Element) => el.tagName === 'SPAN' && el.classList.contains('avatar') && el.classList.contains('border')
const charAvatar = (el: Element) => el.getAttribute('data-char-id') === 'id-1'
const devToolTab = (el: Element) => el.tagName === 'BUTTON' && el.querySelector('svg.lucide-wrench') !== null
const chatTab = (el: Element) => el.tagName === 'BUTTON' && (el.textContent ?? '').trim() === 'Chat'
const settingArea = (el: Element) => el.classList.contains('setting-area')

describe('Sidebar: 그린 모습이 원본과 같다', () => {
  it('캐릭터 없음(환영 글, 빈 목록)', async () => {
    const p = await pair()
    expect(await p.diff()).toBe('')
    expect(p.original.host.textContent).toContain('Welcome to RisuAI!')
  })

  it('캐릭터와 폴더(닫힘)', async () => {
    const p = await pair({
      characters: [char({ chaId: 'id-1', name: 'Alice' }), char({ chaId: 'id-2', name: 'Bob' })],
      characterOrder: ['id-1', 'id-2', folder({ id: 'f1', name: 'Folder 1', data: [] })],
    })
    expect(await p.diff()).toBe('')
  })

  it('menuSideBar(네 단추)', async () => {
    const p = await pair({ menuSideBar: true })
    expect(await p.diff()).toBe('')
    expect(p.original.host.textContent).toContain('Playground')
  })

  it('햄버거가 아래에 있음', async () => {
    const p = await pair({ hamburgerButtonBottom: true })
    expect(await p.diff()).toBe('')
  })

  it('showFolderName', async () => {
    const p = await pair({
      characters: [char({ chaId: 'id-1' })],
      characterOrder: [folder({ id: 'f1', name: 'My Folder', data: ['id-1'] })],
      showFolderName: true,
    })
    expect(await p.diff()).toBe('')
    expect(p.original.host.textContent).toContain('My Folder')
  })

  it('roundIcons', async () => {
    const p = await pair({
      characters: [char({ chaId: 'id-1' })],
      characterOrder: ['id-1'],
      roundIcons: true,
    })
    expect(await p.diff()).toBe('')
  })

  it('DynamicGUI 덮개', async () => {
    const p = await pair({}, { dynamic: true })
    expect(await p.diff()).toBe('')
    expect(p.original.host.querySelector('.sidebar-dark-animation')).not.toBeNull()
  })

  it('sideBarSize 0~3', async () => {
    for (const size of [0, 1, 2, 3]) {
      const p = await pair({}, { size })
      expect(await p.diff(), `size ${size}`).toBe('')
      mounted?.destroy()
      mounted = null
    }
  })

  it('hidden', async () => {
    const p = await pair({}, { hidden: true })
    expect(await p.diff()).toBe('')
  })

  it('enableDevTools(개발도구 탭)', async () => {
    const p = await pair({
      characters: [char({ chaId: 'id-1', name: 'Alice' })],
      characterOrder: ['id-1'],
      enableDevTools: true,
    }, { selected: 0 })
    expect(await p.diff()).toBe('')
    expect(p.original.host.querySelector('svg.lucide-wrench')).not.toBeNull()
  })

  it('플레이그라운드 캐릭터(채팅 목록)', async () => {
    const p = await pair({
      characters: [char({ chaId: '§playground', name: 'Playground' })],
      characterOrder: ['id-1'],
    }, { selected: 0 })
    expect(await p.diff()).toBe('')
    expect(p.original.host.textContent).toContain('New Chat')
  })
})

describe('Sidebar: 조작이 원본과 같다', () => {
  it('햄버거를 누르면 메뉴가 열린다', async () => {
    const p = await pair()
    await p.both(hamburger)
    expect(await p.diff()).toBe('')
    expect(p.original.host.querySelector('.absolute.w-20')).not.toBeNull()
  })

  it('폴더를 누르면 펼쳐진다', async () => {
    const p = await pair({
      characters: [char({ chaId: 'id-1' })],
      characterOrder: [folder({ id: 'f1', name: 'Folder 1', color: 'red', data: ['id-1'] })],
    })
    await p.both(folderAvatar)
    expect(await p.diff()).toBe('')
    expect(p.original.host.querySelector('.bg-red-700\\/20')).not.toBeNull()
  })

  it('캐릭터를 누르면 그 캐릭터로 바뀐다', async () => {
    const p = await pair({
      characters: [char({ chaId: 'id-1', name: 'Alice' })],
      characterOrder: ['id-1'],
    })
    await p.both(charAvatar)
    expect(await p.diff()).toBe('')
    expect(p.original.host.textContent).toContain('New Chat')
  })

  it('닫기 단추를 누르면 닫는 중이 된다', async () => {
    const p = await pair()
    await p.both(closeButton)
    expect(await p.diff()).toBe('')
    expect(p.original.host.querySelector('.risu-sidebar-close')).not.toBeNull()
  })

  it('개발도구 탭을 누르면 개발도구가 나온다', async () => {
    const p = await pair({
      characters: [char({ chaId: 'id-1', name: 'Alice' })],
      characterOrder: ['id-1'],
      enableDevTools: true,
    }, { selected: 0 })
    await p.both(devToolTab)
    expect(await p.diff()).toBe('')
    expect(p.original.host.textContent).toContain('Variables')
  })

  it('Chat 탭을 누르면 채팅 목록으로 돌아온다', async () => {
    const p = await pair({
      characters: [char({ chaId: 'id-1', name: 'Alice' })],
      characterOrder: ['id-1'],
      enableDevTools: true,
    }, { selected: 0 })
    await p.both(devToolTab)
    await p.both(chatTab)
    expect(await p.diff()).toBe('')
    expect(p.original.host.textContent).toContain('New Chat')
  })

  it('캐릭터 탭을 누르면 CharConfig 가 나온다', async () => {
    const p = await pair({
      characters: [char({ chaId: 'id-1', name: 'Alice' })],
      characterOrder: ['id-1'],
    }, { selected: 0 })
    const characterTab = (el: Element) => el.tagName === 'BUTTON' && (el.textContent ?? '').trim() === 'Character'
    await p.both(characterTab)
    expect(await p.diff()).toBe('')
  })

  it('닫는 애니메이션이 끝나면 닫힘 표시를 푼다', async () => {
    const p = await pair()
    await p.both(closeButton)
    await p.both(settingArea, { event: 'animationend' })
    expect(await p.diff()).toBe('')
    expect(p.original.host.querySelector('.risu-sidebar-close')).toBeNull()
  })

  it('menuSideBar 의 캐릭터 단추가 부모의 openGrid 를 부른다', async () => {
    const p = await pair({ menuSideBar: true })
    const characterButton = (el: Element) => el.tagName === 'BUTTON' && (el.textContent ?? '').trim() === 'Character'
    await p.both(characterButton)
    expect(p.originalOpenGrid).toHaveLength(1)
    expect(p.projectOpenGrid).toHaveLength(1)
    expect(await p.diff()).toBe('')
  })
})

describe('Sidebar: 원본을 조작할 수 없어 남긴 것', () => {
  it.todo('끌어서 순서 바꾸기: 원본의 HTML5 끌기는 happy-dom 에서 dataTransfer 를 만들 수 없어 원본을 조작할 수 없다(원본 329-396, 543-809행). src 쪽 시험이 동작을 본다.')
})

describe('Sidebar: 비교가 헛돌지 않는다', () => {
  it('원본과 다르게 그리면 차이를 찾아낸다', async () => {
    const p = await pair()
    expect(await p.diff()).toBe('')
    p.mineDb.menuSideBar = true
    expect(await p.diff()).not.toBe('')
  })
})
