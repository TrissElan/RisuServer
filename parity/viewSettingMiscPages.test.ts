// 화면의 원본 교차 확인: 설정의 나머지 쪽(HotkeySettings, GlobalLoreBookSettings, GlobalRegex, Communities, FilesSettings, CustomGUISettingMenu).
// 원본 .svelte 를 parity 의 DOM(happy-dom)에 mount 한 모습과 src/view/Setting/Pages/ 의 같은 컴포넌트가 같은 상태로 만든 HTML 을 견준다.
// 원본은 전역 DB(DBState.db)를 고치고, 이쪽은 같은 값으로 복사한 별도의 DB 를 동작이 고친다. 조작마다 두 DB 의 해당 값과 그린 모습을 견준다.
// 바깥 세계는 가짜로 바꾼다: 알림창의 답, 파일 고르기(양쪽에 같은 파일), 내려받기(양쪽이 받은 파일을 견준다).
// 견주기에서 맞춘 것(원본 쪽을 고쳐서 견준다)
//  - FilesSettings: 원본의 Google Drive 백업 단추 둘(제외하는 기능)은 견주기 전에 지운다.
//  - GlobalLoreBookSettings, GlobalRegex: 아직 옮겨지지 않은 자식(LoreBookSetting, RegexList)은 양쪽이 같은 '[이름]' 표시로 바꾼다.
// 견주지 못하는 것
//  - 이 쪽들의 열린 주소(Communities 의 open-url)는 브라우저 일이다. 원본 onclick 이 부르는 window.open 과 이쪽 요소의 data-client-arg 를 견준다.
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { registerMiscPageActions } from '../src/app/actions/Setting/Pages/Misc'
import { registerParentActions } from '../src/app/actions/core/parentActions.testkit'
import { registerUiGuiActions } from '../src/app/actions/UI/GUI'
import { registerAccordionActions } from '../src/app/actions/UI/AccordionActions'
import { registerCustomGUISettingMenuActions } from '../src/app/actions/Setting/Pages/Display/CustomGUISettingMenuActions'
import { languageFor } from '../src/shared/lang'
import { Html } from '../src/view/core'
import { Communities } from '../src/view/Setting/Pages/Communities'
import { CustomGUISettingMenu } from '../src/view/Setting/Pages/CustomGUISettingMenu'
import { FilesSettings } from '../src/view/Setting/Pages/FilesSettings'
import { GlobalLoreBookSettings } from '../src/view/Setting/Pages/GlobalLoreBookSettings'
import { GlobalRegex } from '../src/view/Setting/Pages/GlobalRegex'
import { HotkeySettings } from '../src/view/Setting/Pages/HotkeySettings'
import { prepareOriginalDb } from './helpers/originalDb'
import { queueFileChoice, takeDownloads } from './helpers/ui'
import { RAW_STYLE, diffMounted, formatDiffs } from './helpers/viewCompare'
import { loadOriginalComponent, mountOriginal, stubComponent } from './helpers/viewOriginal'
import type { MountedOriginal } from './helpers/viewOriginal'
import { createProjectPress, pressOriginal, pressProject } from './helpers/viewPress'
import type { PressTarget } from './helpers/viewPress'
import { createProjectView } from './helpers/viewProject'

const NOW = 1_700_000_000_000
const en = languageFor('en')

let mounted: MountedOriginal | null = null

beforeAll(() => {
  // 자식 컴포넌트 대역(원본 쪽). 이쪽은 props(loreBookSetting, regexList)로 같은 표시를 준다.
  vi.doMock('src/lib/SideBars/LoreBook/LoreBookSetting.svelte', () => stubComponent('LoreBookSetting'))
  vi.doMock('src/lib/SideBars/Scripts/RegexList.svelte', () => stubComponent('RegexList'))
})
afterAll(() => {
  vi.unstubAllGlobals()
})
afterEach(() => {
  mounted?.destroy()
  mounted = null
})

