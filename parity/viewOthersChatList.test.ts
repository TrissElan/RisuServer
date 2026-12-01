// 화면의 원본 교차 확인: 채팅 목록(reference/src/lib/Others/ChatList.svelte).
// 원본 .svelte 를 parity 의 DOM(happy-dom)에 mount 한 모습과 src/view/Others/ChatList 가 같은 상태로 만든 HTML 을 견준다.
// 원본의 changeChatTo 는 원본 globalApi 의 실제 함수를 그대로 쓴다(원본 함수를 가짜로 바꾸지 않는다).
// 원본의 exportChat·importChat 은 파일 내려받기·고르기까지 하는 바깥 일이라 누르지 않는다(동작 단위 시험이 본다).
// 원본의 close prop 은 누른 횟수를 세는 함수로 바꾼다(원본이 close() 를 부르는지만 본다).
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { CHAT_LIST_ACTION, registerChatListActions } from '../src/app/actions/Others/ChatListActions'
import type { Database } from '../src/domain/database'
import type { character } from '../src/domain/character'
import { ChatList } from '../src/view/Others/ChatList'
import { prepareOriginalDb } from './helpers/originalDb'
import { diffMounted, formatDiffs } from './helpers/viewCompare'
import { loadOriginalComponent, mountOriginal } from './helpers/viewOriginal'
import type { MountedOriginal } from './helpers/viewOriginal'
import { createProjectPress, pressOriginal, pressProject } from './helpers/viewPress'
import type { PressTarget } from './helpers/viewPress'
import { createProjectView } from './helpers/viewProject'

const NOW = 1_700_000_000_000
const CLOSE_REF = 'parity#closeChatList'

let mounted: MountedOriginal | null = null
beforeAll(async () => {
  await loadOriginalComponent('lib/Others/ChatList.svelte')
}, 180_000)
afterEach(() => {
  mounted?.destroy()
  mounted = null
})

const plain = <T>(v: T): T => JSON.parse(JSON.stringify(v ?? null))

