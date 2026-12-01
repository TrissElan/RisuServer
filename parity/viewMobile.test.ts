// 화면의 원본 교차 확인: reference/src/lib/Mobile 의 MobileHeader, MobileBody, MobileFooter, MobileCharacters 와 reference/src/lib/LiteUI/LiteCardIcon.
// 원본 .svelte 를 parity 의 DOM(happy-dom)에 mount 한 모습과 src/view/Mobile, src/view/LiteUI 가 같은 상태로 만든 HTML 을 견준다.
// - 상태는 원본 스토어(src/ts/stores.svelte)와 DB 에 값만 넣고, 이쪽은 세션 스토어와 DB 에 같은 값을 넣는다.
// - 시각: 원본은 Date.now() 를 읽는다. 날짜만 가짜 시계로 정하고(vi), 이쪽은 같은 값을 Clock 에 넣는다. 브라우저 언어는 happy-dom 의 navigator 가 알려 주는 값을 ClientInfo 에 넣는다.
// - 캐릭터 그림: 두 쪽 모두 원본의 getCharImage 가 가짜 에셋 저장소(MemoryAssetStore)에서 읽는다.
// - MobileBody: 자식 가운데 MobileCharacters 만 원본 그대로 그리고 나머지는 '[이름]' 표시만 그리는 대역으로 바꾼다(helpers/viewOriginal.ts).
//   이쪽은 아직 옮겨지지 않은 자식에서 notMoved(원본 import 이름)를 던지므로, 그 분기에서는 던진 이름이 원본 대역 이름과 같은지와 자식을 뺀 탭 줄이 같은지로 견준다.
// - 단추를 누른 뒤: 원본은 요소의 핸들러를 일으키고, 이쪽은 단 동작 표시를 서버에 보낸다. 눌린 뒤의 스토어 값과 모습을 견준다.
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { registerMobileActions } from '../src/app/actions/Mobile'
import { addCharacter } from '../src/app/characters/addCharacter'
import { changeChar } from '../src/app/characters/changeChar'
import { languageFor } from '../src/shared/lang'
import { NOT_MOVED_PREFIX } from '../src/view/core'
import { LiteCardIcon } from '../src/view/LiteUI/LiteCardIcon'
import { MobileBody } from '../src/view/Mobile/MobileBody'
import { MobileCharacters } from '../src/view/Mobile/MobileCharacters'
import type { MobileCharactersProps } from '../src/view/Mobile/MobileCharacters'
import { MobileFooter } from '../src/view/Mobile/MobileFooter'
import { MobileHeader } from '../src/view/Mobile/MobileHeader'
import { MemoryAssetStore } from './helpers/assetStore'
import { installOriginalAssetStore, prepareOriginalDb } from './helpers/originalDb'
import { canonicalize, canonicalizeElement, diffCanonical, diffMounted, firstChild, formatDiffs } from './helpers/viewCompare'
import { loadOriginalComponent, loadOriginalWithStubChildren, mountOriginal } from './helpers/viewOriginal'
import type { MountedOriginal } from './helpers/viewOriginal'
import { createProjectPress, pressOriginal, pressProject } from './helpers/viewPress'
import type { PressTarget } from './helpers/viewPress'
import { createProjectView } from './helpers/viewProject'

const NOW = 1_700_000_000_000
const MIN = 60000
const HOUR = 3600000
const DAY = 86400000

const assets = new MemoryAssetStore()
let mounted: MountedOriginal | null = null
let BodyOriginal: unknown

beforeAll(async () => {
  await installOriginalAssetStore(assets)
  assets.map.set('assets/a.png', new Uint8Array([1, 2, 3]))
  assets.map.set('assets/b.png', new Uint8Array([4, 5, 6, 7]))
  await loadOriginalComponent('lib/Mobile/MobileHeader.svelte')
  await loadOriginalComponent('lib/Mobile/MobileFooter.svelte')
  await loadOriginalComponent('lib/Mobile/MobileCharacters.svelte')
  BodyOriginal = (await loadOriginalWithStubChildren('lib/Mobile/MobileBody.svelte', ['MobileCharacters'])).component
})

