// 화면의 원본 교차 확인: 설정의 모듈 쪽(ModuleSettings, ModuleMenu, ModuleChatMenu).
// 원본 .svelte 를 parity 의 DOM(happy-dom)에 mount 한 모습과 src/view/Setting/Pages/Module/ 의 같은 컴포넌트가 같은 상태로 만든 HTML 을 견준다.
// 원본은 전역 DB(DBState.db)를 고치고, 이쪽은 같은 값으로 복사한 별도의 DB 를 동작이 고친다. 조작마다 두 DB 의 해당 값과 그린 모습을 견준다.
// 바깥 세계는 가짜로 바꾼다: 알림창의 답, 파일 고르기(양쪽에 같은 파일), 내려받기(양쪽이 받은 파일을 견준다).
// 견주기에서 맞춘 것(원본 쪽을 고쳐서 견준다)
//  - 아직 옮겨지지 않은 자식(LoreBookList, RegexList, TriggerList)은 양쪽이 같은 '[이름]' 표시로 바꾼다.
//  - 도움말 말풍선(use:tooltip)은 이쪽이 브라우저 기본 title 로 대신하므로, 원본의 tippy.js 대역도 같은 title 을 단다.
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { registerModulePageActions } from '../src/app/actions/Setting/Pages/Module'
import { registerParentActions } from '../src/app/actions/core/parentActions.testkit'
import { registerUiGuiActions } from '../src/app/actions/UI/GUI'
import { languageFor } from '../src/shared/lang'
import { Html } from '../src/view/core'
import { ModuleChatMenu } from '../src/view/Setting/Pages/Module/ModuleChatMenu'
import { ModuleSettings } from '../src/view/Setting/Pages/Module/ModuleSettings'
import { MemoryAssetStore } from './helpers/assetStore'
import { installOriginalAssetStore, prepareOriginalDb } from './helpers/originalDb'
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
  // 자식 컴포넌트 대역(원본 쪽). 이쪽은 props(loreBookList, regexList, triggerList)로 같은 표시를 준다.
  // 설치되지 않은 패키지 tippy.js(use:tooltip 의 말풍선): 원본 tooltip 함수(reference/src/ts/gui/tooltip.ts)는 그대로 돌고, 말풍선을 그리는 패키지만 가짜다.
  // 이쪽은 브라우저 기본 title 로 대신하므로 대역도 원본의 content·갱신을 title 로 보이게 한다.
  vi.doMock('tippy.js', () => ({
    default: (node: Element, options: { content: string }) => {
      node.setAttribute('title', options.content)
      return {
        setContent(content: string) { node.setAttribute('title', content) },
        destroy() { node.removeAttribute('title') },
      }
    },
  }))
  vi.doMock('src/lib/SideBars/LoreBook/LoreBookList.svelte', () => stubComponent('LoreBookList'))
  vi.doMock('src/lib/SideBars/Scripts/RegexList.svelte', () => stubComponent('RegexList'))
  vi.doMock('src/lib/SideBars/Scripts/TriggerList.svelte', () => stubComponent('TriggerList'))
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
const lists = { loreBookList: stubHtml('LoreBookList'), regexList: stubHtml('RegexList'), triggerList: stubHtml('TriggerList') }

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

const mod = (id: string, name: string, extra: Record<string, unknown> = {}) => ({ id, name, description: `${name} 설명`, ...extra })
const MODULES = [
  mod('m-b', 'beta', { namespace: 'ns-b' }),
  mod('m-a', 'Alpha', { lorebook: [{ key: 'k', comment: 'c', content: 'x', mode: 'normal', insertorder: 100, alwaysActive: false, secondkey: '', selective: false }] }),
  mod('m-c', 'Gamma MCP', { mcp: { url: 'internal:dice' }, description: '' }),
  mod('m-d', 'delta', { regex: [{ comment: 'r', in: 'a', out: 'b', type: 'editinput' }], trigger: [], assets: [['pic.png', 'assets/pic.png', 'png'], ['sound.mp3', 'assets/sound.mp3', 'mp3']] }),
]

interface Setup {
  file: string
  mine: (props: any, ctx: any) => Promise<Html>
  props?: Record<string, unknown>
  mineProps?: Record<string, unknown>
  db?: Record<string, unknown>
  selectedCharID?: number
}

