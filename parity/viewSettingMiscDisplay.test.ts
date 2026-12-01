// 화면의 원본 교차 확인: 설정의 화면(Display) 쪽 Display/ 의 여섯 컴포넌트(DisplaySettings 는 viewSettingMiscDisplayPage.test.ts).
// 원본 .svelte 를 parity 의 DOM(happy-dom)에 mount 한 모습과 src/view/Setting/Pages/ 의 같은 컴포넌트가 같은 상태로 만든 HTML 을 견준다.
// 원본은 전역 DB(DBState.db)를 고치고, 이쪽은 같은 값으로 복사한 별도의 DB 를 동작이 고친다. 조작마다 두 DB 의 해당 값과 그린 모습을 견준다.
// 바깥 세계는 가짜로 바꾼다: 파일 고르기(원본 selectSingleFile 은 파일 입력 창이라 닫히지 않는다. 양쪽 모두 고르는 중에 머문다), 알림 권한(브라우저 일).
// 견주지 못하는 것
//  - CustomTextThemeEditor: 원본 ColorInput 이 svelte-awesome-color-picker 를 불러오는데 parity 환경에 설치돼 있지 않아 mount 하지 못한다(it.todo).
//  - NotificationToggle 의 권한 요청: 원본은 navigator.permissions 와 Notification 을 직접 쓴다. happy-dom 에는 없어 원본 쪽 오류 경로(denied)로 간다. 이쪽은 deps 로 같은 경로를 만든다.
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { registerDisplayPageActions } from '../src/app/actions/Setting/Pages/Display'
import { registerAccordionActions } from '../src/app/actions/UI/AccordionActions'
import { registerUiGuiActions } from '../src/app/actions/UI/GUI'
import { createSettingCatalogs } from '../src/app/setting/catalog'
import type { SettingEnv } from '../src/app/setting/env'
import { languageFor } from '../src/shared/lang'
import { ColorSchemeSelect } from '../src/view/Setting/Pages/Display/ColorSchemeSelect'
import { CustomBackgroundToggle } from '../src/view/Setting/Pages/Display/CustomBackgroundToggle'
import { CustomColorSchemeEditor } from '../src/view/Setting/Pages/Display/CustomColorSchemeEditor'
import { NotificationToggle } from '../src/view/Setting/Pages/Display/NotificationToggle'
import { NullableTextColorToggle } from '../src/view/Setting/Pages/Display/NullableTextColorToggle'
import { MemoryAssetStore } from './helpers/assetStore'
import { installOriginalAssetStore, prepareOriginalDb } from './helpers/originalDb'
import { queueFileChoice, takeDownloads } from './helpers/ui'
import { RAW_STYLE, diffMounted, formatDiffs } from './helpers/viewCompare'
import { loadOriginalComponent, mountOriginal } from './helpers/viewOriginal'
import type { MountedOriginal } from './helpers/viewOriginal'
import { createProjectPress, pressOriginal, pressProject } from './helpers/viewPress'
import type { PressTarget } from './helpers/viewPress'
import { createProjectView } from './helpers/viewProject'
import type { Html } from '../src/view/core'

const NOW = 1_700_000_000_000

let mounted: MountedOriginal | null = null

// happy-dom 의 <select> 보정(viewSettingWrapBasic.test.ts 와 같은 이유)
const selectProto = (window as unknown as { HTMLSelectElement: { prototype: { querySelector: (selector: string) => Element | null, options: ArrayLike<Element>, selectedIndex: number } } }).HTMLSelectElement.prototype
const realQuerySelector = selectProto.querySelector

beforeAll(async () => {
  selectProto.querySelector = function (this: typeof selectProto, selector: string) {
    return selector === ':checked' ? (this.options[this.selectedIndex] ?? null) : realQuerySelector.call(this, selector)
  }
})
afterAll(() => {
  selectProto.querySelector = realQuerySelector
})
afterEach(() => {
  mounted?.destroy()
  mounted = null
})

const plain = <T>(v: T): T => JSON.parse(JSON.stringify(v ?? null))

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
  mine: (props: Record<string, unknown>, ctx: any) => Promise<Html>
  props?: Record<string, unknown>
  db?: Record<string, unknown>
}