afterEach(async () => {
  mounted?.destroy()
  mounted = null
  vi.useRealTimers()
  await resetOriginalStores()
})

async function resetOriginalStores() {
  const s = await import('src/ts/stores.svelte')
  const lite = await import('src/ts/lite')
  s.selectedCharID.set(-1)
  s.MobileSideBar.set(0)
  s.MobileGUIStack.set(0)
  s.SettingsMenuIndex.set(-1)
  s.MobileSearch.set('')
  s.CharConfigSubMenu.set(0)
  s.alertStore.set({ type: 'none', msg: '' } as never)
  lite.isLite.set(false)
}

let chaSeq = 0
function chat() {
  return { message: [], note: '', name: 'Chat 1', localLore: [], fmIndex: -1, id: `chat-${++chaSeq}`, scriptstate: {} }
}
// 캐릭터 하나(원본과 이쪽 DB 에 각각 복사해 넣는다). 옮겨진 사이드바 화면이 그릴 만큼의 모양을 갖춘다.
function char(name: string, extra: Record<string, unknown> = {}) {
  return {
    type: 'character', name, image: '', chats: [chat()], chatFolders: [], chatPage: 0, chaId: `id-${++chaSeq}`, lastInteraction: 0, globalLore: [],
    firstMessage: '', desc: '', personality: '', scenario: '', alternateGreetings: [], customscript: [], triggerscript: [], emotionImages: [], bias: [],
    additionalData: { creator: '', character_version: '' }, depth_prompt: { depth: 0, prompt: '' }, exampleMessage: '', creatorNotes: '', systemPrompt: '',
    replaceGlobalNote: '', additionalText: '', defaultVariables: '', translatorNote: '', customModuleToggle: '', nickname: '', supaMemory: false,
    ...extra,
  }
}
// 이쪽 DB 에만 넣는 값(옮겨진 사이드바 화면 CharConfig·DevTool·SideChatList 가 읽는 것). 원본 쪽은 자식이 대역이라 필요 없다.
const sideBarDbExtras = {
  personas: [], selectedPersona: 0, username: 'User', customSidebarItems: [], aiModel: 'gpt-4o', botPresets: [], botPresetsId: 0,
  lastLoadedLoadoutName: '', customPromptTemplateToggle: '', globalChatVariables: {}, jailbreak: '', jailbreakToggle: false, hypaV3: false,
  hypaV3Presets: [], hypaV3PresetId: 0, promptTemplate: [], modules: [], enabledModules: [], moduleIntergration: '', showUnrecommended: false, hideApiKey: false,
}
function group(name: string, extra: Record<string, unknown> = {}) {
  return { type: 'group', name, image: '', chats: [chat(), chat()], chatPage: 0, chaId: `id-${++chaSeq}`, lastInteraction: 0, globalLore: [], characters: [], ...extra }
}

interface Env {
  characters: Record<string, unknown>[]
  charId: number
  sideBar: number
  stack: number
  settingsIndex: number
  search: string
  subMenu: number
  isLite: boolean
}
const defaults: Env = { characters: [], charId: -1, sideBar: 0, stack: 0, settingsIndex: -1, search: '', subMenu: 0, isLite: false }

async function setOriginal(env: Env) {
  const s = await import('src/ts/stores.svelte')
  const lite = await import('src/ts/lite')
  await prepareOriginalDb({ characters: structuredClone(env.characters) })
  s.MobileSideBar.set(env.sideBar)
  s.MobileGUIStack.set(env.stack)
  s.SettingsMenuIndex.set(env.settingsIndex)
  s.MobileSearch.set(env.search)
  s.CharConfigSubMenu.set(env.subMenu)
  lite.isLite.set(env.isLite)
  s.selectedCharID.set(env.charId)
}

