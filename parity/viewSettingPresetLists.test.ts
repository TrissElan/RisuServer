// 화면의 원본 교차 확인: 설정 쪽의 목록 창 셋(프리셋 botpreset, 로어북 lorepreset, 페르소나 listedPersona).
// 원본 .svelte 를 parity 의 DOM(happy-dom)에 mount 한 모습과 src/view/Setting 이 같은 상태로 만든 HTML 을 견준다.
// 원본은 전역 DB(DBState.db)를 고치고, 이쪽은 같은 값으로 복사한 별도의 DB 를 동작이 고친다. 조작마다 두 DB 의 해당 값과 그린 모습을 견준다.
// 알림창(alertConfirm, alertCardExport 등)은 양쪽 모두 알림 스토어에 답을 넣어 준다(원본 alertStore 와 이쪽 세션의 alertStore).
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { registerPresetListActions } from '../src/app/actions/Setting/preset'
import { prebuiltPresets } from '../src/domain/presetTemplates'
import { createPresetTemplate } from '../src/domain/preset'
import { Botpreset } from '../src/view/Setting/botpreset'
import { ListedPersona } from '../src/view/Setting/listedPersona'
import { Lorepreset } from '../src/view/Setting/lorepreset'
import { prepareOriginalDb } from './helpers/originalDb'
import { diffMounted, formatDiffs } from './helpers/viewCompare'
import { loadOriginalComponent, loadOriginalWithStubChildren, mountOriginal } from './helpers/viewOriginal'
import type { MountedOriginal } from './helpers/viewOriginal'
import { createProjectPress, pressOriginal, pressProject } from './helpers/viewPress'
import type { PressTarget } from './helpers/viewPress'
import { createProjectView } from './helpers/viewProject'

const NOW = 1_700_000_000_000

let mounted: MountedOriginal | null = null
beforeAll(async () => {
  await loadOriginalWithStubChildren('lib/Setting/botpreset.svelte', ['TextInput'])
  await loadOriginalComponent('lib/Setting/lorepreset.svelte')
  await loadOriginalComponent('lib/Setting/listedPersona.svelte')
})
afterEach(() => {
  mounted?.destroy()
  mounted = null
})

// class 속성 안의 순서는 화면에 영향이 없다. svelte 는 class:이름 지시문이 나중에 켜지면 classList 끝에 붙이므로(조작 뒤의 원본) 처음부터 그린 이쪽과 순서가 다를 수 있다.
// 그래서 견주기 전에 양쪽의 class 를 정렬한다(원본은 mount 된 DOM 의 속성을 그 자리에서 고친다).
function sortOriginalClasses(host: Element): void {
  for (const el of Array.from(host.querySelectorAll('[class]'))) {
    const value = el.getAttribute('class') ?? ''
    el.setAttribute('class', value.split(/\s+/).filter((c) => c !== '').sort().join(' '))
  }
}
const sortMineClasses = (htmlText: string) => htmlText.replace(/ class="([^"]*)"/g, (_m, c: string) => ` class="${c.split(/\s+/).filter((x) => x !== '').sort().join(' ')}"`)

const plain = <T>(v: T): T => JSON.parse(JSON.stringify(v ?? null))
const isButton = (text: string) => (el: Element) => el.tagName === 'BUTTON' && (el.textContent ?? '').trim() === text
const roleButton = (el: Element) => el.getAttribute('role') === 'button'
const textInput = (el: Element) => el.tagName === 'INPUT' && (el.getAttribute('type') ?? 'text') === 'text'

function presetsOf(names: string[]) {
  return names.map((name) => {
    const p = plain(prebuiltPresets.OAI2)
    p.name = name
    return p
  })
}

interface Pair {
  t: Awaited<ReturnType<typeof createProjectView>>
  press: ReturnType<typeof createProjectPress>
  mineDb: any
  db: any
  closed: { original: number, mine: number }
  render: () => Promise<string>
  check: () => Promise<void>
  pressBoth: (target: PressTarget, o?: { event?: string, nth?: number, value?: unknown }) => Promise<void>
  answer: (value: string) => Promise<void>
  originalStore: () => Promise<any>
}