const plain = <T>(v: T): T => JSON.parse(JSON.stringify(v ?? null))
const stubHtml = (name: string) => async () => new Html(`<i data-parity-stub="${name}">[${name}]</i>`)

function sortOriginalClasses(host: Element): void {
  for (const el of Array.from(host.querySelectorAll('[class]'))) {
    const value = el.getAttribute('class') ?? ''
    el.setAttribute('class', value.split(/\s+/).filter((c) => c !== '').sort().join(' '))
  }
  for (const el of Array.from(host.querySelectorAll('*'))) {
    delete (el as unknown as Record<symbol, unknown>)[RAW_STYLE]
  }
}
const sortMineClasses = (htmlText: string) => htmlText.replace(/ class="([^"]*)"/g, (_m, c: string) => ` class="${c.split(/\s+/).filter((x) => x !== '').sort().join(' ')}"`)

interface Setup {
  file: string
  mine: (props: any, ctx: any) => Promise<Html>
  props?: Record<string, unknown>
  mineProps?: Record<string, unknown>
  db?: Record<string, unknown>
  width?: number
  // 원본을 mount 한 뒤 견주기 전에 고친다(제외하는 기능의 화면을 지우는 일)
  prune?: (host: Element) => void
}

async function setup(s: Setup) {
  const Original = await loadOriginalComponent(s.file)
  const db = await prepareOriginalDb({ language: 'en', zoomsize: 100, hotkeys: [], ...s.db })
  if (s.width !== undefined) {
    ;(window as unknown as { innerWidth: number }).innerWidth = s.width
  }
  mounted = await mountOriginal(Original, s.props ?? {})
  s.prune?.(mounted.host)
  const t = await createProjectView({
    db: plain(db), now: NOW,
    client: { screenWidth: s.width ?? window.innerWidth, screenHeight: 800, language: navigator.language, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone },
  })
  const mineDb = t.db as any
  const press = createProjectPress(t)
  registerUiGuiActions(press.registry, { logger: t.logger })
  registerAccordionActions(press.registry, { logger: t.logger })
  const queued: { name: string, data: Uint8Array }[] = []
  const downloads: { name: string, data: Uint8Array }[] = []
  const env = {
    pickFiles: async () => queued.splice(0, 1),
    downloadFile: async (f: { name: string, data: Uint8Array }) => { downloads.push(f) },
  }
  registerMiscPageActions(press.registry, { logger: t.logger, getDatabase: () => mineDb, getLanguage: () => languageFor('en'), getEnv: () => env })
  registerCustomGUISettingMenuActions(press.registry)
  const parent = registerParentActions(press.registry, ['open'])
  const render = async () => (await s.mine({ ...(s.mineProps ?? s.props ?? {}), ...(s.mineProps ? {} : {}) }, t.ctx)).html
  const original = mounted
  return {
    t, press, db, mineDb, render, original, downloads, parent,
    pickNext(name: string, data: Uint8Array) {
      queueFileChoice(name, data)
      queued.push({ name, data })
    },
    async check(fields: string[] = []) {
      sortOriginalClasses(original.host)
      expect(formatDiffs(diffMounted(original.host, sortMineClasses(await render())))).toBe('')
      for (const f of fields) {
        expect(plain(mineDb[f]), `DB.${f}`).toEqual(plain(db[f]))
      }
    },
    async pressBoth(target: PressTarget, o: { event?: string, nth?: number, value?: unknown, fields?: Record<string, unknown>, originalPress?: (el: Element) => void } = {}) {
      pressOriginal(original, target, { event: o.event, nth: o.nth, value: o.value, fields: o.fields })
      await original.settle()
      await pressProject(press, await render(), target, { event: o.event, nth: o.nth, value: o.value, fields: o.fields })
      for (let i = 0; i < 6; i++) {
        await new Promise<void>((resolve) => setTimeout(resolve, 5))
      }
    },
    async answer(value: string) {
      const alert = await import('src/ts/alert')
      alert.alertStore.set({ type: 'none', msg: value })
      t.session.stores.alertStore.set({ type: 'none', msg: value })
      await original.settle()
      for (let i = 0; i < 6; i++) {
        await new Promise<void>((resolve) => setTimeout(resolve, 5))
      }
    },
    async originalAlert() {
      const stores = await import('src/ts/stores.svelte')
      const { get } = await import('svelte/store')
      return get(stores.alertStore) as { type: string, msg: string }
    },
  }
}

