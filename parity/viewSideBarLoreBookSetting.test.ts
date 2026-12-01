// 화면의 원본 교차 확인: 로어북 설정(reference/src/lib/SideBars/LoreBook/LoreBookSetting.svelte).
// 원본 .svelte 를 parity 의 DOM(happy-dom)에 mount 한 모습과 src/view/SideBars/LoreBook/LoreBookSetting 이 같은 상태로 만든 HTML 을 견준다.
// 원본은 목록(LoreBookList)을 그린다. 그 목록의 SortableJS 는 설치되어 있지 않으므로(바깥 세계) 아무것도 하지 않는 대역으로 바꾼다.
// 원본의 idgroup 은 'a' + v4() 라 매번 다르고, 서버판은 showFolder 로 정한다. 화면에 영향이 없으므로 양쪽을 같은 값으로 바꿔 견준다.
// 서버판만 머리 줄에 draggable="true" 를 단다(원본은 sortablejs 가 누르는 순간 붙였다 뗀다). 견주기 전에 뗀다.
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { registerLoreBookDataActions } from '../src/app/actions/SideBars/LoreBook/LoreBookDataActions'
import { registerLoreBookListActions } from '../src/app/actions/SideBars/LoreBook/LoreBookListActions'
import { registerLoreBookSettingActions } from '../src/app/actions/SideBars/LoreBook/LoreBookSettingActions'
import { registerUiGuiActions } from '../src/app/actions/UI/GUI'
import type { Database } from '../src/domain/database'
import type { loreBook, loreSettings } from '../src/domain/lorebook'
import { LoreBookSetting } from '../src/view/SideBars/LoreBook/LoreBookSetting'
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
  vi.doMock('sortablejs/modular/sortable.core.esm.js', () => ({ default: { create: () => ({ destroy: () => {} }) } }))
  await loadOriginalComponent('lib/SideBars/LoreBook/LoreBookSetting.svelte')
}, 180_000)
afterEach(() => {
  mounted?.destroy()
  mounted = null
})

const plain = <T>(v: T): T => JSON.parse(JSON.stringify(v ?? null))

const book = (over: Partial<loreBook> = {}): loreBook => ({
  key: '', secondkey: '', insertorder: 100, comment: '', content: '', mode: 'normal', alwaysActive: false, selective: false, ...over,
})

// 원본의 idgroup(무작위)과 서버판만 다는 draggable 을 같은 모양으로 만든다.
function normalizeOriginal(host: Element): void {
  for (const el of Array.from(host.querySelectorAll('[data-risu-idgroup]'))) {
    el.setAttribute('data-risu-idgroup', 'X')
  }
  for (const el of Array.from(host.querySelectorAll('[draggable]'))) {
    el.removeAttribute('draggable')
  }
}
const normalizeMine = (html: string) => html
  .replace(/data-risu-idgroup="[^"]*"/g, 'data-risu-idgroup="X"')
  .replace(/ draggable="true"/g, '')

interface PairOptions {
  books?: loreBook[]
  localLore?: loreBook[]
  type?: 'character' | 'group'
  loreSettings?: loreSettings
  lorePlus?: boolean
  useExperimental?: boolean
  bulkEnabling?: boolean
  globalMode?: boolean
}

interface Pair {
  original: MountedOriginal
  originalDb: Record<string, any>
  mineDb: Record<string, any>
  render: () => Promise<string>
  diff: () => Promise<string>
  both: (target: PressTarget, original?: { event?: string, nth?: number, value?: unknown }, mine?: { event?: string, nth?: number, value?: unknown }) => Promise<void>
  errors: () => unknown[][]
}

async function pair(opts: PairOptions = {}): Promise<Pair> {
  const Original = await loadOriginalComponent('lib/SideBars/LoreBook/LoreBookSetting.svelte')
  const originalDb = await prepareOriginalDb({
    language: 'en', zoomsize: 100, hotkeys: [], aiModel: 'reverse_proxy', subModel: 'reverse_proxy',
    useExperimental: opts.useExperimental ?? false,
    bulkEnabling: opts.bulkEnabling ?? false,
    characters: [{
      type: opts.type ?? 'character', name: 'A', chats: [{ localLore: plain(opts.localLore ?? []) }], chatPage: 0,
      globalLore: plain(opts.books ?? []), loreSettings: opts.loreSettings ? plain(opts.loreSettings) : undefined, lorePlus: opts.lorePlus,
    }],
  })
  const stores = await import('src/ts/stores.svelte')
  stores.selectedCharID.set(0)
  mounted = await mountOriginal(Original, { globalMode: opts.globalMode ?? false })
  const t = await createProjectView({ db: plain(originalDb) as Database, now: NOW })
  t.session.stores.selectedCharID.set(0)
  const mineDb = t.db as unknown as Record<string, any>
  const press = createProjectPress(t)
  registerUiGuiActions(press.registry, { logger: t.logger })
  registerLoreBookListActions(press.registry, { logger: t.logger, getDatabase: () => mineDb as unknown as Database })
  registerLoreBookDataActions(press.registry, { logger: t.logger, getDatabase: () => mineDb as unknown as Database, getLanguage: () => t.ctx.language, ids: { uuid: () => 'id' } })
  registerLoreBookSettingActions(press.registry, {
    logger: t.logger,
    getDatabase: () => mineDb as unknown as Database,
    getLanguage: () => t.ctx.language,
    ids: { uuid: () => 'id' },
    getFiles: () => ({ downloadFile: async () => {}, pickFiles: async () => [] }),
  })
  const render = async () => (await LoreBookSetting({ globalMode: opts.globalMode ?? false }, t.ctx)).html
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
  return { original: mounted, originalDb, mineDb, render, diff, both, errors: () => t.logger.errors }
}

