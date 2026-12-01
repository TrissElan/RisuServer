// DefaultChatScreen 의 원본 교차 확인. Chats·Chat·PluginDefinedIcon 은 양쪽에서 같은 표시 대역으로 두고,
// 빈 채팅·여러 메시지·그룹·보내는 중과 입력·보내기·멈추기·메뉴 조작의 HTML 과 스토어·DB 를 견준다.
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { registerChatScreensActions } from '../src/app/actions/ChatScreens'
import { DEFAULT_CHAT_ACTION as A } from '../src/app/actions/ChatScreens/DefaultChatScreenActions'
import { createChatTestEnv, createFakeAi, deferred } from '../src/app/chat/chat.testkit'
import type { ChatUseCases } from '../src/app/chat'
import { defaultChatScreenState } from '../src/app/chat'
import { html } from '../src/view/core'
import type { Html } from '../src/view/core'
import { DefaultChatScreen } from '../src/view/ChatScreens/DefaultChatScreen'
import type { DefaultChatScreenProps } from '../src/view/ChatScreens/DefaultChatScreen'
import { ELEMENT_MEASURE_KEYS } from '../src/app/actions/core/args'
import { chatChar, msg } from './fixtures/chatCases'
import { MemoryAssetStore } from './helpers/assetStore'
import { installOriginalAssetStore, prepareOriginalDb } from './helpers/originalDb'
import { diffMounted, formatDiffs, RAW_STYLE } from './helpers/viewCompare'
import { loadOriginalWithStubChildren, mountOriginal } from './helpers/viewOriginal'
import type { MountedOriginal } from './helpers/viewOriginal'
import { createProjectPress, pressOriginal, pressProject } from './helpers/viewPress'
import type { PressTarget } from './helpers/viewPress'
import { createProjectView } from './helpers/viewProject'

vi.mock('@mlc-ai/web-tokenizers', async () => {
  const { loadRealWebTokenizers } = await import('./helpers/tokenizerLibs')
  const { Tokenizer } = await loadRealWebTokenizers()
  return { Tokenizer, default: { Tokenizer } }
})

let Original: unknown
let mounted: MountedOriginal | null = null
let restores: (() => void)[] = []

beforeAll(async () => {
  await installOriginalAssetStore(new MemoryAssetStore())
  Original = (await loadOriginalWithStubChildren('lib/ChatScreens/DefaultChatScreen.svelte', ['Button', 'CreatorQuote'])).component
})
afterEach(() => {
  mounted?.destroy()
  mounted = null
  for (const restore of restores.splice(0).reverse()) restore()
})

function stub(name: string): () => Promise<Html> {
  return async () => html`<i data-parity-stub="${name}">[${name}]</i>`
}
function parts(): DefaultChatScreenProps {
  return { chats: stub('Chats'), firstMessageChat: stub('Chat'), pluginIcon: stub('PluginDefinedIcon') }
}
function measure(scrollHeight: number) {
  return Object.fromEntries(ELEMENT_MEASURE_KEYS.map((key) => [key, key === 'scrollHeight' ? scrollHeight : 0]))
}
function originalHeight(el: Element): number {
  const match = /height:\s*(\d+(?:\.\d+)?)px/.exec(el.getAttribute('style') ?? '')
  return match ? Number(match[1]) : (el as HTMLTextAreaElement).scrollHeight
}
function dataOf(db: any) {
  return db.characters[0].chats[0].message.map((m: any) => ({ role: m.role, data: m.data }))
}

