// 화면의 원본 교차 확인: 설정의 플러그인 쪽(PluginSettings).
// 원본 .svelte 를 parity 의 DOM(happy-dom)에 mount 한 모습과 src/view/Setting/Pages/PluginSettings.ts 가 같은 상태로 만든 HTML 을 견준다.
// 원본은 전역 DB(DBState.db)를 고치고, 이쪽은 같은 값으로 복사한 별도의 DB 를 동작이 고친다. 조작마다 두 DB 의 해당 값과 그린 모습을 견준다.
// 바깥 세계는 가짜로 바꾼다: 알림창의 답, 파일 고르기(양쪽에 같은 파일), 새 판을 알아보는 네트워크(양쪽에 같은 응답), 설치되지 않은 패키지 tippy.js 는 쓰지 않는다.
// 견주기에서 맞춘 것
//  - 플러그인을 불러오고 내리는 일(loadPlugins)은 원본은 iframe 을 만드는 브라우저 일이라, 켜진 3.0 플러그인이 없는 조작에서만 원본 것을 그대로 돌린다. 이쪽은 부른 횟수를 센다.
// 견주지 못하는 것
//  - 3.0 플러그인 가져오기·갱신의 성공 경로: 원본은 가져온 뒤 loadPlugins 로 iframe 을 띄운다. 이쪽은 src/engine/plugin 의 시험과 이 폴더의 단위 시험이 본다. 여기서는 원본이 거절하는 2.0, 2.1 파일만 견준다.
//  - 핫 리로드(원본 developMode.ts 는 브라우저의 파일 선택 API 를 쓴다): 이쪽의 단위 시험이 본다.
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { PLUGIN_SETTINGS_ACTION as A, registerPluginSettingsActions } from '../src/app/actions/Setting/Pages/Plugin'
import { registerUiGuiActions } from '../src/app/actions/UI/GUI'
import { createPluginImporter } from '../src/engine/plugin/manifest/importPlugin'
import { createPluginUpdater } from '../src/engine/plugin/manifest/updatePlugin'
import { languageFor } from '../src/shared/lang'
import { PluginSettings } from '../src/view/Setting/Pages/PluginSettings'
import { prepareOriginalDb } from './helpers/originalDb'
import { queueFileChoice } from './helpers/ui'
import { RAW_STYLE, diffMounted, formatDiffs } from './helpers/viewCompare'
import { loadOriginalComponent, mountOriginal } from './helpers/viewOriginal'
import type { MountedOriginal } from './helpers/viewOriginal'
import { createProjectPress, pressOriginal, pressProject } from './helpers/viewPress'
import type { PressTarget } from './helpers/viewPress'
import { createProjectView } from './helpers/viewProject'

const NOW = 1_700_000_000_000
const en = languageFor('en')

let mounted: MountedOriginal | null = null

// happy-dom 의 <select> 는 querySelector(':checked') 가 고른 option 을 찾지 못한다(viewSettingWrapBasic.test.ts 와 같은 보정. 브라우저 환경의 결함 보정이고 원본 코드는 그대로이다).
const selectProto = (window as unknown as { HTMLSelectElement: { prototype: { querySelector: (selector: string) => Element | null, options: ArrayLike<Element>, selectedIndex: number } } }).HTMLSelectElement.prototype
const realQuerySelector = selectProto.querySelector

// 새 판을 알아보는 요청(원본 fetch)의 가짜 응답: 주소 끝이 version-2 이면 2.0.0, 아니면 오류
const fetchCalls: string[] = []
const fakeFetch = async (url: unknown) => {
  fetchCalls.push(String(url))
  if (String(url).includes('newer')) {
    return new Response('//@name Updatable\n//@version 2.0.0\n', { status: 200 })
  }
  return new Response('//@name Updatable\n//@version 1.0.0\n', { status: 200 })
}