const textButton = (text: string) => (el: Element) => el.tagName === 'BUTTON' && (el.textContent ?? '').trim() === text

const HOTKEYS = [
  { key: 'r', ctrl: true, shift: false, alt: false, action: 'reroll' },
  { key: ' ', ctrl: false, shift: true, alt: true, action: 'send' },
  { key: 'ß', ctrl: false, action: 'edit' },
]

describe('HotkeySettings', () => {
  const HK = { file: 'lib/Setting/Pages/HotkeySettings.svelte', mine: HotkeySettings }
  it('표(너비 1024)', async () => {
    const p = await setup({ ...HK, db: { hotkeys: plain(HOTKEYS) }, width: 1024 })
    await p.check()
  })
  it('화면이 좁으면 안내 글', async () => {
    const p = await setup({ ...HK, db: { hotkeys: plain(HOTKEYS) }, width: 500 })
    await p.check()
    ;(window as unknown as { innerWidth: number }).innerWidth = 1024
  })
  it('Ctrl, Shift, Alt 단추를 누르면 켜고 끈다', async () => {
    const p = await setup({ ...HK, db: { hotkeys: plain(HOTKEYS) }, width: 1024 })
    await p.pressBoth(textButton('Ctrl'), { nth: 0 })
    await p.check(['hotkeys'])
    await p.pressBoth(textButton('Shift'), { nth: 1 })
    await p.check(['hotkeys'])
    await p.pressBoth(textButton('Alt'), { nth: 2 })
    await p.check(['hotkeys'])
    // 원본 DB 준비가 빠진 기본 단축키를 뒤에 채우므로 앞의 셋만 본다
    expect(p.mineDb.hotkeys.slice(0, 3).map((h: any) => [h.ctrl, h.shift, h.alt])).toEqual([[false, false, false], [false, false, true], [false, undefined, true]])
  })
  it('키 칸에서 키를 누르면 그 키를 쓴다(눌린 키의 기본 동작은 막는다)', async () => {
    const p = await setup({ ...HK, db: { hotkeys: plain(HOTKEYS) }, width: 1024 })
    const keyInput = (el: Element) => el.tagName === 'INPUT'
    await p.pressBoth(keyInput, { nth: 0, event: 'keydown', fields: { key: 'k' } })
    await p.check(['hotkeys'])
    await p.pressBoth(keyInput, { nth: 1, event: 'keydown', fields: { key: 'Enter' } })
    await p.check(['hotkeys'])
    await p.pressBoth(keyInput, { nth: 2, event: 'keydown', fields: { key: ' ' } })
    await p.check(['hotkeys'])
    expect(p.mineDb.hotkeys.slice(0, 3).map((h: any) => h.key)).toEqual(['k', 'Enter', ' '])
  })
})

