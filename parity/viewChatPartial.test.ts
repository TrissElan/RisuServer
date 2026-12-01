// PartialEditController 의 원본 교차 확인. 원본 Svelte 를 mount 하고 선택·hover·click 을 일으켜 모달과 저장 결과를 견준다.
import { flushSync, mount, tick, unmount } from 'svelte'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { PARTIAL_EDIT_ACTION as A, partialEditViewState, registerPartialEditActions } from '../src/app/actions/ChatScreens/PartialEdit'
import { ELEMENT_MEASURE_KEYS } from '../src/app/actions/core/args'
import { createChatTestEnv } from '../src/app/chat/chat.testkit'
import type { ChatUseCases } from '../src/app/chat'
import type { HtmlDomWindow } from '../src/ports/htmlDom'
import { findAllOriginalRangesFromHtml as projectHtml, findAllOriginalRangesFromText as projectText } from '../src/engine/render/partialEdit'
import { PartialEditController } from '../src/view/ChatScreens/PartialEditController'
import { chatChar, msg } from './fixtures/chatCases'
import { MemoryAssetStore } from './helpers/assetStore'
import { installOriginalAssetStore, prepareOriginalDb } from './helpers/originalDb'
import { diffHtml, diffMounted, formatDiffs } from './helpers/viewCompare'
import { loadOriginalComponent, settle } from './helpers/viewOriginal'
import { createProjectPress } from './helpers/viewPress'
import { createProjectView } from './helpers/viewProject'

interface SaveDetail {
  newData: string
  target: 'original' | 'translation'
  translationKey?: string
}

const RECT = { left: 100, top: 80, right: 220, bottom: 120, width: 120, height: 40 }
const g = globalThis as Record<string, unknown>
const realObserver = g.IntersectionObserver
let Original: unknown

class VisibleObserver {
  constructor(private readonly callback: (entries: { isIntersecting: boolean }[]) => void) {}
  observe() { this.callback([{ isIntersecting: true }]) }
  disconnect() {}
}

function measure(scrollHeight: number) {
  return Object.fromEntries(ELEMENT_MEASURE_KEYS.map((key) => [key, key === 'scrollHeight' ? scrollHeight : 0]))
}

function withoutPortals(html: string): string {
  const host = document.createElement('div')
  host.innerHTML = html
  for (const el of Array.from(host.querySelectorAll('[data-portal]'))) el.remove()
  return host.innerHTML
}

function portalInner(html: string, kind: 'block' | 'drag'): string {
  const host = document.createElement('div')
  host.innerHTML = html
  const portal = Array.from(host.querySelectorAll('[data-portal]')).find((el) => el.getAttribute('data-portal')?.endsWith(`:${kind}`))
  if (!portal) throw new Error(`${kind} portal 이 없다: ${html}`)
  return portal.innerHTML
}

interface Pair {
  db: any
  projectDb: any
  originalHost: HTMLElement
  originalInstance: unknown
  bodyRoot: HTMLElement
  saved: SaveDetail[]
  use: ChatUseCases
  press: ReturnType<typeof createProjectPress>
  render(): Promise<string>
  diff(): Promise<string>
  cleanup(): void
}

let pair: Pair | null = null

beforeAll(async () => {
  await installOriginalAssetStore(new MemoryAssetStore())
  Original = await loadOriginalComponent('lib/ChatScreens/PartialEditController.svelte')
})

afterEach(() => {
  pair?.cleanup()
  pair = null
  g.IntersectionObserver = realObserver
  vi.useRealTimers()
  vi.restoreAllMocks()
})

