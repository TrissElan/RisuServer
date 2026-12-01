// 화면의 원본 교차 확인: 설정의 페르소나 쪽(PersonaSettings).
// 원본 .svelte 를 parity 의 DOM(happy-dom)에 mount 한 모습과 src/view/Setting/Pages/PersonaSettings 가 같은 상태로 만든 HTML 을 견준다.
// 원본은 전역 DB(DBState.db)를 고치고, 이쪽은 같은 값으로 복사한 별도의 DB 를 동작이 고친다. 조작마다 두 DB 의 해당 값과 그린 모습을 견준다.
// 바깥 세계는 가짜로 바꾼다: 알림창의 답(양쪽 알림 스토어에 같은 답을 넣는다), 파일 고르기(selectSingleFile 은 파일 입력 창이라 시험하지 않는다).
// 원본의 Sortable(끌어서 순서 바꾸기)은 sortablejs 가 DOM 을 직접 옮기는 일이라 견주지 않는다(대역으로 바꿨다). 서버판의 끌기 동작은 src 쪽 시험이 본다(PersonaSettings.ts 머리 주석).
// 아이콘 그림은 hideAllImages 를 켜서 원본 getCharImage 가 빈 글을 돌려주게 한다(blob 주소를 만드는 일은 happy-dom 에서 돌지 않는다).
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { registerPersonaSettingsActions } from '../src/app/actions/Setting/Pages/Persona'
import { registerUiGuiActions } from '../src/app/actions/UI/GUI'
import { PersonaSettings } from '../src/view/Setting/Pages/PersonaSettings'
import { prepareOriginalDb } from './helpers/originalDb'
import { diffMounted, formatDiffs } from './helpers/viewCompare'
import { loadOriginalComponent, mountOriginal } from './helpers/viewOriginal'
import type { MountedOriginal } from './helpers/viewOriginal'
import { createProjectPress, pressOriginal, pressProject } from './helpers/viewPress'
import type { PressTarget } from './helpers/viewPress'
import { createProjectView } from './helpers/viewProject'

const NOW = 1_700_000_000_000

let mounted: MountedOriginal | null = null
// 끌기 라이브러리 sortablejs 는 설치되어 있지 않다(바깥 세계). 원본 onMount 의 Sortable.create 가 돌도록 아무것도 하지 않는 대역으로 바꾼다.
beforeAll(async () => {
  vi.doMock('sortablejs/modular/sortable.core.esm.js', () => ({ default: { create: () => ({ destroy: () => {} }) } }))
  await loadOriginalComponent('lib/Setting/Pages/PersonaSettings.svelte')
})
afterEach(() => {
  mounted?.destroy()
  mounted = null
})

const plain = <T>(v: T): T => JSON.parse(JSON.stringify(v ?? null))

// class 속성 안의 순서는 화면에 영향이 없다(원본은 class:이름 지시문이 나중에 켜지면 끝에 붙인다). 견주기 전에 양쪽의 class 를 정렬한다.
function sortOriginalClasses(host: Element): void {
  for (const el of Array.from(host.querySelectorAll('[class]'))) {
    const value = el.getAttribute('class') ?? ''
    el.setAttribute('class', value.split(/\s+/).filter((c) => c !== '').sort().join(' '))
  }
}
const sortMineClasses = (htmlText: string) => htmlText.replace(/ class="([^"]*)"/g, (_m, c: string) => ` class="${c.split(/\s+/).filter((x) => x !== '').sort().join(' ')}"`)

// 원본 CheckInput 의 bind:check 는 부모의 값이 없을 때 false 를 되써 넣는다. 서버판은 그리는 중에 DB 를 쓰지 않는다. 값이 없는 것과 false 는 같으므로 false 를 없는 것으로 본다.
const comparable = (v: unknown): unknown => JSON.parse(JSON.stringify(v ?? null, (_k, value) => (value === false ? undefined : value)))

