// 화면의 원본 교차 확인: App. 원본 App.svelte 를 parity 의 DOM 에 mount 해 그린 HTML 과, src/view/App.ts 가 같은 상태로 만든 HTML 을 견준다.
//
// 원본 App 의 자식 컴포넌트 가운데 AlertComp 는 원본 그대로 그리고, 나머지는 '[이름]' 표시만 그리는 대역으로 바꾼다(helpers/viewOriginal.ts 의 loadOriginalWithStubChildren).
// 아직 src/view 로 옮겨지지 않은 자식은 이쪽도 notMoved(이름)을 던지므로, 그 분기에서는 원본이 그리는 자식 이름과 이쪽이 던지는 이름이 같은지로 견준다.
// SavePopupIcon·PluginAlertModal 은 옮겨졌으므로 아직 옮겨지지 않은 자식이 없는 분기에서는 App 전체가 그려지고, 그때는 원본 <main> 요소 자신(class 등)까지 함께 견준다.
// 옮겨지지 않은 자식이 있는 분기에서는 본문 영역과 알림 영역을 따로 그려 원본 <main> 의 자식과 견준다.
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { BOTPRESET } from '../src/app/actions/Setting/preset/BotpresetActions'
import { LISTED_PERSONA } from '../src/app/actions/Setting/preset/ListedPersonaActions'
import { SETTINGS } from '../src/app/actions/Setting/SettingsActions'
import { CUSTOM_GUI_SETTING_MENU } from '../src/app/actions/Setting/Pages/Display/CustomGUISettingMenuActions'
import { MOBILE_BODY } from '../src/app/actions/Mobile/MobileBodyActions'
import { MOBILE_HEADER } from '../src/app/actions/Mobile/MobileHeaderActions'
import { encodePopupContent } from '../src/app/actions/UI/PopupButtonActions'
import { APP_ACTION, appLocalState } from '../src/app/session/appActions'
import { NOT_MOVED_PREFIX } from '../src/view/core'
import { SIDEBAR } from '../src/app/actions/SideBars/SidebarActions'
import { App, renderAppOverlay } from '../src/view/App'
import { MemoryAssetStore } from './helpers/assetStore'
import { installOriginalAssetStore, prepareOriginalDb } from './helpers/originalDb'
import { canonicalize, canonicalizeElement, diffCanonical, firstChild, formatDiffs } from './helpers/viewCompare'
import type { Canonical } from './helpers/viewCompare'
import { loadOriginalWithStubChildren, mountOriginal } from './helpers/viewOriginal'
import type { MountedOriginal } from './helpers/viewOriginal'
import { createProjectPress, pressProject } from './helpers/viewPress'
import { createProjectView, localClientInfo } from './helpers/viewProject'

// 4월 1일 정오(이 프로세스의 지역 시각). 원본은 new Date() 의 지역 월·일로 만우절을 가른다.
const APRIL_FIRST = new Date(2026, 3, 1, 12).getTime()
const OTHER_DAY = new Date(2026, 3, 2, 12).getTime()

interface Env {
  legal: boolean
  aprilFoolsPage: number
  loaded: boolean
  loadingText: string
  customGuiSettingMenu: boolean
  // undefined 는 DB 를 아직 읽지 않은 상태
  didFirstSetup: boolean | undefined
  settingsOpen: boolean
  mobileGui: boolean
  gridOpen: boolean
  dynamicGui: boolean
  sideBar: boolean
  alertType: string
  showRealmInfo: boolean
  showRealmFrame: string
  openPresetList: boolean
  openPersonaList: boolean
  bookmarkListOpen: boolean
  hypaV3ModalOpen: boolean
  hypaV3ProgressOpen: boolean
  popupChildren: boolean
  easyPanelOpen: boolean
  popUpEditorOpen: boolean
  loadoutOpen: boolean
  onboardingOpen: boolean
  irisOpen: boolean
  customSideBarConfigOpen: boolean
  keepSessionAlive: string
  now: number
}