function chat(over: Record<string, unknown> = {}) {
  return { message: [], note: '', name: 'Chat 1', localLore: [], fmIndex: -1, id: 'c1', ...over }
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

// DB 비교용: id 는 양쪽이 같지만(새 채팅은 양쪽 다 id 가 없다) 이름과 메시지, 지금 채팅만 본다.
function snapshot(charObj: Record<string, any>) {
  return {
    chatPage: charObj.chatPage,
    chats: (charObj.chats as Record<string, any>[]).map((c) => ({ id: c.id ?? null, name: c.name, message: c.message })),
  }
}

interface Pair {
  original: MountedOriginal
  originalDb: Record<string, any>
  mineDb: Record<string, any>
  originalClose: ReturnType<typeof vi.fn>
  mineClose: () => number
  render: () => Promise<string>
  diff: () => Promise<string>
  both: (target: PressTarget, original?: { event?: string, nth?: number, value?: unknown }, mine?: { event?: string, nth?: number, value?: unknown }) => Promise<void>
  sameDb: () => void
}

async function pair(dbOverrides: Record<string, unknown> = {}): Promise<Pair> {
  const Original = await loadOriginalComponent('lib/Others/ChatList.svelte')
  const originalDb = await prepareOriginalDb({ ...base, ...dbOverrides })
  const s = await import('src/ts/stores.svelte')
  s.selectedCharID.set(0)
  const originalClose = vi.fn()
  mounted = await mountOriginal(Original, { close: originalClose })
  const t = await createProjectView({ db: plain(originalDb) as Database, now: NOW })
  t.session.stores.selectedCharID.set(0)
  const mineDb = t.db as unknown as Record<string, any>
  const press = createProjectPress(t)
  let mineClose = 0
  press.registry.register({
    name: CLOSE_REF,
    touchesDatabase: false,
    run() {
      mineClose += 1
    },
  })
  registerChatListActions(press.registry, {
    logger: t.logger,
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
    exportChat: async () => {},
    importChat: async () => {},
  })
  const render = async () => (await ChatList({ close: { name: CLOSE_REF } }, t.ctx)).html
  const diff = async () => formatDiffs(diffMounted(mounted!.host, await render()))
  const both = async (target: PressTarget, original: { event?: string, nth?: number, value?: unknown } = {}, mine: { event?: string, nth?: number, value?: unknown } = original) => {
    pressOriginal(mounted!, target, original)
    await mounted!.settle()
    await pressProject(press, await render(), target, mine)
    await mounted!.settle()
  }
  const sameDb = () => {
    expect(snapshot(mineDb.characters[0])).toEqual(snapshot(originalDb.characters[0]))
  }
  return { original: mounted, originalDb, mineDb, originalClose, mineClose: () => mineClose, render, diff, both, sameDb }
}

const closeButton = (el: Element) => el.tagName === 'BUTTON' && el.querySelector('svg.lucide-x') !== null
const pencilButton = (el: Element) => el.tagName === 'BUTTON' && el.querySelector('svg.lucide-square-pen') !== null
const plusButton = (el: Element) => el.tagName === 'BUTTON' && el.querySelector('svg.lucide-plus') !== null
const nameInput = (el: Element) => el.tagName === 'INPUT'

describe('ChatList: 그린 모습이 원본과 같다', () => {
  it('채팅 둘, 첫 채팅이 골라진 상태', async () => {
    const p = await pair({ characters: [char({ chats: [chat({ id: 'c1', name: 'A' }), chat({ id: 'c2', name: 'B' })], chatPage: 0 })] })
    expect(await p.diff()).toBe('')
    expect(p.original.host.textContent).toContain('Chat List')
  })

  it('둘째 채팅이 골라진 상태(bg-selected)', async () => {
    const p = await pair({ characters: [char({ chats: [chat({ id: 'c1', name: 'A' }), chat({ id: 'c2', name: 'B' })], chatPage: 1 })] })
    expect(await p.diff()).toBe('')
  })

  it('고치기 모드(이름 칸)', async () => {
    const p = await pair({ characters: [char({ chats: [chat({ id: 'c1', name: 'A' }), chat({ id: 'c2', name: 'B' })] })] })
    await p.both(pencilButton)
    expect(await p.diff()).toBe('')
    expect(p.original.host.querySelectorAll('input')).toHaveLength(2)
  })

  it('그룹 캐릭터', async () => {
    const p = await pair({
      characters: [{
        ...char({ chats: [chat({ id: 'c1', name: 'Group Chat' })] }),
        type: 'group',
        characters: [],
        orderByOrder: false,
      }],
    })
    expect(await p.diff()).toBe('')
    expect(p.original.host.textContent).toContain('Group Chat')
  })
})

describe('ChatList: 조작이 원본과 같다', () => {
  it('닫기 단추를 누르면 close 를 부른다', async () => {
    const p = await pair()
    await p.both(closeButton)
    expect(p.originalClose).toHaveBeenCalledTimes(1)
    expect(p.mineClose()).toBe(1)
    expect(await p.diff()).toBe('')
  })

  it('채팅을 누르면 그 채팅으로 바뀌고 close 를 부른다', async () => {
    const p = await pair({ characters: [char({ chats: [chat({ id: 'c1', name: 'A' }), chat({ id: 'c2', name: 'B' })], chatPage: 0 })] })
    await p.both('B')
    expect(p.originalDb.characters[0].chatPage).toBe(1)
    expect(p.originalClose).toHaveBeenCalledTimes(1)
    expect(p.mineClose()).toBe(1)
    p.sameDb()
    expect(await p.diff()).toBe('')
  })

  it('연필을 누르면 고치기 모드가 켜진다', async () => {
    const p = await pair({ characters: [char({ chats: [chat({ id: 'c1', name: 'A' })] })] })
    await p.both(pencilButton)
    expect(p.original.host.querySelector('input')).not.toBeNull()
    expect(await p.diff()).toBe('')
  })

  it('고치기 모드에서 이름을 바꾸면 양쪽 DB 가 같다', async () => {
    const p = await pair({ characters: [char({ chats: [chat({ id: 'c1', name: 'A' })] })] })
    await p.both(pencilButton)
    await p.both(nameInput, { event: 'input', value: 'Renamed' })
    expect(p.originalDb.characters[0].chats[0].name).toBe('Renamed')
    p.sameDb()
    expect(await p.diff()).toBe('')
  })

  it('더하기를 누르면 새 채팅이 앞에 붙고 changeChatTo(len) 으로 바뀐다', async () => {
    const p = await pair({ characters: [char({ chats: [chat({ id: 'c1', name: 'A' })] })] })
    await p.both(plusButton)
    expect(p.originalDb.characters[0].chats).toHaveLength(2)
    expect(p.originalDb.characters[0].chats[0].name).toBe('New Chat 2')
    expect(p.originalDb.characters[0].chatPage).toBe(1)
    expect(p.originalClose).toHaveBeenCalledTimes(1)
    expect(p.mineClose()).toBe(1)
    p.sameDb()
    expect(await p.diff()).toBe('')
  })

  it('그룹에서 더하기를 누르면 chats[len] 에 캐릭터 메시지가 들어간다', async () => {
    const p = await pair({
      characters: [
        {
          ...char({ chats: [chat({ id: 'c1', name: 'Old' })] }),
          type: 'group',
          characters: ['g1'],
          orderByOrder: false,
        },
        { type: 'character', chaId: 'g1', firstMessage: 'hello', name: 'G', chats: [], chatFolders: [], chatPage: 0 },
      ],
    })
    await p.both(plusButton)
    expect(p.originalDb.characters[0].chats[1].message).toEqual([{ saying: 'g1', role: 'char', data: 'hello' }])
    expect(p.originalDb.characters[0].chats[0].message).toEqual([])
    p.sameDb()
    expect(await p.diff()).toBe('')
  })
})

describe('ChatList: 비교가 헛돌지 않는다', () => {
  it('원본과 다르게 그리면 차이를 찾아낸다', async () => {
    const p = await pair()
    expect(await p.diff()).toBe('')
    p.mineDb.characters[0].chats[0].name = 'changed'
    expect(await p.diff()).not.toBe('')
  })
})