interface PersonaSeed { name: string, icon: string, personaPrompt: string, note?: string, largePortrait?: boolean, id?: string }

async function setup(opts: { personas: PersonaSeed[], selected: number, hideAllImages?: boolean }) {
  const Original = await loadOriginalComponent('lib/Setting/Pages/PersonaSettings.svelte')
  const sel = opts.personas[opts.selected]
  const db = await prepareOriginalDb({
    language: 'en', zoomsize: 100, hotkeys: [],
    personas: plain(opts.personas), selectedPersona: opts.selected,
    username: sel.name, userIcon: sel.icon, personaPrompt: sel.personaPrompt, userNote: sel.note ?? '',
    hideAllImages: opts.hideAllImages ?? true,
  })
  mounted = await mountOriginal(Original, {})

  const t = await createProjectView({ db: plain(db), now: NOW })
  const mineDb = t.db as any
  const press = createProjectPress(t)
  const registry = press.registry
  registerUiGuiActions(registry, { logger: t.logger })
  let idCounter = 0
  const picked: { name: string, data: Uint8Array }[] = []
  registerPersonaSettingsActions(registry, {
    logger: t.logger,
    getDatabase: () => mineDb,
    getLanguage: () => (t.ctx as any).language,
    ids: { uuid: () => `id-${++idCounter}` },
    assets: { saveAsset: async () => 'assets/x.png', readImage: async () => null },
    image: { reencodeImage: async (b: Uint8Array) => b, solidColorPng: async () => new Uint8Array([1]) },
    sleep: async () => {},
    pickFiles: async () => picked.splice(0),
    download: () => {},
  })
  // 이쪽만 목록 칸에 draggable="true" 를 단다(원본은 sortablejs 가 누르는 순간 붙였다 떼는 속성. PersonaSettings.ts 머리 주석). 견주기 전에 뗀다.
  const render = async () => (await PersonaSettings({}, t.ctx)).html.replace(/(<button data-risu-idx="[0-9]+"[^>]*?) draggable="true"/g, '$1')
  const original = mounted
  const pick = (d: any) => comparable({
    personas: (d.personas as any[]).map((p) => { const { id: _id, ...rest } = p; return rest }),
    selected: d.selectedPersona, username: d.username, personaPrompt: d.personaPrompt, userNote: d.userNote, userIcon: d.userIcon,
  })
  const api = {
    t, press, mineDb, db, render, picked,
    check: async () => {
      sortOriginalClasses(original.host)
      expect(formatDiffs(diffMounted(original.host, sortMineClasses(await render())))).toBe('')
      expect(pick(plain(mineDb))).toEqual(pick(plain(db)))
    },
    async pressBoth(target: PressTarget, o: { event?: string, mineEvent?: string, nth?: number, value?: unknown, mineValue?: unknown } = {}) {
      pressOriginal(original, target, { event: o.event, nth: o.nth, value: o.value })
      await original.settle()
      await pressProject(press, await render(), target, { event: o.mineEvent ?? o.event, nth: o.nth, value: o.mineValue !== undefined ? o.mineValue : o.value })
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
  }
  return api
}


const PERSONAS: PersonaSeed[] = [
  { name: 'Alice', icon: '', personaPrompt: 'A is <b>bold</b>', note: 'first' },
  { name: 'Bob', icon: 'assets/bob.png', personaPrompt: 'B is shy', note: '' },
  { name: 'Carol', icon: '', personaPrompt: 'C', largePortrait: true },
]

const isTag = (tag: string, type?: string) => (el: Element) => el.tagName === tag.toUpperCase() && (type === undefined || (el.getAttribute('type') ?? 'text') === type)
const textInput = isTag('input', 'text')
const checkbox = isTag('input', 'checkbox')
const textarea = isTag('textarea')
const idxButton = (i: number) => (el: Element) => el.tagName === 'BUTTON' && el.getAttribute('data-risu-idx') === String(i)
const textButton = (text: string) => (el: Element) => el.tagName === 'BUTTON' && (el.textContent ?? '').trim() === text
const addButton = (el: Element) => el.tagName === 'BUTTON' && el.className.includes('rounded-full')

describe('PersonaSettings: 그린 모습이 원본과 같다', () => {
  it('페르소나 하나', async () => {
    const p = await setup({ personas: [PERSONAS[0]], selected: 0 })
    await p.check()
  })
  it('여럿, 고른 것은 둘째(그림 있음)', async () => {
    const p = await setup({ personas: PERSONAS, selected: 1 })
    await p.check()
  })
  it('큰 그림 체크가 켜진 것을 골랐다', async () => {
    const p = await setup({ personas: PERSONAS, selected: 2 })
    await p.check()
  })
})

describe('PersonaSettings: 조작 뒤의 모습과 DB 가 원본과 같다', () => {
  it('목록의 페르소나를 누르면 바꾼다(지금 것은 저장된다)', async () => {
    const p = await setup({ personas: PERSONAS, selected: 0 })
    await p.pressBoth(textInput, { nth: 0, event: 'input', value: 'Alice 2' })
    await p.check()
    await p.pressBoth(idxButton(2))
    await p.check()
    expect(p.mineDb.selectedPersona).toBe(2)
    expect(p.mineDb.personas[0].name).toBe('Alice 2')
  })
  it('이름·메모·설명을 쓴다', async () => {
    const p = await setup({ personas: PERSONAS, selected: 0 })
    await p.pressBoth(textInput, { nth: 0, event: 'input', value: 'New Name' })
    await p.pressBoth(textInput, { nth: 1, event: 'input', value: 'New Note' })
    await p.pressBoth(textarea, { nth: 0, event: 'input', value: 'New prompt' })
    await p.pressBoth(textarea, { nth: 0, event: 'change', value: 'New prompt' })
    await p.check()
    expect(p.mineDb.username).toBe('New Name')
    expect(p.mineDb.userNote).toBe('New Note')
    expect(p.mineDb.personaPrompt).toBe('New prompt')
  })
  it('큰 그림 체크를 누른다', async () => {
    const p = await setup({ personas: PERSONAS, selected: 0 })
    await p.pressBoth(checkbox, { nth: 0, event: 'click', mineEvent: 'change', mineValue: true })
    await p.check()
    expect(p.mineDb.personas[0].largePortrait).toBe(true)
  })
  it('새로 만든다(알림창에서 첫째를 고른다)', async () => {
    const p = await setup({ personas: PERSONAS, selected: 1 })
    await p.pressBoth(addButton)
    await p.answer('0')
    await p.check()
    expect(p.mineDb.personas.length).toBe(4)
    expect(p.mineDb.selectedPersona).toBe(3)
  })
  it('지운다(확인 yes)', async () => {
    const p = await setup({ personas: PERSONAS, selected: 1 })
    await p.pressBoth(textButton('Remove'))
    await p.answer('yes')
    await p.check()
    expect(p.mineDb.personas.map((x: any) => x.name)).toEqual(['Alice', 'Carol'])
    expect(p.mineDb.selectedPersona).toBe(0)
  })
  it('지우기를 물었다가 아니라고 하면 그대로이다', async () => {
    const p = await setup({ personas: PERSONAS, selected: 1 })
    await p.pressBoth(textButton('Remove'))
    await p.answer('no')
    await p.check()
    expect(p.mineDb.personas.length).toBe(3)
  })
  it('하나뿐이면 지울 수 없다(묻지도 않는다)', async () => {
    const p = await setup({ personas: [PERSONAS[0]], selected: 0 })
    await p.pressBoth(textButton('Remove'))
    await p.check()
    expect(p.t.session.stores.alertStore.get().type).toBe('none')
  })
})