describe('GlobalLoreBookSettings', () => {
  const book = { loreBook: [{ name: 'Global A', data: [] }, { name: 'B', data: [] }], loreBookPage: 0 }
  it('그린 모습과 이름 단추', async () => {
    let value = false
    const p = await setup({
      file: 'lib/Setting/Pages/GlobalLoreBookSettings.svelte', mine: GlobalLoreBookSettings,
      props: { get openLoreList() { return value }, set openLoreList(v: boolean) { value = v } },
      db: book,
    })
    const mineProps = { loreBookSetting: stubHtml('LoreBookSetting'), bindOpenLoreList: { name: 'test/Parent.svelte#open' } }
    const render = async () => (await GlobalLoreBookSettings(mineProps, p.t.ctx)).html
    sortOriginalClasses(p.original.host)
    expect(formatDiffs(diffMounted(p.original.host, sortMineClasses(await render())))).toBe('')
    pressOriginal(p.original, textButton('Global A'))
    await p.original.settle()
    await pressProject(p.press, await render(), textButton('Global A'))
    expect(value).toBe(true)
    expect(p.parent.events).toEqual([{ name: 'open', input: true }])
  })
  it('다른 쪽(loreBookPage 1)', async () => {
    const p = await setup({
      file: 'lib/Setting/Pages/GlobalLoreBookSettings.svelte', mine: GlobalLoreBookSettings,
      mineProps: { loreBookSetting: stubHtml('LoreBookSetting') }, db: { ...book, loreBookPage: 1 },
    })
    await p.check()
  })
})

describe('GlobalRegex', () => {
  const GR = { file: 'lib/Setting/Pages/GlobalRegex.svelte', mine: GlobalRegex, mineProps: { regexList: stubHtml('RegexList') } }
  const script = { comment: 'c', in: 'a', out: 'b', type: 'editinput' }
  const iconButtons = (el: Element) => el.tagName === 'BUTTON' && el.className.includes('cursor-pointer')
  it('그린 모습', async () => {
    const p = await setup({ ...GR, db: { globalscript: [plain(script)] } })
    await p.check()
  })
  it('더하기 단추는 빈 스크립트를 더한다', async () => {
    const p = await setup({ ...GR, db: { globalscript: [plain(script)] } })
    await p.pressBoth(iconButtons, { nth: 0 })
    await p.check(['globalscript'])
    expect(p.mineDb.globalscript.length).toBe(2)
  })
  it('내려받기는 같은 파일을 내려받고 알린다', async () => {
    const p = await setup({ ...GR, db: { globalscript: [plain(script), { ...script, comment: '두번째' }] } })
    await p.pressBoth(iconButtons, { nth: 1 })
    const fromOriginal = await takeDownloads()
    expect(fromOriginal.length).toBe(1)
    expect(p.downloads.length).toBe(1)
    expect(p.downloads[0].name).toBe('regexscript_export.json')
    expect(p.downloads[0].name).toBe(fromOriginal[0].name)
    expect(new TextDecoder().decode(p.downloads[0].data)).toBe(new TextDecoder().decode(fromOriginal[0].data))
    expect((await p.originalAlert()).msg).toBe(en.successExport)
    expect(p.t.session.stores.alertStore.get()).toEqual(await p.originalAlert())
  })
  it('가져오기는(원본이 가져온 것을 버리므로) 목록을 바꾸지 않는다. 깨진 파일은 오류를 알린다', async () => {
    const p = await setup({ ...GR, db: { globalscript: [plain(script)] } })
    p.pickNext('x.json', new TextEncoder().encode(JSON.stringify({ type: 'regex', data: [{ ...script, comment: 'imported' }] })))
    await p.pressBoth(iconButtons, { nth: 2 })
    await p.check(['globalscript'])
    expect(p.mineDb.globalscript.length).toBe(1)
    p.pickNext('bad.json', new TextEncoder().encode('not json'))
    await p.pressBoth(iconButtons, { nth: 2 })
    const original = await p.originalAlert()
    expect(original.type).toBe('error')
    // 쌓인 호출 기록(stackTrace)은 두 쪽이 다르다. 종류와 글을 견준다.
    expect(p.t.session.stores.alertStore.get()).toMatchObject({ type: original.type, msg: original.msg })
    await p.check(['globalscript'])
  })
})