// 이 프로젝트 쪽: 같은 값을 세션 스토어와 DB 에 넣고, 원본이 눌렀을 동작(changeChar, addCharacter)을 이 프로젝트의 사용 사례로 연결한다.
async function projectView(env: Env) {
  const nav = (globalThis as unknown as { navigator: { languages: string[] } }).navigator
  const language = nav.languages?.[0] ?? 'en-US'
  const t = await createProjectView({
    db: { ...sideBarDbExtras, characters: structuredClone(env.characters), language: 'en' } as never,
    now: NOW,
    client: { screenWidth: 400, screenHeight: 800, language, timeZone: 'UTC' },
    // 옮겨진 CharConfig 가 토큰 수를 세지만, 이 시험은 그 자리의 글을 견주지 않는다. 원본 토크나이저(fetch 로 토큰 파일을 읽음)를 피하려고 0 을 준다.
    services: { tokenize: async () => 0, tokenizeAccurate: async () => 0 },
  })
  const s = t.session.stores
  s.MobileSideBar.set(env.sideBar)
  s.MobileGUIStack.set(env.stack)
  s.SettingsMenuIndex.set(env.settingsIndex)
  s.MobileSearch.set(env.search)
  s.CharConfigSubMenu.set(env.subMenu)
  t.shared.isLite.set(env.isLite)
  s.selectedCharID.set(env.charId)
  const press = createProjectPress(t)
  let seq = 0
  const ids = { uuid: () => `new-${++seq}` }
  const lang = languageFor('en')
  const dialog = { alertError: () => {}, alertNormal: () => {}, alertAddCharacter: () => new Promise<string>(() => {}) }
  const endGrid: number[] = []
  registerMobileActions(press.registry, {
    logger: t.logger,
    changeChar: (session, index) => changeChar({
      db: t.db as never, dialog, lang, stores: { selectedCharID: session.stores.selectedCharID, doingChat: session.stores.doingChat },
      coldStorage: { get: async () => null } as never, clock: t.clock, ids,
    }, index),
    addCharacter: (session) => addCharacter({
      db: t.db as never, dialog, lang,
      stores: { selectedCharID: session.stores.selectedCharID, MobileGUIStack: session.stores.MobileGUIStack, OpenRealmStore: session.stores.OpenRealmStore, doingChat: session.stores.doingChat },
      ids, clock: t.clock, logger: t.logger, card: {} as never, coldStorage: { get: async () => null } as never, pickFiles: async () => null,
    }),
  })
  press.registry.register({ name: 'test/Parent.svelte#endGrid', run: () => { endGrid.push(1) } })
  return Object.assign(t, { press, endGrid })
}

async function mountPair(file: string, env: Env, props: Record<string, unknown> = {}, component?: unknown) {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
  await setOriginal(env)
  const Original = component ?? (await loadOriginalComponent(file))
  mounted = await mountOriginal(Original, props)
  const t = await projectView(env)
  return t
}

async function origStores() {
  const s = await import('src/ts/stores.svelte')
  const get = (store: { subscribe: (f: (v: unknown) => void) => () => void }) => { let v: unknown; store.subscribe((x) => { v = x })(); return v }
  return {
    values: () => ({
      selectedCharID: get(s.selectedCharID as never), MobileSideBar: get(s.MobileSideBar as never), MobileGUIStack: get(s.MobileGUIStack as never),
      SettingsMenuIndex: get(s.SettingsMenuIndex as never), MobileSearch: get(s.MobileSearch as never), CharConfigSubMenu: get(s.CharConfigSubMenu as never),
    }),
  }
}