const defaults: Env = {
  legal: true, aprilFoolsPage: 0, loaded: true, loadingText: '', customGuiSettingMenu: false, didFirstSetup: true, settingsOpen: false,
  mobileGui: false, gridOpen: false, dynamicGui: false, sideBar: true, alertType: 'none', showRealmInfo: false, showRealmFrame: '',
  openPresetList: false, openPersonaList: false, bookmarkListOpen: false, hypaV3ModalOpen: false, hypaV3ProgressOpen: false,
  popupChildren: false, easyPanelOpen: false, popUpEditorOpen: false, loadoutOpen: false, onboardingOpen: false, irisOpen: false,
  customSideBarConfigOpen: false, keepSessionAlive: 'none', now: OTHER_DAY,
}

const g = globalThis as Record<string, unknown>
let Original: unknown
let stubbed: string[] = []
let mounted: MountedOriginal | null = null

beforeAll(async () => {
  await installOriginalAssetStore(new MemoryAssetStore())
  const loaded = await loadOriginalWithStubChildren('App.svelte', ['AlertComp'])
  Original = loaded.component
  stubbed = loaded.stubbed
})

afterEach(() => {
  mounted?.destroy()
  mounted = null
  vi.useRealTimers()
})

// 원본 스토어를 값으로 맞춘다(원본 모듈 그대로, 값만 넣는다).
async function setOriginal(env: Env): Promise<void> {
  const s = await import('src/ts/stores.svelte')
  const cards = await import('src/ts/characterCards')
  g.__RISU_LEGAL_CONFIGURED__ = env.legal
  s.loadedStore.set(env.loaded)
  s.LoadingStatusState.text = env.loadingText
  s.CustomGUISettingMenuStore.set(env.customGuiSettingMenu)
  s.settingsOpen.set(env.settingsOpen)
  s.MobileGUI.set(env.mobileGui)
  s.DynamicGUI.set(env.dynamicGui)
  s.sideBarStore.set(env.sideBar)
  s.openPresetList.set(env.openPresetList)
  s.openPersonaList.set(env.openPersonaList)
  s.bookmarkListOpen.set(env.bookmarkListOpen)
  s.hypaV3ModalOpen.set(env.hypaV3ModalOpen)
  s.hypaV3ProgressStore.set({ open: env.hypaV3ProgressOpen, miniMsg: '', msg: '', subMsg: '' } as never)
  s.easyPanelStore.open = env.easyPanelOpen
  s.popUpEditorStore.open = env.popUpEditorOpen
  s.loadoutModalStore.open = env.loadoutOpen
  s.onboardingModalStore.open = env.onboardingOpen
  s.irisStore.open = env.irisOpen
  s.customSideBarConfigDialogStore.open = env.customSideBarConfigOpen
  s.popupStore.children = env.popupChildren ? (() => '') as never : undefined as never
  s.ShowRealmFrameStore.set(env.showRealmFrame)
  cards.showRealmInfoStore.set(env.showRealmInfo ? ({} as never) : null)
  s.alertStore.set({ type: env.alertType, msg: 'm' } as never)
  await prepareOriginalDb({ didFirstSetup: env.didFirstSetup ?? true, keepSessionAlive: env.keepSessionAlive })
  if (env.didFirstSetup === undefined) {
    // 원본의 DBState 는 읽기 전에 빈 객체이다(reference/src/ts/stores.svelte.ts:105-107). undefined 로 두면 원본 루트 효과가 터진다.
    s.DBState.db = {} as never
  }
}

