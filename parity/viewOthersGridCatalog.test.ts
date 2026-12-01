// 화면의 원본 교차 확인: 캐릭터 목록 격자(reference/src/lib/Others/GridCatalog.svelte).
// 원본 .svelte 를 parity 의 DOM(happy-dom)에 mount 한 모습과 src/view/Others/GridCatalog 가 같은 상태로 만든 HTML 을 견준다.
// 원본의 자식(BarIcon, TextInput, Button, MobileCharacters)은 원본 그대로 그린다.
// 갈래 넷(0 격자, 1 목록, 2 휴지통, 3 간단히), 검색으로 걸러진 경우, 그림이 있는/없는 캐릭터, 그룹, 휴지통에 든 캐릭터,
// 이름·설명이 빈 경우를 본다. 단추는 원본과 이쪽 모두 누른다(갈래 바꾸기, 검색 칸 입력, 뒤로 단추).
// 원본 세부: 갈래와 검색 글은 원본 컴포넌트 안의 $state 라서 단추를 눌러서만 바꾼다.
// 원본의 "몇 분 전" 글을 보려고 Date 만 가짜 시계로 정한다(MobileCharacters 와 같다). 그림은 원본 가짜 에셋 저장소에서 읽는다.
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { GRID_CATALOG_ACTION as A, registerGridCatalogActions } from '../src/app/actions/Others/GridCatalogActions'
import type { Database } from '../src/domain/database'
import { GridCatalog } from '../src/view/Others/GridCatalog'
import { MemoryAssetStore } from './helpers/assetStore'
import { installOriginalAssetStore, prepareOriginalDb } from './helpers/originalDb'
import { diffMounted, formatDiffs } from './helpers/viewCompare'
import { loadOriginalComponent, mountOriginal } from './helpers/viewOriginal'
import type { MountedOriginal } from './helpers/viewOriginal'
import { createProjectPress, pressOriginal, pressProject } from './helpers/viewPress'
import { createProjectView } from './helpers/viewProject'

const NOW = 1_700_000_000_000
const HOUR = 3600000
const DAY = 86400000
const PARENT_END = 'parity#endGrid'

const assets = new MemoryAssetStore()
let mounted: MountedOriginal | null = null

beforeAll(async () => {
  await installOriginalAssetStore(assets)
  assets.map.set('assets/a.png', new Uint8Array([1, 2, 3]))
  assets.map.set('assets/b.png', new Uint8Array([4, 5, 6, 7]))
  await loadOriginalComponent('lib/Others/GridCatalog.svelte')
}, 180_000)

afterEach(async () => {
  mounted?.destroy()
  mounted = null
  vi.useRealTimers()
  const s = await import('src/ts/stores.svelte')
  s.selectedCharID.set(-1)
  s.MobileSearch.set('')
})

const plain = <T>(v: T): T => JSON.parse(JSON.stringify(v ?? null))

let chatSeq = 0
function chat(over: Record<string, unknown> = {}) {
  return { message: [], note: '', name: 'Chat 1', localLore: [], fmIndex: -1, id: `chat-${++chatSeq}`, scriptstate: {}, ...over }
}

function char(over: Record<string, unknown> = {}) {
  return {
    type: 'character',
    name: 'Alice',
    image: '',
    chats: [chat()],
    chatFolders: [],
    chatPage: 0,
    chaId: `id-${++chatSeq}`,
    lastInteraction: 0,
    globalLore: [],
    supaMemory: false,
    customModuleToggle: '',
    creatorNotes: 'Notes',
    ...over,
  }
}

const base = {
  characters: [char()],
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
}

interface Pair {
  render: () => Promise<string>
  diff: () => Promise<string>
  both: (target: string | ((el: Element) => boolean), original?: { event?: string, value?: unknown }, mine?: { event?: string, value?: unknown }) => Promise<void>
  endCount: () => { original: number, mine: number }
}

