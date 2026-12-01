// 화면의 원본 교차 확인: 정규식 스크립트 목록(reference/src/lib/SideBars/Scripts/RegexList.svelte).
// 원본 .svelte 를 parity 의 DOM(happy-dom)에 mount 한 모습과 src/view/SideBars/Scripts/RegexList 가 같은 상태로 만든 HTML 을 견준다.
// 원본의 SortableJS(끌어서 순서 바꾸기)는 설치되어 있지 않다(바깥 세계). onMount 의 Sortable.create 가 돌도록 아무것도 하지 않는 대역으로 바꾼다.
// 서버판의 끌기 동작은 src 쪽 시험이 본다(RegexList.test.ts).
// 서버판만 머리 줄에 draggable="true" 를 단다(원본은 sortablejs 가 누르는 순간 붙였다 뗀다). 견주기 전에 뗀다.
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { registerAccordionActions } from '../src/app/actions/UI/AccordionActions'
import { registerUiGuiActions } from '../src/app/actions/UI/GUI'
import { registerRegexDataActions } from '../src/app/actions/SideBars/Scripts/RegexDataActions'
import { registerRegexListActions } from '../src/app/actions/SideBars/Scripts/RegexListActions'
import type { Database } from '../src/domain/database'
import type { customscript } from '../src/domain/script'
import { RegexList } from '../src/view/SideBars/Scripts/RegexList'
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
  vi.doMock('sortablejs', () => ({ default: { create: () => ({ destroy: () => {} }) } }))
  await loadOriginalComponent('lib/SideBars/Scripts/RegexList.svelte')
}, 180_000)
afterEach(() => {
  mounted?.destroy()
  mounted = null
})

const plain = <T>(v: T): T => JSON.parse(JSON.stringify(v ?? null))

const script = (over: Partial<customscript> = {}): customscript => ({
  comment: 'My Script', in: 'a', out: 'b', type: 'editinput', ...over,
})

// 서버판만 다는 draggable 을 같은 모양으로 만든다.
function normalizeOriginal(host: Element): void {
  for (const el of Array.from(host.querySelectorAll('[draggable]'))) {
    el.removeAttribute('draggable')
  }
}
const normalizeMine = (html: string) => html.replace(/ draggable="true"/g, '')

interface Pair {
  original: MountedOriginal
  originalDb: Record<string, any>
  mineDb: Record<string, any>
  press: ReturnType<typeof createProjectPress>
  render: () => Promise<string>
  diff: () => Promise<string>
  both: (target: PressTarget, original?: { event?: string, nth?: number, value?: unknown }, mine?: { event?: string, nth?: number, value?: unknown }) => Promise<void>
  answer: (msg: string) => Promise<void>
}

async function pair(scripts: customscript[], opts: { buttons?: boolean } = {}): Promise<Pair> {
  const Original = await loadOriginalComponent('lib/SideBars/Scripts/RegexList.svelte')
  const originalDb = await prepareOriginalDb({ language: 'en', zoomsize: 100, hotkeys: [], globalscript: plain(scripts) })
  mounted = await mountOriginal(Original, { value: originalDb.globalscript, buttons: opts.buttons ?? false })
  const t = await createProjectView({ db: plain(originalDb) as Database, now: NOW })
  const mineDb = t.db as unknown as Record<string, any>
  const press = createProjectPress(t)
  registerUiGuiActions(press.registry, { logger: t.logger })
  registerAccordionActions(press.registry, { logger: t.logger })
  const env = { downloadFile: async () => {}, pickFiles: async () => [] }
  registerRegexListActions(press.registry, { logger: t.logger, getDatabase: () => mineDb as unknown as Database, getLanguage: () => t.ctx.language, getEnv: () => env })
  registerRegexDataActions(press.registry, { logger: t.logger, getDatabase: () => mineDb as unknown as Database, getLanguage: () => t.ctx.language })
  const render = async () => (await RegexList({ value: mineDb.globalscript, buttons: opts.buttons ?? false, source: { kind: 'global' } }, t.ctx)).html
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
  return { original: mounted, originalDb, mineDb, press, render, diff, both, answer }
}

const headerButton = (el: Element) => el.tagName === 'BUTTON' && el.className.includes('endflex')
const removeButton = (el: Element) => el.tagName === 'BUTTON' && el.className.includes('valuer') && !el.className.includes('endflex')
const plusButton = (el: Element) => el.tagName === 'BUTTON' && el.querySelector('svg.lucide-plus') !== null

describe('RegexList: 그린 모습이 원본과 같다', () => {
  it('빈 목록', async () => {
    const p = await pair([])
    expect(await p.diff()).toBe('')
    expect(p.original.host.textContent).toContain('No Scripts')
  })

  it('항목(닫힘): 머리 줄만', async () => {
    const p = await pair([script({ comment: 'A' }), script({ comment: '' })])
    expect(await p.diff()).toBe('')
    expect(p.original.host.textContent).toContain('Unnamed Script')
  })

  it('buttons 가 참이면 단추 줄', async () => {
    const p = await pair([script()], { buttons: true })
    expect(await p.diff()).toBe('')
  })

  it('항목을 열면 이름·종류·IN·OUT 칸', async () => {
    const p = await pair([script({ comment: 'A' })])
    expect(await p.diff()).toBe('')
    await p.both(headerButton)
    expect(await p.diff()).toBe('')
    expect(p.original.host.textContent).toContain('Modification Type')
  })

  it('ableFlag 이 참이면 FLAGS 칸이 나온다', async () => {
    const p = await pair([script({ comment: 'A', ableFlag: true, flag: 'g' })])
    await p.both(headerButton)
    expect(await p.diff()).toBe('')
    expect(p.original.host.textContent).toContain('FLAGS')
  })
})

describe('RegexList: 조작이 원본과 같다', () => {
  it('더하기 단추를 누르면 빈 스크립트가 붙는다', async () => {
    const p = await pair([], { buttons: true })
    await p.both(plusButton)
    expect(p.mineDb.globalscript).toEqual(p.originalDb.globalscript)
    expect(p.originalDb.globalscript).toEqual([{ comment: '', in: '', out: '', type: 'editinput' }])
    expect(await p.diff()).toBe('')
  })

  it('지우기 단추: 확인을 받으면 항목이 빠진다', async () => {
    const p = await pair([script({ comment: 'A' }), script({ comment: 'B' })])
    pressOriginal(p.original, removeButton, { event: 'click', nth: 0 })
    await p.original.settle()
    await pressProject(p.press, await p.render(), removeButton, { event: 'click', nth: 0 })
    await p.answer('yes')
    expect(p.mineDb.globalscript.map((x: customscript) => x.comment)).toEqual(p.originalDb.globalscript.map((x: customscript) => x.comment))
    expect(p.originalDb.globalscript.map((x: customscript) => x.comment)).toEqual(['B'])
    expect(await p.diff()).toBe('')
  })
})

describe('RegexList: 비교가 헛돌지 않는다', () => {
  it('원본과 다르게 그리면 차이를 찾아낸다', async () => {
    const p = await pair([script({ comment: 'A' })])
    expect(await p.diff()).toBe('')
    p.mineDb.globalscript[0].comment = 'changed'
    expect(await p.diff()).not.toBe('')
  })
})