type Project = Awaited<ReturnType<typeof projectView>>
function mineValues(t: Project) {
  const s = t.session.stores
  return {
    selectedCharID: s.selectedCharID.get(), MobileSideBar: s.MobileSideBar.get(), MobileGUIStack: s.MobileGUIStack.get(),
    SettingsMenuIndex: s.SettingsMenuIndex.get(), MobileSearch: s.MobileSearch.get(), CharConfigSubMenu: s.CharConfigSubMenu.get(),
  }
}

// 원본과 이쪽을 같이 누르고 스토어 값이 같은지 본다
async function pressBoth(t: Project, render: () => Promise<string>, target: PressTarget, opts: { event?: string, nth?: number, value?: unknown } = {}) {
  pressOriginal(mounted!, target, opts)
  await mounted!.settle()
  await pressProject(t.press, await render(), target, opts)
  expect(mineValues(t)).toEqual((await origStores()).values())
}

const same = (m: MountedOriginal, html: string) => expect(formatDiffs(diffMounted(m.host, html)), `원본\n${m.html()}\n이쪽\n${html}`).toBe('')

const named = [
  char('Alice', { image: 'assets/a.png', lastInteraction: NOW - 5 * MIN }),
  char('Bob', { chats: [chat(), chat(), chat()], lastInteraction: NOW - 2 * HOUR }),
  char('Carol <b>"x"</b>', { lastInteraction: NOW - 3 * DAY, image: 'assets/b.png' }),
  group('Team', { lastInteraction: NOW - 2 * 7 * DAY }),
  char('Dave', { lastInteraction: NOW - 2 * 30 * DAY, trashTime: 123 }),
  char('Erin', { lastInteraction: NOW - 400 * DAY }),
  char('Frank'),
  char('', { lastInteraction: 0 }),
]

describe('MobileHeader: 원본과 같다', () => {
  const cases: [string, Partial<Env>][] = [
    ['기본(캐릭터 없음, 스택 0)', {}],
    ['스택 1(검색 칸, 비어 있음)', { stack: 1 }],
    ['스택 1(검색어에 따옴표와 꺾쇠)', { stack: 1, search: 'a "q" <b> &' }],
    ['스택 2, 하위 메뉴 없음', { stack: 2 }],
    ['스택 2, 하위 메뉴 열림', { stack: 2, settingsIndex: 3 }],
    ['스택 0, 설정 하위 메뉴 값(스택이 2 가 아니면 기본)', { stack: 0, settingsIndex: 3 }],
    ['캐릭터를 골랐음', { characters: named, charId: 2 }],
    ['캐릭터를 골랐음(이름이 비었음)', { characters: named, charId: 7 }],
    ['캐릭터를 골랐고 사이드바 1', { characters: named, charId: 0, sideBar: 1 }],
    ['캐릭터를 골랐고 사이드바 3', { characters: named, charId: 0, sideBar: 3, stack: 1 }],
    ['캐릭터를 고르지 않았고 사이드바만 열림(캐릭터 우선 분기가 아니다)', { sideBar: 2, stack: 1 }],
  ]
  for (const [name, env] of cases) {
    it(name, async () => {
      const e = { ...defaults, ...env }
      const t = await mountPair('lib/Mobile/MobileHeader.svelte', e)
      same(mounted!, (await MobileHeader({}, t.ctx)).html)
    })
  }

  it('단추: 캐릭터 화면의 돌아가기, 메뉴 열기, 메뉴 닫기', async () => {
    const t = await mountPair('lib/Mobile/MobileHeader.svelte', { ...defaults, characters: named, charId: 1 })
    const render = async () => (await MobileHeader({}, t.ctx)).html
    // 메뉴 단추는 아이콘만 있는 두 번째 단추(첫 단추는 돌아가기)
    await pressBoth(t, render, (el) => el.tagName === 'BUTTON' && el.parentElement?.classList.contains('justify-end') === true)
    same(mounted!, await render())
    expect(mineValues(t).MobileSideBar).toBe(1)
    await pressBoth(t, render, (el) => el.tagName === 'BUTTON')
    same(mounted!, await render())
    expect(mineValues(t).MobileSideBar).toBe(0)
    await pressBoth(t, render, (el) => el.tagName === 'BUTTON', { nth: 0 })
    same(mounted!, await render())
    expect(mineValues(t).selectedCharID).toBe(-1)
  })

  it('설정 하위 메뉴의 돌아가기', async () => {
    const t = await mountPair('lib/Mobile/MobileHeader.svelte', { ...defaults, stack: 2, settingsIndex: 2 })
    const render = async () => (await MobileHeader({}, t.ctx)).html
    await pressBoth(t, render, (el) => el.tagName === 'BUTTON')
    same(mounted!, await render())
    expect(mineValues(t).SettingsMenuIndex).toBe(-1)
  })

  it('검색 칸에 글을 치면 MobileSearch 가 바뀐다', async () => {
    const t = await mountPair('lib/Mobile/MobileHeader.svelte', { ...defaults, stack: 1 })
    const render = async () => (await MobileHeader({}, t.ctx)).html
    await pressBoth(t, render, (el) => el.tagName === 'INPUT', { event: 'input', value: 'Al ice' })
    same(mounted!, await render())
    expect(mineValues(t).MobileSearch).toBe('Al ice')
  })
})