// 이 프로젝트 쪽. 같은 상태를 세션 스토어와 지역 상태에 넣는다.
async function projectView(env: Env) {
  const t = await createProjectView({
    // 사이드바(옮겨졌다)가 그릴 만큼의 DB 모양(이쪽 DB 에만 넣는다. 원본 쪽은 Sidebar 가 대역이라 필요 없다)
    db: {
      didFirstSetup: env.didFirstSetup, keepSessionAlive: env.keepSessionAlive, botPresets: [], characters: [], characterOrder: [], customSidebarItems: [],
      personas: [], selectedPersona: 0, username: 'User', globalChatVariables: {}, modules: [], enabledModules: [], promptTemplate: [],
    } as never,
    now: env.now,
    config: { legalConfigured: env.legal },
  })
  const client = localClientInfo()
  const s = t.session.stores
  t.shared.loadedStore.set(env.loaded)
  t.shared.LoadingStatusState.text = env.loadingText
  s.CustomGUISettingMenuStore.set(env.customGuiSettingMenu)
  s.settingsOpen.set(env.settingsOpen)
  s.MobileGUI.set(env.mobileGui)
  s.DynamicGUI.set(env.dynamicGui)
  s.sideBarStore.set(env.sideBar)
  s.openPresetList.set(env.openPresetList)
  s.openPersonaList.set(env.openPersonaList)
  s.bookmarkListOpen.set(env.bookmarkListOpen)
  s.hypaV3ModalOpen.set(env.hypaV3ModalOpen)
  s.hypaV3ProgressStore.set({ open: env.hypaV3ProgressOpen, miniMsg: '', msg: '', subMsg: '' } as never)
  s.easyPanelStore.open = env.easyPanelOpen
  s.popUpEditorStore.open = env.popUpEditorOpen
  s.loadoutModalStore.open = env.loadoutOpen
  s.onboardingModalStore.open = env.onboardingOpen
  s.irisStore.open = env.irisOpen
  s.customSideBarConfigDialogStore.open = env.customSideBarConfigOpen
  if (env.popupChildren) {
    s.popupStore.children = (() => encodePopupContent({ name: 'unregistered', args: {} })) as never
  }
  s.ShowRealmFrameStore.set(env.showRealmFrame)
  if (env.showRealmInfo) {
    s.showRealmInfoStore.set({} as never)
  }
  if (env.alertType !== 'none') {
    s.alertStore.set({ type: env.alertType as never, msg: 'm' })
  }
  // 지역 상태는 직접 넣지 않는다. 처음 값(만우절 여부)이 정해지도록 읽기만 하고, 원본이 누르던 것을 같은 동작으로 돌린다.
  const local = appLocalState(t.session.local, t.clock, client)
  local.aprilFools.get()
  const press = createProjectPress(t)
  if (env.aprilFoolsPage === 1) {
    // 원본: 첫 화면의 단추 줄을 눌러 둘째 화면으로 간다(reference/src/App.svelte:178-181, aprilFoolsNext). 이쪽은 page 0 으로 그린 본문의 같은 줄을 눌러 같은 동작을 돌린다.
    // 영역은 App 을 한 번 그려야 등록되므로, 먼저 page 0 으로 그린다(아직 옮겨지지 않은 자식이 있으면 던지지만 그때는 영역이 등록되어 있다).
    let body: string
    try {
      body = (await App({}, t.ctx)).html
    } catch (e) {
      if (!(e as Error).message.startsWith(NOT_MOVED_PREFIX)) {
        throw e
      }
      body = (await t.ctx.regions.render('App.svelte/body'))!.html
    }
    await pressProject(press, body, (el) => el.className === 'flex gap-1.5')
  }
  if (env.gridOpen) {
    // 원본: Sidebar 가 넘겨 준 openGrid 를 불러 격자를 연다(App.svelte:98-99, 221). 이쪽에는 Sidebar 가 없어 누를 요소가 없으므로 같은 동작을 직접 돌린다.
    await press.run(APP_ACTION.openGrid)
  }
  return t
}

