// 화면의 원본 교차 확인: 로어북 항목 하나(reference/src/lib/SideBars/LoreBook/LoreBookData.svelte).
// 원본 .svelte 를 parity 의 DOM(happy-dom)에 mount 한 모습과 src/view/SideBars/LoreBook/LoreBookData 가 같은 상태로 만든 HTML 을 견준다.
// 원본은 폴더의 자식 목록을 LoreBookList 로 그린다. 그 목록의 SortableJS 는 설치되어 있지 않으므로(바깥 세계) 아무것도 하지 않는 대역으로 바꾼다.
// 서버판만 머리 줄에 draggable="true" 를 단다(원본은 sortablejs 가 누르는 순간 붙였다 뗀다). 견주기 전에 뗀다.
// 원본의 토큰 수는 {#await tokenizeAccurate(...)} 로 받는다. 양쪽이 같은 토크나이저(원본 함수)를 쓰므로 값이 같다.
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { registerLoreBookDataActions } from '../src/app/actions/SideBars/LoreBook/LoreBookDataActions'
import { registerLoreBookListActions } from '../src/app/actions/SideBars/LoreBook/LoreBookListActions'
import type { Database } from '../src/domain/database'
import type { loreBook } from '../src/domain/lorebook'
import { LoreBookData } from '../src/view/SideBars/LoreBook/LoreBookData'
import { LoreBookList } from '../src/view/SideBars/LoreBook/LoreBookList'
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
  await loadOriginalComponent('lib/SideBars/LoreBook/LoreBookData.svelte')
}, 180_000)
afterEach(() => {
  mounted?.destroy()
  mounted = null
})

const plain = <T>(v: T): T => JSON.parse(JSON.stringify(v ?? null))

const book = (over: Partial<loreBook> = {}): loreBook => ({
  key: '', secondkey: '', insertorder: 100, comment: '', content: '', mode: 'normal', alwaysActive: false, selective: false, ...over,
})

const normalizeMine = (html: string) => html.replace(/ draggable="true"/g, '').replace(/data-risu-idgroup="[^"]*"/g, 'data-risu-idgroup="X"')
function normalizeOriginal(host: Element): void {
  for (const el of Array.from(host.querySelectorAll('[draggable]'))) {
    el.removeAttribute('draggable')
  }
  for (const el of Array.from(host.querySelectorAll('[data-risu-idgroup]'))) {
    el.setAttribute('data-risu-idgroup', 'X')
  }
}

interface Pair {
  original: MountedOriginal
  originalDb: Record<string, any>
  mineDb: Record<string, any>
  render: () => Promise<string>
  diff: () => Promise<string>
  both: (target: PressTarget, original?: { event?: string, nth?: number, value?: unknown }, mine?: { event?: string, nth?: number, value?: unknown }) => Promise<void>
  originalCalls: string[]
  mineCalls: string[]
  errors: () => unknown[][]
}

interface PairOptions {
  books: loreBook[]
  index?: number
  isOpen?: boolean
  lorePlus?: boolean
  openFolders?: number
  isLastInContainer?: boolean
  localLore?: loreBook[]
  localActivation?: boolean
}