describe('MobileFooter: 원본과 같다', () => {
  const cases: [string, Partial<Env>][] = [
    ['캐릭터 없음, 스택 0', {}],
    ['캐릭터 없음, 스택 1', { stack: 1 }],
    ['캐릭터 없음, 스택 2', { stack: 2 }],
    ['캐릭터 없음, 사이드바 2(아무것도 더하지 않는다)', { sideBar: 2 }],
    ['캐릭터를 골랐고 사이드바 0', { characters: named, charId: 0 }],
    ['캐릭터를 골랐고 사이드바 1', { characters: named, charId: 0, sideBar: 1 }],
    ['캐릭터를 골랐고 사이드바 2, 하위 0', { characters: named, charId: 0, sideBar: 2 }],
    ['캐릭터를 골랐고 사이드바 2, 하위 1', { characters: named, charId: 0, sideBar: 2, subMenu: 1 }],
    ['캐릭터를 골랐고 사이드바 2, 하위 2', { characters: named, charId: 0, sideBar: 2, subMenu: 2 }],
    ['캐릭터를 골랐고 사이드바 2, 하위 3', { characters: named, charId: 0, sideBar: 2, subMenu: 3 }],
    ['캐릭터를 골랐고 사이드바 2, 하위 4', { characters: named, charId: 0, sideBar: 2, subMenu: 4 }],
    ['캐릭터를 골랐고 사이드바 2, 하위 5', { characters: named, charId: 0, sideBar: 2, subMenu: 5 }],
    ['캐릭터를 골랐고 사이드바 3', { characters: named, charId: 0, sideBar: 3 }],
  ]
  for (const [name, env] of cases) {
    it(name, async () => {
      const t = await mountPair('lib/Mobile/MobileFooter.svelte', { ...defaults, ...env })
      same(mounted!, (await MobileFooter({}, t.ctx)).html)
    })
  }

  it('아래 단추 세 개를 차례로 누른다', async () => {
    const t = await mountPair('lib/Mobile/MobileFooter.svelte', defaults)
    const render = async () => (await MobileFooter({}, t.ctx)).html
    for (const label of ['Character', 'Settings', 'RisuRealm']) {
      await pressBoth(t, render, label)
      same(mounted!, await render())
    }
  })

  it('캐릭터 설정 하위 메뉴 단추 여섯 개를 차례로 누른다', async () => {
    const t = await mountPair('lib/Mobile/MobileFooter.svelte', { ...defaults, characters: named, charId: 0, sideBar: 2 })
    const render = async () => (await MobileFooter({}, t.ctx)).html
    const buttons = Array.from(mounted!.host.querySelectorAll('button'))
    expect(buttons).toHaveLength(6)
    for (let nth = 0; nth < 6; nth++) {
      await pressBoth(t, render, (el) => el.tagName === 'BUTTON', { nth })
      same(mounted!, await render())
    }
  })
})