// 원본을 mount 한다. 원본은 mount 할 때 만우절 여부를 정하므로 시각을 먼저 맞춘다.
async function mountApp(env: Env): Promise<MountedOriginal> {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(env.now)
  await setOriginal(env)
  const m = await mountOriginal(Original)
  mounted = m
  if (env.aprilFoolsPage === 1) {
    // 원본은 첫 화면의 단추 줄을 눌러 둘째 화면으로 간다(App.svelte:178-181)
    const row = Array.from(m.host.querySelectorAll('div')).find((d) => d.className === 'flex gap-1.5') as HTMLElement | undefined
    if (!row) {
      throw new Error('원본의 만우절 첫 화면 단추 줄을 찾지 못했다')
    }
    row.click()
    await m.settle()
  }
  return m
}

// 원본 <main> 안에서 늘 그려지는 두 대역(SavePopupIconComp, PluginAlertModal)은 비교에서 뺀다. App.ts 에서 아직 옮겨지지 않아 그리지 못하는 것이다.
const ALWAYS_STUBS = new Set(['SavePopupIconComp', 'PluginAlertModal'])
const skipAlways = (el: Element) => ALWAYS_STUBS.has(el.getAttribute('data-parity-stub') ?? '')

function originalChildren(m: MountedOriginal): Canonical {
  const main = m.host.querySelector('main')
  if (!main) {
    throw new Error('원본에 <main> 이 없다')
  }
  const c = canonicalizeElement(main, { skip: skipAlways })
  // <main> 자신은 비교에서 빼고 자식만 견준다(아래 mainElement 시험이 따로 본다)
  return { ...c, root: { ...c.root, tag: 'div', attrs: new Map(), props: new Map() } }
}

function stubNames(m: MountedOriginal): string[] {
  return Array.from(m.host.querySelectorAll('[data-parity-stub]')).map((e) => e.getAttribute('data-parity-stub') as string).filter((n) => !ALWAYS_STUBS.has(n))
}

// 이 프로젝트 쪽 본문(+알림 영역)을 그린다. 아직 옮겨지지 않은 자식이 있으면 그 이름을 돌려준다.
async function renderProject(env: Env): Promise<{ html?: string, whole?: string, notMoved?: string }> {
  const t = await projectView(env)
  try {
    const whole = await App({}, t.ctx)
    return { whole: whole.html }
  } catch (e) {
    const message = (e as Error).message
    if (!message.startsWith(NOT_MOVED_PREFIX)) {
      throw e
    }
  }
  try {
    const body = (await t.ctx.regions.render('App.svelte/body'))!.html
    const alert = env.alertType !== 'none' ? (await renderAppOverlay(t.ctx, 'alert')).html : ''
    return { html: body + alert }
  } catch (e) {
    const message = (e as Error).message
    if (message.startsWith(NOT_MOVED_PREFIX)) {
      return { notMoved: message.slice(NOT_MOVED_PREFIX.length) }
    }
    throw e
  }
}

async function same(partial: Partial<Env>): Promise<void> {
  const env = { ...defaults, ...partial }
  const m = await mountApp(env)
  const mine = await renderProject(env)
  expect(mine.notMoved, `이쪽이 아직 옮겨지지 않은 컴포넌트를 불렀다: ${mine.notMoved}`).toBeUndefined()
  if (mine.whole !== undefined) {
    // App 전체가 그려지면 원본 <main> 요소부터 견준다
    const main = m.host.querySelector('main')!
    const result = diffCanonical(canonicalizeElement(main, { skip: skipAlways }), firstChild(canonicalize(mine.whole)))
    expect(formatDiffs(result), `원본\n${m.html()}\n이쪽\n${mine.whole}`).toBe('')
    return
  }
  const result = diffCanonical(originalChildren(m), canonicalize(mine.html!))
  expect(formatDiffs(result), `원본\n${m.html()}\n이쪽\n${mine.html}`).toBe('')
}