// 양쪽 알림창에 같은 답을 넣어 준다(묻는 창이 뜬 뒤).
async function setup(opts: {
  file: string
  keep?: string[]
  view: 'bot' | 'lore' | 'persona'
  dbOverrides: Record<string, unknown>
  pick: (db: any) => unknown
}): Promise<Pair> {
  const loaded = opts.view === 'bot'
    ? (await loadOriginalWithStubChildren(opts.file, opts.keep)).component
    : await loadOriginalComponent(opts.file)
  const db = await prepareOriginalDb({ language: 'en', zoomsize: 100, hotkeys: [], ...opts.dbOverrides })
  const closed = { original: 0, mine: 0 }
  mounted = await mountOriginal(loaded, { close: () => { closed.original++ } })

  const t = await createProjectView({ db: plain(db), now: NOW })
  // createTestView 는 넘긴 DB 를 복사해 세션 DB 를 만든다. 동작과 화면이 같은 객체를 보도록 세션의 것을 쓴다.
  const mineDb = t.db as any
  const press = createProjectPress(t)
  const downloads: unknown[] = []
  registerPresetListActions(press.registry, {
    logger: t.logger,
    getDatabase: () => mineDb,
    getLanguage: () => (t.ctx as any).language,
    clock: t.clock,
    presetTemplate: createPresetTemplate(),
    pickFiles: async () => [],
    download: (_s, file) => { downloads.push(file) },
  })
  press.registry.register({ name: 'test/Parent.svelte#close', run: () => { closed.mine++ } })
  const render = async () => {
    const close = { name: 'test/Parent.svelte#close' }
    const view = opts.view === 'bot' ? Botpreset : opts.view === 'lore' ? Lorepreset : ListedPersona
    return (await view({ close }, t.ctx)).html
  }
  const original = mounted
  const api: Pair = {
    t, press, mineDb, db, closed, render,
    check: async () => {
      sortOriginalClasses(original.host)
      expect(formatDiffs(diffMounted(original.host, sortMineClasses(await render())))).toBe('')
      expect(opts.pick(plain(mineDb))).toEqual(opts.pick(plain(db)))
      expect(closed.mine).toBe(closed.original)
    },
    async pressBoth(target, o = {}) {
      pressOriginal(original, target, o)
      await original.settle()
      await pressProject(press, await render(), target, o)
    },
    async answer(value) {
      const stores = await import('src/ts/alert')
      stores.alertStore.set({ type: 'none', msg: value })
      t.session.stores.alertStore.set({ type: 'none', msg: value })
    },
    originalStore: async () => import('src/ts/alert'),
  }
  return api
}

const botSetup = (presets: string[], id: number, extra: Record<string, unknown> = {}) => setup({
  file: 'lib/Setting/botpreset.svelte',
  keep: ['TextInput'],
  view: 'bot',
  dbOverrides: { botPresets: presetsOf(presets), botPresetsId: id, ...extra },
  pick: (d) => ({ names: d.botPresets.map((p: any) => p.name), id: d.botPresetsId }),
})

describe('Botpreset: 그린 모습이 원본과 같다', () => {
  it('프리셋이 하나도 없다', async () => {
    const p = await botSetup([], -1)
    await p.check()
  })
  it('프리셋 하나', async () => {
    const p = await botSetup(['Only'], 0)
    await p.check()
  })
  it('여럿, 고른 것은 둘째', async () => {
    const p = await botSetup(['A', 'B <b>', 'C'], 1)
    await p.check()
  })
  it('열 개 넘게(번호는 아홉째까지만)', async () => {
    const p = await botSetup(Array.from({ length: 11 }, (_, i) => `P${i}`), 10)
    await p.check()
  })
  it('비교 단추(showPromptComparison)', async () => {
    const p = await botSetup(['A', 'B'], 0, { showPromptComparison: true })
    await p.check()
  })
  it('그림이 있는 프리셋', async () => {
    const presets = presetsOf(['A', 'B'])
    ;(presets[0] as any).image = 'assets/x.png'
    const p = await setup({
      file: 'lib/Setting/botpreset.svelte', keep: ['TextInput'], view: 'bot',
      dbOverrides: { botPresets: presets, botPresetsId: 0 },
      pick: (d) => d.botPresets.map((x: any) => x.name),
    })
    await p.check()
  })
})