// MobileBody 의 원본을 mount 한다(자식은 대역). 이쪽은 아직 옮겨지지 않은 자식을 던지므로 결과를 나눠 돌려준다.
async function renderBody(t: Project): Promise<{ html?: string, notMoved?: string }> {
  try {
    return { html: (await MobileBody({}, t.ctx)).html }
  } catch (e) {
    const message = (e as Error).message
    if (!message.startsWith(NOT_MOVED_PREFIX)) {
      throw e
    }
    return { notMoved: message.slice(NOT_MOVED_PREFIX.length) }
  }
}

function stubNames(m: MountedOriginal): string[] {
  return Array.from(m.host.querySelectorAll('[data-parity-stub]')).map((e) => e.getAttribute('data-parity-stub') as string)
}

describe('MobileBody: 원본과 같다', () => {
  // [이름, 상태, 원본이 그리는 대역 이름(없으면 MobileCharacters 나 빈 칸이라 전체를 견준다), 이쪽이 던지는 이름]
  // 사이드바 세 칸은 옮겨졌다. 원본 쪽은 대역이라 이쪽이 그린 글(화면의 표시)이 나와야 하고, 던지지 않아야 한다.
  const movedMarkers: Record<string, string> = { SideChatList: 'Chat 1', CharConfig: '<!--r:lib/SideBars/CharConfig.svelte', DevTool: '<!--r:lib/SideBars/DevTool.svelte' }
  const branches: [string, Partial<Env>, string | null][] = [
    ['사이드바 1: 채팅 목록', { characters: named, charId: 0, sideBar: 1 }, 'SideChatList'],
    ['사이드바 2: 캐릭터 설정', { characters: named, charId: 0, sideBar: 2 }, 'CharConfig'],
    ['사이드바 3: 개발 도구', { characters: named, charId: 0, sideBar: 3 }, 'DevTool'],
    ['사이드바 4(알 수 없는 값)', { characters: named, charId: 0, sideBar: 4 }, null],
    ['캐릭터 화면', { characters: named, charId: 1 }, 'ChatScreen'],
    ['스택 0', {}, 'RealmMain'],
    ['스택 2', { stack: 2 }, 'Settings'],
    ['스택 100(캐릭터 더하기 중)', { stack: 100 }, null],
    ['스택 1, 캐릭터 0개', { stack: 1 }, null],
    ['스택 1, 캐릭터 여러 개', { stack: 1, characters: named }, null],
    ['스택 1, 검색어', { stack: 1, characters: named, search: 'a' }, null],
    ['스택 1, 검색어에 맞는 것이 없음', { stack: 1, characters: named, search: 'zzzz' }, null],
  ]
  for (const [name, env, child] of branches) {
    it(name, async () => {
      const e = { ...defaults, ...env }
      const t = await mountPair('lib/Mobile/MobileBody.svelte', e, {}, BodyOriginal)
      const mine = await renderBody(t)
      if (child !== null && movedMarkers[child] !== undefined) {
        expect(stubNames(mounted!)).toEqual([child])
        expect(mine.notMoved, `이쪽이 아직 옮겨지지 않은 컴포넌트를 불렀다: ${mine.notMoved}`).toBeUndefined()
        expect(mine.html).toContain(movedMarkers[child])
      } else if (child === null) {
        expect(mine.notMoved, `이쪽이 아직 옮겨지지 않은 컴포넌트를 불렀다: ${mine.notMoved}`).toBeUndefined()
        same(mounted!, mine.html!)
      } else {
        expect(stubNames(mounted!)).toEqual([child])
        expect(mine.notMoved).toBe(child)
      }
    })
  }

  for (const isLite of [false, true]) {
    for (const sideBar of [1, 2, 3]) {
      it(`탭 줄(사이드바 ${sideBar}, isLite=${isLite}): 자식을 뺀 모습이 원본과 같다`, async () => {
        const e = { ...defaults, characters: named, charId: 0, sideBar, isLite }
        const t = await mountPair('lib/Mobile/MobileBody.svelte', e, {}, BodyOriginal)
        await renderBody(t)
        const tabs = (await t.ctx.regions.render('lib/Mobile/MobileBody.svelte/tabs'))!.html
        const children = Array.from(mounted!.host.children)
        if (isLite) {
          expect(tabs).toBe('')
          expect(children).toHaveLength(1)
          return
        }
        expect(children).toHaveLength(2)
        const result = diffCanonical(canonicalizeElement(children[0]), firstChild(canonicalize(tabs)))
        expect(formatDiffs(result), `원본\n${children[0].outerHTML}\n이쪽\n${tabs}`).toBe('')
      })
    }
  }

  it('탭 단추를 차례로 누른다', async () => {
    const e = { ...defaults, characters: named, charId: 0, sideBar: 1 }
    const t = await mountPair('lib/Mobile/MobileBody.svelte', e, {}, BodyOriginal)
    await renderBody(t)
    const tabsHtml = async () => (await t.ctx.regions.render('lib/Mobile/MobileBody.svelte/tabs'))!.html
    for (const label of ['Character', 'Chat']) {
      await pressBoth(t, tabsHtml, label)
      await renderBody(t)
      const result = diffCanonical(canonicalizeElement(mounted!.host.children[0]), firstChild(canonicalize(await tabsHtml())))
      expect(formatDiffs(result)).toBe('')
    }
    // 개발 도구 단추(아이콘만 있다): 세 번째 단추
    await pressBoth(t, tabsHtml, (el) => el.tagName === 'BUTTON', { nth: 2 })
    expect(mineValues(t).MobileSideBar).toBe(3)
  })

  it('캐릭터 목록 분기에서 검색어를 바꾸면 목록이 바뀐다', async () => {
    const e = { ...defaults, stack: 1, characters: named }
    const t = await mountPair('lib/Mobile/MobileBody.svelte', e, {}, BodyOriginal)
    const s = await import('src/ts/stores.svelte')
    s.MobileSearch.set('bo')
    t.session.stores.MobileSearch.set('bo')
    await mounted!.settle()
    same(mounted!, (await renderBody(t)).html!)
  })
})