const box = (el: Element) => el.tagName === 'INPUT' && el.getAttribute('type') === 'checkbox'
const plusButton = (el: Element) => el.tagName === 'BUTTON' && el.querySelector('.lucide-plus') !== null

describe('LoreBookSetting: 그린 모습이 원본과 같다', () => {
  it('기본(캐릭터 탭): 탭 셋·안내 글·목록·도구', async () => {
    const p = await pair({ books: [book({ comment: 'A', key: 'a' })] })
    expect(await p.diff()).toBe('')
    expect(p.original.host.textContent).toContain('Character Lorebook applys to all chats in the character.')
  })

  it('그룹이면 탭과 안내 글이 group 이다', async () => {
    const p = await pair({ type: 'group' })
    expect(await p.diff()).toBe('')
    expect(p.original.host.textContent).toContain('Group Lorebook applys to all chats in the group.')
  })

  it('설정 탭(loreSettings 없음): Use Global Settings 체크 하나', async () => {
    const p = await pair()
    await p.both('Settings')
    expect(await p.diff()).toBe('')
    expect(p.original.host.textContent).toContain('Use Global Settings')
  })

  it('설정 탭(loreSettings 있음): 체크·숫자 칸', async () => {
    const p = await pair({ loreSettings: { tokenBudget: 800, scanDepth: 5, recursiveScanning: true, fullWordMatching: false } })
    await p.both('Settings')
    expect(await p.diff()).toBe('')
    expect(p.original.host.textContent).toContain('Lorebook Search Depth')
    expect(p.original.host.textContent).toContain('Lorebook Max Tokens')
  })

  it('useExperimental 이면 lorePlus 체크와 도움말 둘', async () => {
    const p = await pair({ useExperimental: true, lorePlus: true })
    await p.both('Settings')
    expect(await p.diff()).toBe('')
    expect(p.original.host.textContent).toContain('LoreBook+')
  })

  it('bulkEnabling 이면 CHAR·CHAT 단추', async () => {
    const p = await pair({ bulkEnabling: true, books: [book({ alwaysActive: true })] })
    expect(await p.diff()).toBe('')
    expect(p.original.host.textContent).toContain('CHAR')
    expect(p.original.host.textContent).toContain('CHAT')
  })

  it('globalMode 면 탭·안내 글이 없고 목록은 빈 칸', async () => {
    const p = await pair({ globalMode: true })
    expect(await p.diff()).toBe('')
    expect(p.original.host.textContent).not.toContain('Character Lorebook applys')
  })
})

describe('LoreBookSetting: 조작이 원본과 같다', () => {
  it('Chat 탭을 누르면 채팅 안내 글과 로컬 목록이 나온다', async () => {
    const p = await pair({ localLore: [book({ comment: 'Local' })] })
    await p.both('Chat')
    expect(await p.diff()).toBe('')
    expect(p.original.host.textContent).toContain('Chat Lorebook only applies to the current chat.')
  })

  it('Settings 탭을 누르면 설정 칸이 나온다', async () => {
    const p = await pair()
    await p.both('Settings')
    expect(await p.diff()).toBe('')
  })

  it('Use Global Settings 를 누르면 loreSettings 가 원본과 같게 만들어진다', async () => {
    const p = await pair()
    await p.both('Settings')
    await p.both(box, { event: 'click', nth: 0 }, { event: 'change', value: true, nth: 0 })
    expect(p.mineDb.characters[0].loreSettings).toEqual(p.originalDb.characters[0].loreSettings)
    expect(p.originalDb.characters[0].loreSettings).toEqual({ tokenBudget: 800, scanDepth: 5, recursiveScanning: false, fullWordMatching: false })
    expect(await p.diff()).toBe('')
  })

  it('더하기 단추를 누르면 원본과 같은 기본값의 항목이 늘어난다', async () => {
    const p = await pair({ books: [book({ comment: 'A' })] })
    await p.both(plusButton)
    expect(p.mineDb.characters[0].globalLore).toEqual(p.originalDb.characters[0].globalLore)
    expect(p.originalDb.characters[0].globalLore).toHaveLength(2)
    expect(p.originalDb.characters[0].globalLore[1].comment).toBe('New Lore 2')
    expect(await p.diff()).toBe('')
  })
})

describe('LoreBookSetting: 비교가 헛돌지 않는다', () => {
  it('원본과 다르게 그리면 차이를 찾아낸다', async () => {
    const p = await pair({ books: [book({ comment: 'A' })] })
    expect(await p.diff()).toBe('')
    p.mineDb.characters[0].globalLore[0].comment = 'changed'
    expect(await p.diff()).not.toBe('')
  })
})