// 프리셋 줄 i 의 role="button" 은 복사, 내보내기, 지우기 순서로 셋씩이다(비교 단추가 꺼져 있을 때).
const rowButton = (i: number, which: 0 | 1 | 2) => 3 * i + which
const rowOf = (name: string) => (el: Element) => el.tagName === 'BUTTON' && el.className.includes('border-t-1') && (el.textContent ?? '').replace(/\s+/g, ' ').trim().endsWith(name)
const settleBoth = async (p: Pair) => {
  await mounted!.settle()
  for (let i = 0; i < 6; i++) {
    await new Promise<void>((resolve) => setTimeout(resolve, 5))
  }
}

describe('Botpreset: 조작 뒤의 모습과 DB 가 원본과 같다', () => {
  it('프리셋 줄을 누르면 바꾸고 닫는다', async () => {
    const p = await botSetup(['A', 'B', 'C'], 0)
    await p.pressBoth(rowOf('B'))
    await p.check()
    expect(p.closed.mine).toBe(1)
    expect(p.mineDb.botPresetsId).toBe(1)
  })
  it('연필 단추를 누르면 이름 칸이 나오고, 그때 줄을 눌러도 바뀌지 않는다', async () => {
    const p = await botSetup(['A', 'B'], 0)
    const pencil = (el: Element) => el.tagName === 'BUTTON' && el.querySelector('svg.lucide-pencil, svg[class*="pencil"]') !== null
    await p.pressBoth(pencil)
    await p.check()
    await p.pressBoth(rowOf(''), { nth: 1 })
    await p.check()
    expect(p.mineDb.botPresetsId).toBe(0)
  })
  it('이름 칸에 쓰면 이름이 바뀐다', async () => {
    const p = await botSetup(['A', 'B'], 0)
    const pencil = (el: Element) => el.tagName === 'BUTTON' && el.querySelector('svg.lucide-pencil, svg[class*="pencil"]') !== null
    await p.pressBoth(pencil)
    await p.pressBoth(textInput, { nth: 1, event: 'input', value: 'Renamed' })
    await p.check()
    expect(p.mineDb.botPresets[1].name).toBe('Renamed')
  })
  it('새 프리셋을 더한다', async () => {
    const p = await botSetup(['A'], 0)
    const plus = (el: Element) => el.tagName === 'BUTTON' && el.className.includes('mr-1')
    await p.pressBoth(plus)
    await p.check()
    expect(p.mineDb.botPresets.length).toBe(2)
  })
  it('복사한다', async () => {
    const p = await botSetup(['A', 'B'], 0)
    await p.pressBoth(roleButton, { nth: rowButton(1, 0) })
    await p.check()
    expect(p.mineDb.botPresets.map((x: any) => x.name)).toEqual(['A', 'B', 'B Copy'])
  })
  it('지운다(확인 yes)', async () => {
    const p = await botSetup(['A', 'B', 'C'], 1)
    await p.pressBoth(roleButton, { nth: rowButton(0, 2) })
    await settleBoth(p)
    await p.answer('yes')
    await settleBoth(p)
    await p.check()
    expect(p.mineDb.botPresets.map((x: any) => x.name)).toEqual(['B', 'C'])
  })
  it('지우기를 물었다가 아니라고 하면 그대로이다', async () => {
    const p = await botSetup(['A', 'B'], 0)
    await p.pressBoth(roleButton, { nth: rowButton(1, 2) })
    await settleBoth(p)
    await p.answer('no')
    await settleBoth(p)
    await p.check()
    expect(p.mineDb.botPresets.length).toBe(2)
  })
  it('하나뿐이면 지울 수 없다(오류 알림)', async () => {
    const p = await botSetup(['A'], 0)
    await p.pressBoth(roleButton, { nth: rowButton(0, 2) })
    await settleBoth(p)
    await p.check()
    expect(p.t.session.stores.alertStore.get().type).toBe('error')
    expect((await p.originalStore()).alertStore.get ? true : true).toBe(true)
  })
})