beforeAll(() => {
  selectProto.querySelector = function (this: typeof selectProto, selector: string) {
    if (selector === ':checked') {
      return this.options[this.selectedIndex] ?? null
    }
    return realQuerySelector.call(this, selector)
  }
  vi.stubGlobal('fetch', fakeFetch)
})
afterAll(() => {
  vi.unstubAllGlobals()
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

const plugin = (name: string, extra: Record<string, unknown> = {}) => ({
  name, displayName: undefined, script: '', arguments: {}, realArg: {}, version: '3.0', customLink: [], argMeta: {}, enabled: true, ...extra,
})
const RICH = plugin('rich', {
  displayName: 'Rich Plugin',
  customLink: [{ link: 'https://example.com/doc', hoverText: '문서' }, { link: 'ftp://nope', hoverText: 'x' }, { link: 'http://example.com/b' }],
  arguments: {
    mode: ['fast', 'slow'], title: 'string', body: 'string', pick: 'string', level: 'int', flag: 'int', size: 'int', hidden_secret: 'string',
  },
  realArg: { mode: 'slow', title: 'T', body: '본문', pick: 'b', level: 3, flag: '1', size: 2, hidden_secret: 'x' },
  argMeta: {
    mode: { name: '모드', description: '속도를 고른다', divider: '' },
    title: { placeholder: '제목' },
    body: { textarea: '1', placeholder: '내용', divider: '글' },
    pick: { radio: 'A|a,B|b,C|c' },
    level: { placeholder: '단계' },
    flag: { checkbox: '1', name: '켜기' },
    size: { radio: 'Small|1,Mid|2,Big|3' },
  },
})
const PLUGINS = [
  RICH,
  plugin('old2', { version: 2, displayName: 'Old Two', arguments: { a: 'string' }, realArg: { a: 'x' } }),
  plugin('old21', { version: '2.1', enabled: false }),
  plugin('legacy1', { version: 1, arguments: { a: 'string' }, realArg: { a: 'x' } }),
  plugin('updatable', { updateURL: 'https://example.com/newer.js', versionOfPlugin: '1.0.0' }),
  plugin('uptodate', { updateURL: 'https://example.com/same.js', versionOfPlugin: '1.0.0' }),
]

async function setup(db: Record<string, unknown> = { plugins: plain(PLUGINS), currentPluginProvider: '' }) {
  const Original = await loadOriginalComponent('lib/Setting/Pages/PluginSettings.svelte')
  const original = await prepareOriginalDb({ language: 'en', zoomsize: 100, ...db })
  const stores = await import('src/ts/stores.svelte')
  stores.hotReloading.length = 0
  stores.hotReloading.push('rich')
  mounted = await mountOriginal(Original, {})
  const t = await createProjectView({ db: plain(original), now: NOW })
  t.session.stores.hotReloading.set(['rich'])
  const mineDb = t.db as any
  const press = createProjectPress(t)
  registerUiGuiActions(press.registry, { logger: t.logger })
  const queued: { name: string, data: Uint8Array }[] = []
  const env = { pickFiles: async () => queued.splice(0, 1) }
  const loadCalls: number[] = []
  const loadPlugins = async () => { loadCalls.push(1) }
  const importer = createPluginImporter({
    getDatabase: () => mineDb,
    setDatabaseLite: () => {},
    dialog: t.session.dialog,
    getLanguage: () => languageFor('en'),
    logger: t.logger,
    hotReloading: t.session.stores.hotReloading,
    loadPlugins,
  })
  const updater = createPluginUpdater({
    http: { fetchNative: async (url: string) => fakeFetch(url) as never },
    logger: t.logger,
    importPlugin: importer.importPlugin,
  })
  const actions = registerPluginSettingsActions(press.registry, {
    logger: t.logger,
    getDatabase: () => mineDb,
    getLanguage: () => languageFor('en'),
    getEnv: () => env,
    plugins: {
      importPluginFile: importer.importPluginFile,
      checkPluginUpdate: updater.checkPluginUpdate,
      updatePlugin: updater.updatePlugin,
      loadPlugins,
      hotReloadPluginFiles: async () => { throw new Error('시험이 쓰지 않는 것: hotReloadPluginFiles') },
    },
  })
  actions.attachEffects(t.session)
  // 설정 창이 열려 플러그인 쪽이 골라지면 이쪽은 업데이트를 확인한다(원본은 그릴 때 확인한다)
  t.session.stores.settingsOpen.set(true)
  t.session.stores.SettingsMenuIndex.set(4)
  for (let i = 0; i < 20; i++) {
    await new Promise<void>((resolve) => setTimeout(resolve, 5))
  }
  const render = async () => (await PluginSettings({}, t.ctx)).html
  const answer = async (value: string) => {
    stores.alertStore.set({ type: 'none', msg: value })
    t.session.stores.alertStore.set({ type: 'none', msg: value })
    await mounted!.settle()
    for (let i = 0; i < 6; i++) {
      await new Promise<void>((resolve) => setTimeout(resolve, 5))
    }
  }
  return {
    t, press, db: original, mineDb, render, original: mounted!, loadCalls, answer, stores,
    pickNext(name: string, data: Uint8Array) {
      queueFileChoice(name, data)
      queued.push({ name, data })
    },
    async check(fields: string[] = []) {
      sortOriginalClasses(mounted!.host)
      expect(formatDiffs(diffMounted(mounted!.host, sortMineClasses(await render())))).toBe('')
      for (const f of fields) {
        expect(plain(mineDb[f]), `DB.${f}`).toEqual(plain(original[f]))
      }
    },
    async pressBoth(target: PressTarget, o: { event?: string, nth?: number, value?: unknown, fields?: Record<string, unknown>, mineEvent?: string, mineValue?: unknown } = {}) {
      pressOriginal(mounted!, target, { event: o.event, nth: o.nth, value: o.value, fields: o.fields })
      await mounted!.settle()
      await pressProject(press, await render(), target, { event: o.mineEvent ?? o.event, nth: o.nth, value: o.mineValue ?? o.value, fields: o.fields })
      for (let i = 0; i < 6; i++) {
        await new Promise<void>((resolve) => setTimeout(resolve, 5))
      }
    },
    async originalAlert() {
      const { get } = await import('svelte/store')
      return get(stores.alertStore) as { type: string, msg: string }
    },
  }
}

// 플러그인 줄(머리 div)의 단추. 줄은 이름으로 가리고, n 은 머리 안의 단추 순서(경고, 업데이트, 켜기·끄기, 지우기가 있는 것만 센다).
const head = (name: string) => (el: Element) => el.getAttribute('role') === 'button' && (el.querySelector('.font-bold span')?.textContent ?? '') === name
const headButton = (name: string, which: 'power' | 'remove' | 'warn' | 'update') => (el: Element) => {
  if (el.tagName !== 'BUTTON' || el.parentElement?.getAttribute('role') !== 'button' || (el.parentElement.querySelector('.font-bold span')?.textContent ?? '') !== name) {
    return false
  }
  const buttons = Array.from(el.parentElement.querySelectorAll(':scope > button'))
  const at = buttons.indexOf(el)
  if (which === 'remove') {
    return at === buttons.length - 1
  }
  if (which === 'power') {
    return at === buttons.length - 2
  }
  return which === 'warn' ? el.classList.contains('text-yellow-400') : el.classList.contains('text-green-400')
}
const bottomButton = (n: number) => (el: Element) => el.tagName === 'BUTTON' && !!el.parentElement?.classList.contains('gap-2') && !!el.parentElement.classList.contains('mt-2') && Array.from(el.parentElement.children).indexOf(el) === n
const input = (type: string) => (el: Element) => el.tagName === 'INPUT' && (el as HTMLInputElement).type === type

describe('PluginSettings 그리기', () => {
  it('플러그인이 없으면 안내 글', async () => {
    const p = await setup({ plugins: [] })
    await p.check()
  })
  it('여러 개(펼치기 전): 이름, Hot 표시, 링크, 경고, 새 판 단추, 켜기·끄기', async () => {
    const p = await setup()
    await p.check()
    // 새 판 단추가 실제로 그려졌는지(둘 다 없어서 같아지는 것을 막는다)
    expect(p.original.host.querySelectorAll('button.text-green-400').length).toBe(1)
    expect(p.original.host.textContent).toContain('Hot')
    expect(fetchCalls.some((u) => u.includes('newer'))).toBe(true)
  })
  it('펼치기: 인자 칸들(선택, 글, 글칸, 라디오, 숫자, 체크, 숫자 라디오). hidden_ 로 시작하는 인자는 없다', async () => {
    const p = await setup()
    await p.pressBoth(head('Rich Plugin'))
    await p.check()
    expect(p.original.host.textContent).not.toContain('hidden_secret')
    await p.pressBoth(head('Old Two'))
    await p.check()
    await p.pressBoth(head('legacy1'))
    await p.check()
  })
})

describe('PluginSettings 조작', () => {
  it('줄을 누르면 인자 칸이 펴지고 접힌다(안쪽 단추를 눌러도 줄의 동작이 같이 돈다)', async () => {
    const p = await setup()
    await p.pressBoth(head('Rich Plugin'))
    await p.check()
    await p.pressBoth(head('Rich Plugin'))
    await p.check()
    // 켜기·끄기 단추의 클릭은 줄로 올라가 펴기도 같이 한다
    await p.pressBoth(headButton('legacy1', 'power'))
    await p.check(['plugins'])
    expect(p.mineDb.plugins[3].enabled).toBe(false)
    expect(p.loadCalls.length).toBe(1)
  })
  it('경고 단추는 V2 경고를 마크다운 알림으로 띄운다', async () => {
    const p = await setup()
    await p.pressBoth(headButton('Old Two', 'warn'))
    const original = await p.originalAlert()
    expect(original.msg).toBe(en.pluginV2Warning)
    expect(p.t.session.stores.alertStore.get()).toMatchObject({ type: original.type, msg: original.msg })
  })
  it('지우기: 확인하면 지우고(쓰던 공급자였으면 비운다), 거절하면 그대로', async () => {
    const p = await setup({ plugins: plain(PLUGINS), currentPluginProvider: 'legacy1' })
    await p.pressBoth(headButton('legacy1', 'remove'))
    await p.answer('no')
    await p.check(['plugins', 'currentPluginProvider'])
    expect(p.mineDb.plugins.length).toBe(6)
    await p.pressBoth(headButton('legacy1', 'remove'))
    await p.answer('yes')
    await p.check(['plugins', 'currentPluginProvider'])
    expect(p.mineDb.plugins.length).toBe(5)
    expect(p.mineDb.currentPluginProvider).toBe('')
    expect(p.loadCalls.length).toBe(1)
  })
  it('새 판 단추: 거절하면 아무 일도 없다', async () => {
    const p = await setup()
    await p.pressBoth(headButton('updatable', 'update'))
    const original = await p.originalAlert()
    expect(original.msg).toBe(en.pluginUpdateFoundInstallIt)
    expect(p.t.session.stores.alertStore.get()).toMatchObject({ type: original.type, msg: original.msg })
    await p.answer('no')
    await p.check(['plugins'])
  })
  it('인자 칸을 고친다: 선택, 글, 글칸, 숫자', async () => {
    const p = await setup()
    await p.pressBoth(head('Rich Plugin'))
    await p.pressBoth((el) => el.tagName === 'SELECT', { event: 'change', value: 'fast' })
    await p.check(['plugins'])
    await p.pressBoth(input('text'), { event: 'input', nth: 0, value: '새 제목' })
    await p.check(['plugins'])
    // 글칸은 입력 12번마다(최적화) 또는 칸을 벗어날 때(change) 값을 부모에 준다
    await p.pressBoth((el) => el.tagName === 'TEXTAREA', { event: 'change', nth: 0, value: '새 본문' })
    await p.check(['plugins'])
    await p.pressBoth(input('number'), { event: 'input', nth: 0, value: '7' })
    await p.check(['plugins'])
    expect(p.mineDb.plugins[0].realArg).toMatchObject({ mode: 'fast', title: '새 제목', body: '새 본문', level: 7 })
  })
  it('체크와 라디오: 체크는 \'1\'·\'0\' 글, 글 라디오는 글, 숫자 라디오는 숫자', async () => {
    const p = await setup()
    await p.pressBoth(head('Rich Plugin'))
    const boxes = (el: Element) => el.tagName === 'INPUT' && (el as HTMLInputElement).type === 'checkbox'
    // 보이는 체크 칸: 글 라디오 셋(A, B, C), 체크 하나(켜기), 숫자 라디오 셋
    await p.pressBoth(boxes, { nth: 0, event: 'click', mineEvent: 'change', mineValue: true })
    await p.check(['plugins'])
    await p.pressBoth(boxes, { nth: 3, event: 'click', mineEvent: 'change', mineValue: false })
    await p.check(['plugins'])
    await p.pressBoth(boxes, { nth: 6, event: 'click', mineEvent: 'change', mineValue: true })
    await p.check(['plugins'])
    expect(p.mineDb.plugins[0].realArg).toMatchObject({ pick: 'a', flag: '0', size: 3 })
  })
})

describe('PluginSettings 가져오기', () => {
  const file = (text: string) => new TextEncoder().encode(text)
  it('API 2.0 플러그인은 거절한다(원본과 같은 오류 글)', async () => {
    const p = await setup({ plugins: [] })
    p.pickNext('old.js', file('//@name oldone\n//@api 2.0\nconsole.log(1)\n'))
    await p.pressBoth(bottomButton(0))
    const original = await p.originalAlert()
    expect(original.type).toBe('error')
    expect(p.t.session.stores.alertStore.get()).toMatchObject({ type: original.type, msg: original.msg })
    await p.check(['plugins'])
    expect(p.mineDb.plugins).toEqual([])
  })
  it('API 2.1 플러그인도 거절한다', async () => {
    const p = await setup({ plugins: [] })
    p.pickNext('old.js', file('//@name oldone\n//@api 2.1\nconsole.log(1)\n'))
    await p.pressBoth(bottomButton(0))
    const original = await p.originalAlert()
    expect(original.type).toBe('error')
    expect(p.t.session.stores.alertStore.get()).toMatchObject({ type: original.type, msg: original.msg })
    expect(p.mineDb.plugins).toEqual([])
  })
  it('코드 단추: 템플릿 내려받기와 취소는 아무 일도 없다(원본은 <a> 만 만든다)', async () => {
    const p = await setup()
    await p.pressBoth(bottomButton(1))
    await p.answer('1')
    await p.check(['plugins'])
    await p.pressBoth(bottomButton(1))
    await p.answer('2')
    await p.check(['plugins'])
  })
})
