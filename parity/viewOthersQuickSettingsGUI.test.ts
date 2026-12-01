// 화면의 원본 교차 확인: 빠른 설정 창(reference/src/lib/Others/QuickSettingsGUI.svelte).
// 원본 .svelte 를 parity 의 DOM(happy-dom)에 mount 한 모습과 src/view/Others/QuickSettingsGUI 가 같은 상태로 만든 HTML 을 번호 0, 1, 2 마다 견준다.
// 이 창이 보여 주는 쪽(BotSettings, OtherBotSettings, ModuleSettings)은 원본과 이쪽 모두 같은 대역으로 바꾼다.
//   쪽의 진짜 화면은 각자의 교차 확인(viewSettingBot, viewSettingOther, viewSettingModule)이 본다. 여기서는 단추 셋과 틀만 견준다.
// 단추를 누른 뒤의 모습도 견준다(원본은 onclick 이 QuickSettings.index 를 바꾼다. 이쪽은 selectPage 동작이 바꾼다).
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { registerQuickSettingsGUIActions } from '../src/app/actions/Others/QuickSettingsGUIActions'
import type { Database } from '../src/domain/database'
import { html } from '../src/view/core'
import { QuickSettingsGUI } from '../src/view/Others/QuickSettingsGUI'
import { diffMounted, formatDiffs } from './helpers/viewCompare'
import { loadOriginalComponent, mountOriginal, stubComponent } from './helpers/viewOriginal'
import type { MountedOriginal } from './helpers/viewOriginal'
import { createProjectPress, pressOriginal, pressProject } from './helpers/viewPress'
import type { PressTarget } from './helpers/viewPress'
import { createProjectView } from './helpers/viewProject'

const NOW = 1_700_000_000_000

// 원본이 쪽으로 쓰는 자식 셋(원본 import 경로 그대로). 원본과 이쪽이 같은 대역을 본다.
const PAGES: [string, string][] = [
  ['BotSettings', 'src/lib/Setting/Pages/BotSettings.svelte'],
  ['OtherBotSettings', 'src/lib/Setting/Pages/OtherBotSettings.svelte'],
  ['ModuleSettings', 'src/lib/Setting/Pages/Module/ModuleSettings.svelte'],
]
const pageStub = (name: string) => async () => html`<i data-parity-stub="${name}">[${name}]</i>`
const pages = { bot: pageStub('BotSettings'), otherBot: pageStub('OtherBotSettings'), module: pageStub('ModuleSettings') }

let Original: unknown
let mounted: MountedOriginal | null = null
beforeAll(async () => {
  for (const [name, path] of PAGES) {
    vi.doMock(path, () => stubComponent(name))
  }
  Original = await loadOriginalComponent('lib/Others/QuickSettingsGUI.svelte')
}, 180_000)
afterEach(() => {
  mounted?.destroy()
  mounted = null
})

// 단추 셋의 단추(아이콘 svg 로 찾는다)
const tab = (icon: string): PressTarget => (el: Element) => el.tagName === 'BUTTON' && el.querySelector(`svg.lucide-${icon}`) !== null
// 대역(stubComponent)은 쪽이 떠날 때 자기 요소를 지우지 않는다(parity 대역의 한계). 쪽이 바뀌면 옛 대역 요소를 지워,
// 원본이 그 쪽을 떠난 뒤 남는 모습을 이쪽과 같게 한다(원본의 {#if} 가 바꾼 쪽의 대역만 남긴다).
function dropStaleStubs(host: Element): void {
  const stubs = Array.from(host.querySelectorAll('[data-parity-stub]'))
  for (const el of stubs.slice(0, -1)) {
    el.remove()
  }
}
const botTab = tab('bot')
const boatTab = tab('sailboat')
const packageTab = tab('package')

interface Pair {
  original: MountedOriginal
  render: () => Promise<string>
  diff: () => Promise<string>
  pressBoth: (target: PressTarget) => Promise<void>
  mineIndex: () => number
  originalIndex: () => number
}

// 원본과 이쪽을 같은 번호로 맞춘 한 쌍. 번호는 두 쪽의 전역 스토어에 넣는다.
async function pair(index: number): Promise<Pair> {
  const store = await import('src/ts/stores.svelte')
  store.QuickSettings.index = index
  mounted = await mountOriginal(Original, {})

  const t = await createProjectView({ db: { characters: [] } as unknown as Database, now: NOW })
  t.session.stores.QuickSettings.index = index
  const press = createProjectPress(t)
  registerQuickSettingsGUIActions(press.registry)
  const render = async () => (await QuickSettingsGUI({ pages }, t.ctx)).html
  const diff = async () => formatDiffs(diffMounted(mounted!.host, await render()))
  const pressBoth = async (target: PressTarget) => {
    pressOriginal(mounted!, target)
    await mounted!.settle()
    dropStaleStubs(mounted!.host)
    await pressProject(press, await render(), target)
    await mounted!.settle()
  }
  return {
    original: mounted,
    render,
    diff,
    pressBoth,
    mineIndex: () => t.session.stores.QuickSettings.index,
    originalIndex: () => store.QuickSettings.index,
  }
}

describe('QuickSettingsGUI: 그린 모습이 원본과 같다', () => {
  it('번호 0(봇 쪽)', async () => {
    const p = await pair(0)
    expect(await p.diff()).toBe('')
    expect(p.original.host.querySelector('[data-parity-stub="BotSettings"]')).not.toBeNull()
  })

  it('번호 1(그 밖의 봇 쪽)', async () => {
    const p = await pair(1)
    expect(await p.diff()).toBe('')
    expect(p.original.host.querySelector('[data-parity-stub="OtherBotSettings"]')).not.toBeNull()
  })

  it('번호 2(모듈 쪽)', async () => {
    const p = await pair(2)
    expect(await p.diff()).toBe('')
    expect(p.original.host.querySelector('[data-parity-stub="ModuleSettings"]')).not.toBeNull()
  })
})

describe('QuickSettingsGUI: 조작이 원본과 같다', () => {
  it('배 단추를 누르면 그 밖의 봇 쪽으로 바뀐다', async () => {
    const p = await pair(0)
    await p.pressBoth(boatTab)
    expect(p.originalIndex()).toBe(1)
    expect(p.mineIndex()).toBe(1)
    expect(await p.diff()).toBe('')
  })

  it('패키지 단추를 누르면 모듈 쪽으로 바뀐다', async () => {
    const p = await pair(0)
    await p.pressBoth(packageTab)
    expect(p.originalIndex()).toBe(2)
    expect(p.mineIndex()).toBe(2)
    expect(await p.diff()).toBe('')
  })

  it('봇 단추를 누르면 봇 쪽으로 돌아온다', async () => {
    const p = await pair(2)
    await p.pressBoth(botTab)
    expect(p.originalIndex()).toBe(0)
    expect(p.mineIndex()).toBe(0)
    expect(await p.diff()).toBe('')
  })
})

describe('QuickSettingsGUI: 비교가 헛돌지 않는다', () => {
  it('원본 번호와 다른 번호로 그리면 차이를 찾아낸다', async () => {
    const p = await pair(0)
    const t = await createProjectView({ db: { characters: [] } as unknown as Database, now: NOW })
    t.session.stores.QuickSettings.index = 2
    const other = formatDiffs(diffMounted(p.original.host, (await QuickSettingsGUI({ pages }, t.ctx)).html))
    expect(other).not.toBe('')
  })
})