// 아직 옮겨지지 않은 자식을 그리는 분기: 원본이 그리는 대역 이름과 이쪽이 부르는 이름이 같아야 한다.
// 옮겨진 자식(Legal, WelcomeRisu): 원본이 그 자리에 그 자식을 그리고, 이쪽은 던지지 않고 실제 화면을 그린다. 글과 구조의 비교는 자식 쪽 parity(viewOthersLegal, viewOthersWelcome)가 한다.
async function sameMovedChild(partial: Partial<Env>, originalName: string, marker: string): Promise<void> {
  const env = { ...defaults, ...partial }
  const m = await mountApp(env)
  expect(stubNames(m)).toContain(originalName)
  const mine = await renderProject(env)
  expect(mine.notMoved, `이쪽이 아직 옮겨지지 않은 컴포넌트를 불렀다: ${mine.notMoved}`).toBeUndefined()
  expect(mine.whole ?? mine.html ?? '').toContain(marker)
}

async function sameChild(partial: Partial<Env>, mineName: string, originalName: string): Promise<void> {
  const env = { ...defaults, ...partial }
  const m = await mountApp(env)
  if (env.gridOpen) {
    // 원본은 Sidebar 가 넘겨 준 openGrid 를 불러 격자를 연다(App.svelte:98-99, 221). 대역에 실린 원본의 진짜 props 로 그 길을 간다.
    const sidebar = m.host.querySelector('[data-parity-stub="Sidebar"]') as unknown as { __parityProps: { openGrid: () => void } }
    sidebar.__parityProps.openGrid()
    await m.settle()
  }
  expect(stubNames(m)).toContain(originalName)
  const mine = await renderProject(env)
  expect(mine.notMoved).toBe(mineName)
}

describe('App: 분기 사슬', () => {
  it('원본 import 에서 읽은 자식 대역에 AlertComp 는 없고 나머지가 있다', () => {
    expect(stubbed).not.toContain('AlertComp')
    expect(stubbed).toContain('Sidebar')
    expect(stubbed.length).toBeGreaterThan(20)
  })

  it('로딩 중(상태 글이 비었을 때, 특수 글자가 있을 때)', async () => {
    await same({ loaded: false })
    await same({ loaded: false, loadingText: 'Reading <db> & "more"' })
  })

  it('만우절(4월 1일) 첫 화면과 다음 화면', async () => {
    await same({ now: APRIL_FIRST, aprilFoolsPage: 0 })
    await same({ now: APRIL_FIRST, aprilFoolsPage: 1 })
  })

  it('만우절이 로딩보다 먼저이다', async () => {
    await same({ now: APRIL_FIRST, loaded: false })
  })

  it('Legal 설정이 없으면 Legal (실제 화면이 그려진다)', async () => {
    // 글은 ClientInfo 의 언어로 고른다(이 시험의 언어는 원본과 같다). 그래서 글 대신 Legal 의 바깥 상자로 본다.
    await sameMovedChild({ legal: false }, 'Legal', 'prose prose-invert max-w-2xl')
  })

  it('WelcomeRisu(첫 설정 전): 원본이 그리는 자식을 이쪽도 그린다(실제 화면)', async () => {
    await sameMovedChild({ didFirstSetup: false }, 'WelcomeRisu', '<!--r:lib/Others/WelcomeRisu.svelte-->')
  })

  it('WelcomeRisu(DB 를 아직 읽지 않음): 원본이 그리는 자식을 이쪽도 그린다(실제 화면)', async () => {
    await sameMovedChild({ didFirstSetup: undefined }, 'WelcomeRisu', '<!--r:lib/Others/WelcomeRisu.svelte-->')
  })

  const branches: [string, Partial<Env>, string, string][] = [
    ['격자', { gridOpen: true }, 'GridCatalog', 'GridChars'],
  ]
  for (const [name, env, mineName, originalName] of branches) {
    it(`${name}: 원본이 그리는 자식을 이쪽도 부른다`, async () => {
      await sameChild(env, mineName, originalName)
    })
  }

  // 사이드바는 옮겨졌다. 본문은 그 뒤의 채팅 화면(ChatScreen)에서 아직 던지므로, 사이드바 영역이 그 전에 그려져 있는지를 본다.
  const sidebars: [string, Partial<Env>][] = [['사이드바(고정형)', { dynamicGui: false }], ['사이드바(떠 있는 형)', { dynamicGui: true }]]
  for (const [name, env] of sidebars) {
    it(`${name}: 원본의 사이드바 자리에 실제 사이드바 영역을 그린다`, async () => {
      await sameMoved(env, ['Sidebar'], [SIDEBAR])
    })
  }
})