async function pair(opts: PairOptions): Promise<Pair> {
  const Original = await loadOriginalComponent('lib/SideBars/LoreBook/LoreBookData.svelte')
  const index = opts.index ?? 0
  const originalDb = await prepareOriginalDb({
    language: 'en', zoomsize: 100, hotkeys: [], aiModel: 'reverse_proxy', subModel: 'reverse_proxy',
    localActivationInGlobalLorebook: opts.localActivation ?? false,
    characters: [{ type: 'character', name: 'A', chats: [{ localLore: plain(opts.localLore ?? []) }], chatPage: 0, globalLore: plain(opts.books) }],
  })
  const stores = await import('src/ts/stores.svelte')
  stores.selectedCharID.set(0)
  const originalCalls: string[] = []
  const mineCalls: string[] = []
  mounted = await mountOriginal(Original, {
    value: originalDb.characters[0].globalLore[index],
    idx: index,
    idgroup: 'a',
    isOpen: opts.isOpen ?? false,
    lorePlus: opts.lorePlus ?? false,
    openFolders: opts.openFolders ?? 0,
    isLastInContainer: opts.isLastInContainer ?? false,
    externalLoreBooks: originalDb.characters[0].globalLore,
    onOpen: () => { originalCalls.push('open') },
    onClose: () => { originalCalls.push('close') },
    onRemove: () => { originalCalls.push('remove') },
  })
  const t = await createProjectView({ db: plain(originalDb) as Database, now: NOW })
  t.session.stores.selectedCharID.set(0)
  const mineDb = t.db as unknown as Record<string, any>
  const press = createProjectPress(t)
  registerLoreBookDataActions(press.registry, { logger: t.logger, getDatabase: () => mineDb as unknown as Database, getLanguage: () => t.ctx.language, ids: { uuid: () => 'id' } })
  registerLoreBookListActions(press.registry, { logger: t.logger, getDatabase: () => mineDb as unknown as Database })
  press.registry.register({ name: 'test/Parent.svelte#open', run: () => { mineCalls.push('open') } })
  press.registry.register({ name: 'test/Parent.svelte#close', run: () => { mineCalls.push('close') } })
  press.registry.register({ name: 'test/Parent.svelte#remove', run: () => { mineCalls.push('remove') } })
  const source = { kind: 'character', submenu: 0 } as const
  const render = async () => (await LoreBookData({
    value: mineDb.characters[0].globalLore[index],
    idx: index,
    idgroup: 'a',
    isOpen: opts.isOpen ?? false,
    lorePlus: opts.lorePlus ?? false,
    openFolders: opts.openFolders ?? 0,
    isLastInContainer: opts.isLastInContainer ?? false,
    externalLoreBooks: mineDb.characters[0].globalLore,
    source,
    folderList: LoreBookList,
    onOpen: { name: 'test/Parent.svelte#open' },
    onClose: { name: 'test/Parent.svelte#close' },
    onRemove: { name: 'test/Parent.svelte#remove' },
  }, t.ctx)).html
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
  return { original: mounted, originalDb, mineDb, render, diff, both, originalCalls, mineCalls, errors: () => t.logger.errors }
}

const toggleButton = (el: Element) => el.tagName === 'BUTTON' && el.className.includes('endflex')
const alwaysActiveButton = (el: Element) => el.tagName === 'BUTTON' && el.className.includes('mr-1')
const textInput = (el: Element) => el.tagName === 'INPUT' && el.getAttribute('type') === 'text'