async function setup(s: Setup) {
  const Original = await loadOriginalComponent(s.file)
  const store = new MemoryAssetStore()
  for (const path of ['assets/pic.png', 'assets/sound.mp3']) {
    store.map.set(path, new Uint8Array([1, 2, 3]))
  }
  await installOriginalAssetStore(store)
  const db = await prepareOriginalDb({ language: 'en', zoomsize: 100, ...s.db })
  const stores = await import('src/ts/stores.svelte')
  stores.selectedCharID.set(s.selectedCharID ?? -1)
  stores.settingsOpen.set(false)
  stores.SettingsMenuIndex.set(-1)
  mounted = await mountOriginal(Original, s.props ?? {})
  const t = await createProjectView({ db: plain(db), now: NOW })
  t.session.stores.selectedCharID.set(s.selectedCharID ?? -1)
  const mineDb = t.db as any
  const press = createProjectPress(t)
  registerUiGuiActions(press.registry, { logger: t.logger })
  const queued: { name: string, data: Uint8Array }[] = []
  const downloads: { name: string, data: Uint8Array }[] = []
  let idCounter = 0
  const env = {
    pickFiles: async (_accept: string[], multiple?: 'multiple' | 'single') => queued.splice(0, multiple === 'multiple' ? queued.length : 1),
    downloadFile: async (f: { name: string, data: Uint8Array }) => { downloads.push(f) },
  }
  // 이쪽의 에셋 저장소는 원본 저장소의 복사본이다(경로 규칙이 같다)
  const mineAssets = store.clone().asCardAssetStore()
  const unused = (what: string) => () => { throw new Error(`시험이 쓰지 않는 것: ${what}`) }
  const cardDeps = {
    assets: { saveAsset: mineAssets.saveAsset },
    progress: { set: () => {} },
    prompts: { inputCardPassword: async () => '', confirmLowLevelAccess: async () => true },
    ids: { newId: () => `mine-${++idCounter}` },
    sleeper: { sleep: async () => {} },
  }
  registerModulePageActions(press.registry, {
    logger: t.logger,
    getDatabase: () => mineDb,
    getLanguage: () => languageFor('en'),
    ids: { uuid: () => `mine-${++idCounter}` },
    getEnv: () => env,
    saveAsset: mineAssets.saveAsset,
    cardImport: () => cardDeps as never,
    cardExport: () => ({ readImage: async () => null, compressImage: async (d: Uint8Array) => d, getNoneImage: unused('getNoneImage') }) as never,
    importMcpModule: async () => { throw new Error('아직 연결되지 않음: importMcpModule') },
  })
  const parent = registerParentActions(press.registry, ['close'])
  const render = async () => (await s.mine(s.mineProps ?? s.props ?? {}, t.ctx)).html
  const original = mounted
  const answer = async (value: string) => {
    const alert = await import('src/ts/stores.svelte')
    alert.alertStore.set({ type: 'none', msg: value })
    t.session.stores.alertStore.set({ type: 'none', msg: value })
    await original.settle()
    for (let i = 0; i < 6; i++) {
      await new Promise<void>((resolve) => setTimeout(resolve, 5))
    }
  }
  return {
    t, press, db, mineDb, render, original, downloads, parent, stores, answer,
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
    // mineEvent, mineValue: 이쪽에서만 다른 이벤트·값으로 누를 때(체크 칸은 원본이 click, 이쪽이 change 에 체크 여부)
    async pressBoth(target: PressTarget, o: { event?: string, nth?: number, value?: unknown, fields?: Record<string, unknown>, mineEvent?: string, mineValue?: unknown } = {}) {
      pressOriginal(original, target, { event: o.event, nth: o.nth, value: o.value, fields: o.fields })
      await original.settle()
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

const textButton = (text: string) => (el: Element) => el.tagName === 'BUTTON' && (el.textContent ?? '').trim() === text
// 이름이 name 인 줄(모듈 하나)의 단추 목록. 줄의 앞 단추부터 0 번.
const rowButton = (name: string, n: number) => (el: Element) => {
  if (el.tagName !== 'BUTTON' || !el.parentElement?.classList.contains('justify-end')) {
    return false
  }
  const row = el.parentElement?.parentElement
  return !!row && (row.querySelector('span.text-lg')?.textContent ?? '') === name && Array.from(el.parentElement!.children).indexOf(el) === n
}
// 채팅 모듈 창의 줄 단추(줄 이름은 class 없는 span)
const chatRowButton = (name: string) => (el: Element) => el.tagName === 'BUTTON' && !!el.parentElement?.classList.contains('justify-end') && el.parentElement.parentElement?.querySelector('span')?.textContent === name
const bottomButton = (n: number) => (el: Element) => el.tagName === 'BUTTON' && el.parentElement?.className.includes('flex mr-2 mt-4') === true && Array.from(el.parentElement.children).indexOf(el) === n

const MS = { file: 'lib/Setting/Pages/Module/ModuleSettings.svelte', mine: ModuleSettings, mineProps: { menu: lists } }

describe('ModuleSettings 목록', () => {
  it('모듈이 없으면 안내 글', async () => {
    const p = await setup({ ...MS, db: { modules: [], enabledModules: [] } })
    await p.check()
  })
  it('여러 개: 이름순, MCP 아이콘, 켜진 것, 이름공간으로 켜진 것, 설명 없음', async () => {
    const p = await setup({ ...MS, db: { modules: plain(MODULES), enabledModules: ['m-a'], moduleIntergration: 'x, ns-b' } })
    await p.check()
  })
  it('검색어로 거른다', async () => {
    const p = await setup({ ...MS, db: { modules: plain(MODULES), enabledModules: [] } })
    const input = (el: Element) => el.tagName === 'INPUT'
    await p.pressBoth(input, { event: 'input', value: 'ELT' })
    await p.check()
    await p.pressBoth(input, { event: 'input', value: 'zzz' })
    await p.check()
  })
})

describe('ModuleSettings 조작', () => {
  it('전역 켜기·끄기', async () => {
    const p = await setup({ ...MS, db: { modules: plain(MODULES), enabledModules: [] } })
    await p.pressBoth(rowButton('Alpha', 0))
    await p.check(['enabledModules'])
    await p.pressBoth(rowButton('beta', 0))
    await p.check(['enabledModules'])
    await p.pressBoth(rowButton('Alpha', 0))
    await p.check(['enabledModules'])
    expect(p.mineDb.enabledModules).toEqual(['m-b'])
  })
  it('캐릭터로 바꾸기 모드는 단추를 바꾸고, 켜기 단추는 그 모드를 끈다', async () => {
    const p = await setup({ ...MS, db: { modules: plain(MODULES), enabledModules: [] } })
    await p.pressBoth(bottomButton(1))
    await p.check()
    await p.pressBoth(bottomButton(1))
    await p.check()
    await p.pressBoth(bottomButton(1))
    await p.pressBoth(bottomButton(1))
    await p.check()
  })
  it('캐릭터로 바꾸기: 모듈 내용이 캐릭터가 되고 알린다. 캐릭터 순서도 맞춘다', async () => {
    const p = await setup({ ...MS, db: { modules: plain(MODULES), enabledModules: [], characters: [], characterOrder: [] } })
    await p.pressBoth(bottomButton(1))
    await p.pressBoth((el) => el.tagName === 'BUTTON' && el.parentElement?.classList.contains('justify-end') === true, { nth: 0 })
    expect(p.db.characters.length).toBe(1)
    expect(p.mineDb.characters.length).toBe(1)
    const pick = (c: any) => ({ name: c.name, creatorNotes: c.creatorNotes, globalLore: c.globalLore, customscript: c.customscript, triggerscript: c.triggerscript, lowLevelAccess: c.lowLevelAccess })
    expect(plain(pick(p.mineDb.characters[0]))).toEqual(plain(pick(p.db.characters[0])))
    expect(plain(p.mineDb.characterOrder).length).toBe(plain(p.db.characterOrder).length)
    const original = await p.originalAlert()
    expect(p.t.session.stores.alertStore.get()).toMatchObject({ type: original.type, msg: original.msg })
    expect(original.msg).toBe(en.successfullyConverted)
  })
  it('지우기: 확인하면 지우고(켜져 있던 것은 켜기 목록에서도), 거절하면 그대로', async () => {
    const p = await setup({ ...MS, db: { modules: plain(MODULES), enabledModules: ['m-a', 'm-b'] } })
    await p.pressBoth(rowButton('Alpha', 3))
    await p.answer('no')
    await p.check(['modules', 'enabledModules'])
    expect(p.mineDb.modules.length).toBe(4)
    await p.pressBoth(rowButton('Alpha', 3))
    await p.answer('yes')
    await p.check(['modules', 'enabledModules'])
    expect(p.mineDb.modules.map((m: any) => m.id)).toEqual(['m-b', 'm-c', 'm-d'])
    expect(p.mineDb.enabledModules).toEqual(['m-b'])
  })
  it('내려받기: RisuM(Legacy) 를 고르면 .risum 을 같은 바이트로 내려받고 알린다', async () => {
    const p = await setup({ ...MS, db: { modules: plain([MODULES[0], MODULES[1]]), enabledModules: [] } })
    await p.pressBoth(rowButton('Alpha', 1))
    await p.answer('1')
    const original = await takeDownloads()
    expect(original.length).toBe(1)
    expect(p.downloads.length).toBe(1)
    expect(p.downloads[0].name).toBe(original[0].name)
    expect(p.downloads[0].name).toBe('Alpha.risum')
    expect(Array.from(p.downloads[0].data)).toEqual(Array.from(original[0].data))
    expect((await p.originalAlert()).msg).toBe(en.successExport)
    expect(p.t.session.stores.alertStore.get()).toMatchObject({ type: 'normal', msg: en.successExport })
  })
  it('고치기 화면: 칸을 고치면 목록의 모듈이 바로 고쳐지고, 고치기 단추로 돌아온다', async () => {
    const p = await setup({ ...MS, db: { modules: plain(MODULES), enabledModules: [] } })
    await p.pressBoth(rowButton('beta', 2))
    await p.check()
    const nameInput = (el: Element) => el.tagName === 'INPUT' && el.parentElement?.querySelectorAll('input').length !== undefined
    await p.pressBoth(nameInput, { event: 'input', nth: 0, value: 'beta2' })
    await p.check(['modules'])
    await p.pressBoth(textButton(en.editModule))
    await p.check(['modules'])
    expect(p.mineDb.modules.find((m: any) => m.id === 'm-b').name).toBe('beta2')
  })
  it('고치기 화면: 이름이 비면 고치기 단추가 사라진다', async () => {
    const p = await setup({ ...MS, db: { modules: plain(MODULES), enabledModules: [] } })
    await p.pressBoth(rowButton('beta', 2))
    await p.pressBoth((el) => el.tagName === 'INPUT', { event: 'input', nth: 0, value: '' })
    await p.check(['modules'])
  })
  it('만들기: 빈 모듈이 목록에 들어가고 만들기 화면이 열린다. 닫기 단추로 돌아온다', async () => {
    const p = await setup({ ...MS, db: { modules: plain(MODULES), enabledModules: [] } })
    await p.pressBoth(bottomButton(0))
    // 새 모듈의 id 는 양쪽이 다르다(원본은 uuid, 이쪽은 시험의 식별자)
    expect(p.mineDb.modules.length).toBe(5)
    expect(p.db.modules.length).toBe(5)
    expect(plain(p.mineDb.modules.at(-1))).toMatchObject({ name: '', description: '' })
    await p.check()
    await p.pressBoth(textButton(en.close))
    await p.check()
  })
})

describe('ModuleSettings 가져오기', () => {
  const strip = (list: any[]) => plain(list).map((m: any) => ({ ...m, id: '#' }))
  it('JSON 로어북을 모듈로 가져온다', async () => {
    const p = await setup({ ...MS, db: { modules: plain([MODULES[0]]), enabledModules: [] } })
    const data = new TextEncoder().encode(JSON.stringify({ type: 'risu', ver: 1, data: [{ key: 'a', comment: 'lore', content: 'x', mode: 'normal', insertorder: 100, alwaysActive: false, secondkey: '', selective: false }] }))
    p.pickNext('lore.json', data)
    await p.pressBoth(bottomButton(3))
    expect(strip(p.mineDb.modules)).toEqual(strip(p.db.modules))
    expect(p.mineDb.modules.length).toBe(2)
    await p.check()
  })
  it('JSON 정규식을 모듈로 가져온다', async () => {
    const p = await setup({ ...MS, db: { modules: [], enabledModules: [] } })
    p.pickNext('r.json', new TextEncoder().encode(JSON.stringify({ type: 'regex', data: [{ comment: 'r', in: 'a', out: 'b', type: 'editinput' }], name: '정규식' })))
    await p.pressBoth(bottomButton(3))
    expect(strip(p.mineDb.modules)).toEqual(strip(p.db.modules))
    await p.check()
  })
  it('알아볼 수 없는 JSON 은 알림만 낸다', async () => {
    const p = await setup({ ...MS, db: { modules: [], enabledModules: [] } })
    p.pickNext('x.json', new TextEncoder().encode('{"hello":1}'))
    await p.pressBoth(bottomButton(3))
    const original = await p.originalAlert()
    expect(p.t.session.stores.alertStore.get()).toMatchObject({ type: original.type, msg: original.msg })
    expect(p.mineDb.modules).toEqual([])
    expect(p.db.modules).toEqual([])
  })
})

describe('ModuleMenu', () => {
  const edit = async (db: Record<string, unknown> = { modules: plain(MODULES), enabledModules: [] }, name = 'delta') => {
    const p = await setup({ ...MS, db })
    await p.pressBoth(rowButton(name, 2))
    return p
  }
  const tab = (label: string) => (el: Element) => el.tagName === 'BUTTON' && el.parentElement?.className.includes('overflow-x-auto') === true && (el.textContent ?? '').trim() === label
  // 아래 단추 줄(div.flex.mt-2)의 n 번째 단추. gap-2 가 있으면 정규식 쪽, 없으면 로어북 쪽 줄이다(class 는 정렬되어 있으므로 낱말로 본다).
  const iconBtn = (parentClass: string, n: number) => (el: Element) => {
    const words = parentClass.split(' ')
    return el.tagName === 'BUTTON' && !!el.parentElement && words.every((w) => el.parentElement!.classList.contains(w)) && el.parentElement.classList.contains('gap-2') === words.includes('gap-2') && Array.from(el.parentElement.children).indexOf(el) === n
  }

  it('기본 정보 칸들', async () => {
    const p = await edit()
    await p.check()
  })
  it('이름공간, 설명, 아이콘 숨기기, 사용자 정의 토글을 고친다', async () => {
    const p = await edit()
    const inputs = (el: Element) => el.tagName === 'INPUT' && (el as HTMLInputElement).type === 'text'
    await p.pressBoth(inputs, { event: 'input', nth: 1, value: '새 설명' })
    await p.pressBoth(inputs, { event: 'input', nth: 2, value: 'ns-new' })
    await p.pressBoth((el) => el.tagName === 'INPUT' && (el as HTMLInputElement).type === 'checkbox', { event: 'click', nth: 0, mineEvent: 'change', mineValue: true })
    await p.check(['modules'])
    expect(p.mineDb.modules.find((m: any) => m.id === 'm-d')).toMatchObject({ description: '새 설명', namespace: 'ns-new' })
  })
  it('로어북 쪽: 처음 열면 목록을 만들고, 로어북 더하기·폴더 더하기·내려받기', async () => {
    const p = await edit({ modules: plain([mod('m-x', 'plain')]), enabledModules: [] }, 'plain')
    await p.pressBoth(tab(en.loreBook))
    await p.check(['modules'])
    await p.pressBoth(iconBtn('text-textcolor2 mt-2 flex', 0))
    await p.check(['modules'])
    await p.pressBoth(iconBtn('text-textcolor2 mt-2 flex', 1))
    const original = await takeDownloads()
    expect(p.downloads.length).toBe(1)
    expect(p.downloads[0].name).toBe(original[0].name)
    expect(new TextDecoder().decode(p.downloads[0].data)).toBe(new TextDecoder().decode(original[0].data))
    expect(p.t.session.stores.alertStore.get()).toMatchObject({ type: 'normal', msg: en.successExport })
    expect((await p.originalAlert()).msg).toBe(en.successExport)
    // 폴더의 id 는 uuid 라 양쪽이 다르다
    await p.pressBoth(iconBtn('text-textcolor2 mt-2 flex', 2))
    expect(plain(p.mineDb.modules[0].lorebook.at(-1))).toMatchObject({ comment: 'New Folder', mode: 'folder' })
    expect(p.mineDb.modules[0].lorebook.at(-1).key.startsWith('\uf000folder:')).toBe(true)
    expect(p.db.modules[0].lorebook.at(-1).key.startsWith('\uf000folder:')).toBe(true)
  })
  it('로어북 가져오기: 고른 파일마다 목록 뒤에 덧붙인다', async () => {
    const p = await edit({ modules: plain([mod('m-x', 'plain')]), enabledModules: [] }, 'plain')
    await p.pressBoth(tab(en.loreBook))
    p.pickNext('a.json', new TextEncoder().encode(JSON.stringify({ type: 'risu', ver: 1, data: [{ key: 'q', comment: 'q', content: '', mode: 'normal', insertorder: 1, alwaysActive: false, secondkey: '', selective: false }] })))
    await p.pressBoth(iconBtn('text-textcolor2 mt-2 flex', 3))
    await p.check(['modules'])
    expect(p.mineDb.modules[0].lorebook.length).toBe(1)
  })
  it('정규식 쪽: 배경 HTML 칸, 더하기, 내려받기, 가져오기', async () => {
    const p = await edit()
    await p.pressBoth(tab(en.regexScript))
    await p.check(['modules'])
    await p.pressBoth(iconBtn('text-textcolor2 mt-2 flex gap-2', 0))
    await p.check(['modules'])
    await p.pressBoth(iconBtn('text-textcolor2 mt-2 flex gap-2', 1))
    const original = await takeDownloads()
    expect(p.downloads.length).toBe(1)
    expect(p.downloads[0].name).toBe(original[0].name)
    expect(new TextDecoder().decode(p.downloads[0].data)).toBe(new TextDecoder().decode(original[0].data))
    p.pickNext('r.json', new TextEncoder().encode(JSON.stringify({ type: 'regex', data: [{ comment: 'imp', in: 'i', out: 'o', type: 'editinput' }] })))
    await p.pressBoth(iconBtn('text-textcolor2 mt-2 flex gap-2', 2))
    await p.check(['modules'])
    expect(p.mineDb.modules.find((m: any) => m.id === 'm-d').regex.length).toBe(3)
  })
  it('트리거 쪽: 처음 열면 기본 트리거 둘을 만들고, 낮은 수준 접근 체크', async () => {
    const p = await edit({ modules: plain([mod('m-x', 'plain')]), enabledModules: [] }, 'plain')
    await p.pressBoth(tab(en.triggerScript))
    await p.check(['modules'])
    await p.pressBoth((el) => el.tagName === 'INPUT' && (el as HTMLInputElement).type === 'checkbox', { event: 'click', nth: 0, mineEvent: 'change', mineValue: true })
    await p.check(['modules'])
    expect(p.mineDb.modules[0].lowLevelAccess).toBe(true)
  })
  it('에셋 쪽: 목록, 이름 고치기, 지우기, 빈 목록', async () => {
    const p = await edit()
    await p.pressBoth(tab(en.additionalAssets))
    await p.check(['modules'])
    await p.pressBoth((el) => el.tagName === 'INPUT' && (el as HTMLInputElement).type === 'text', { event: 'input', nth: 1, value: 'renamed.mp3' })
    await p.check(['modules'])
    await p.pressBoth((el) => el.tagName === 'BUTTON' && el.parentElement?.tagName === 'TH' && el.parentElement.className.includes('w-10'), { nth: 2 })
    await p.check(['modules'])
    await p.pressBoth((el) => el.tagName === 'BUTTON' && el.parentElement?.tagName === 'TH' && el.parentElement.className.includes('w-10'), { nth: 1 })
    await p.check(['modules'])
    expect(p.mineDb.modules.find((m: any) => m.id === 'm-d').assets).toEqual([])
  })
  it('에셋 더하기: 고른 파일마다 저장하고 [이름, 경로, 확장자] 를 더한다', async () => {
    const p = await edit()
    await p.pressBoth(tab(en.additionalAssets))
    p.pickNext('New.PNG', new Uint8Array([4, 5, 6]))
    await p.pressBoth((el) => el.tagName === 'BUTTON' && el.parentElement?.tagName === 'TH' && el.parentElement.className.includes('w-10'), { nth: 0 })
    const mineAssets = p.mineDb.modules.find((m: any) => m.id === 'm-d').assets
    const originalAssets = p.db.modules.find((m: any) => m.id === 'm-d').assets
    expect(mineAssets.length).toBe(3)
    expect(plain(mineAssets)).toEqual(plain(originalAssets))
    expect(mineAssets[2][0]).toBe('New.PNG')
    expect(mineAssets[2][2]).toBe('png')
  })
  it('에셋 미리보기를 켜면 그림·소리 줄에 미리보기가 붙는다', async () => {
    const p = await edit({ modules: plain(MODULES), enabledModules: [], useAdditionalAssetsPreview: true })
    await p.pressBoth(tab(en.additionalAssets))
    await p.original.settle()
    // 원본에 미리보기가 실제로 그려졌는지 확인한다(둘 다 없어서 같아지는 것을 막는다)
    expect(p.original.host.querySelector('img')?.getAttribute('src')?.startsWith('data:image/png;base64,')).toBe(true)
    expect(p.original.host.querySelector('audio source')?.getAttribute('src')?.startsWith('data:image/png;base64,')).toBe(true)
    await p.check()
  })
})

describe('ModuleChatMenu', () => {
  const MC = { file: 'lib/Setting/Pages/Module/ModuleChatMenu.svelte', mine: ModuleChatMenu }
  const chars = () => [{ name: 'c', modules: ['m-b'], chatPage: 0, chats: [{ name: 'chat', message: [], note: '', localLore: [], modules: ['m-a'] }] }]
  const base = () => ({ modules: plain(MODULES), enabledModules: ['m-c'], characters: chars() })
  it('그린 모습: 켜진 것, 채팅에 켜진 것, 캐릭터에 켜진 것, 전역으로 켜진 것', async () => {
    const p = await setup({ ...MC, db: base(), selectedCharID: 0 })
    await p.check()
  })
  it('모듈이 없으면 안내 글, 검색', async () => {
    const empty = await setup({ ...MC, db: { ...base(), modules: [] }, selectedCharID: 0 })
    await empty.check()
    mounted?.destroy()
    mounted = null
    const p = await setup({ ...MC, db: base(), selectedCharID: 0 })
    await p.pressBoth((el) => el.tagName === 'INPUT', { event: 'input', value: 'alp' })
    await p.check()
  })
  it('채팅에 켜고 끈다(ReloadGUIPointer 가 오른다). 오른쪽 단추는 캐릭터에 켜고 끈다', async () => {
    const p = await setup({ ...MC, db: base(), selectedCharID: 0 })
    const stores = await import('src/ts/stores.svelte')
    const { get } = await import('svelte/store')
    const before = get(stores.ReloadGUIPointer)
    const mineBefore = p.t.session.stores.ReloadGUIPointer.get()
    const circle = (name: string) => chatRowButton(name)
    await p.pressBoth(circle('beta'))
    await p.check(['characters'])
    await p.pressBoth(circle('Alpha'))
    await p.check(['characters'])
    await p.pressBoth(circle('beta'), { event: 'contextmenu' })
    await p.check(['characters'])
    await p.pressBoth(circle('delta'), { event: 'contextmenu' })
    await p.check(['characters'])
    // 원본은 모듈 목록이 바뀔 때 moduleUpdate 가 포인터를 더 올린다(reference/src/ts/stores.svelte.ts:195-208). 이쪽은 그 일을 조립(createModuleUpdater)이 하므로 동작이 올린 것만 센다.
    expect(p.t.session.stores.ReloadGUIPointer.get() - mineBefore).toBe(4)
    expect(get(stores.ReloadGUIPointer) - before).toBeGreaterThanOrEqual(4)
    expect(p.mineDb.characters[0].chats[0].modules).toEqual(['m-b'])
    expect(p.mineDb.characters[0].modules).toEqual(['m-d'])
  })
  it('alertMode: 고르기 단추가 모듈 id 를 close 에 준다. 닫기·고치기 단추는 빈 글을 준다', async () => {
    const closed: unknown[] = []
    const p = await setup({ ...MC, db: base(), selectedCharID: 0, props: { alertMode: true, close: (v: string) => { closed.push(v) } }, mineProps: { alertMode: true, close: { name: 'test/Parent.svelte#close' } } })
    await p.check()
    await p.pressBoth(chatRowButton('Alpha'))
    await p.pressBoth((el) => el.tagName === 'BUTTON' && (el.textContent ?? '').trim() === en.edit)
    await p.pressBoth((el) => el.tagName === 'BUTTON' && el.className.includes('items-center') && !!el.parentElement?.classList.contains('justify-end'))
    expect(closed).toEqual(['m-a', '', ''])
    expect(p.parent.events.map((e) => e.input)).toEqual(closed)
    // '고치기' 단추는 설정 창을 모듈 쪽으로 연다
    const stores = await import('src/ts/stores.svelte')
    const { get } = await import('svelte/store')
    expect(get(stores.SettingsMenuIndex)).toBe(14)
    expect(get(stores.settingsOpen)).toBe(true)
    expect(p.t.session.stores.SettingsMenuIndex.get()).toBe(14)
    expect(p.t.session.stores.settingsOpen.get()).toBe(true)
  })
})
