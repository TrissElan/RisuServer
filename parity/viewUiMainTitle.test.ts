// 화면의 원본 교차 확인: Title 과 MainMenu.
// 원본 .svelte 를 parity 의 DOM(happy-dom)에 mount 한 모습과 src/view/UI 가 같은 상태로 만든 HTML 을 견준다.
// - Title: 원본이 컴포넌트가 만들어질 때 읽는 new Date() 는 날짜만 가짜로 정한다(vi 의 가짜 시계). 이쪽은 같은 시각을 Clock 에 넣는다.
//   난수는 양쪽 모두 0.5 로 정한다(원본은 Math.random 을, 이쪽은 RandomSource 를 쓴다). 미니게임의 700ms 반복은 원본은 가짜 시계로, 이쪽은 시험이 쥔 sleep 으로 한 번씩 보낸다.
//   원본 미니게임은 document.getElementById('minigame-div').clientWidth 를 읽는다(happy-dom 은 0). 이쪽은 산타 그림의 data-measure="#minigame-div" 로 브라우저가 재어 보내는 값(입력의 measures)으로 받는다.
// - MainMenu: 원본의 자식 Hub(허브 화면)와 RisuHubIcon 은 '[이름]' 표시만 그리는 대역으로 바꾼다(helpers/viewOriginal.ts). Title 은 원본 그대로 그린다.
//   이쪽은 아직 옮겨지지 않은 자식에서 notMoved(원본 import 이름)를 던지므로, 그 분기에서는 던진 이름이 원본이 그리는 대역 이름과 같은지로 견준다.
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerUiMainActions } from '../src/app/actions/UI'
import { NOT_MOVED_PREFIX } from '../src/view/core'
import { MainMenu } from '../src/view/UI/MainMenu'
import { Title } from '../src/view/UI/Title'
import { MemoryAssetStore } from './helpers/assetStore'
import { installOriginalAssetStore, prepareOriginalDb } from './helpers/originalDb'
import { RAW_STYLE, diffMounted, formatDiffs } from './helpers/viewCompare'
import { loadOriginalComponent, loadOriginalWithStubChildren, mountOriginal } from './helpers/viewOriginal'
import type { MountedOriginal } from './helpers/viewOriginal'
import { createProjectPress, pressOriginal, pressProject } from './helpers/viewPress'
import type { PressTarget } from './helpers/viewPress'
import { createProjectView } from './helpers/viewProject'

let mounted: MountedOriginal | null = null

beforeAll(async () => {
  await installOriginalAssetStore(new MemoryAssetStore())
  // 원본과 그 import 를 먼저 불러 둔다(첫 시험이 불러오기 시간으로 시험 제한을 넘기지 않게. 준비 단계의 제한은 더 길다).
  await loadOriginalComponent('lib/UI/Title.svelte')
})

beforeEach(() => {
  vi.spyOn(Math, 'random').mockReturnValue(0.5)
})

afterEach(async () => {
  mounted?.destroy()
  mounted = null
  vi.useRealTimers()
  vi.restoreAllMocks()
  const s = await import('src/ts/stores.svelte')
  s.OpenRealmStore.set(false)
})

// 이 프로세스의 지역 시각으로 정한 정오
const day = (month: number, date: number) => new Date(2026, month - 1, date, 12).getTime()

type View = Awaited<ReturnType<typeof createProjectView>>

interface PairOptions {
  now: number
  db?: Record<string, unknown>
  props?: Record<string, unknown>
  component?: unknown
  // 이쪽 sleep(미니게임의 700ms 기다림). 주지 않으면 끝나지 않는다.
  sleep?: (ms: number) => Promise<void>
}