async function setup(s: Setup) {
  const Original = await loadOriginalComponent(s.file)
  const db = await prepareOriginalDb({ language: 'en', zoomsize: 100, hotkeys: [], ...s.db })
  mounted = await mountOriginal(Original, s.props ?? {})
  const t = await createProjectView({ db: plain(db), now: NOW })
  const mineDb = t.db as any
  const press = createProjectPress(t)
  registerUiGuiActions(press.registry, { logger: t.logger })
  registerAccordionActions(press.registry, { logger: t.logger })
  const calls: string[] = []
  const downloads: { name: string, text: string }[] = []
  const picks: { accept: string[] }[] = []
  const queued: { name: string, data: Uint8Array }[] = []
  const assets = new MemoryAssetStore()
  await installOriginalAssetStore(assets)
  const env = {
    pickFiles: async (accept: string[]) => { picks.push({ accept }); return queued.splice(0, 1) },
    downloadFile: async (f: { name: string, data: Uint8Array }) => { downloads.push({ name: f.name, text: new TextDecoder().decode(f.data) }) },
    theme: { updateTextThemeAndCSS: () => { calls.push('textTheme') }, updateGuisize: () => {}, updateAnimationSpeed: () => {} },
  } as unknown as SettingEnv
  registerDisplayPageActions(press.registry, {
    logger: t.logger,
    getDatabase: () => mineDb,
    getLanguage: () => languageFor('en'),
    getEnv: () => env,
    catalogs: createSettingCatalogs(),
    assets: assets.asCardAssetStore(),
    applyColorScheme: () => { calls.push('applyColorScheme') },
    notificationPermission: {
      query: async () => { throw new Error('Permissions API 없음') },
      request: async () => 'denied',
    },
  })
  const render = async () => (await s.mine(s.props ?? {}, t.ctx)).html
  const original = mounted
  return {
    t, press, db, mineDb, render, calls, downloads, picks, original, assets,
    // 양쪽이 같은 파일을 고르게 한다(원본은 파일 선택창에, 이쪽은 pickFiles 에)
    pickNext(name: string, data: Uint8Array) {
      queueFileChoice(name, data)
      queued.push({ name, data })
    },
    check: async (fields: string[] = []) => {
      sortOriginalClasses(original.host)
      expect(formatDiffs(diffMounted(original.host, sortMineClasses(await render())))).toBe('')
      for (const f of fields) {
        expect(plain(mineDb[f]), `DB.${f}`).toEqual(plain(db[f]))
      }
    },
    async pressBoth(target: PressTarget, o: { event?: string, mineEvent?: string, nth?: number, value?: unknown, mineValue?: unknown } = {}) {
      pressOriginal(original, target, { event: o.event, nth: o.nth, value: o.value })
      await original.settle()
      await pressProject(press, await render(), target, { event: o.mineEvent ?? o.event, nth: o.nth, value: o.mineValue !== undefined ? o.mineValue : o.value })
      for (let i = 0; i < 6; i++) {
        await new Promise<void>((resolve) => setTimeout(resolve, 5))
      }
    },
  }
}

const textButton = (text: string) => (el: Element) => el.tagName === 'BUTTON' && (el.textContent ?? '').trim() === text
const titleButton = (title: string) => (el: Element) => el.tagName === 'BUTTON' && el.getAttribute('title') === title
const checkbox = (el: Element) => el.tagName === 'INPUT' && el.getAttribute('type') === 'checkbox'
const colorInput = (label: string) => (el: Element) => el.tagName === 'INPUT' && el.getAttribute('type') === 'color' && el.getAttribute('aria-label') === label

describe('ColorSchemeSelect', () => {
  const CS = { file: 'lib/Setting/Pages/Display/ColorSchemeSelect.svelte', mine: ColorSchemeSelect }
  it('기본 색 구성', async () => {
    const p = await setup({ ...CS, db: { colorSchemeName: 'default' } })
    await p.check()
  })
  it('색 구성 단추를 누르면 DB 의 색 구성이 같게 바뀐다', async () => {
    const p = await setup({ ...CS, db: { colorSchemeName: 'default' } })
    await p.pressBoth(titleButton('Cherry'))
    await p.check(['colorScheme', 'colorSchemeName'])
    await p.pressBoth(titleButton('Monokai Light'))
    await p.check(['colorScheme', 'colorSchemeName'])
  })
  it('Custom 을 누르면 사용자 지정 색 구성이 쓰인다', async () => {
    const p = await setup({ ...CS, db: { colorSchemeName: 'default' } })
    await p.pressBoth(titleButton('Custom'))
    await p.check(['colorScheme', 'colorSchemeName'])
  })
})

describe('CustomColorSchemeEditor', () => {
  const ED = { file: 'lib/Setting/Pages/Display/CustomColorSchemeEditor.svelte', mine: CustomColorSchemeEditor }
  it('색 구성이 custom 이 아니면 아무것도 그리지 않는다', async () => {
    const p = await setup({ ...ED, db: { colorSchemeName: 'default' } })
    await p.check()
  })
  it('custom 이면 편집 칸을 그린다', async () => {
    const p = await setup({ ...ED, db: { colorSchemeName: 'custom' } })
    await p.check()
  })
  it('밝기를 바꾸면 DB 의 색 구성이 같게 바뀐다', async () => {
    const p = await setup({ ...ED, db: { colorSchemeName: 'custom' } })
    await p.pressBoth((el) => el.tagName === 'SELECT', { event: 'change', value: 'light' })
    await p.check(['colorScheme', 'colorSchemeName', 'customColorScheme'])
  })
  it('색을 바꾸면 DB 의 색 구성이 같게 바뀐다', async () => {
    const p = await setup({ ...ED, db: { colorSchemeName: 'custom' } })
    await p.pressBoth(colorInput('Color 1'), { event: 'input', value: '#123456' })
    await p.check(['colorScheme', 'colorSchemeName', 'customColorScheme'])
  })
})