// 옮겨진 자식을 그리는 분기: 원본이 그리는 대역 이름과 같은 자리에 이쪽이 실제 화면 함수의 영역을 그린다.
async function sameMoved(partial: Partial<Env>, originalNames: string[], regions: string[]): Promise<void> {
  const env = { ...defaults, ...partial }
  const m = await mountApp(env)
  for (const name of originalNames) {
    expect(stubNames(m)).toContain(name)
  }
  const t = await projectView(env)
  // 본문 안쪽의 아직 옮겨지지 않은 자식이 던져도 영역은 그려진 순서대로 등록되어 있다
  await App({}, t.ctx).catch(() => undefined)
  for (const region of regions) {
    expect(t.ctx.regions.ids()).toContain(region)
  }
}

describe('App: 옮겨진 자식', () => {
  it('CustomGUISettingMenu', async () => {
    await sameMoved({ customGuiSettingMenu: true }, ['CustomGUISettingMenu'], [CUSTOM_GUI_SETTING_MENU])
  })

  it('Settings(설정 열림)', async () => {
    await sameMoved({ settingsOpen: true }, ['Settings'], [SETTINGS])
  })

  it('모바일: MobileHeader, MobileBody, MobileFooter 를 차례로 그린다', async () => {
    await sameMoved({ mobileGui: true }, ['MobileHeader', 'MobileBody', 'MobileFooter'], [MOBILE_HEADER, MOBILE_BODY])
  })

  it('분기 순서: 설정이 모바일보다 먼저이다', async () => {
    await sameMoved({ settingsOpen: true, mobileGui: true }, ['Settings'], [SETTINGS])
    const t = await projectView({ ...defaults, settingsOpen: true, mobileGui: true })
    await App({}, t.ctx).catch(() => undefined)
    expect(t.ctx.regions.ids()).not.toContain(MOBILE_HEADER)
  })
})

