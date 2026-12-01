// 화면의 원본 교차 확인: 채팅 목록(reference/src/lib/SideBars/SideChatList.svelte).
// 원본 .svelte 를 parity 의 DOM(happy-dom)에 mount 한 모습과 src/view/SideBars/SideChatList 가 같은 상태로 만든 HTML 을 견준다.
// 원본의 SortableJS(끌어서 순서 바꾸기)는 설치되어 있지 않다(바깥 세계). onMount 의 Sortable 만들기를 아무것도 하지 않는 대역으로 바꾼다.
// 원본의 createMultiuserRoom(다중 사용자 방)은 제외 기능이라 부르지 않는다. 모듈을 빈 대역으로 바꿔 무거운 모듈을 불러오지 않는다.
// 서버판의 끌기 동작은 src 쪽 시험이 본다(SideChatList.test.ts).
// 서버판만 머리 줄에 draggable="true" 를 단다(원본은 sortablejs 가 누르는 순간 붙였다 뗀다). 견주기 전에 뗀다.
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { registerSideChatListActions } from '../src/app/actions/SideBars/SideChatListActions'
import type { Database } from '../src/domain/database'
import type { character } from '../src/domain/character'
import { SideChatList } from '../src/view/SideBars/SideChatList'
import { prepareOriginalDb } from './helpers/originalDb'
import { diffMounted, formatDiffs } from './helpers/viewCompare'
import { loadOriginalComponent, mountOriginal } from './helpers/viewOriginal'
import type { MountedOriginal } from './helpers/viewOriginal'
import { createProjectPress, pressOriginal, pressProject } from './helpers/viewPress'
import type { PressTarget } from './helpers/viewPress'
import { createProjectView } from './helpers/viewProject'

const NOW = 1_700_000_000_000

let mounted: MountedOriginal | null = null
beforeAll(async () => {
  class FakeSortable {
    constructor() {}
    destroy(): void {}
    static create(): { destroy: () => void } {
      return { destroy: () => {} }
    }
  }
  vi.doMock('sortablejs/modular/sortable.core.esm.js', () => ({ default: FakeSortable }))
  vi.doMock('src/ts/sync/multiuser', () => ({ createMultiuserRoom: () => {} }))
  await loadOriginalComponent('lib/SideBars/SideChatList.svelte')
}, 180_000)
afterEach(() => {
  mounted?.destroy()
  mounted = null
})

const plain = <T>(v: T): T => JSON.parse(JSON.stringify(v ?? null))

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
  characters: [char()],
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

// 원본의 id(무작위)와 서버판만 다는 draggable 을 같은 모양으로 만든다.
function normalizeOriginal(host: Element): void {
  for (const el of Array.from(host.querySelectorAll('[draggable]'))) {
    el.removeAttribute('draggable')
  }
}
const normalizeMine = (html: string) => html.replace(/ draggable="true"/g, '')

// DB 비교용: id 는 양쪽이 다르므로 뺀다.
function snapshot(charObj: Record<string, any>) {
  return {
    chatPage: charObj.chatPage,
    chats: (charObj.chats as Record<string, any>[]).map((c) => ({ name: c.name, folderId: c.folderId ?? null, message: c.message })),
    chatFolders: (charObj.chatFolders as Record<string, any>[]).map((f) => ({ name: f.name, folded: f.folded, color: f.color ?? null })),
  }
}

interface Pair {
  original: MountedOriginal
  originalDb: Record<string, any>
  mineDb: Record<string, any>
  render: () => Promise<string>
  diff: () => Promise<string>
  both: (target: PressTarget, original?: { event?: string, nth?: number, value?: unknown }, mine?: { event?: string, nth?: number, value?: unknown }) => Promise<void>
  sameDb: () => void
}

async function pair(dbOverrides: Record<string, unknown> = {}): Promise<Pair> {
  const Original = await loadOriginalComponent('lib/SideBars/SideChatList.svelte')
  const originalDb = await prepareOriginalDb({ ...base, ...dbOverrides })
  const s = await import('src/ts/stores.svelte')
  s.selectedCharID.set(0)
  mounted = await mountOriginal(Original, { chara: originalDb.characters[0] })
  const t = await createProjectView({ db: plain(originalDb) as Database, now: NOW })
  t.session.stores.selectedCharID.set(0)
  const mineDb = t.db as unknown as Record<string, any>
  const press = createProjectPress(t)
  registerSideChatListActions(press.registry, {
    getDatabase: () => mineDb as unknown as Database,
    getLanguage: () => t.ctx.language,
    ids: { uuid: () => 'new-id' },
    changeChatTo(session, index) {
      const charObj = mineDb.characters[session.stores.selectedCharID.get()]
      if (index >= 0 && charObj) {
        charObj.chatPage = index
      }
      session.stores.ReloadGUIPointer.set(session.stores.ReloadGUIPointer.get() + 1)
    },
    createChatCopyName: (_session, name) => `${name} (Copy)`,
    exportChat: async () => {},
    exportAllChats: async () => {},
    importChat: async () => {},
  })
  const render = async () => (await SideChatList({ chara: mineDb.characters[0] as character }, t.ctx)).html
  const diff = async () => {
    normalizeOriginal(mounted!.host)
    return formatDiffs(diffMounted(mounted!.host, normalizeMine(await render())))
  }
  const both = async (target: PressTarget, original: { event?: string, nth?: number, value?: unknown } = {}, mine: { event?: string, nth?: number, value?: unknown } = original) => {
    pressOriginal(mounted!, target, original)
    await mounted!.settle()
    await pressProject(press, await render(), target, mine)
    await mounted!.settle()
  }
  const sameDb = () => {
    expect(snapshot(mineDb.characters[0])).toEqual(snapshot(originalDb.characters[0]))
  }
  return { original: mounted, originalDb, mineDb, render, diff, both, sameDb }
}

