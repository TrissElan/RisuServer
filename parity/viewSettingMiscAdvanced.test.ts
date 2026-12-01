// 화면의 원본 교차 확인: 설정의 고급(Advanced/ 의 네 컴포넌트)과 언어(Language/ 의 번역 프리셋) 쪽.
// 원본 .svelte 를 parity 의 DOM(happy-dom)에 mount 한 모습과 src/view/Setting/Pages/ 의 같은 컴포넌트가 같은 상태로 만든 HTML 을 견준다.
// 원본은 전역 DB(DBState.db)를 고치고, 이쪽은 같은 값으로 복사한 별도의 DB 를 동작이 고친다. 조작마다 두 DB 의 해당 값과 그린 모습을 견준다.
// 바깥 세계는 가짜로 바꾼다: 알림창의 답(양쪽 알림 스토어에 같은 답을 넣는다), 파일 고르기(양쪽에 같은 파일을 준다), 내려받기(양쪽이 받은 파일을 견준다), 클립보드.
// CustomModelsSettings 의 button 안 button 은 이쪽이 중첩 요소(risu-el)로 낸다. viewCompare 는 브라우저가 바꾼 뒤와 같게 data-tag 의 태그로 본다.
// 알려진 차이
//  - 내려받는 번역 프리셋 파일은 압축 머리 시각과 암호화 난수가 달라 바이트가 다르다. 두 파일을 같은 방식(decodeTranslatorPresetFile)으로 풀어 내용을 견준다.
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { registerAdvancedPageActions } from '../src/app/actions/Setting/Pages/Advanced'
import { registerLanguagePageActions } from '../src/app/actions/Setting/Pages/Language'
import { registerAccordionActions } from '../src/app/actions/UI/AccordionActions'
import { registerUiGuiActions } from '../src/app/actions/UI/GUI'
import { decodeTranslatorPresetFile } from '../src/formats/translatorPreset/translatorPresetFile'
import { languageFor } from '../src/shared/lang'
import { BanCharacterSetSettings } from '../src/view/Setting/Pages/Advanced/BanCharacterSetSettings'
import { CustomModelsSettings } from '../src/view/Setting/Pages/Advanced/CustomModelsSettings'
import { CustomSidebarConfigButton } from '../src/view/Setting/Pages/Advanced/CustomSidebarConfigButton'
import { SettingsExportButtons } from '../src/view/Setting/Pages/Advanced/SettingsExportButtons'
import { TranslatorPresetSettings } from '../src/view/Setting/Pages/Language/TranslatorPresetSettings'
import type { Html } from '../src/view/core'
import { parityIds } from './helpers/ids'
import { prepareOriginalDb } from './helpers/originalDb'
import { queueFileChoice, takeDownloads } from './helpers/ui'
import { RAW_STYLE, diffMounted, formatDiffs } from './helpers/viewCompare'
import { loadOriginalComponent, mountOriginal } from './helpers/viewOriginal'
import type { MountedOriginal } from './helpers/viewOriginal'
import { createProjectPress, pressOriginal, pressProject } from './helpers/viewPress'
import type { PressTarget } from './helpers/viewPress'
import { createProjectView } from './helpers/viewProject'

const NOW = 1_700_000_000_000
const en = languageFor('en')

let mounted: MountedOriginal | null = null

const selectProto = (window as unknown as { HTMLSelectElement: { prototype: { querySelector: (selector: string) => Element | null, options: ArrayLike<Element>, selectedIndex: number } } }).HTMLSelectElement.prototype
const realQuerySelector = selectProto.querySelector