describe('MobileCharacters: 원본과 같다', () => {
  const cases: [string, Record<string, unknown>[], Partial<Env>, MobileCharactersProps][] = [
    ['캐릭터 0개', [], {}, {}],
    ['여러 개(그림, 그룹, 이름 없음, 여러 시간 구간)', named, {}, {}],
    ['trashTime 이 있는 것 포함(hideTrash 없음)', named, {}, { hideTrash: false }],
    ['hideTrash', named, {}, { hideTrash: true }],
    ['store 의 검색어', named, { search: 'a' }, {}],
    ['store 의 검색어(공백과 대문자)', named, { search: 'T e A' }, {}],
    ['search prop 이 store 보다 먼저', named, { search: 'zzz' }, { search: 'bob' }],
    ['search prop 이 빈 글이면 그 빈 글을 쓴다', named, { search: 'zzz' }, { search: '' }],
    ['맞는 것이 없음', named, { search: 'qqqq' }, {}],
    ['상호작용이 같은 것은 이름 순', [char('b'), char('a'), char('C'), char('A')], {}, {}],
    ['꺾쇠와 따옴표가 든 이름', [char('<i>x</i> & "q"')], {}, {}],
  ]
  for (const [name, characters, env, props] of cases) {
    it(name, async () => {
      const e = { ...defaults, characters, ...env }
      const originalProps: Record<string, unknown> = { ...props }
      const t = await mountPair('lib/Mobile/MobileCharacters.svelte', e, originalProps)
      same(mounted!, (await MobileCharacters(props, t.ctx)).html)
    })
  }

  it('캐릭터 단추를 누르면 캐릭터가 골라지고 endGrid 가 불린다', async () => {
    let endGrids = 0
    const e = { ...defaults, characters: named, stack: 1 }
    const t = await mountPair('lib/Mobile/MobileCharacters.svelte', e, { endGrid: () => { endGrids++ } })
    const props = { endGrid: { name: 'test/Parent.svelte#endGrid' } }
    const render = async () => (await MobileCharacters(props, t.ctx)).html
    await pressBoth(t, render, (el) => el.tagName === 'BUTTON' && (el.textContent ?? '').includes('Bob'))
    await mounted!.settle()
    expect(endGrids).toBe(1)
    expect(t.endGrid).toHaveLength(1)
    expect(mineValues(t).selectedCharID).toBe(1)
    same(mounted!, await render())
  })

  it('endGrid 를 주지 않아도 단추가 동작한다', async () => {
    const e = { ...defaults, characters: named }
    const t = await mountPair('lib/Mobile/MobileCharacters.svelte', e, {})
    const render = async () => (await MobileCharacters({}, t.ctx)).html
    await pressBoth(t, render, (el) => el.tagName === 'BUTTON' && (el.textContent ?? '').includes('Alice'))
    expect(mineValues(t).selectedCharID).toBe(0)
    same(mounted!, await render())
  })

  it('더하기 단추: MobileGUIStack 이 100 이 되고 캐릭터 더하기 창을 연다', async () => {
    const e = { ...defaults, characters: named, stack: 1 }
    const t = await mountPair('lib/Mobile/MobileCharacters.svelte', e, {})
    const render = async () => (await MobileCharacters({}, t.ctx)).html
    await pressBoth(t, render, (el) => el.tagName === 'BUTTON' && el.classList.contains('absolute'))
    expect(mineValues(t).MobileGUIStack).toBe(100)
    same(mounted!, await render())
  })
})

