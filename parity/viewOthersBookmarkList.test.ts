// 화면의 원본 교차 확인: 북마크 창(reference/src/lib/Others/BookmarkList.svelte).
// 원본 .svelte 를 parity 의 DOM(happy-dom)에 mount 한 모습과 src/view/Others/BookmarkList 가 같은 상태로 만든 HTML 을 견준다.
// 펼친 항목의 Chat 은 원본 Chat.svelte 를 그대로 쓴다(원본 자식까지 실제로 그린다).
// 원본의 닫기·가기·이름 고치기 등 바깥 일(창 닫힘 알림, 스크롤, 묻는 창)은 동작 단위 시험(src/app/actions/Others)이 본다.
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { registerBookmarkListActions } from '../src/app/actions/Others/BookmarkListActions'
import type { Database } from '../src/domain/database'
import { BookmarkList } from '../src/view/Others/BookmarkList'
import { prepareOriginalDb } from './helpers/originalDb'
import { diffMounted, formatDiffs } from './helpers/viewCompare'
import { loadOriginalComponent, mountOriginal } from './helpers/viewOriginal'
import type { MountedOriginal } from './helpers/viewOriginal'
import { createProjectPress, pressOriginal, pressProject } from './helpers/viewPress'
import type { PressTarget } from './helpers/viewPress'
import { createProjectView } from './helpers/viewProject'

vi.mock('@mlc-ai/web-tokenizers', async () => {
  const { loadRealWebTokenizers } = await import('./helpers/tokenizerLibs')
  const { Tokenizer } = await loadRealWebTokenizers()
  return { Tokenizer, default: { Tokenizer } }
})

const NOW = 1_700_000_000_000

let mounted: MountedOriginal | null = null
beforeAll(async () => {
  await loadOriginalComponent('lib/Others/BookmarkList.svelte')
  await loadOriginalComponent('lib/ChatScreens/Chat.svelte')
}, 240_000)
afterEach(() => {
  mounted?.destroy()
  mounted = null
})

const plain = <T>(v: T): T => JSON.parse(JSON.stringify(v ?? null))

function msg(chatId: string, data: string, over: Record<string, unknown> = {}) {
  return { chatId, data, role: 'char', saying: '', ...over }
}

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

// 이쪽 ChatBody 가 쓰는 서비스. 원본 ChatBody.svelte 가 부르는 원본 모듈 함수를 그대로 넘긴다.
async function chatBodyServices(): Promise<Record<string, unknown>> {
  const parser = await import('src/ts/parser/parser.svelte')
  const translator = await import('src/ts/translator/translator')
  const modules = await import('src/ts/process/modules')
  return {
    risuChatParser: (text: string, arg?: unknown) => parser.risuChatParser(text, arg as never),
    parseMarkdown: (data: string, charArg?: unknown, mode?: unknown, chatID?: number, cbs?: unknown) => parser.ParseMarkdown(data, charArg as never, mode as never, chatID, cbs as never),
    postTranslationParse: (data: string) => parser.postTranslationParse(data),
    trimMarkdown: (data: string) => parser.trimMarkdown(data),
    addMetadataToElement: (data: string, modelShortName: string) => parser.addMetadataToElement(data, modelShortName),
    translateHTML: translator.translateHTML,
    getModuleAssets: () => modules.getModuleAssets(),
  }
}

interface Pair {
  original: MountedOriginal
  render: () => Promise<string>
  diff: () => Promise<string>
  both: (target: PressTarget, original?: { event?: string, nth?: number, value?: unknown }, mine?: { event?: string, nth?: number, value?: unknown }) => Promise<void>
}

