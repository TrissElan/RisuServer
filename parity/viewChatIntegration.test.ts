// 화면의 원본 교차 확인: DefaultChatScreen 의 기본값 배선 통합.
// 이쪽은 Chats·Chat·PluginDefinedIcon 을 주입하지 않고 실제 기본값으로 그리고,
// 원본은 같은 자식들을 실제 컴포넌트로 mount 해 전체 DOM 을 견준다.
// 첫 메시지 + 일반 메시지 둘 + 플러그인 html 아이콘 하나를 쓴다.
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import DOMPurify from 'dompurify'
import { registerChatScreensActions } from '../src/app/actions/ChatScreens'
import { DEFAULT_CHAT_ACTION as A } from '../src/app/actions/ChatScreens/DefaultChatScreenActions'
import { createChatTestEnv, createFakeAi } from '../src/app/chat/chat.testkit'
import type { ChatUseCases } from '../src/app/chat'
import { ELEMENT_MEASURE_KEYS } from '../src/app/actions/core/args'
import type { HtmlSanitizeConfig } from '../src/engine/contracts/render'
import { DefaultChatScreen } from '../src/view/ChatScreens/DefaultChatScreen'
import { chatChar, msg } from './fixtures/chatCases'
import { MemoryAssetStore } from './helpers/assetStore'
import { installOriginalAssetStore, prepareOriginalDb } from './helpers/originalDb'
import { diffMounted, formatDiffs, RAW_STYLE } from './helpers/viewCompare'
import { loadOriginalComponent, mountOriginal } from './helpers/viewOriginal'
import type { MountedOriginal } from './helpers/viewOriginal'
import { createProjectPress } from './helpers/viewPress'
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
  // 자식(Chats·Chat·PluginDefinedIcon)까지 원본 그대로 그린다.
  Original = await loadOriginalComponent('lib/ChatScreens/DefaultChatScreen.svelte')
}, 180_000)
afterEach(() => {
  mounted?.destroy()
  mounted = null
  for (const restore of restores.splice(0).reverse()) restore()
})

// 이쪽 ChatBody 가 쓰는 서비스. 원본 모듈의 함수를 그대로 넘긴다(원본: ChatBody.svelte:6-10).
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

// 원본과 같은 DOMPurify 인스턴스를 이쪽 화면의 정화 서비스로 넣는다.
const sanitize = (html: string, config?: HtmlSanitizeConfig): string => DOMPurify.sanitize(html, config as never) as unknown as string

// 플러그인이 등록한 html 아이콘 하나. 원본·이쪽 양쪽의 additionalFloatingActionButtons 에 넣는다.
const pluginIcon = { name: 'Plugin', icon: '<b>P</b>', iconType: 'html' as const, callback: () => {}, id: 'plugin-1' }

function measure(scrollHeight: number) {
  return Object.fromEntries(ELEMENT_MEASURE_KEYS.map((key) => [key, key === 'scrollHeight' ? scrollHeight : 0]))
}
function originalHeight(el: Element): number {
  const match = /height:\s*(\d+(?:\.\d+)?)px/.exec(el.getAttribute('style') ?? '')
  return match ? Number(match[1]) : (el as HTMLTextAreaElement).scrollHeight
}

async function pair() {
  const char = chatChar('Alice')
  char.chats[0].message = [msg('user', 'one'), msg('char', 'two')]
  const db = await prepareOriginalDb({ language: 'en', useAutoSuggestions: false, useSayNothing: false, sendWithEnter: true, hideRealm: true, characters: [structuredClone(char)] })
  const indexMod: any = await import('src/ts/process/index.svelte')
  const stores: any = await import('src/ts/stores.svelte')
  const commandMod: any = await import('src/ts/process/command')
  const triggersMod: any = await import('src/ts/process/triggers')
  const scriptsMod: any = await import('src/ts/process/scripts')
  const utilMod: any = await import('src/ts/util')
  stores.selectedCharID.set(0)
  stores.PlaygroundStore.set(0)
  stores.ScrollToMessageStore.value = -1
  stores.additionalFloatingActionButtons.push(pluginIcon)
  indexMod.doingChat.set(false)
  indexMod.chatProcessStage.set(0)

  const originalAi = createFakeAi({ messages: () => db.characters[0].chats[0].message, setDoing: (v) => indexMod.doingChat.set(v), now: () => 1700000000000 })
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
  const t = await createProjectView({ db: projectDb, now: 1700000000000, services: { ...(await chatBodyServices()), sanitize } as never })
  t.session.stores.selectedCharID.set(0)
  t.session.stores.PlaygroundStore.set(0)
  t.session.stores.doingChat.set(false)
  t.session.stores.chatProcessStage.set(0)
  t.session.stores.additionalFloatingActionButtons.push(pluginIcon)
  const projectAi = createFakeAi({ messages: () => projectDb.characters[0].chats[0].message, setDoing: (v) => t.session.stores.doingChat.set(v), now: () => 1700000000000 })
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
  const render = async () => (await DefaultChatScreen({}, t.ctx)).html
  const diff = async () => {
    // 원본의 x-hashed 표식은 원본이 다시 그릴 때 찾는 표식이라 화면의 모양이 아니다. 견주기 전에 지운다.
    mounted!.host.querySelectorAll('[x-hashed]').forEach((el) => el.removeAttribute('x-hashed'))
    // happy-dom 에는 ResizeObserver 가 없으므로, 브라우저의 첫 elresize 와 크기 변경을 원본 측정값으로 대신 발생시킨다.
    const input = mounted!.host.querySelector('textarea')
    if (input) await press.run(A.syncInputSize, { reverse: false }, { measures: { self: measure(originalHeight(input)) } })
    // style 프로퍼티를 바꾼 뒤에도 비교는 원본의 현재 DOM 을 본다(보조 기록이 이전 값에 머물지 않게 한다).
    for (const el of Array.from(mounted!.host.querySelectorAll<HTMLElement>('[style]'))) {
      ;(el as unknown as Record<symbol, unknown>)[RAW_STYLE] = el.style.cssText
    }
    return formatDiffs(diffMounted(mounted!.host, await render()))
  }
  return { db, projectDb, t, render, diff }
}

describe('DefaultChatScreen 기본값 통합: 실제 Chats·Chat·PluginDefinedIcon', () => {
  it('첫 메시지·일반 메시지 둘·플러그인 html 아이콘을 원본과 같은 DOM 으로 그린다', async () => {
    const p = await pair()
    // 비교가 헛돌지 않도록 실제 자식이 그려졌는지 먼저 본다.
    expect(mounted!.host.querySelectorAll('.risu-chat').length).toBeGreaterThan(0)
    expect(mounted!.host.querySelectorAll('.chat-message-container').length).toBe(2)
    // 실제 PluginDefinedIcon 의 상자(class w-5 h-5)와 정화된 아이콘 글(P)이 있다.
    expect(mounted!.host.innerHTML).toContain('w-5 h-5')
    expect(mounted!.host.innerHTML).toContain('>P<')
    expect(await p.diff()).toBe('')
  })
})