interface Options {
  group?: boolean
  messages?: any[]
  hold?: boolean
  db?: Record<string, unknown>
}
async function pair(options: Options = {}) {
  const char = chatChar(options.group ? 'Group' : 'Alice')
  char.chats[0].message = structuredClone(options.messages ?? [])
  if (options.group) {
    char.type = 'group'
    char.characters = []
    char.viewScreen = 'none'
  }
  const db = await prepareOriginalDb({ language: 'en', useAutoSuggestions: false, useSayNothing: false, sendWithEnter: true, hideRealm: true, ...options.db, characters: [structuredClone(char)] })
  const indexMod: any = await import('src/ts/process/index.svelte')
  const stores: any = await import('src/ts/stores.svelte')
  const commandMod: any = await import('src/ts/process/command')
  const triggersMod: any = await import('src/ts/process/triggers')
  const scriptsMod: any = await import('src/ts/process/scripts')
  const utilMod: any = await import('src/ts/util')
  stores.selectedCharID.set(0)
  stores.PlaygroundStore.set(0)
  stores.ScrollToMessageStore.value = -1
  indexMod.doingChat.set(false)
  indexMod.chatProcessStage.set(0)

  const gate = deferred()
  const originalAi = createFakeAi({ messages: () => db.characters[0].chats[0].message, setDoing: (v) => indexMod.doingChat.set(v), now: () => 1700000000000 })
  if (options.hold) originalAi.plan.hold = gate.promise
  const spies = [
    vi.spyOn(indexMod, 'sendChat').mockImplementation(originalAi.sendChat as any),
    vi.spyOn(commandMod, 'processMultiCommand').mockImplementation((async () => false) as any),
    vi.spyOn(triggersMod, 'runTrigger').mockImplementation((async () => null) as any),
    vi.spyOn(scriptsMod, 'processScript').mockImplementation((async (_c: unknown, data: string) => data) as any),
    vi.spyOn(utilMod, 'sleep').mockImplementation((async () => {}) as any),
  ]
  restores.push(() => { for (const spy of spies) spy.mockRestore() })
  mounted = await mountOriginal(Original, {})

  const projectDb = JSON.parse(JSON.stringify(db))
  const t = await createProjectView({ db: projectDb, now: 1700000000000 })
  t.session.stores.selectedCharID.set(0)
  t.session.stores.PlaygroundStore.set(0)
  t.session.stores.doingChat.set(false)
  t.session.stores.chatProcessStage.set(0)
  const projectAi = createFakeAi({ messages: () => projectDb.characters[0].chats[0].message, setDoing: (v) => t.session.stores.doingChat.set(v), now: () => 1700000000000 })
  if (options.hold) projectAi.plan.hold = gate.promise
  const base = createChatTestEnv({ db: projectDb })
  base.deps.session = t.session
  base.deps.getDb = () => projectDb
  base.deps.sendChat = projectAi.sendChat
  const use: ChatUseCases = base.use
  const press = createProjectPress(t)
  registerChatScreensActions(press.registry, {
    logger: t.logger,
    getDatabase: () => projectDb,
    chat: () => use,
    pickFiles: async () => [],
    saveAsset: async () => 'assets/saved.png',
    screenShot: async () => {},
    scrollToLatestMessage: () => {},
    scrollToMessage: async () => {},
  })
  const render = async () => (await DefaultChatScreen(parts(), t.ctx)).html
  const diff = async () => {
    // happy-dom 에는 ResizeObserver 가 없으므로, 브라우저의 첫 elresize 와 크기 변경을 원본 측정값으로 대신 발생시킨다.
    const input = mounted!.host.querySelector('textarea')
    if (input) await press.run(A.syncInputSize, { reverse: false }, { measures: { self: measure(originalHeight(input)) } })
    // style 프로퍼티를 바꾼 뒤에도 비교는 원본의 현재 DOM 을 본다(보조 기록이 이전 값에 머무르지 않게 한다).
    for (const el of Array.from(mounted!.host.querySelectorAll<HTMLElement>('[style]'))) {
      ;(el as unknown as Record<symbol, unknown>)[RAW_STYLE] = el.style.cssText
    }
    return formatDiffs(diffMounted(mounted!.host, await render()))
  }
  const both = async (target: PressTarget, opts: Parameters<typeof pressProject>[3] = {}) => {
    pressOriginal(mounted!, target, opts)
    await mounted!.settle()
    await pressProject(press, await render(), target, opts)
  }
  return { db, projectDb, t, originalAi, projectAi, gate, use, press, render, diff, both }
}
type Pair = Awaited<ReturnType<typeof pair>>

describe('DefaultChatScreen 원본과 같은 모습', () => {
  it('빈 채팅', async () => {
    const p = await pair()
    expect(await p.diff()).toBe('')
  })

  it('메시지 여러 개', async () => {
    const p = await pair({ messages: [msg('user', 'one'), msg('char', 'two'), msg('user', 'three')] })
    expect(await p.diff()).toBe('')
  })

  it('그룹 채팅과 메뉴 열고 닫기', async () => {
    const p = await pair({ group: true, db: { showMenuChatList: true, sideMenuRerollButton: true } })
    const menuButton = (el: Element) => el.matches('button.rounded-r-md')
    await p.both(menuButton)
    expect(p.use.ctx.screen().openMenu.get()).toBe(true)
    expect(await p.diff()).toBe('')
    await p.both(menuButton)
    expect(p.use.ctx.screen().openMenu.get()).toBe(false)
    expect(await p.diff()).toBe('')
  })
})

describe('DefaultChatScreen 조작', () => {
  it('입력한 뒤 보내면 같은 HTML 과 메시지가 된다', async () => {
    const p = await pair()
    pressOriginal(mounted!, (el) => el.tagName === 'TEXTAREA', { event: 'input', value: 'Hello' })
    await mounted!.settle()
    const originalInput = mounted!.host.querySelector('textarea') as HTMLTextAreaElement
    await p.press.run(A.setMessageInput, null, { value: 'Hello', measures: { self: measure(originalHeight(originalInput)) } })
    expect(await p.diff()).toBe('')
    await p.both((el) => el.matches('button.button-icon-send'))
    await p.press.run(A.syncInputSize, { reverse: false }, { measures: { self: measure(originalHeight(originalInput)) } })
    expect(await p.diff()).toBe('')
    expect(dataOf(p.projectDb)).toEqual(dataOf(p.db))
    expect(p.projectAi.calls).toHaveLength(1)
    expect(p.originalAi.calls).toHaveLength(1)
  })

  it('보내는 중과 멈춘 뒤가 같다', async () => {
    const p = await pair({ hold: true })
    await p.both((el) => el.matches('button.button-icon-send'))
    expect(p.t.session.stores.doingChat.get()).toBe(true)
    const originalInput = mounted!.host.querySelector('textarea') as HTMLTextAreaElement
    await p.press.run(A.syncInputSize, { reverse: false }, { measures: { self: measure(originalHeight(originalInput)) } })
    expect(await p.diff()).toBe('')
    await p.both((el) => el.matches('button[aria-labelledby="cancel"]'))
    p.gate.resolve()
    await mounted!.settle()
    expect(p.t.session.stores.doingChat.get()).toBe(false)
    expect(await p.diff()).toBe('')
    expect(dataOf(p.projectDb)).toEqual(dataOf(p.db))
  })
})