async function pair(charOver: Record<string, unknown>): Promise<Pair> {
  const Original = await loadOriginalComponent('lib/Others/BookmarkList.svelte')
  const originalDb = await prepareOriginalDb({ ...base, characters: [char(charOver)] })
  const s = await import('src/ts/stores.svelte')
  s.selectedCharID.set(0)
  mounted = await mountOriginal(Original, {})
  const t = await createProjectView({ db: plain(originalDb) as Database, now: NOW })
  t.session.stores.selectedCharID.set(0)
  // 펼친 Chat 의 본문이 쓰는 서비스. 원본 모듈의 함수를 그대로 넘긴다(viewChatMessage.test.ts 와 같다).
  Object.assign(t.ctx.services, await chatBodyServices())
  const mineDb = t.db as unknown as Record<string, any>
  const press = createProjectPress(t)
  registerBookmarkListActions(press.registry, {
    getDatabase: () => mineDb as unknown as Database,
    getLanguage: () => t.ctx.language,
  })
  const render = async () => (await BookmarkList({}, t.ctx)).html
  const diff = async () => formatDiffs(diffMounted(mounted!.host, await render()))
  const both = async (target: PressTarget, original: { event?: string, nth?: number, value?: unknown } = {}, mine: { event?: string, nth?: number, value?: unknown } = original) => {
    pressOriginal(mounted!, target, original)
    await mounted!.settle()
    await pressProject(press, await render(), target, mine)
    await mounted!.settle()
  }
  return { original: mounted, render, diff, both }
}

const toggleAllButton = (el: Element) => el.tagName === 'BUTTON' && el.querySelector('svg.lucide-book-open-check') !== null
const rowOf = (prefix: string) => (el: Element) => el.getAttribute('role') === 'button' && (el.querySelector('span')?.textContent ?? '').startsWith(prefix)

describe('BookmarkList: 그린 모습이 원본과 같다', () => {
  it('북마크가 없다', async () => {
    const p = await pair({ chats: [chat({ bookmarks: [], message: [] })] })
    expect(await p.diff()).toBe('')
    expect(p.original.host.textContent).toContain('No Bookmarks')
  })

  it('이름이 있는 것과 없는 것(글 앞 30자)', async () => {
    const p = await pair({
      chats: [chat({
        bookmarks: ['a', 'b'],
        bookmarkNames: { a: 'Named one' },
        message: [msg('a', 'first message'), msg('b', 'y'.repeat(40), { role: 'user' })],
      })],
    })
    expect(await p.diff()).toBe('')
    expect(p.original.host.textContent).toContain('Named one')
  })

  it('북마크 id 가 메시지에 없으면 건너뛴다', async () => {
    const p = await pair({
      chats: [chat({ bookmarks: ['gone', 'a'], message: [msg('a', 'here')] })],
    })
    expect(await p.diff()).toBe('')
  })

  it('그룹 채팅(메시지의 말한 캐릭터를 찾는다)', async () => {
    const p = await pair({
      type: 'group',
      characters: [],
      orderByOrder: false,
      chats: [chat({ bookmarks: ['a'], message: [msg('a', 'group line', { saying: 'nobody' })] })],
    })
    expect(await p.diff()).toBe('')
  })
})

describe('BookmarkList: 조작이 원본과 같다', () => {
  it('하나를 누르면 펼쳐진다(Chat 이 그려진다)', async () => {
    const p = await pair({
      chats: [chat({ bookmarks: ['a'], message: [msg('a', 'hello there')] })],
    })
    await p.both(rowOf('hello'))
    expect(p.original.host.querySelector('.border-t')).not.toBeNull()
    expect(await p.diff()).toBe('')
  })

  it('모두 펼치기를 누르면 모든 항목이 펼쳐지고 단추가 바뀐다', async () => {
    const p = await pair({
      chats: [chat({ bookmarks: ['a', 'b'], message: [msg('a', 'one'), msg('b', 'two')] })],
    })
    await p.both(toggleAllButton)
    expect(p.original.host.textContent).toContain('one')
    expect(await p.diff()).toBe('')
  })

  it('닫기 단추는 원본과 같은 모양을 남긴다', async () => {
    const p = await pair({ chats: [chat({ bookmarks: ['a'], message: [msg('a', 'x')] })] })
    expect(p.original.host.querySelector('svg.lucide-x')).not.toBeNull()
    expect(await p.diff()).toBe('')
  })
})