describe('LoreBookData: 그린 모습이 원본과 같다', () => {
  it('일반 항목(닫힘)', async () => {
    const p = await pair({ books: [book({ comment: 'Lore <1>', key: 'k' })] })
    expect(await p.diff()).toBe('')
  })

  it('일반 항목(열림): 칸과 토큰 수', async () => {
    const p = await pair({ books: [book({ comment: 'L', key: 'k', content: 'hello world', activationPercent: 50 })], isOpen: true })
    expect(await p.diff()).toBe('')
    expect(p.original.host.textContent).toContain('Tokens')
  })

  it('alwaysActive 면 활성키 칸이 없다', async () => {
    const p = await pair({ books: [book({ comment: 'L', alwaysActive: true, content: 'x' })], isOpen: true })
    expect(await p.diff()).toBe('')
  })

  it('selective 면 보조키 칸이 있다', async () => {
    const p = await pair({ books: [book({ comment: 'L', key: 'k', selective: true, secondkey: 's', content: 'x' })], isOpen: true })
    expect(await p.diff()).toBe('')
  })

  it('useRegex 면 useRegex 칸이 없다', async () => {
    const p = await pair({ books: [book({ comment: 'L', key: 'k', useRegex: true, content: 'x' })], isOpen: true })
    expect(await p.diff()).toBe('')
  })

  it('lorePlus 면 활성키·확률·삽입순서·selective·useRegex 칸이 없다', async () => {
    const p = await pair({ books: [book({ comment: 'L', key: 'k', content: 'x' })], isOpen: true, lorePlus: true })
    expect(await p.diff()).toBe('')
  })

  it('폴더(닫힘)', async () => {
    const p = await pair({ books: [book({ mode: 'folder', key: '\uF000folder:x', comment: 'F' })] })
    expect(await p.diff()).toBe('')
  })

  it('폴더(열림): 폴더 이름 칸과 자식 목록', async () => {
    const p = await pair({ books: [book({ mode: 'folder', key: '\uF000folder:x', comment: 'F' }), book({ comment: 'child', folder: '\uF000folder:x' })], isOpen: true })
    expect(await p.diff()).toBe('')
    expect(p.original.host.textContent).toContain('Folder Name')
  })

  it('열린 폴더는 no-sort', async () => {
    const p = await pair({ books: [book({ mode: 'folder', key: '\uF000folder:x', comment: 'F' })], openFolders: 1 })
    expect(await p.diff()).toBe('')
    expect(p.original.host.querySelector('.no-sort')).toBeTruthy()
  })

  it('자식 항목: 부모 이름', async () => {
    const p = await pair({ books: [book({ comment: 'Parent', key: 'pk', id: 'pid' }), book({ mode: 'child', id: 'pid' })], index: 1 })
    expect(await p.diff()).toBe('')
    expect(p.original.host.textContent).toContain('Parent')
  })

  it('마지막 항목이면 테두리 class 가 다르다', async () => {
    const p = await pair({ books: [book({ comment: 'L' })], isLastInContainer: true })
    expect(await p.diff()).toBe('')
  })

  it('채팅에서 항상 활성 칸(로컬 활성)', async () => {
    const p = await pair({
      books: [book({ comment: 'L', key: 'k', id: 'pid', content: 'x' })],
      isOpen: true,
      localActivation: true,
      localLore: [book({ mode: 'child', id: 'pid', alwaysActive: true })],
    })
    expect(await p.diff()).toBe('')
    expect(p.original.host.textContent).toContain('Always Active (Current Chat)')
  })
})

describe('LoreBookData: 조작이 원본과 같다', () => {
  it('해/링크 단추를 누르면 alwaysActive 가 뒤집힌다', async () => {
    const p = await pair({ books: [book({ comment: 'A', alwaysActive: false })] })
    await p.both(alwaysActiveButton)
    expect(p.mineDb.characters[0].globalLore[0].alwaysActive).toBe(p.originalDb.characters[0].globalLore[0].alwaysActive)
    expect(p.originalDb.characters[0].globalLore[0].alwaysActive).toBe(true)
    expect(await p.diff()).toBe('')
  })

  it('머리 단추를 누르면 부모의 onOpen 이 불린다', async () => {
    const p = await pair({ books: [book({ comment: 'A' })] })
    await p.both(toggleButton)
    expect(p.mineCalls).toEqual(p.originalCalls)
    expect(p.originalCalls).toEqual(['open'])
    expect(p.mineDb.characters[0].globalLore[0].secondkey).toBe(p.originalDb.characters[0].globalLore[0].secondkey)
  })

  it('이름 칸에 입력하면 DB 에 원본과 같게 간다', async () => {
    const p = await pair({ books: [book({ comment: 'old', key: 'k', content: 'x' })], isOpen: true })
    await p.both(textInput, { event: 'input', value: 'new <1>', nth: 0 }, { event: 'input', value: 'new <1>', nth: 0 })
    expect(p.mineDb.characters[0].globalLore[0].comment).toBe(p.originalDb.characters[0].globalLore[0].comment)
    expect(p.originalDb.characters[0].globalLore[0].comment).toBe('new <1>')
    expect(await p.diff()).toBe('')
    expect(p.errors()).toEqual([])
  })
})

describe('LoreBookData: 비교가 헛돌지 않는다', () => {
  it('원본과 다르게 그리면 차이를 찾아낸다', async () => {
    const p = await pair({ books: [book({ comment: 'A' })] })
    expect(await p.diff()).toBe('')
    p.mineDb.characters[0].globalLore[0].comment = 'changed'
    expect(await p.diff()).not.toBe('')
  })
})