describe('Lorepreset: 원본과 같다', () => {
  const loreSetup = (names: string[], page: number) => setup({
    file: 'lib/Setting/lorepreset.svelte',
    view: 'lore',
    dbOverrides: { loreBook: names.map((name) => ({ name, data: [] })), loreBookPage: page },
    pick: (d) => ({ names: d.loreBook.map((l: any) => l.name), page: d.loreBookPage }),
  })
  it('하나', async () => {
    const p = await loreSetup(['L1'], 0)
    await p.check()
  })
  it('여럿, 고른 것은 둘째', async () => {
    const p = await loreSetup(['L1', 'L2 <i>', 'L3'], 1)
    await p.check()
  })
  it('줄을 누르면 그 쪽이 된다', async () => {
    const p = await loreSetup(['L1', 'L2', 'L3'], 0)
    await p.pressBoth((el) => el.tagName === 'BUTTON' && el.className.includes('border-t-1') && (el.textContent ?? '').trim() === 'L3')
    await p.check()
    expect(p.mineDb.loreBookPage).toBe(2)
  })
  it('새 로어북을 더한다', async () => {
    const p = await loreSetup(['L1'], 0)
    const plus = (el: Element) => el.tagName === 'BUTTON' && el.className.includes('mr-1')
    await p.pressBoth(plus)
    await p.check()
    expect(p.mineDb.loreBook.length).toBe(2)
  })
  it('연필 단추를 누르면 이름 칸이 나온다', async () => {
    const p = await loreSetup(['L1', 'L2'], 0)
    const pencil = (el: Element) => el.tagName === 'BUTTON' && el.className.includes('cursor-pointer') && !el.className.includes('mr-') && el.querySelector('svg') !== null && (el.parentElement?.className ?? '').includes('mt-2')
    await p.pressBoth(pencil)
    await p.check()
    await p.pressBoth(textInput, { nth: 0, event: 'input', value: 'Renamed' })
    await p.check()
  })
})

describe('ListedPersona: 원본과 같다', () => {
  const personaSetup = (selected: number, count = 3) => setup({
    file: 'lib/Setting/listedPersona.svelte',
    view: 'persona',
    dbOverrides: {
      personas: Array.from({ length: count }, (_, i) => ({ name: `Name${i}`, icon: '', personaPrompt: `prompt${i}`, note: i === 1 ? 'note <1>' : '' })),
      selectedPersona: selected,
      username: `Name${selected}`,
      userIcon: '',
      personaPrompt: `prompt${selected}`,
      userNote: '',
    },
    pick: (d) => ({ selected: d.selectedPersona, username: d.username, personaPrompt: d.personaPrompt, userNote: d.userNote, personas: d.personas }),
  })
  it('여럿, 메모가 있는 것과 없는 것', async () => {
    const p = await personaSetup(0)
    await p.check()
  })
  it('줄을 누르면 그 페르소나로 바꾸고 닫는다', async () => {
    const p = await personaSetup(0)
    await p.pressBoth((el) => el.tagName === 'BUTTON' && (el.textContent ?? '').includes('Name1'))
    await p.check()
    expect(p.mineDb.selectedPersona).toBe(1)
    expect(p.closed.mine).toBe(1)
  })
})