describe('LiteCardIcon: 원본과 같다', () => {
  const base = { name: 'Card', desc: 'Some <b>desc</b>', download: '', id: 'c1', img: 'abc.png', tags: ['one', '', 'two'], viewScreen: 'none', hasLore: false, hasEmotion: false, hasAsset: false, hot: 1, license: '', type: 'character' }
  const cases: [string, Record<string, unknown>][] = [
    ['작성자와 태그', { ...base, authorname: 'Au "th"' }],
    ['hidden 이면 Private', { ...base, hidden: true, authorname: 'Au' }],
    ['작성자 없음, 태그 없음', { ...base, tags: [] }],
    ['이름에 특수 문자', { ...base, name: 'A<b>&"c', img: 'x y.png' }],
  ]
  for (const [name, card] of cases) {
    it(name, async () => {
      const Original = await loadOriginalComponent('lib/LiteUI/LiteCardIcon.svelte')
      mounted = await mountOriginal(Original, { card })
      const t = await projectView(defaults)
      same(mounted, (await LiteCardIcon({ card: card as never }, t.ctx)).html)
    })
  }

  it('누르면 부모의 콜백이 불린다', async () => {
    let clicks = 0
    const Original = await loadOriginalComponent('lib/LiteUI/LiteCardIcon.svelte')
    mounted = await mountOriginal(Original, { card: base, onclick: () => { clicks++ } })
    const t = await projectView(defaults)
    t.press.registry.register({ name: 'test/Parent.svelte#open', run: () => { clicks++ } })
    pressOriginal(mounted, (el) => el.tagName === 'BUTTON')
    await pressProject(t.press, (await LiteCardIcon({ card: base as never, onclick: { name: 'test/Parent.svelte#open' } }, t.ctx)).html, (el) => el.tagName === 'BUTTON')
    expect(clicks).toBe(2)
  })
})