describe('CustomTextThemeEditor', () => {
  it.todo('원본 ColorInput 이 svelte-awesome-color-picker 를 불러오는데 parity 환경에 설치돼 있지 않아 원본을 mount 하지 못한다(src/view/Setting/Pages/Display/Display.test.ts 가 이쪽을 본다). 의도된 차이(AGENTS.md 바꾸는 기능 > 색 고르기 칸)')
})

// 체크 칸을 누른다: 원본은 click, 이쪽은 브라우저가 보내는 change(눌린 뒤의 체크 여부 next)
const flip = (next: boolean) => ({ event: 'click', mineEvent: 'change', mineValue: next })

describe('CustomBackgroundToggle', () => {
  const BG = { file: 'lib/Setting/Pages/Display/CustomBackgroundToggle.svelte', mine: CustomBackgroundToggle }
  it('꺼진 것과 켜진 것', async () => {
    const off = await setup({ ...BG, db: { customBackground: '' } })
    await off.check()
    mounted?.destroy()
    const on = await setup({ ...BG, db: { customBackground: 'assets/x.png' } })
    await on.check()
  })
  it('켜고 그림을 고르면 저장한 경로가 들어간다', async () => {
    const p = await setup({ ...BG, db: { customBackground: '' } })
    p.pickNext('bg.png', new Uint8Array([1, 2, 3, 4]))
    await p.pressBoth(checkbox, flip(true))
    await p.check(['customBackground'])
    expect(p.mineDb.customBackground).toMatch(/^assets\/.+\.png$/)
    expect(p.picks[0].accept).toEqual(['png', 'webp', 'gif'])
  })
  it('끄면 빈 글이 된다', async () => {
    const p = await setup({ ...BG, db: { customBackground: 'assets/x.png' } })
    await p.pressBoth(checkbox, flip(false))
    await p.check(['customBackground'])
    expect(p.mineDb.customBackground).toBe('')
  })
})

describe('NotificationToggle', () => {
  const NT = { file: 'lib/Setting/Pages/Display/NotificationToggle.svelte', mine: NotificationToggle }
  it('꺼진 것과 켜진 것', async () => {
    const off = await setup({ ...NT, db: { notification: false } })
    await off.check()
    mounted?.destroy()
    const on = await setup({ ...NT, db: { notification: true } })
    await on.check()
  })
  it('끄면 DB 가 꺼진다(권한 요청 없음)', async () => {
    const p = await setup({ ...NT, db: { notification: true } })
    await p.pressBoth(checkbox, flip(false))
    await p.check(['notification'])
    expect(p.mineDb.notification).toBe(false)
  })
})

describe('NullableTextColorToggle', () => {
  const props = { field: 'textScreenColor', labelKey: 'textBackgrounds', defaultColor: '#121212' }
  const NU = { file: 'lib/Setting/Pages/Display/NullableTextColorToggle.svelte', mine: NullableTextColorToggle, props }
  it('색이 없을 때와 있을 때', async () => {
    const none = await setup({ ...NU, db: { textScreenColor: null } })
    await none.check()
    mounted?.destroy()
    const some = await setup({ ...NU, db: { textScreenColor: '#abcdef' } })
    await some.check()
  })
  it('켜면 기본 색이 들어가고, 끄면 null 이 된다', async () => {
    const p = await setup({ ...NU, db: { textScreenColor: null } })
    await p.pressBoth(checkbox, flip(true))
    await p.check(['textScreenColor'])
    expect(p.mineDb.textScreenColor).toBe('#121212')
    await p.pressBoth(checkbox, flip(false))
    await p.check(['textScreenColor'])
    expect(p.mineDb.textScreenColor).toBeNull()
  })
  it('색을 바꾸면 DB 가 같게 바뀐다', async () => {
    const p = await setup({ ...NU, db: { textScreenColor: '#abcdef' } })
    await p.pressBoth((el) => el.tagName === 'INPUT' && el.getAttribute('type') === 'color', { event: 'input', value: '#010203' })
    await p.check(['textScreenColor'])
  })
  it('다른 칸(textScreenBorder)도 같다', async () => {
    const p = await setup({ ...NU, props: { field: 'textScreenBorder', labelKey: 'textScreenBorder', defaultColor: '#121212' }, db: { textScreenBorder: null } })
    await p.check()
    await p.pressBoth(checkbox, flip(true))
    await p.check(['textScreenBorder'])
  })
})