describe('App: 겹침 창', () => {
  it('알림창: 닫혔을 때와 type 이 normal/error/ask/wait 일 때 원본 AlertComp 와 같다', async () => {
    await same({ alertType: 'none', loaded: false })
    for (const alertType of ['normal', 'error', 'ask', 'wait']) {
      await same({ alertType, loaded: false })
    }
  })

  const overlays: [string, Partial<Env>, string][] = [
    ['showRealmInfoStore', { showRealmInfo: true }, 'RealmPopUp'],
    ['ShowRealmFrameStore', { showRealmFrame: 'x' }, 'RealmFrame'],
    ['bookmarkListOpen', { bookmarkListOpen: true }, 'BookmarkList'],
    ['hypaV3ModalOpen', { hypaV3ModalOpen: true }, 'HypaV3Modal'],
    ['hypaV3ProgressStore', { hypaV3ProgressOpen: true }, 'HypaV3Progress'],
    ['easyPanelStore', { easyPanelOpen: true }, 'EasyPanel'],
    ['popUpEditorStore', { popUpEditorOpen: true }, 'PopupEditor'],
    ['loadoutModalStore', { loadoutOpen: true }, 'LoadoutModal'],
    ['onboardingModalStore', { onboardingOpen: true }, 'OnboardingModal'],
    ['irisStore', { irisOpen: true }, 'IrisModal'],
    ['customSideBarConfigDialogStore', { customSideBarConfigOpen: true }, 'CustomSidebarConfig'],
  ]
  for (const [region, partial, child] of overlays) {
    it(`${region}: 열리면 ${child} 를 그리고, 닫히면 그리지 않는다`, async () => {
      const open = { ...defaults, ...partial, loaded: false }
      const m = await mountApp(open)
      expect(stubNames(m)).toContain(child)
      const t = await projectView(open)
      await expect(renderAppOverlay(t.ctx, region)).rejects.toThrow(NOT_MOVED_PREFIX + child)
      m.destroy()
      mounted = null

      const closed = { ...defaults, loaded: false }
      const m2 = await mountApp(closed)
      expect(stubNames(m2)).not.toContain(child)
      const t2 = await projectView(closed)
      expect((await renderAppOverlay(t2.ctx, region)).html.replace(/<!--.*?-->/g, '')).toBe('')
    })
  }

  const movedOverlays: [string, Partial<Env>, string, string][] = [
    ['openPresetList', { openPresetList: true }, 'Botpreset', BOTPRESET],
    ['openPersonaList', { openPersonaList: true }, 'ListedPersona', LISTED_PERSONA],
  ]
  for (const [region, partial, child, component] of movedOverlays) {
    it(`${region}: 열리면 ${child} 를 실제로 그리고, 닫히면 그리지 않는다`, async () => {
      const open = { ...defaults, ...partial, loaded: false }
      const m = await mountApp(open)
      expect(stubNames(m)).toContain(child)
      const t = await projectView(open)
      expect((await renderAppOverlay(t.ctx, region)).html).toContain(`<!--r:${component}-->`)
      m.destroy()
      mounted = null

      const closed = { ...defaults, loaded: false }
      const m2 = await mountApp(closed)
      expect(stubNames(m2)).not.toContain(child)
      const t2 = await projectView(closed)
      expect((await renderAppOverlay(t2.ctx, region)).html.replace(/<!--.*?-->/g, '')).toBe('')
    })
  }

  it('popupStore: 열리면 PopupList 를 그리고(등록되지 않은 창 내용은 거절한다), 닫히면 그리지 않는다', async () => {
    const open = { ...defaults, popupChildren: true, loaded: false }
    const m = await mountApp(open)
    expect(stubNames(m)).toContain('PopupList')
    const t = await projectView(open)
    await expect(renderAppOverlay(t.ctx, 'popupStore')).rejects.toThrow('등록되지 않은 창 내용이다')
    m.destroy()
    mounted = null

    const closed = { ...defaults, loaded: false }
    const m2 = await mountApp(closed)
    expect(stubNames(m2)).not.toContain('PopupList')
    const t2 = await projectView(closed)
    expect((await renderAppOverlay(t2.ctx, 'popupStore')).html.replace(/<!--.*?-->/g, '')).toBe('')
  })

  it('SavePopupIcon 과 PluginAlertModal 은 원본이 늘 그린다', async () => {
    const m = await mountApp({ ...defaults, loaded: false })
    const all = Array.from(m.host.querySelectorAll('[data-parity-stub]')).map((e) => e.getAttribute('data-parity-stub'))
    expect(all).toContain('SavePopupIconComp')
    expect(all).toContain('PluginAlertModal')
    // 이 둘은 src/view 로 옮겨졌다(App.ts 가 영역으로 그린다). 원본이 늘 그리는 자리에 이쪽도 영역이 있어야 한다.
    const t = await projectView({ ...defaults, loaded: false })
    const whole = (await App({}, t.ctx)).html
    expect(whole).toContain('<!--r:App.svelte/SavePopupIcon-->')
    expect(whole).toContain('<!--r:App.svelte/PluginAlertModal-->')
  })
})
