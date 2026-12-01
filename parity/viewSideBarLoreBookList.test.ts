// 화면의 원본 교차 확인: 로어북 목록(reference/src/lib/SideBars/LoreBook/LoreBookList.svelte).
// 원본 .svelte 를 parity 의 DOM(happy-dom)에 mount 한 모습과 src/view/SideBars/LoreBook/LoreBookList 가 같은 상태로 만든 HTML 을 견준다.
// 원본의 SortableJS(끌어서 순서 바꾸기)는 설치되어 있지 않다(바깥 세계). onMount 의 Sortable.create 가 돌도록 아무것도 하지 않는 대역으로 바꾼다.
// 서버판의 끌기 동작은 src 쪽 시험이 본다(LoreBookList.test.ts).
// 원본의 idgroup 은 'a' + v4() 라 매번 다르고, 서버판은 showFolder 로 정한다. 화면에 영향이 없으므로 양쪽을 같은 값으로 바꿔 견준다.
// 서버판만 머리 줄에 draggable="true" 를 단다(원본은 sortablejs 가 누르는 순간 붙였다 뗀다). 견주기 전에 뗀다.
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { registerLoreBookDataActions } from '../src/app/actions/SideBars/LoreBook/LoreBookDataActions'
import { registerLoreBookListActions } from '../src/app/actions/SideBars/LoreBook/LoreBookListActions'
import type { Database } from '../src/domain/database'
import type { loreBook } from '../src/domain/lorebook'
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
  await loadOriginalComponent('lib/SideBars/LoreBook/LoreBookList.svelte')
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

interface Pair {
  original: MountedOriginal
  originalDb: Record<string, any>
  mineDb: Record<string, any>
  render: () => Promise<string>
  diff: () => Promise<string>
  both: (target: PressTarget, original?: { event?: string, nth?: number, value?: unknown }, mine?: { event?: string, nth?: number, value?: unknown }) => Promise<void>
  answer: (msg: string) => Promise<void>
  errors: () => unknown[][]
}

async function pair(books: loreBook[], opts: { showFolder?: string } = {}): Promise<Pair> {
  const Original = await loadOriginalComponent('lib/SideBars/LoreBook/LoreBookList.svelte')
  const originalDb = await prepareOriginalDb({ language: 'en', zoomsize: 100, hotkeys: [], aiModel: 'reverse_proxy', subModel: 'reverse_proxy', modules: [{ id: 'm1', name: 'M', lorebook: plain(books) }] })
  mounted = await mountOriginal(Original, { externalLoreBooks: originalDb.modules[0].lorebook, showFolder: opts.showFolder ?? '' })
  const t = await createProjectView({ db: plain(originalDb) as Database, now: NOW })
  const mineDb = t.db as unknown as Record<string, any>
  const press = createProjectPress(t)
  registerLoreBookDataActions(press.registry, { logger: t.logger, getDatabase: () => mineDb as unknown as Database, getLanguage: () => t.ctx.language, ids: { uuid: () => 'id' } })
  registerLoreBookListActions(press.registry, { logger: t.logger, getDatabase: () => mineDb as unknown as Database })
  const render = async () => (await LoreBookList({ externalLoreBooks: mineDb.modules[0].lorebook, showFolder: opts.showFolder ?? '', source: { kind: 'module', id: 'm1' } }, t.ctx)).html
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
  const answer = async (msg: string) => {
    const alert = await import('src/ts/alert')
    alert.alertStore.set({ type: 'none', msg })
    t.session.stores.alertStore.set({ type: 'none', msg })
    await mounted!.settle()
    for (let i = 0; i < 6; i++) {
      await new Promise<void>((resolve) => setTimeout(resolve, 5))
    }
  }
  return { original: mounted, originalDb, mineDb, render, diff, both, answer, errors: () => t.logger.errors }
}

const toggleButton = (el: Element) => el.tagName === 'BUTTON' && el.className.includes('endflex')
const alwaysActiveButton = (el: Element) => el.tagName === 'BUTTON' && el.className.includes('mr-1')
const removeButton = (el: Element) => el.tagName === 'BUTTON' && el.className.includes('valuer') && !el.className.includes('endflex')

describe('LoreBookList: 그린 모습이 원본과 같다', () => {
  it('빈 목록', async () => {
    const p = await pair([])
    expect(await p.diff()).toBe('')
    expect(p.original.host.textContent).toContain('No Lorebook')
  })

  it('일반 항목과 폴더에 든 항목(숨은 표시)', async () => {
    const p = await pair([book({ comment: 'A', key: 'a' }), book({ comment: 'B', folder: 'F' }), book({ comment: 'C' })])
    expect(await p.diff()).toBe('')
  })

  it('폴더의 자식 목록(showFolder)', async () => {
    const p = await pair([book({ comment: 'A' }), book({ comment: 'B', folder: 'F' }), book({ comment: 'C', folder: 'F' })], { showFolder: 'F' })
    expect(await p.diff()).toBe('')
  })

  it('항목을 열면 칸이 나온다', async () => {
    const p = await pair([book({ comment: 'A', key: 'a', content: 'hello' })])
    expect(await p.diff()).toBe('')
    await p.both(toggleButton)
    expect(await p.diff()).toBe('')
  })

  it('폴더를 열면 폴더 이름 칸과 자식 목록이 나온다', async () => {
    const p = await pair([book({ mode: 'folder', key: 'F', comment: 'F' }), book({ comment: 'child', folder: 'F' })])
    expect(await p.diff()).toBe('')
    await p.both(toggleButton)
    expect(await p.diff()).toBe('')
    expect(p.original.host.textContent).toContain('Folder Name')
  })
})

describe('LoreBookList: 조작이 원본과 같다', () => {
  it('해/링크 단추를 누르면 alwaysActive 가 뒤집힌다', async () => {
    const p = await pair([book({ comment: 'A', alwaysActive: false })])
    await p.both(alwaysActiveButton)
    expect(p.mineDb.modules[0].lorebook[0].alwaysActive).toBe(p.originalDb.modules[0].lorebook[0].alwaysActive)
    expect(p.originalDb.modules[0].lorebook[0].alwaysActive).toBe(true)
    expect(await p.diff()).toBe('')
  })

})

describe('LoreBookList: 비교가 헛돌지 않는다', () => {
  it('원본과 다르게 그리면 차이를 찾아낸다', async () => {
    const p = await pair([book({ comment: 'A' })])
    expect(await p.diff()).toBe('')
    p.mineDb.modules[0].lorebook[0].comment = 'changed'
    expect(await p.diff()).not.toBe('')
  })
})