async function pair(file: string, view: (t: View) => Promise<{ html: string }>, opts: PairOptions) {
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] })
  vi.setSystemTime(opts.now)
  const Original = opts.component ?? (await loadOriginalComponent(file))
  const db = await prepareOriginalDb({ language: 'en', zoomsize: 100, hotkeys: [], ...opts.db })
  mounted = await mountOriginal(Original, opts.props ?? {})
  const t = await createProjectView({ db, now: opts.now })
  const press = createProjectPress(t)
  registerUiMainActions(press.registry, { logger: t.logger, getDatabase: () => t.db as never, random: { random: () => 0.5 }, sleep: opts.sleep ?? (() => new Promise<void>(() => {})) })
  const original = mounted
  let pressed = false
  return {
    t,
    press,
    diff: async () => {
      // 원본 svelte 는 style: 지시문의 첫 그리기를 el.style.cssText 에 넣고(viewCompare.ts 규칙 9 가 그 글을 기록해 견준다) 값이 바뀔 때는 style.setProperty 로 고친다.
      // 기록은 첫 글에 머물러 바뀐 값을 가리지 못하므로, 누른 뒤에는 기록을 지우고 요소의 지금 style 속성으로 견준다(parity/viewUiGuiSelect.test.ts 의 같은 처리).
      if (pressed) {
        for (const el of Array.from(original.host.querySelectorAll('*'))) {
          delete (el as unknown as Record<symbol, unknown>)[RAW_STYLE]
        }
      }
      return formatDiffs(diffMounted(original.host, (await view(t)).html))
    },
    async pressBoth(target: PressTarget, mine: { value?: unknown, nth?: number } = {}) {
      pressed = true
      pressOriginal(original, target, { nth: mine.nth })
      await original.settle()
      await pressProject(press, (await view(t)).html, target, mine)
    },
  }
}

// 브라우저가 data-measure="#minigame-div" 로 보내는 입력. happy-dom 은 요소의 크기가 모두 0 이다.
const minigameInput = {
  value: null,
  measures: {
    '#minigame-div': {
      clientWidth: 0, clientHeight: 0, scrollWidth: 0, scrollHeight: 0, scrollTop: 0, scrollLeft: 0, offsetWidth: 0, offsetHeight: 0, offsetTop: 0, offsetLeft: 0,
      left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0,
    },
  },
}

describe('Title: 원본과 같다', () => {
  const cases: [string, number, string][] = [
    ['보통 날', day(3, 5), 'en'],
    ['크리스마스 첫날(12월 19일)', day(12, 19), 'en'],
    ['크리스마스(12월 25일)', day(12, 25), 'en'],
    ['크리스마스 다음 날(12월 26일)', day(12, 26), 'en'],
    ['새해(1월 1일)', day(1, 1), 'en'],
    ['새해 마지막(1월 3일)', day(1, 3), 'en'],
    ['새해 다음 날(1월 4일)', day(1, 4), 'en'],
    ['만우절(4월 1일)', day(4, 1), 'en'],
    ['기념일(4월 13일)', day(4, 13), 'en'],
    ['핼러윈(10월 31일)', day(10, 31), 'en'],
    ['추석(9월 16일, ko)', day(9, 16), 'ko'],
    ['중추절(9월 16일, zh)', day(9, 16), 'zh'],
    ['중추절(9월 16일, zh-Hant)', day(9, 16), 'zh-Hant'],
    ['9월 16일, en', day(9, 16), 'en'],
  ]
  for (const [name, now, language] of cases) {
    it(name, async () => {
      const p = await pair('lib/UI/Title.svelte', (t) => Title({}, t.ctx), { now, db: { language } })
      expect(await p.diff()).toBe('')
    })
  }

  it('기념일 글의 연도와 서수(2026년은 3rd, 2024년은 1st)', async () => {
    for (const year of [2024, 2025, 2026, 2033, 2034]) {
      const now = new Date(year, 3, 13, 12).getTime()
      const p = await pair('lib/UI/Title.svelte', (t) => Title({}, t.ctx), { now })
      expect(await p.diff()).toBe('')
      mounted!.destroy()
      mounted = null
    }
  })

  const santa = (el: Element) => el.tagName === 'IMG' && el.getAttribute('alt') === 'santa'

  it('산타 그림을 누를 때마다 위치가 바뀌고, 다섯 번째에 그림이 사라지고 미니게임 칸이 나온다', async () => {
    const p = await pair('lib/UI/Title.svelte', (t) => Title({}, t.ctx), { now: day(12, 20) })
    expect(await p.diff()).toBe('')
    for (let i = 1; i <= 5; i++) {
      await p.pressBoth(santa)
      expect(await p.diff()).toBe('')
    }
    expect(mounted!.html()).toContain('minigame-div')
  })

  it('미니게임: 시작, 점수 올리기, 시간 줄어듦, 끝, 다시 시작 준비', async () => {
    const ticks: (() => void)[] = []
    const p = await pair('lib/UI/Title.svelte', (t) => Title({}, t.ctx), { now: day(12, 20), sleep: () => new Promise<void>((resolve) => { ticks.push(resolve) }) })
    for (let i = 0; i < 5; i++) {
      await p.pressBoth(santa)
    }
    expect(await p.diff()).toBe('')
    const step = async (times: number) => {
      for (let i = 0; i < times; i++) {
        vi.advanceTimersByTime(700)
        ticks.shift()?.()
        await new Promise<void>((resolve) => setTimeout(resolve, 0))
      }
      await mounted!.settle()
    }
    // 산타 그림은 #minigame-div 를 재어 보내고, 동작이 게임이 끝날 때까지 이어지므로 응답을 기다리지 않는다
    const santaHtml = (await Title({}, p.t.ctx)).html
    expect(santaHtml).toContain('data-measure="#minigame-div"')
    expect(santaHtml).toContain(' data-detach')
    // 시작(time 20, score 1)
    await p.pressBoth(santa, { value: minigameInput })
    expect(await p.diff()).toBe('')
    // 두 번 더 누르면 점수가 오른다
    await p.pressBoth(santa, { value: minigameInput })
    await p.pressBoth(santa, { value: minigameInput })
    expect(await p.diff()).toBe('')
    expect(mounted!.html()).toContain('Score: 3')
    await step(3)
    expect(await p.diff()).toBe('')
    expect(mounted!.html()).toContain('Time: 17')
    await step(17)
    expect(await p.diff()).toBe('')
    expect(mounted!.html()).toContain('Time: 0')
    // 끝난 뒤 한 번 누르면 시간이 20 으로, 산타가 처음 자리로 돌아온다(시작은 하지 않는다)
    await p.pressBoth(santa, { value: minigameInput })
    expect(await p.diff()).toBe('')
    expect(mounted!.html()).toContain('Time: 20')
  })
})