describe('Communities', () => {
  it('그린 모습과 단추가 여는 주소', async () => {
    const opened: string[] = []
    const realOpen = window.open
    window.open = ((url: string) => { opened.push(url); return null }) as never
    try {
      const p = await setup({ file: 'lib/Setting/Pages/Communities.svelte', mine: Communities })
      await p.check()
      const host = document.createElement('div')
      host.innerHTML = await p.render()
      const mineUrls = Array.from(host.querySelectorAll('button')).map((b) => [b.textContent, b.getAttribute('data-client'), b.getAttribute('data-client-arg')])
      for (const text of ['Github', 'Discord', 'Support Project']) {
        pressOriginal(p.original, textButton(text))
        await p.original.settle()
      }
      expect(mineUrls.map((u) => u[2])).toEqual(opened)
      expect(mineUrls.every((u) => u[1] === 'open-url')).toBe(true)
    } finally {
      window.open = realOpen
    }
  })
})

describe('FilesSettings', () => {
  it('제목만 같다(Google Drive 백업 단추 둘은 제외한 기능)', async () => {
    const p = await setup({
      file: 'lib/Setting/Pages/FilesSettings.svelte', mine: FilesSettings,
      prune: (host) => {
        for (const b of Array.from(host.querySelectorAll('button'))) {
          const text = (b.textContent ?? '').trim()
          if (text === en.savebackup || text === en.loadbackup) {
            b.remove()
          }
        }
      },
    })
    expect(p.original.host.querySelectorAll('button').length).toBe(0)
    await p.check()
  })
})

describe('CustomGUISettingMenu', () => {
  const CG = { file: 'lib/Setting/Pages/CustomGUISettingMenu.svelte', mine: CustomGUISettingMenu }
  const treeNode = (chain: string) => (el: Element) => el.getAttribute('x-tree') === chain
  // 원본의 mouseup 은 e.button 을 읽는다. 원본은 MouseEvent 의 button 을 직접 정한다.
  async function mouseup(p: Awaited<ReturnType<typeof setup>>, chain: string, button: number) {
    const el = Array.from(p.original.host.querySelectorAll('[x-tree]')).find((e) => e.getAttribute('x-tree') === chain)!
    el.dispatchEvent(new window.MouseEvent('mouseup', { bubbles: true, cancelable: true, button }))
    await p.original.settle()
    await pressProject(p.press, await p.render(), treeNode(chain), { event: 'mouseup', fields: { button } })
  }
  it('처음 모습과 메뉴 열기, 탭 바꾸기', async () => {
    const p = await setup({ ...CG })
    await p.check()
    await p.pressBoth(textButton('Menu'))
    await p.check()
    await p.pressBoth(textButton('Container'))
    await p.check()
    await p.pressBoth(textButton('Help'))
    await p.check()
    await p.pressBoth(textButton('Component'))
    await p.check()
  })
  it('칸을 더하고, 왼쪽으로 고르고, 그 안에 더하고, 오른쪽으로 지운다', async () => {
    const p = await setup({ ...CG })
    await p.pressBoth(textButton('Menu'))
    await p.pressBoth(textButton('fullWidthChat'))
    await p.check()
    await p.pressBoth(textButton('Container'))
    await p.pressBoth(textButton('leftToRightContainer'))
    await p.check()
    await mouseup(p, '1', 0)
    await p.check()
    await p.pressBoth(textButton('centeredTopToBottomContainer'))
    await p.check()
    await p.pressBoth(textButton('Component'))
    await p.pressBoth(textButton('sideBarWithCharacter'))
    await p.check()
    await mouseup(p, '1.0', 0)
    await p.check()
    await mouseup(p, '1.0', 2)
    await p.check()
    await mouseup(p, '0', 2)
    await p.check()
  })
  it('바탕을 누르면 바탕이 골라진다', async () => {
    const p = await setup({ ...CG })
    await p.pressBoth(textButton('Menu'))
    await p.pressBoth(textButton('fullWidthChat'))
    await mouseup(p, '0', 0)
    await p.check()
    await p.pressBoth((el) => el.getAttribute('role') === 'option')
    await p.check()
  })
})