async function pair(dbOverrides: Record<string, unknown> = {}): Promise<Pair> {
  const Original = await loadOriginalComponent('lib/Others/GridCatalog.svelte')
  const originalDb = await prepareOriginalDb({ ...base, ...dbOverrides })
  const s = await import('src/ts/stores.svelte')
  s.selectedCharID.set(0)
  s.MobileSearch.set('')
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
  let originalEnd = 0
  mounted = await mountOriginal(Original, { endGrid: () => { originalEnd += 1 } })
  // 원본의 "몇 분 전" 글(Intl.RelativeTimeFormat)은 happy-dom 의 navigator 언어를 쓴다. 이쪽도 같은 언어를 ClientInfo 에 넣는다.
  const nav = (globalThis as unknown as { navigator: { languages: string[] } }).navigator
  const language = nav.languages?.[0] ?? 'en-US'
  const t = await createProjectView({
    db: plain(originalDb) as Database,
    now: NOW,
    client: { screenWidth: 1280, screenHeight: 800, language, timeZone: 'UTC' },
  })
  t.session.stores.selectedCharID.set(0)
  const mineDb = t.db
  const press = createProjectPress(t)
  let mineEnd = 0
  press.registry.register({
    name: PARENT_END,
    touchesDatabase: false,
    run() {
      mineEnd += 1
    },
  })
  registerGridCatalogActions(press.registry, {
    logger: t.logger,
    clock: t.clock,
    getDatabase: () => mineDb,
    getLanguage: () => t.ctx.language,
    async changeChar(session, index) {
      session.stores.selectedCharID.set(index)
    },
    requestFullEncoderReload() {},
  })
  const render = async () => (await GridCatalog({ endGrid: { name: PARENT_END } }, t.ctx)).html
  const diff = async () => formatDiffs(diffMounted(mounted!.host, await render()))
  const both = async (
    target: string | ((el: Element) => boolean),
    original: { event?: string, value?: unknown } = {},
    mine: { event?: string, value?: unknown } = original,
  ) => {
    pressOriginal(mounted!, target, original)
    await mounted!.settle()
    await pressProject(press, await render(), target, mine)
    await mounted!.settle()
  }
  return { render, diff, both, endCount: () => ({ original: originalEnd, mine: mineEnd }) }
}

const mixedDb = {
  characters: [
    char({ name: 'Alice', chaId: 'a', lastInteraction: NOW - 2 * HOUR, chats: [chat(), chat()], image: 'assets/a.png', creatorNotes: '# `en`\nHello there\n# `ko`\n안녕' }),
    char({ name: 'Bob', chaId: 'b', lastInteraction: NOW - 3 * DAY, creatorNotes: '' }),
    char({ name: '', chaId: 'c', lastInteraction: 0, creatorNotes: undefined }),
    char({ type: 'group', name: 'Team', chaId: 'g', characters: [], lastInteraction: NOW - 5 * 60000 * 60 }),
    char({ name: 'Gone', chaId: 'd', trashTime: NOW - DAY, image: 'assets/b.png', lastInteraction: NOW - 10 * DAY }),
  ],
}

describe('GridCatalog: 그린 모습이 원본과 같다', () => {
  it('간단히(3, 기본 갈래): 목록과 머리가 같다', async () => {
    const p = await pair(mixedDb)
    expect(await p.diff()).toBe('')
    expect(mounted!.host.textContent).toContain('Character')
  })

  it('격자(0): 그림이 있는 것, 없는 것, 그룹, 고른 캐릭터 표시가 같다', async () => {
    const p = await pair({ ...mixedDb, characters: mixedDb.characters.slice(0, 4) })
    await p.both('Grid')
    expect(await p.diff()).toBe('')
  })

  it('목록(1): 이름이 빈 것, 설명이 없는 것, 여러 언어 설명, 지우기·고르기 단추가 같다', async () => {
    const p = await pair({ ...mixedDb, characters: mixedDb.characters.slice(0, 4) })
    await p.both('List')
    expect(await p.diff()).toBe('')
  })

  it('휴지통(2): 휴지통에 든 캐릭터만 보이고 되살리기·영구 지우기 단추가 같다', async () => {
    const p = await pair(mixedDb)
    await p.both('Trash')
    expect(await p.diff()).toBe('')
    expect(mounted!.host.textContent).toContain('Gone')
  })

  it('검색 칸에 글을 치면 목록이 걸러져 같다(공백과 대소문자 무시)', async () => {
    const p = await pair(mixedDb)
    await p.both('List')
    await p.both((el) => el.tagName === 'INPUT', { event: 'input', value: 'A L' })
    expect(await p.diff()).toBe('')
    expect(mounted!.host.textContent).not.toContain('Bob')
  })

  it('검색으로 아무것도 안 걸리면 격자가 비어 같다', async () => {
    const p = await pair(mixedDb)
    await p.both('Grid')
    await p.both((el) => el.tagName === 'INPUT', { event: 'input', value: 'zzz' })
    expect(await p.diff()).toBe('')
  })

  it('뒤로 단추는 부모의 endGrid 를 부른다(원본 endGrid(), 이쪽 endGrid 동작)', async () => {
    const p = await pair(mixedDb)
    await p.both((el) => el.getAttribute('title') === 'Back')
    expect(p.endCount()).toEqual({ original: 1, mine: 1 })
  })
})