describe('MainMenu: 원본과 같다', () => {
  let Original: unknown

  beforeAll(async () => {
    const loaded = await loadOriginalWithStubChildren('lib/UI/MainMenu.svelte', ['Title'])
    Original = loaded.component
    expect(loaded.stubbed.sort()).toEqual(['Hub', 'RisuHubIcon'])
  })

  const opts = { now: day(3, 5), db: { hideRealm: true } }

  it('허브를 숨기면 안내 글이 나온다(OpenRealmStore 거짓)', async () => {
    const p = await pair('lib/UI/MainMenu.svelte', (t) => MainMenu({}, t.ctx), { ...opts, component: Original })
    expect(await p.diff()).toBe('')
  })

  it('Get More 를 누르면 허브 화면으로 바뀐다(이쪽은 Hub 를 아직 옮기지 못해 던진다), 화살표를 누르면 돌아온다', async () => {
    const s = await import('src/ts/stores.svelte')
    const p = await pair('lib/UI/MainMenu.svelte', (t) => MainMenu({}, t.ctx), { ...opts, component: Original })
    pressOriginal(mounted!, 'Get More')
    await mounted!.settle()
    await pressProject(p.press, (await MainMenu({}, p.t.ctx)).html, 'Get More')
    let originalOpen = false
    s.OpenRealmStore.subscribe((v) => { originalOpen = v })()
    expect([originalOpen, p.t.session.stores.OpenRealmStore.get()]).toEqual([true, true])
    // 원본은 Hub 대역을 그린다. 이쪽은 같은 이름으로 던진다.
    expect(mounted!.html()).toContain('data-parity-stub="Hub"')
    await expect(MainMenu({}, p.t.ctx)).rejects.toThrow(NOT_MOVED_PREFIX + 'Hub')
    // 돌아가는 화살표는 허브 화면 위쪽의 단추이다(이쪽은 그 화면을 그리지 못해 동작을 직접 보낸다)
    pressOriginal(mounted!, (el) => el.tagName === 'BUTTON')
    await mounted!.settle()
    await p.press.run('lib/UI/MainMenu.svelte#closeRealm')
    expect(p.t.session.stores.OpenRealmStore.get()).toBe(false)
    expect(await p.diff()).toBe('')
  })

  it('허브를 숨기지 않으면 최근 카드 목록 자리에서 던진다(원본은 RisuHubIcon 대역을 그린다)', async () => {
    const p = await pair('lib/UI/MainMenu.svelte', (t) => MainMenu({}, t.ctx), { ...opts, db: { hideRealm: true }, component: Original })
    p.t.db.hideRealm = false
    await expect(MainMenu({}, p.t.ctx)).rejects.toThrow(NOT_MOVED_PREFIX + 'RisuHubIcon')
  })
})