beforeAll(() => {
  selectProto.querySelector = function (this: typeof selectProto, selector: string) {
    return selector === ':checked' ? (this.options[this.selectedIndex] ?? null) : realQuerySelector.call(this, selector)
  }
  Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => {} }, configurable: true })
})
afterAll(() => {
  selectProto.querySelector = realQuerySelector
  delete (navigator as unknown as Record<string, unknown>).clipboard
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
  host.querySelectorAll('.segmented-indicator').forEach((el) => el.removeAttribute('style'))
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
  // 원본 호출 근거가 되는 바깥 값
  protocol?: string
}

async function setup(s: Setup) {
  const Original = await loadOriginalComponent(s.file)
  parityIds.reset()
  const db = await prepareOriginalDb({ language: 'en', zoomsize: 100, hotkeys: [], ...s.db })
  mounted = await mountOriginal(Original, s.props ?? {})
  const clientLanguage = navigator.language
  const t = await createProjectView({
    db: plain(db), now: NOW,
    client: { screenWidth: 1280, screenHeight: 800, language: clientLanguage, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone },
  })
  const mineDb = t.db as any
  const press = createProjectPress(t)
  registerUiGuiActions(press.registry, { logger: t.logger })
  registerAccordionActions(press.registry, { logger: t.logger })
  const queued: { name: string, data: Uint8Array }[] = []
  const downloads: { name: string, data: Uint8Array }[] = []
  const originalCopied: string[] = []
  const copied: string[] = []
  ;(navigator.clipboard as unknown as { writeText: (text: string) => Promise<void> }).writeText = async (text: string) => { originalCopied.push(text) }
  const env = {
    pickFiles: async () => queued.splice(0, 1),
    downloadFile: async (f: { name: string, data: Uint8Array }) => { downloads.push(f) },
    copyText: async (text: string) => { copied.push(text) },
  }
  const api = await import('src/ts/globalApi.svelte')
  const parityIdsLocal = { uuid: () => parityIds.next() }
  registerAdvancedPageActions(press.registry, {
    getDatabase: () => mineDb,
    getLanguage: () => languageFor('en'),
    ids: parityIdsLocal,
    getEnv: () => env,
    getFetchLogs: () => api.getFetchLogs() as never,
    protocolOf: () => location.protocol,
  })
  registerLanguagePageActions(press.registry, {
    logger: t.logger,
    getDatabase: () => mineDb,
    getLanguage: () => languageFor('en'),
    clock: t.clock,
    getEnv: () => env,
  })
  const render = async () => (await s.mine(s.props ?? {}, t.ctx)).html
  const original = mounted
  return {
    t, press, db, mineDb, render, original, downloads, originalCopied, copied,
    pickNext(name: string, data: Uint8Array) {
      queueFileChoice(name, data)
      queued.push({ name, data })
    },
    async check(fields: string[] = [], normalize?: (host: Element) => void) {
      sortOriginalClasses(original.host)
      normalize?.(original.host)
      expect(formatDiffs(diffMounted(original.host, sortMineClasses(await render())))).toBe('')
      for (const f of fields) {
        expect(plain(mineDb[f]), `DB.${f}`).toEqual(plain(db[f]))
      }
    },
    async pressBoth(target: PressTarget, o: { event?: string, nth?: number, value?: unknown, resetIds?: boolean } = {}) {
      pressOriginal(original, target, { event: o.event, nth: o.nth, value: o.value })
      await original.settle()
      // 양쪽이 같은 식별자 차례를 쓰므로(원본 v4 와 이쪽 ids 가 한 순서 표를 나눈다) 이쪽을 누르기 전에 되감는다
      if (o.resetIds) {
        parityIds.reset()
      }
      await pressProject(press, await render(), target, { event: o.event, nth: o.nth, value: o.value })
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

describe('BanCharacterSetSettings', () => {
  const BAN = { file: 'lib/Setting/Pages/Advanced/BanCharacterSetSettings.svelte', mine: BanCharacterSetSettings }
  it('접힌 모습', async () => {
    const p = await setup({ ...BAN, db: { banCharacterset: ['Hani'] } })
    await p.check()
  })
  it('펼치면 단추들이 나오고, 누르면 목록에 넣고 뺀다', async () => {
    const p = await setup({ ...BAN, db: { banCharacterset: ['Hani'] } })
    await p.pressBoth(textButton(en.banCharacterset))
    await p.check()
    await p.pressBoth(textButton('Latin (ABC)'))
    await p.check(['banCharacterset'])
    expect(p.mineDb.banCharacterset).toEqual(['Hani', 'Latn'])
    await p.pressBoth(textButton('Han (汉漢)'))
    await p.check(['banCharacterset'])
    expect(p.mineDb.banCharacterset).toEqual(['Latn'])
  })
})

describe('CustomSidebarConfigButton', () => {
  it('그린 모습과 누른 뒤의 열린 창 상태', async () => {
    const p = await setup({ file: 'lib/Setting/Pages/Advanced/CustomSidebarConfigButton.svelte', mine: CustomSidebarConfigButton })
    await p.check()
    const stores = await import('src/ts/stores.svelte')
    expect(stores.customSideBarConfigDialogStore.open).toBe(false)
    await p.pressBoth(textButton(en.customSidebarConfig))
    expect(stores.customSideBarConfigDialogStore.open).toBe(true)
    expect(p.t.session.stores.customSideBarConfigDialogStore.open).toBe(true)
    stores.customSideBarConfigDialogStore.open = false
  })
})

describe('SettingsExportButtons', () => {
  const EXPORT = { file: 'lib/Setting/Pages/Advanced/SettingsExportButtons.svelte', mine: SettingsExportButtons }
  it('그린 모습', async () => {
    const p = await setup({ ...EXPORT })
    await p.check()
  })
  it('요청 기록 보기: 기록이 없을 때와 있을 때 같은 글을 보인다', async () => {
    const p = await setup({ ...EXPORT })
    await p.pressBoth(textButton(en.ShowLog))
    const none = await p.originalAlert()
    expect(none.type).toBe('markdown')
    expect(p.t.session.stores.alertStore.get()).toEqual(none)
    const api = await import('src/ts/globalApi.svelte')
    api.addFetchLog({ body: { a: 1 }, headers: { h: 'x' }, response: 'resp', success: true, url: 'https://example.test/x' } as never)
    api.addFetchLog({ body: 'text body', headers: {}, response: { ok: false }, success: false, url: 'https://example.test/y' } as never)
    p.t.session.stores.alertStore.set({ type: 'none', msg: '' })
    await p.pressBoth(textButton(en.ShowLog))
    const some = await p.originalAlert()
    expect(some.msg).toContain('https://example.test/y')
    expect(p.t.session.stores.alertStore.get()).toEqual(some)
  })
  it('통계 보기', async () => {
    const p = await setup({ ...EXPORT, db: { statics: { messages: 12, imports: 3 } } })
    await p.pressBoth(textButton('Show Statistics'))
    const original = await p.originalAlert()
    expect(original.msg).toContain('| messages | 12 |')
    expect(p.t.session.stores.alertStore.get()).toEqual(original)
  })
  it('버그 보고용 설정 내보내기: 내려받는 파일이 같다', async () => {
    const p = await setup({ ...EXPORT, db: { aiModel: 'gpt4o', temperature: 80, hotkeys: [{ key: 'a', action: 'reroll' }] } })
    await p.pressBoth(textButton('Export Settings for Bug Report'))
    const fromOriginal = await takeDownloads()
    expect(fromOriginal.length).toBe(1)
    expect(p.downloads.length).toBe(1)
    expect(p.downloads[0].name).toBe(fromOriginal[0].name)
    expect(fromOriginal[0].name).toBe('risuai-settings-report.json')
    const original = JSON.parse(new TextDecoder().decode(fromOriginal[0].data))
    const mine = JSON.parse(new TextDecoder().decode(p.downloads[0].data))
    // 이쪽 시험용 DB 틀(createTestView)이 usePlainFetch 를 더 채워 넣는다. 원본 DB 에는 없는 칸이다.
    delete mine.usePlainFetch
    expect(mine).toEqual(original)
    expect(Object.keys(mine)).not.toContain('characters')
    expect(mine.meta).toEqual({ isTauri: false, isNodeServer: true, protocol: 'http:' })
    // 내려받은 글은 들여쓰기 두 칸이고, 클립보드에는 내려받은 것과 같은 글이 들어간다(JSON.stringify(db, null, 2)).
    expect(JSON.stringify(mine, null, 2)).toBe(JSON.stringify(original, null, 2))
    expect(p.originalCopied).toEqual([new TextDecoder().decode(fromOriginal[0].data)])
    expect(p.copied).toEqual([new TextDecoder().decode(p.downloads[0].data)])
  })
})

const MODELS = [
  { id: 'xcustom:::aaa', internalId: 'gpt-x', url: 'https://a.test/v1', tokenizer: 1, format: 0, key: 'k1', name: 'Model A', params: 'temperature=0.7', flags: [0, 8] },
  { id: 'xcustom:::bbb', internalId: '', url: '', tokenizer: 0, format: 2, key: '', name: '', flags: [] },
]
// 원본은 BUTTON, 이쪽은 중첩 요소 규약의 RISU-EL(data-tag=button)인 머리 단추.
const modelHeader = (name: string) => (el: Element) =>
  (el.tagName === 'BUTTON' || (el.tagName === 'RISU-EL' && el.getAttribute('data-tag') === 'button')) &&
  el.querySelector('span.text-left')?.textContent === name

describe('CustomModelsSettings', () => {
  const CM = { file: 'lib/Setting/Pages/Advanced/CustomModelsSettings.svelte', mine: CustomModelsSettings }
  it('모델이 없을 때(접은 칸과 펼친 칸)', async () => {
    const p = await setup({ ...CM, db: { customModels: [] } })
    await p.check()
    await p.pressBoth(textButton(en.customModels))
    await p.check()
  })
  it('모델이 둘 있을 때 접힌 목록', async () => {
    const p = await setup({ ...CM, props: { noAccordion: true }, db: { customModels: plain(MODELS) } })
    await p.check([])
  })
  it('모델을 펼치면 칸들이 나온다', async () => {
    const p = await setup({ ...CM, props: { noAccordion: true }, db: { customModels: plain(MODELS) } })
    await p.pressBoth(modelHeader('Model A'))
    await p.check([])
  })
  it('추가: 빈 모델이 목록 끝에 들어간다', async () => {
    const p = await setup({ ...CM, props: { noAccordion: true }, db: { customModels: plain(MODELS) } })
    await p.pressBoth((el) => el.tagName === 'BUTTON' && el.className.includes('justify-center'), { resetIds: true })
    await p.check(['customModels'])
    expect(p.mineDb.customModels.length).toBe(3)
  })
})

// 아이콘만 든 안쪽 단추(머리 단추는 안쪽 단추를 품으므로 뺀다)
const iconButton = (name: string) => (el: Element) => el.tagName === 'BUTTON' && el.querySelector('button') === null && el.innerHTML.includes(`lucide-${name}`)
const textInputs = (el: Element) => el.tagName === 'INPUT' && (el.getAttribute('type') ?? 'text') === 'text'
const selects = (el: Element) => el.tagName === 'SELECT'
const textareas = (el: Element) => el.tagName === 'TEXTAREA'

describe('CustomModelsSettings: 조작', () => {
  const CM = { file: 'lib/Setting/Pages/Advanced/CustomModelsSettings.svelte', mine: CustomModelsSettings, props: { noAccordion: true } }
  it('아래로, 위로, 지우기', async () => {
    const p = await setup({ ...CM, db: { customModels: plain(MODELS) } })
    await p.pressBoth(iconButton('arrow-down'), { nth: 0 })
    await p.check(['customModels'])
    expect(p.mineDb.customModels.map((m: any) => m.id)).toEqual(['xcustom:::bbb', 'xcustom:::aaa'])
    await p.pressBoth(iconButton('arrow-up'), { nth: 1 })
    await p.check(['customModels'])
    expect(p.mineDb.customModels.map((m: any) => m.id)).toEqual(['xcustom:::aaa', 'xcustom:::bbb'])
    await p.pressBoth(iconButton('arrow-up'), { nth: 0 })
    await p.check(['customModels'])
    await p.pressBoth(iconButton('trash'), { nth: 0 })
    await p.check(['customModels'])
    expect(p.mineDb.customModels.map((m: any) => m.id)).toEqual(['xcustom:::bbb'])
  })
  it('펼친 모델의 입력 칸: 이름, 요청 모델, 주소, 키, 추가 매개변수, 토크나이저, 형식', async () => {
    const p = await setup({ ...CM, db: { customModels: plain(MODELS) } })
    await p.pressBoth(modelHeader('Model A'))
    await p.pressBoth(textInputs, { nth: 0, event: 'input', value: 'Renamed' })
    await p.pressBoth(textInputs, { nth: 1, event: 'input', value: 'gpt-y' })
    await p.pressBoth(textInputs, { nth: 2, event: 'input', value: 'https://b.test' })
    await p.pressBoth(textInputs, { nth: 3, event: 'input', value: 'secret' })
    await p.pressBoth(textareas, { nth: 0, event: 'input', value: 'max_tokens=10' })
    await p.pressBoth(textareas, { nth: 0, event: 'change', value: 'max_tokens=10' })
    await p.pressBoth(selects, { nth: 0, event: 'change', value: '6' })
    await p.pressBoth(selects, { nth: 1, event: 'change', value: '18' })
    await p.check(['customModels'])
    expect(p.mineDb.customModels[0]).toMatchObject({ name: 'Renamed', internalId: 'gpt-y', url: 'https://b.test', key: 'secret', params: 'max_tokens=10', tokenizer: 6, format: 18 })
  })
  it('플래그 단추: 더하고 뺀다', async () => {
    const p = await setup({ ...CM, db: { customModels: plain(MODELS) } })
    await p.pressBoth(modelHeader('Model A'))
    await p.pressBoth(textButton(en.flags))
    await p.check([])
    await p.pressBoth(textButton('hasImageOutput'))
    await p.pressBoth(textButton('hasImageInput'))
    await p.check(['customModels'])
    expect(p.mineDb.customModels[0].flags).toEqual([8, 1])
  })
})

const PRESETS = [
  { name: 'Default', prompt: 'p0 {{slot}}', maxResponse: 500 },
  { name: 'Second', prompt: 'p1', maxResponse: 100 },
]
// 번역 프리셋 줄의 단추(왼쪽부터 0: 더하기, 1: 이름, 2: 지우기, 3: 내려받기, 4: 가져오기)
const presetButton = (index: number) => (el: Element) => el.tagName === 'BUTTON' && el.className.includes('cursor-pointer') && Array.from(el.parentElement!.children).filter((c) => c.tagName === 'BUTTON').indexOf(el) === index

describe('TranslatorPresetSettings', () => {
  const TP = { file: 'lib/Setting/Pages/Language/TranslatorPresetSettings.svelte', mine: TranslatorPresetSettings }
  const seed = { translatorPresets: plain(PRESETS), translatorPresetId: 0, translatorPrompt: 'p0 {{slot}}', translatorMaxResponse: 500 }
  const fields = ['translatorPresets', 'translatorPresetId', 'translatorPrompt', 'translatorMaxResponse']
  it('그린 모습(첫째, 둘째 고름)', async () => {
    const p = await setup({ ...TP, db: seed })
    await p.check()
    mounted?.destroy()
    const q = await setup({ ...TP, db: { ...seed, translatorPresetId: 1, translatorPrompt: 'p1', translatorMaxResponse: 100 } })
    await q.check()
  })
  it('프리셋을 고른다', async () => {
    const p = await setup({ ...TP, db: seed })
    await p.pressBoth(selects, { event: 'change', value: '1' })
    await p.check(fields)
    expect(p.mineDb.translatorPresetId).toBe(1)
  })
  it('응답 크기와 프롬프트를 고치면 지금 프리셋과 옛 칸에 함께 쓴다', async () => {
    const p = await setup({ ...TP, db: seed })
    await p.pressBoth((el) => el.tagName === 'INPUT' && el.getAttribute('type') === 'number', { event: 'input', value: '300' })
    await p.pressBoth(textareas, { nth: 0, event: 'input', value: 'new {{slot}}' })
    await p.pressBoth(textareas, { nth: 0, event: 'change', value: 'new {{slot}}' })
    await p.check(fields)
    expect(p.mineDb.translatorPresets[0]).toMatchObject({ maxResponse: 300, prompt: 'new {{slot}}' })
    expect(p.mineDb.translatorMaxResponse).toBe(300)
  })
  it('더한다', async () => {
    const p = await setup({ ...TP, db: seed })
    await p.pressBoth(presetButton(0))
    await p.check(fields)
    expect(p.mineDb.translatorPresets.length).toBe(3)
    expect(p.mineDb.translatorPresetId).toBe(2)
  })
  it('이름을 바꾼다(입력창에 새 이름)', async () => {
    const p = await setup({ ...TP, db: seed })
    await p.pressBoth(presetButton(1))
    const asked = await p.originalAlert()
    expect(asked.type).toBe('input')
    expect(asked.msg).toBe('Enter new name for Default')
    expect(p.t.session.stores.alertStore.get()).toMatchObject({ type: 'input', msg: 'Enter new name for Default' })
    await p.answer('Renamed')
    await p.check(fields)
    expect(p.mineDb.translatorPresets[0].name).toBe('Renamed')
  })
  it('이름을 비워 두면 그대로이다', async () => {
    const p = await setup({ ...TP, db: seed })
    await p.pressBoth(presetButton(1))
    await p.answer('  ')
    await p.check(fields)
    expect(p.mineDb.translatorPresets[0].name).toBe('Default')
  })
  it('지운다(확인 yes), 아니라고 하면 그대로, 하나뿐이면 지울 수 없다', async () => {
    const p = await setup({ ...TP, db: seed })
    await p.pressBoth(presetButton(2))
    expect((await p.originalAlert()).msg).toBe(`${en.removeConfirm}Default`)
    await p.answer('no')
    await p.check(fields)
    expect(p.mineDb.translatorPresets.length).toBe(2)
    await p.pressBoth(presetButton(2))
    await p.answer('yes')
    await p.check(fields)
    expect(p.mineDb.translatorPresets.map((x: any) => x.name)).toEqual(['Second'])
    await p.pressBoth(presetButton(2))
    expect((await p.originalAlert()).type).toBe('error')
    expect(p.t.session.stores.alertStore.get()).toMatchObject({ type: 'error', msg: 'There must be at least one preset.' })
  })
  it('내려받고 다시 가져온다', async () => {
    const p = await setup({ ...TP, db: seed })
    await p.pressBoth(presetButton(3))
    const fromOriginal = await takeDownloads()
    expect(fromOriginal.length).toBe(1)
    expect(p.downloads.length).toBe(1)
    expect(p.downloads[0].name).toBe(fromOriginal[0].name)
    expect(await decodeTranslatorPresetFile(p.downloads[0].data)).toEqual(await decodeTranslatorPresetFile(fromOriginal[0].data))
    expect(p.t.session.stores.alertStore.get()).toEqual(await p.originalAlert())
    expect((await p.originalAlert()).msg).toBe(en.successExport)
    p.pickNext(fromOriginal[0].name, fromOriginal[0].data)
    await p.pressBoth(presetButton(4))
    await p.check(fields)
    expect(p.mineDb.translatorPresets.length).toBe(3)
    expect(p.mineDb.translatorPresets[2]).toEqual({ name: 'Default', prompt: 'p0 {{slot}}', maxResponse: 500 })
  })
  it('깨진 파일을 가져오면 오류를 알린다', async () => {
    const p = await setup({ ...TP, db: seed })
    p.pickNext('bad.risutl', new Uint8Array([1, 2, 3]))
    await p.pressBoth(presetButton(4))
    await p.check(fields)
    const original = await p.originalAlert()
    expect(original.type).toBe('error')
    expect(p.t.session.stores.alertStore.get()).toEqual(original)
  })
})