const pencilDiv = (el: Element) => el.getAttribute('role') === 'button' && el.querySelector('svg.lucide-pencil') !== null
const addFolderButton = (el: Element) => el.tagName === 'BUTTON' && el.className.includes('ml-auto')

describe('SideChatList: 그린 모습이 원본과 같다', () => {
  it('채팅 하나(폴더 없음)', async () => {
    const p = await pair()
    expect(await p.diff()).toBe('')
    expect(p.original.host.textContent).toContain('Chat 1')
  })

  it('폴더와 그 안의 채팅, 폴더 없는 채팅', async () => {
    const p = await pair({
      characters: [char({
        chatFolders: [folder({ id: 'f1', name: 'Folder 1' })],
        chats: [chat({ id: 'c1', name: 'In Folder', folderId: 'f1' }), chat({ id: 'c2', name: 'Outside' })],
      })],
    })
    expect(await p.diff()).toBe('')
  })

  it('빈 폴더와 접힌 폴더', async () => {
    const p = await pair({
      characters: [char({
        chatFolders: [folder({ id: 'f1', name: 'Empty Folder' }), folder({ id: 'f2', name: 'Folded', folded: true })],
      })],
    })
    expect(await p.diff()).toBe('')
    expect(p.original.host.textContent).toContain('Empty')
  })

  it('폴더 색', async () => {
    const p = await pair({
      characters: [char({ chatFolders: [folder({ id: 'f1', color: 'red' })] })],
    })
    expect(await p.diff()).toBe('')
  })

  it('그룹의 orderByOrder', async () => {
    const p = await pair({
      characters: [{
        ...char(),
        type: 'group',
        characters: [],
        orderByOrder: true,
      }],
    })
    expect(await p.diff()).toBe('')
    expect(p.original.host.textContent).toContain('Talk by Order')
  })

  it('chaId 가 §playground 면 Toggles 를 그리지 않는다', async () => {
    const p = await pair({ characters: [char({ chaId: '§playground' })] })
    expect(await p.diff()).toBe('')
    expect(p.original.host.textContent).not.toContain('Local Toggles')
  })
})

describe('SideChatList: 조작이 원본과 같다', () => {
  it('새 채팅 단추를 누르면 채팅이 늘고 0번이 된다', async () => {
    const p = await pair()
    await p.both('New Chat')
    expect(p.originalDb.characters[0].chats).toHaveLength(2)
    expect(p.originalDb.characters[0].chats[0].name).toBe('New Chat 2')
    expect(p.originalDb.characters[0].chatPage).toBe(0)
    p.sameDb()
    expect(await p.diff()).toBe('')
  })

  it('폴더 머리를 누르면 접힌다', async () => {
    const p = await pair({ characters: [char({ chatFolders: [folder({ id: 'f1', name: 'Folder 1' })] })] })
    await p.both('Folder 1')
    expect(p.originalDb.characters[0].chatFolders[0].folded).toBe(true)
    p.sameDb()
    expect(await p.diff()).toBe('')
  })

  it('채팅을 누르면 그 채팅으로 바뀐다', async () => {
    const p = await pair({ characters: [char({ chats: [chat({ id: 'c1', name: 'A' }), chat({ id: 'c2', name: 'B' })] })] })
    await p.both('B')
    expect(p.originalDb.characters[0].chatPage).toBe(1)
    p.sameDb()
    expect(await p.diff()).toBe('')
  })

  it('폴더 더하기 단추를 누르면 폴더가 늘어난다', async () => {
    const p = await pair()
    await p.both(addFolderButton)
    expect(p.originalDb.characters[0].chatFolders).toHaveLength(1)
    expect(p.originalDb.characters[0].chatFolders[0].name).toBe('New Folder 1')
    p.sameDb()
    expect(await p.diff()).toBe('')
  })

  it('폴더 연필을 누르면 editMode 가 켜지고 이름 칸이 나온다', async () => {
    const p = await pair({ characters: [char({ chatFolders: [folder({ id: 'f1', name: 'Folder 1' })] })] })
    await p.both(pencilDiv, { nth: 0 })
    expect(await p.diff()).toBe('')
    expect(p.original.host.querySelector('input')).not.toBeNull()
  })
})

describe('SideChatList: 비교가 헛돌지 않는다', () => {
  it('원본과 다르게 그리면 차이를 찾아낸다', async () => {
    const p = await pair()
    expect(await p.diff()).toBe('')
    p.mineDb.characters[0].chats[0].name = 'changed'
    expect(await p.diff()).not.toBe('')
  })
})