async function makePair(data: string, selected: string, kind: 'drag' | 'block'): Promise<Pair> {
  const char = chatChar('Alice')
  char.chats[0].message = [msg('user', data)]
  const db = await prepareOriginalDb({ language: 'en', zoomsize: 100, lineHeight: 1.25, characters: [char] })
  const stores: any = await import('src/ts/stores.svelte')
  stores.selectedCharID.set(0)

  const bodyRoot = document.createElement('div')
  bodyRoot.innerHTML = kind === 'block' ? '<p>앞 <strong>bold text</strong> 뒤</p>' : `<p>${selected}</p>`
  document.body.appendChild(bodyRoot)
  const originalHost = document.createElement('div')
  document.body.appendChild(originalHost)
  const saved: SaveDetail[] = []
  g.IntersectionObserver = VisibleObserver
  const originalInstance = mount(Original as never, {
    target: originalHost,
    props: {
      messageData: data,
      chatIndex: 0,
      bodyRoot,
      blockEditEnabled: kind === 'block',
      dragEditEnabled: kind === 'drag',
      translatedView: false,
    },
    events: { save: (event: CustomEvent<SaveDetail>) => { saved.push(event.detail) } },
  } as never)
  await settle()

  const projectDb = JSON.parse(JSON.stringify(db))
  const t = await createProjectView({ db: projectDb, now: 1 })
  t.session.stores.selectedCharID.set(0)
  const env = createChatTestEnv({ db: projectDb, deps: { htmlWindow: () => globalThis.window as unknown as HtmlDomWindow } })
  env.deps.session = t.session
  const use = env.use
  const press = createProjectPress(t)
  registerPartialEditActions(press.registry, {
    logger: t.logger,
    getDatabase: () => projectDb,
    chat: () => use,
    pickFiles: async () => [],
    saveAsset: async () => 'assets/saved.png',
    screenShot: async () => {},
    scrollToLatestMessage: () => {},
    scrollToMessage: async () => {},
  })
  const render = async () => (await PartialEditController({
    messageData: data,
    chatIndex: 0,
    bodyRoot: null,
    blockEditEnabled: kind === 'block',
    dragEditEnabled: kind === 'drag',
    translatedView: false,
  }, t.ctx)).html
  const diff = async () => formatDiffs(diffMounted(originalHost, withoutPortals(await render())))
  const cleanup = () => {
    unmount(originalInstance as never)
    originalHost.remove()
    bodyRoot.remove()
  }
  pair = { db, projectDb, originalHost, originalInstance, bodyRoot, saved, use, press, render, diff, cleanup }

  const range = {
    commonAncestorContainer: bodyRoot.firstElementChild ?? bodyRoot,
    getBoundingClientRect: () => ({ ...RECT }),
  }
  vi.spyOn(window, 'getSelection').mockImplementation(() => ({
    isCollapsed: kind === 'block',
    toString: () => kind === 'block' ? '' : selected,
    getRangeAt: () => range,
  }) as never)
  if (kind === 'block') {
    const strong = bodyRoot.querySelector('strong')!
    vi.spyOn(document, 'elementFromPoint').mockReturnValue(strong)
    vi.spyOn(bodyRoot.firstElementChild as HTMLElement, 'getBoundingClientRect').mockReturnValue({ ...RECT } as DOMRect)
    vi.spyOn(HTMLElement.prototype, 'scrollIntoView').mockImplementation(() => {})
  }
  await press.run(A.setViewport, { idx: 0, visible: true })
  return pair
}

async function selectDrag(p: Pair, selected: string): Promise<void> {
  vi.useFakeTimers()
  document.dispatchEvent(new window.Event('selectionchange'))
  await vi.advanceTimersByTimeAsync(150)
  vi.useRealTimers()
  flushSync()
  await tick()
  await p.press.run(A.showDragButton, { idx: 0, text: selected, rect: RECT })
}

async function hoverBlock(p: Pair): Promise<void> {
  vi.useFakeTimers()
  document.dispatchEvent(new window.MouseEvent('mousemove', { clientX: 110, clientY: 90 }))
  await vi.advanceTimersByTimeAsync(32)
  vi.useRealTimers()
  flushSync()
  await tick()
  const block = p.bodyRoot.firstElementChild as HTMLElement
  await p.press.run(A.showBlockButton, { idx: 0, html: block.outerHTML, innerHTML: block.innerHTML, rect: RECT })
}

async function clickOriginal(el: HTMLElement, edit = false): Promise<void> {
  vi.useFakeTimers()
  el.click()
  await vi.advanceTimersByTimeAsync(edit ? 210 : 0)
  vi.useRealTimers()
  flushSync()
  await tick()
  await settle()
}

function originalButton(kind: 'block' | 'drag'): HTMLElement {
  const selector = kind === 'block' ? '.partial-edit-btn-wrapper:not(.partial-edit-drag-btn-wrapper)' : '.partial-edit-drag-btn-wrapper'
  const el = document.body.querySelector(selector)
  if (!el) throw new Error(`원본 ${kind} 단추가 없다`)
  return el as HTMLElement
}

describe('원본 컴포넌트와 같은 화면', () => {
  it('닫힌 상태', async () => {
    const p = await makePair('target phrase', 'target phrase', 'drag')
    expect(await p.diff()).toBe('')
  })

  it('드래그 직후 단추, 중복 후보 선택과 수정 취소', async () => {
    const p = await makePair('repeat target\n\nrepeat target', 'repeat target', 'drag')
    await selectDrag(p, 'repeat target')
    expect(formatDiffs(diffHtml(originalButton('drag').outerHTML, portalInner(await p.render(), 'drag')))).toBe('')
    await clickOriginal(originalButton('drag').querySelector('.partial-edit-btn-edit') as HTMLElement)
    await p.press.run(A.startDragEdit, { idx: 0, translatedView: false, firstMessage: false })
    expect(await p.diff()).toBe('')
    expect(p.originalHost.querySelectorAll('.match-item')).toHaveLength(2)

    await clickOriginal(p.originalHost.querySelectorAll('.match-item')[1] as HTMLElement, true)
    await p.press.run(A.selectMatchAtIndex, { idx: 0, index: 1 })
    expect(await p.diff()).toBe('')

    const area = p.originalHost.querySelector('textarea')!
    area.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await settle()
    await p.press.run(A.handleKeydown, { idx: 0 }, { fields: { key: 'Escape', ctrlKey: false, metaKey: false } })
    expect(await p.diff()).toBe('')
  })

  it('마크다운과 HTML 이 낀 블록을 고쳐 저장한 결과가 같다', async () => {
    const p = await makePair('앞 **bold text** 뒤', 'bold text', 'block')
    await hoverBlock(p)
    expect(formatDiffs(diffHtml(originalButton('block').outerHTML, portalInner(await p.render(), 'block')))).toBe('')
    await clickOriginal(originalButton('block').querySelector('.partial-edit-btn-edit') as HTMLElement, true)
    await p.press.run(A.startBlockEdit, { idx: 0, translatedView: false, firstMessage: false })
    expect(await p.diff()).toBe('')

    const area = p.originalHost.querySelector('textarea')!
    area.value = '바뀜'
    area.dispatchEvent(new window.Event('input', { bubbles: true }))
    await settle()
    await p.press.run(A.adjustHeight, { idx: 0 }, { value: '바뀜', measures: { self: measure(0) } })
    expect(await p.diff()).toBe('')

    await clickOriginal(p.originalHost.querySelector('.partial-edit-save-btn') as HTMLElement)
    await p.press.run(A.handleSave, { idx: 0 })
    expect(p.saved).toHaveLength(1)
    expect(p.saved[0].target).toBe('original')
    expect(p.projectDb.characters[0].chats[0].message[0].data).toBe(p.saved[0].newData)
    expect(await p.diff()).toBe('')
  })

  it('삭제 확인과 DB 결과가 같다', async () => {
    const p = await makePair('before\n\ntarget phrase\n\n\nafter', 'target phrase', 'drag')
    await selectDrag(p, 'target phrase')
    await clickOriginal(originalButton('drag').querySelector('.partial-edit-btn-delete') as HTMLElement)
    await p.press.run(A.startDragDelete, { idx: 0, translatedView: false, firstMessage: false })
    expect(await p.diff()).toBe('')
    await clickOriginal(p.originalHost.querySelector('.partial-delete-confirm-btn') as HTMLElement)
    await p.press.run(A.handleConfirmDelete, { idx: 0 })
    expect(p.saved).toHaveLength(1)
    expect(p.projectDb.characters[0].chats[0].message[0].data).toBe(p.saved[0].newData)
    expect(p.projectDb.characters[0].chats[0].message[0].data).toBe('before\n\nafter')
    expect(await p.diff()).toBe('')
  })

  it('원문에서 자리를 찾지 못한 창과 단추 상태가 같다', async () => {
    const p = await makePair('target phrase', 'zzzzzzzzzzzzzzzzzzzz', 'drag')
    await selectDrag(p, 'zzzzzzzzzzzzzzzzzzzz')
    await clickOriginal(originalButton('drag').querySelector('.partial-edit-btn-delete') as HTMLElement)
    await p.press.run(A.startDragDelete, { idx: 0, translatedView: false, firstMessage: false })
    expect(await p.diff()).toBe('')
    expect(formatDiffs(diffHtml(originalButton('drag').outerHTML, portalInner(await p.render(), 'drag')))).toBe('')
    await clickOriginal(p.originalHost.querySelector('.partial-match-failed-modal .partial-edit-save-btn') as HTMLElement)
    await p.press.run(A.closeMatchFailedModal, { idx: 0 })
    expect(await p.diff()).toBe('')
  })
})

describe('원본 계산 사례', () => {
  it('마크다운, 중복 글, 줄바꿈·HTML, 찾기 실패가 원본과 같다', async () => {
    const original = await import('src/ts/parser/partialEdit')
    const win = globalThis.window as unknown as HtmlDomWindow
    const textCases = [
      { md: 'before **bold text** after', plain: 'bold text' },
      { md: 'repeat target\n\nrepeat target', plain: 'repeat target' },
      { md: 'first line\nsecond line', plain: 'line\nsecond' },
      { md: 'target phrase', plain: 'zzzzzzzzzzzzzzzzzzzz' },
    ]
    for (const c of textCases) {
      expect(projectText(c.md, c.plain, {})).toEqual(original.findAllOriginalRangesFromText(c.md, c.plain, {}))
      expect(projectText(c.md, c.plain, { extendToEOL: true, snapStartToPrevEOL: true })).toEqual(original.findAllOriginalRangesFromText(c.md, c.plain, { extendToEOL: true, snapStartToPrevEOL: true }))
    }
    const html = '<p>앞 <strong>bold text</strong><br>다음 줄</p>'
    const md = '앞 **bold text**\n다음 줄'
    expect(projectHtml(win, md, html, {})).toEqual(original.findAllOriginalRangesFromHtml(md, html, {}))
  })
})
